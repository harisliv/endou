// The Strava app has 200 reads per 15 minutes and 2,000 per day, shared by every athlete.
// A global bucket keeps endou under that, and a per-user one stops a single athlete from using it all.

import { HOUR, MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import { components } from './_generated/api';

export const limits = new RateLimiter(components.rateLimiter, {
  stravaReads: { kind: 'token bucket', rate: 180, period: 15 * MINUTE, capacity: 180 },
  stravaReadsDaily: { kind: 'fixed window', rate: 1800, period: 24 * HOUR },
  stravaReadsPerUser: { kind: 'token bucket', rate: 40, period: 15 * MINUTE, capacity: 40 },
  // premium.refresh reads RevenueCat after a purchase or Restore Purchases: a few taps, never a loop.
  premiumRefresh: { kind: 'token bucket', rate: 10, period: 15 * MINUTE, capacity: 5 },
});
