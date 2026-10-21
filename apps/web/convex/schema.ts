import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

// Nothing about activities is ever stored: no lists, streams, laps or track points.
// Strava data lives only in the user's browser (7-day cache limit, shown only to that user).
export default defineSchema({
  users: defineTable({
    workosUserId: v.string(),
    email: v.string(),
    name: v.optional(v.string()),
    createdAt: v.number(),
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
  }).index('by_user', ['userId']),
});
