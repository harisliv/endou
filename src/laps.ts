// Lap effort, inferred the same way for Strava and FIT laps so both sources
// render alike. Strava laps carry no intensity field, so it is guessed.

import type { Lap } from './model';

export type RawLap = Omit<Lap, 'effort'>;

/** Two effort groups must differ by at least this ratio before the slower one counts as easy. */
const EASY_RATIO = 1.15;

export function classifyLaps(laps: RawLap[]): Lap[] {
  const isRest = (l: RawLap) => l.distance < 1 && !(l.avgWatts && l.avgWatts > 0);
  const moving = laps.filter((l) => !isRest(l));
  // A trainer without a speed sensor records no distance at all; nothing is rest then.
  if (moving.length === 0) return laps.map((l) => ({ ...l, effort: 'work' }));

  const useWatts = moving.every((l) => l.avgWatts !== null && l.avgWatts > 0);
  const metric = (l: RawLap) => (useWatts ? l.avgWatts! : l.avgSpeed);
  const split = effortSplit(moving.map(metric));
  return laps.map((l) => ({ ...l, effort: isRest(l) ? 'rest' : split !== null && metric(l) < split ? 'easy' : 'work' }));
}

/** Threshold between a slow and a fast group (Otsu's method), or null when the laps are one steady effort. */
function effortSplit(values: number[]): number | null {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 2) return null;
  let best = -1;
  let at = 0;
  for (let k = 1; k < v.length; k++) {
    const lo = mean(v.slice(0, k));
    const hi = mean(v.slice(k));
    const score = k * (v.length - k) * (hi - lo) ** 2;
    if (score > best) {
      best = score;
      at = k;
    }
  }
  const lo = mean(v.slice(0, at));
  const hi = mean(v.slice(at));
  return hi / lo >= EASY_RATIO ? (v[at - 1] + v[at]) / 2 : null;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
