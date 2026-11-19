// Story preferences follow the account (they survive a Strava disconnect). Signed out, the browser keeps them.

import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { favorite, mapNames, storyEffects } from './schema';
import { currentUser } from './users';

export const get = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const prefs = await ctx.db
      .query('preferences')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    return (
      prefs && {
        theme: prefs.theme,
        storyLength: prefs.storyLength,
        maxHr: prefs.maxHr ?? null,
        favorites: prefs.favorites ?? [],
        effects: prefs.effects ?? null,
        weather: prefs.weather ?? null,
        mapNames: prefs.mapNames ?? null,
      }
    );
  },
});

export const set = mutation({
  args: {
    theme: v.record(v.string(), v.string()),
    storyLength: v.number(),
    maxHr: v.union(v.number(), v.null()),
    favorites: v.array(favorite),
    effects: v.optional(storyEffects),
    weather: v.optional(v.boolean()),
    mapNames: v.optional(mapNames),
  },
  handler: async (ctx, args) => {
    const { theme, storyLength, maxHr, favorites, effects, weather, mapNames } = args;
    const user = await currentUser(ctx);
    if (!user) throw new Error('Not signed in');
    const value = {
      userId: user._id,
      theme,
      storyLength,
      maxHr: maxHr ?? undefined,
      favorites,
      effects,
      weather,
      mapNames,
    };
    const prefs = await ctx.db
      .query('preferences')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (prefs) await ctx.db.replace(prefs._id, value);
    else await ctx.db.insert('preferences', value);
  },
});
