// The lap roles (warm-up, main, rest, cool-down) and rep groups an athlete confirmed for a story. Only their own labels and
// the Strava activity ids are kept: the laps themselves are fetched again whenever the story is opened.

import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server';
import { lapRole } from './schema';
import { currentUser } from './users';

const KEY = /^\d+(\+\d+)*$/;
const MAX_LAPS = 500;
const MAX_GROUPS = 26;

export const get = query({
  args: { activities: v.string() },
  handler: async (ctx, { activities }) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const row = await ctx.db
      .query('workouts')
      .withIndex('by_user', (q) => q.eq('userId', user._id).eq('activities', activities))
      .unique();
    return row ? { roles: row.roles, groups: row.groups ?? null } : null;
  },
});

export const set = mutation({
  args: {
    activities: v.string(),
    roles: v.array(lapRole),
    groups: v.optional(v.array(v.union(v.number(), v.null()))),
  },
  handler: async (ctx, { activities, roles, groups }) => {
    const user = await currentUser(ctx);
    if (!user) throw new Error('Not signed in');
    const goodGroups =
      !groups ||
      (groups.length === roles.length &&
        groups.every((g) => g === null || (Number.isInteger(g) && g >= 0 && g < MAX_GROUPS)));
    if (!KEY.test(activities) || roles.length > MAX_LAPS || !goodGroups) throw new Error('Bad workout');
    const row = await ctx.db
      .query('workouts')
      .withIndex('by_user', (q) => q.eq('userId', user._id).eq('activities', activities))
      .unique();
    if (row) await ctx.db.patch(row._id, { roles, groups });
    else await ctx.db.insert('workouts', { userId: user._id, activities, roles, groups });
  },
});

/** Every workout of the user, when their Strava connection or account goes. */
export async function forgetWorkouts(ctx: MutationCtx, userId: Id<'users'>) {
  for (const row of await ctx.db
    .query('workouts')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect())
    await ctx.db.delete(row._id);
}

/** Strava's activity-delete event: the workouts that include the activity go. */
export const forgetActivity = internalMutation({
  args: { athleteId: v.number(), activityId: v.number() },
  handler: async (ctx, { athleteId, activityId }) => {
    const c = await ctx.db
      .query('stravaConnections')
      .withIndex('by_athlete', (q) => q.eq('athleteId', athleteId))
      .unique();
    if (!c) return;
    for (const row of await ctx.db
      .query('workouts')
      .withIndex('by_user', (q) => q.eq('userId', c.userId))
      .collect())
      if (row.activities.split('+').includes(String(activityId))) await ctx.db.delete(row._id);
  },
});
