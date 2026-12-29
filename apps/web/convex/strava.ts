// Connect Strava, and a thin read-only proxy to it. One endou user links at most one Strava athlete and
// each athlete links to at most one user. Activity lists, streams and cover photos go straight back to the browser;
// only the connection (athlete id, name, sealed tokens) is stored.

import type { ProgressActivity, StravaActivity, StravaStreams } from '@endou/core/strava/types';
import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { action, internalMutation, internalQuery, mutation, query, type ActionCtx } from './_generated/server';
import { limits } from './limits';
import { seal, unseal } from './lib/seal';
import {
  activityCover,
  activityStreams,
  athleteName,
  authorizeUrl,
  type CoverPhoto,
  listActivities,
  progressActivities,
  revoke,
  SCOPE,
  StravaError,
  tokenRequest,
} from './lib/stravaApi';
import { currentUser } from './users';
import { forgetWorkouts } from './workouts';

const STATE_TTL = 10 * 60_000;
/** Refresh the access token when it expires within this. */
const REFRESH_MARGIN_S = 5 * 60;

/** Connection status for the signed-in user. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const c = await ctx.db
      .query('stravaConnections')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    return { connected: !!c, athleteName: c?.athleteName ?? null, athleteId: c?.athleteId ?? null };
  },
});

/**
 * Step 1 of Connect Strava: a single-use state bound to this user in the database, so a forged callback
 * can't attach someone else's Strava and the callback needs no cookie of its own.
 */
export const beginConnect = mutation({
  args: { redirectUri: v.string(), replace: v.optional(v.boolean()) },
  handler: async (ctx, { redirectUri, replace }) => {
    const user = await currentUser(ctx);
    if (!user) throw new ConvexError('Not signed in');
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const state = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await ctx.db.insert('oauthStates', { state, userId: user._id, expiresAt: Date.now() + STATE_TTL, replace });
    return authorizeUrl(state, redirectUri);
  },
});

export const consumeState = internalMutation({
  args: { state: v.string(), userId: v.id('users') },
  handler: async (ctx, { state, userId }) => {
    const row = await ctx.db
      .query('oauthStates')
      .withIndex('by_state', (q) => q.eq('state', state))
      .unique();
    if (!row) return null;
    await ctx.db.delete(row._id);
    if (row.userId !== userId || row.expiresAt < Date.now()) return null;
    return { replace: row.replace ?? false };
  },
});

export type ConnectResult =
  | { result: 'connected' | 'reconnected' | 'replaced' }
  | { result: 'taken'; email: string }
  | { result: 'different' | 'scope' | 'error' };

/** "harry@gmail.com" -> "h•••@gmail.com": enough to recognise your own account, not to learn someone else's. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

/**
 * The linking rules, in one transaction:
 * - athlete linked to nobody: connect
 * - athlete already linked to this user: reconnect (new tokens)
 * - athlete linked to another account: refuse and store nothing, never move it (anyone with the
 *   Strava login could take the account over otherwise)
 * - this user has a different athlete: replace only when they confirmed it, else refuse
 */
export const link = internalMutation({
  args: {
    userId: v.id('users'),
    replace: v.boolean(),
    athleteId: v.number(),
    athleteName: v.string(),
    avatarUrl: v.optional(v.string()),
    accessEnc: v.string(),
    refreshEnc: v.string(),
    expiresAt: v.number(),
    scope: v.string(),
  },
  handler: async (
    ctx,
    { userId, replace, ...connection },
  ): Promise<{ outcome: ConnectResult; revokeEnc: string | null }> => {
    const owner = await ctx.db
      .query('stravaConnections')
      .withIndex('by_athlete', (q) => q.eq('athleteId', connection.athleteId))
      .unique();
    if (owner && owner.userId !== userId) {
      const other = await ctx.db.get(owner.userId);
      return { outcome: { result: 'taken', email: maskEmail(other?.email ?? '') }, revokeEnc: null };
    }
    if (owner) {
      await ctx.db.patch(owner._id, { ...connection, connectedAt: Date.now() });
      return { outcome: { result: 'reconnected' }, revokeEnc: null };
    }
    const mine = await ctx.db
      .query('stravaConnections')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (mine && !replace) return { outcome: { result: 'different' }, revokeEnc: null };
    if (mine) {
      await ctx.db.delete(mine._id);
      await forgetWorkouts(ctx, userId);
    }
    await ctx.db.insert('stravaConnections', { userId, ...connection, connectedAt: Date.now() });
    return { outcome: { result: mine ? 'replaced' : 'connected' }, revokeEnc: mine?.refreshEnc ?? null };
  },
});

/** Step 2 of Connect Strava, called by the /auth/strava/callback route as the signed-in user. */
export const completeConnect = action({
  args: { code: v.string(), state: v.string(), scope: v.string() },
  handler: async (ctx, { code, state, scope }): Promise<ConnectResult> => {
    const user = await requireUser(ctx);
    const consumed = await ctx.runMutation(internal.strava.consumeState, { state, userId: user._id });
    if (!consumed) return { result: 'error' };
    // The consent screen lets people untick scopes; without activity access there is nothing to show.
    if (!scope.split(',').includes('activity:read')) return { result: 'scope' };

    const tokens = await tokenRequest({ grant_type: 'authorization_code', code });
    if (!tokens?.athlete?.id) return { result: 'error' };
    const { outcome, revokeEnc } = await ctx.runMutation(internal.strava.link, {
      userId: user._id,
      replace: consumed.replace,
      athleteId: tokens.athlete.id,
      athleteName: athleteName(tokens),
      avatarUrl: tokens.athlete.profile_medium,
      accessEnc: await seal(tokens.access_token),
      refreshEnc: await seal(tokens.refresh_token),
      expiresAt: tokens.expires_at,
      scope: SCOPE,
    });
    // Refused links keep nothing, so the new grant is withdrawn straight away; a replaced athlete's grant goes too.
    if (outcome.result === 'taken' || outcome.result === 'different') await revoke(tokens.refresh_token);
    if (revokeEnc) await revoke(await unseal(revokeEnc));
    return outcome;
  },
});

export const connectionOf = internalQuery({
  args: { userId: v.id('users') },
  handler: (ctx, { userId }) =>
    ctx.db
      .query('stravaConnections')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique(),
});

export const updateTokens = internalMutation({
  args: { id: v.id('stravaConnections'), accessEnc: v.string(), refreshEnc: v.string(), expiresAt: v.number() },
  handler: async (ctx, { id, ...tokens }) => {
    if (await ctx.db.get(id)) await ctx.db.patch(id, tokens);
  },
});

/** The connection goes, and with it the lap roles saved for its activities. */
export const removeConnection = internalMutation({
  args: { id: v.id('stravaConnections') },
  handler: async (ctx, { id }) => {
    const c = await ctx.db.get(id);
    if (!c) return;
    await ctx.db.delete(id);
    await forgetWorkouts(ctx, c.userId);
  },
});

async function requireUser(ctx: ActionCtx): Promise<Doc<'users'>> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError('Not signed in');
  const user = await ctx.runQuery(internal.users.byWorkos, { workosUserId: identity.subject });
  if (!user) throw new ConvexError('No endou account yet');
  return user;
}

/** A valid access token for the user's athlete, refreshed when it is about to expire. */
async function accessToken(
  ctx: ActionCtx,
  userId: Id<'users'>,
): Promise<{ token: string; connection: Doc<'stravaConnections'> }> {
  const connection = await ctx.runQuery(internal.strava.connectionOf, { userId });
  if (!connection) throw new ConvexError('Strava is not connected.');
  if (connection.expiresAt - REFRESH_MARGIN_S > Date.now() / 1000) {
    return { token: await unseal(connection.accessEnc), connection };
  }
  const tokens = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: await unseal(connection.refreshEnc),
  });
  if (!tokens) {
    // The grant is gone (revoked on strava.com): forget it so the app asks to connect again.
    await ctx.runMutation(internal.strava.removeConnection, { id: connection._id });
    throw new ConvexError('Strava connection expired. Connect again.');
  }
  await ctx.runMutation(internal.strava.updateTokens, {
    id: connection._id,
    accessEnc: await seal(tokens.access_token),
    refreshEnc: await seal(tokens.refresh_token),
    expiresAt: tokens.expires_at,
  });
  return { token: tokens.access_token, connection };
}

/** Takes `count` reads from the shared Strava quota, or refuses with when to try again. */
async function spendReads(ctx: ActionCtx, userId: Id<'users'>, count: number) {
  for (const [name, key] of [
    ['stravaReadsPerUser', userId],
    ['stravaReads', undefined],
    ['stravaReadsDaily', undefined],
  ] as const) {
    const status = await limits.limit(ctx, name, { count, key });
    if (!status.ok) {
      const minutes = Math.max(1, Math.ceil((status.retryAfter ?? 60_000) / 60_000));
      throw new ConvexError(`endou is busy with Strava right now. Try again in ${minutes} min.`);
    }
  }
}

/** Runs a Strava read; a revoked grant removes the connection so the app asks to connect again. */
async function read<T>(ctx: ActionCtx, reads: number, fn: (token: string) => Promise<T>): Promise<T> {
  const user = await requireUser(ctx);
  await spendReads(ctx, user._id, reads);
  const { token, connection } = await accessToken(ctx, user._id);
  try {
    return await fn(token);
  } catch (e) {
    if (e instanceof StravaError) {
      if (e.status === 401) await ctx.runMutation(internal.strava.removeConnection, { id: connection._id });
      throw new ConvexError(e.message);
    }
    throw e;
  }
}

export const activities = action({
  args: { page: v.number() },
  handler: (ctx, { page }): Promise<{ activities: StravaActivity[]; hasMore: boolean }> =>
    read(ctx, 1, (token) => listActivities(token, Math.min(50, Math.max(1, Math.floor(page))))),
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Three months, which is the longest a Progress image covers. */
const PROGRESS_MAX_DAYS = 92;
const PROGRESS_MAX_PAGES = 10;

/** One page of the activities between two days, for the Progress image. Passed through, never stored. */
export const progress = action({
  args: { from: v.string(), to: v.string(), page: v.number() },
  handler: (ctx, { from, to, page }): Promise<{ activities: ProgressActivity[]; hasMore: boolean }> => {
    const days = DAY.test(from) && DAY.test(to) ? (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 : NaN;
    if (!(days >= 1 && days <= PROGRESS_MAX_DAYS)) throw new ConvexError('Pick a period of up to 3 months.');
    if (page > PROGRESS_MAX_PAGES) throw new ConvexError('Too many activities in this period.');
    return read(ctx, 1, (token) => progressActivities(token, { from, to, page: Math.max(1, Math.floor(page)) }));
  },
});

/**
 * The streams as JSON text (`StravaStreams`): Convex caps arrays at 8192 items, and a long activity has more
 * points than that (a 32 min run at 1 s recording already has 10,786 in its streams).
 */
export const streams = action({
  args: { id: v.number() },
  handler: async (ctx, { id }): Promise<string> =>
    JSON.stringify(await read(ctx, 2, (token): Promise<StravaStreams> => activityStreams(token, id))),
});

/** The activity's Strava cover photo, fetched when the athlete opens Photos. Passed through, never stored. */
export const coverPhoto = action({
  args: { id: v.number() },
  handler: (ctx, { id }): Promise<CoverPhoto | null> => read(ctx, 1, (token) => activityCover(token, id)),
});

/** Disconnect: revoke at Strava and delete the connection and lap roles. The account, preferences and subscription stay. */
export const disconnect = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const user = await requireUser(ctx);
    const connection = await ctx.runQuery(internal.strava.connectionOf, { userId: user._id });
    if (!connection) return;
    await ctx.runMutation(internal.strava.removeConnection, { id: connection._id });
    await revoke(await unseal(connection.refreshEnc));
  },
});

/** Strava's deauthorize event: the athlete revoked endou on strava.com, so their connection and lap roles go. */
export const forgetAthlete = internalMutation({
  args: { athleteId: v.number() },
  handler: async (ctx, { athleteId }) => {
    const c = await ctx.db
      .query('stravaConnections')
      .withIndex('by_athlete', (q) => q.eq('athleteId', athleteId))
      .unique();
    if (!c) return;
    await ctx.db.delete(c._id);
    await forgetWorkouts(ctx, c.userId);
  },
});

export const sweepStates = internalMutation({
  args: {},
  handler: async (ctx) => {
    const expired = await ctx.db
      .query('oauthStates')
      .withIndex('by_expiry', (q) => q.lt('expiresAt', Date.now()))
      .take(500);
    for (const s of expired) await ctx.db.delete(s._id);
  },
});
