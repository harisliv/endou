// Lap roles. Strava laps don't say which workout step they were, so the role is suggested from pace (or power)
// and the athlete confirms or corrects it.

import type { Activity, Lap, LapRole } from './model';

export type RawLap = Omit<Lap, 'role'>;

/** A lap this much slower than the next faster one starts the slower group, so back-to-back pace changes stay main. */
const GAP = 1.2;
/** Shorter laps (strides, a stray lap-button press) don't decide where the main laps end. */
const MIN_REFERENCE_SECONDS = 30;
/** Watch auto-lap distances: every km, mile or 5 km. Hills change an auto-lap's pace, not the workout. */
const AUTO_LAP_METERS = [1000, 1609.34, 5000];
const AUTO_LAP_TOLERANCE = 0.02;

export function classifyLaps(laps: RawLap[]): Lap[] {
  const roles = suggestRoles(laps);
  return laps.map((l, i) => ({ ...l, role: roles[i] }));
}

/**
 * Main laps are the fastest group: walking down from the fastest lap, it ends at the first drop of GAP or more.
 * Slower laps before the first main lap are warm-up, after the last one cool-down, and in between rest.
 */
export function suggestRoles(laps: RawLap[]): LapRole[] {
  const standing = (l: RawLap) => l.distance < 1 && !(l.avgWatts && l.avgWatts > 0);
  const moving = laps.filter((l) => !standing(l));
  // A trainer without a speed sensor records no distance at all; nothing is rest then.
  if (moving.length === 0 || autoLaps(laps)) return laps.map(() => 'main');

  const useWatts = moving.every((l) => l.avgWatts !== null && l.avgWatts > 0);
  const metric = (l: RawLap) => (useWatts ? l.avgWatts! : l.avgSpeed);
  const long = moving.filter((l) => l.end - l.start >= MIN_REFERENCE_SECONDS);
  const cutoff = mainCutoff((long.length ? long : moving).map(metric));
  const main = laps.map((l) => !standing(l) && metric(l) >= cutoff);

  const first = main.indexOf(true);
  const last = main.lastIndexOf(true);
  return main.map((m, i) => (m ? 'main' : i < first ? 'warmup' : i > last ? 'cooldown' : 'rest'));
}

/** Midway across the first big drop from the fastest value down, or 0 when there is none (all main). */
function mainCutoff(values: number[]): number {
  const v = [...values].sort((a, b) => b - a);
  for (let i = 1; i < v.length; i++) {
    if (v[i - 1] >= v[i] * GAP) return (v[i - 1] + v[i]) / 2;
  }
  return 0;
}

/** Every lap but the last is one auto-lap distance. */
function autoLaps(laps: RawLap[]): boolean {
  const full = laps.slice(0, -1);
  return (
    full.length >= 2 &&
    AUTO_LAP_METERS.some((m) => full.every((l) => Math.abs(l.distance - m) <= m * AUTO_LAP_TOLERANCE))
  );
}

/** The activity with the athlete's own lap roles; ignored when they no longer match its laps. */
export function withRoles(activity: Activity, roles: readonly LapRole[] | null): Activity {
  if (!roles || roles.length !== activity.laps.length || roles.every((r, i) => r === activity.laps[i].role)) {
    return activity;
  }
  return { ...activity, laps: activity.laps.map((l, i) => ({ ...l, role: roles[i] })) };
}
