// Premium: one flag on the user, set only from RevenueCat (docs/launch/payments.md).
//   - RevenueCat's webhook (convex/http.ts, POST /revenuecat/webhook) names the users an event touched; each is
//     re-read from RevenueCat's REST API and the flag set from that, so a duplicate, late or out-of-order delivery
//     can't leave a wrong flag, and refunds, revocations and transfers need no case of their own.
//   - `refresh` does the same for the caller right after a purchase or Restore Purchases, so the app doesn't wait
//     for the webhook. It still reads RevenueCat server-side: the client never says it has Premium.
//   - `status` is what the app reads. The store SDKs' customer info is only a hint while this catches up.

import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { action, internalMutation, internalQuery, query, type ActionCtx } from './_generated/server';
import { fetchEntitlement } from './lib/revenuecat';
import { limits } from './limits';
import { currentUser } from './users';

/** True when RevenueCat last said the user has the Premium entitlement. */
export const hasPremium = (user: Doc<'users'> | null) => !!user?.premium?.active;

export const status = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    return { active: hasPremium(user), store: user.premium?.store ?? null };
  },
});

/** Which of these WorkOS user ids have a users row here. */
export const knownUsers = internalQuery({
  args: { ids: v.array(v.string()) },
  handler: async (ctx, { ids }) => {
    const known: string[] = [];
    for (const id of ids) {
      const user = await ctx.db
        .query('users')
        .withIndex('by_workos', (q) => q.eq('workosUserId', id))
        .unique();
      if (user) known.push(id);
    }
    return known;
  },
});

/** Writes what RevenueCat said, unless a later read already wrote. */
export const apply = internalMutation({
  args: {
    workosUserId: v.string(),
    active: v.boolean(),
    store: v.optional(v.string()),
    productId: v.optional(v.string()),
    since: v.optional(v.number()),
    checkedAt: v.number(),
  },
  handler: async (ctx, { workosUserId, ...premium }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_workos', (q) => q.eq('workosUserId', workosUserId))
      .unique();
    if (!user) return false;
    if (user.premium && user.premium.checkedAt > premium.checkedAt) return false;
    await ctx.db.patch(user._id, { premium });
    return true;
  },
});

/** Re-reads each user from RevenueCat and stores the result. Throws if RevenueCat can't be read. */
export async function syncFromRevenueCat(ctx: ActionCtx, workosUserIds: string[]): Promise<void> {
  for (const workosUserId of workosUserIds) {
    const checkedAt = Date.now();
    const e = await fetchEntitlement(workosUserId);
    await ctx.runMutation(internal.premium.apply, { workosUserId, ...e, checkedAt });
  }
}

/** After a purchase or Restore Purchases: read the caller's entitlement from RevenueCat now. */
export const refresh = action({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not signed in');
    const [known] = await ctx.runQuery(internal.premium.knownUsers, { ids: [identity.subject] });
    if (!known) throw new Error('Not signed in');
    const { ok } = await limits.limit(ctx, 'premiumRefresh', { key: known });
    if (!ok) throw new ConvexError('Too many checks. Try again in a few minutes.');
    await syncFromRevenueCat(ctx, [known]);
    const user = await ctx.runQuery(internal.users.byWorkos, { workosUserId: known });
    return hasPremium(user);
  },
});
