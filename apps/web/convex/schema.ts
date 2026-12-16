import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export const lapRole = v.union(v.literal('warmup'), v.literal('main'), v.literal('rest'), v.literal('cooldown'));

/** Animation effect ids per story section (`StoryEffects` in @endou/core/story/effects). */
export const storyEffects = v.object({ laps: v.string(), totals: v.string() });

/** Which story a run's route plays as (`RunStory` in @endou/core/story/splitRun). */
export const runStory = v.union(v.literal('pieces'), v.literal('splitBySplit'));

/** Which names the wireframe's map shows (`MapNames` in @endou/core/story/mapNames). */
export const mapNames = v.object({
  reach: v.string(),
  count: v.number(),
  hills: v.boolean(),
  localScript: v.boolean(),
  overRoute: v.boolean(),
});

/** A story look saved for one kind of session (`Favorite` in @endou/core/story/favorites). */
export const favorite = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.object({ sport: v.string(), indoor: v.boolean(), intervals: v.boolean() }),
  look: v.object({
    view: v.string(),
    theme: v.string(),
    length: v.number(),
    splitBy: v.string(),
    areaLevel: v.string(),
    trimMeters: v.number(),
    showHr: v.boolean(),
    poolLength: v.number(),
  }),
});

/** The user's Premium entitlement (`premium` in RevenueCat), whichever store it was bought in. */
export const premium = v.object({
  active: v.boolean(),
  /** RevenueCat's store name: app_store, play_store, paddle, promotional… */
  store: v.optional(v.string()),
  productId: v.optional(v.string()),
  /** When it was bought, ms. */
  since: v.optional(v.number()),
  /** When RevenueCat was read, ms: an older read never overwrites a newer one. */
  checkedAt: v.number(),
});

// Nothing from Strava's activities is ever stored: no lists, streams, laps or track points.
// Strava data lives only in the user's browser (7-day cache limit, shown only to that user).
// The one exception is what the athlete enters about an activity: its lap roles, by activity id.
export default defineSchema({
  users: defineTable({
    workosUserId: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    createdAt: v.number(),
    /**
     * Premium, as RevenueCat last reported it (convex/premium.ts). Only the RevenueCat webhook and the
     * refresh action write it, both after reading RevenueCat's REST API; the client never sets it.
     */
    premium: v.optional(premium),
  }).index('by_workos', ['workosUserId']),

  stravaConnections: defineTable({
    userId: v.id('users'),
    athleteId: v.number(),
    athleteName: v.string(),
    avatarUrl: v.optional(v.string()),
    // AES-GCM sealed with TOKEN_ENCRYPTION_KEY.
    accessEnc: v.string(),
    refreshEnc: v.string(),
    expiresAt: v.number(),
    scope: v.string(),
    connectedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_athlete', ['athleteId']),

  oauthStates: defineTable({
    state: v.string(),
    userId: v.id('users'),
    expiresAt: v.number(),
    /** The athlete confirmed replacing the Strava account already connected. */
    replace: v.optional(v.boolean()),
  })
    .index('by_state', ['state'])
    .index('by_user', ['userId'])
    .index('by_expiry', ['expiresAt']),

  preferences: defineTable({
    userId: v.id('users'),
    theme: v.record(v.string(), v.string()),
    storyLength: v.number(),
    maxHr: v.optional(v.number()),
    favorites: v.optional(v.array(favorite)),
    /** Animation effect ids per story section. */
    effects: v.optional(storyEffects),
    /** Show the weather on outdoor stories; absent on older rows, which means yes. */
    weather: v.optional(v.boolean()),
    /** Which names the wireframe's map shows; absent on older rows, which means the defaults. */
    mapNames: v.optional(mapNames),
    /** Which story a run's route plays as (`RunStory` in @endou/core/story/splitRun); absent means the pieces. */
    runStory: v.optional(runStory),
  }).index('by_user', ['userId']),

  // Lap roles the athlete confirmed for one story; deleted with the Strava connection or the activity.
  workouts: defineTable({
    userId: v.id('users'),
    /** Strava activity ids joined with "+", as the app keys a story. */
    activities: v.string(),
    roles: v.array(lapRole),
    /** Each main lap's group of similar reps (0 is A), null for the other laps; absent on older rows. */
    groups: v.optional(v.array(v.union(v.number(), v.null()))),
  }).index('by_user', ['userId', 'activities']),
});
