/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_seal from "../lib/seal.js";
import type * as lib_stravaApi from "../lib/stravaApi.js";
import type * as lib_visualCrossing from "../lib/visualCrossing.js";
import type * as limits from "../limits.js";
import type * as preferences from "../preferences.js";
import type * as strava from "../strava.js";
import type * as users from "../users.js";
import type * as weather from "../weather.js";
import type * as workouts from "../workouts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  http: typeof http;
  "lib/seal": typeof lib_seal;
  "lib/stravaApi": typeof lib_stravaApi;
  "lib/visualCrossing": typeof lib_visualCrossing;
  limits: typeof limits;
  preferences: typeof preferences;
  strava: typeof strava;
  users: typeof users;
  weather: typeof weather;
  workouts: typeof workouts;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
