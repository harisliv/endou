import { mutation, query } from './_generated/server';

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query('users')
      .withIndex('by_workos', (q) => q.eq('workosUserId', identity.subject))
      .unique();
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

/** Phase 0 smoke test: what Convex sees of the caller's WorkOS JWT. */
export const identity = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    return identity ? { subject: identity.subject, email: identity.email ?? null } : null;
  },
});
