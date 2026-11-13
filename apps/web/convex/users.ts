import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
  type QueryCtx,
} from './_generated/server';
import { revoke } from './lib/stravaApi';
import { unseal } from './lib/seal';
import { forgetWorkouts } from './workouts';

/** The caller's users row, or null when signed out or not created yet. */
export async function currentUser(ctx: QueryCtx): Promise<Doc<'users'> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query('users')
    .withIndex('by_workos', (q) => q.eq('workosUserId', identity.subject))
    .unique();
}

/** The caller's users row in an action; refuses when signed out or before the row exists. */
export async function requireUser(ctx: ActionCtx): Promise<Doc<'users'>> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError('Not signed in');
  const user = await ctx.runQuery(internal.users.byWorkos, { workosUserId: identity.subject });
  if (!user) throw new ConvexError('No endou account yet');
  return user;
}

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    return user && { name: user.name ?? '', email: user.email };
  },
});

/** Creates the users row on the first authenticated call. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not signed in');
    const existing = await ctx.db
      .query('users')
      .withIndex('by_workos', (q) => q.eq('workosUserId', identity.subject))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert('users', {
      workosUserId: identity.subject,
      email: identity.email ?? '',
      name: identity.name,
      createdAt: Date.now(),
    });
  },
});

export const byWorkos = internalQuery({
  args: { workosUserId: v.string() },
  handler: (ctx, { workosUserId }) =>
    ctx.db
      .query('users')
      .withIndex('by_workos', (q) => q.eq('workosUserId', workosUserId))
      .unique(),
});

/** Deletes everything held about the user; returns the sealed Strava refresh token to revoke, if any. */
export const purge = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const connection = await ctx.db
      .query('stravaConnections')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (connection) await ctx.db.delete(connection._id);
    const prefs = await ctx.db
      .query('preferences')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (prefs) await ctx.db.delete(prefs._id);
    await forgetWorkouts(ctx, userId);
    for (const s of await ctx.db
      .query('oauthStates')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect())
      await ctx.db.delete(s._id);
    await ctx.db.delete(userId);
    return connection?.refreshEnc ?? null;
  },
});

/** Delete account: revoke Strava, delete the connection, preferences, lap roles and user, then the WorkOS user. */
export const deleteAccount = action({
  args: {},
  handler: async (ctx): Promise<void> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not signed in');
    const user = await ctx.runQuery(internal.users.byWorkos, { workosUserId: identity.subject });
    if (user) {
      const refreshEnc = await ctx.runMutation(internal.users.purge, { userId: user._id });
      if (refreshEnc) await revoke(await unseal(refreshEnc));
    }
    const apiKey = process.env.WORKOS_API_KEY;
    if (!apiKey) throw new Error('WORKOS_API_KEY is not set');
    const res = await fetch(`https://api.workos.com/user_management/users/${encodeURIComponent(identity.subject)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok && res.status !== 404) throw new Error(`WorkOS refused to delete the account (${res.status}).`);
  },
});
