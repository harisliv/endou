// Lap roles. Strava laps don't say which workout step they were, so the role is suggested from pace (or power)
// and the athlete confirms or corrects it.

import { lowerBound, type Activity, type Lap, type LapRole } from './model';

export type RawLap = Omit<Lap, 'role' | 'group'>;

/** A lap this much slower than the next faster one starts the slower group, so back-to-back pace changes stay main. */
const GAP = 1.2;
/** Shorter laps (strides, a stray lap-button press) don't decide where the main laps end. */
const MIN_REFERENCE_SECONDS = 30;
/** Watch auto-lap distances: every km, mile or 5 km. Hills change an auto-lap's pace, not the workout. */
const AUTO_LAP_METERS = [1000, 1609.34, 5000];
const AUTO_LAP_TOLERANCE = 0.02;

export function classifyLaps(laps: RawLap[]): Lap[] {
  const roles = suggestRoles(laps);
  const groups = suggestGroups(laps.map((l, i) => ({ ...l, role: roles[i] })));
  return laps.map((l, i) => ({ ...l, role: roles[i], group: groups[i] }));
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

// ---- groups ----

/** Main laps within this share of a group's average distance (or time, without distance) join it. */
const GROUP_TOLERANCE = 0.1;
/** Groups are lettered A to Z. */
export const MAX_GROUPS = 26;

export const groupLetter = (group: number) => String.fromCharCode(65 + group);

type RoledLap = RawLap & { role: LapRole };

/** Distance decides what a rep is, unless the laps have none (a trainer without a speed sensor); then time does. */
const repSize = (laps: readonly RoledLap[]) => {
  const byTime = laps.some((l) => l.role === 'main' && l.distance < 1);
  return (l: RoledLap) => (byTime ? l.end - l.start : l.distance);
};

/**
 * Similar main laps grouped as reps of one step, lettered in order of the first rep: 4 × 400 m and 2 × 1 km
 * become A and B. Other laps have no group.
 */
export function suggestGroups(laps: readonly RoledLap[]): (number | null)[] {
  const size = repSize(laps);
  const groups: { sum: number; n: number }[] = [];
  return laps.map((l) => {
    if (l.role !== 'main') return null;
    const v = size(l);
    const mean = (g: { sum: number; n: number }) => g.sum / g.n;
    let k = groups.findIndex((g) => Math.abs(v - mean(g)) <= mean(g) * GROUP_TOLERANCE);
    if (k < 0 && groups.length < MAX_GROUPS) k = groups.push({ sum: 0, n: 0 }) - 1;
    if (k < 0)
      k = groups.reduce((best, g, j) => (Math.abs(v - mean(g)) < Math.abs(v - mean(groups[best])) ? j : best), 0);
    groups[k].sum += v;
    groups[k].n++;
    return k;
  });
}

/** The group a lap that just became main should join: the closest similar group, else a new one. */
export function groupFor(laps: readonly RoledLap[], groups: readonly (number | null)[], i: number): number {
  const size = repSize(laps);
  const v = size(laps[i]);
  let best: number | null = null;
  let bestOff = GROUP_TOLERANCE;
  for (const g of new Set(groups.filter((g, j) => g !== null && j !== i) as number[])) {
    const reps = laps.filter((_, j) => j !== i && groups[j] === g);
    const mean = reps.reduce((a, l) => a + size(l), 0) / reps.length;
    const off = Math.abs(v - mean) / (mean || 1);
    if (off <= bestOff) [best, bestOff] = [g, off];
  }
  if (best !== null) return best;
  const used = groups.filter((g, j) => g !== null && j !== i) as number[];
  return Math.min(MAX_GROUPS - 1, used.length ? Math.max(...used) + 1 : 0);
}

/** Groups relettered A, B, … in order of their first rep, with no letters skipped. */
export function normalizeGroups(groups: readonly (number | null)[]): (number | null)[] {
  const order = new Map<number, number>();
  return groups.map((g) => {
    if (g === null) return null;
    if (!order.has(g)) order.set(g, order.size);
    return order.get(g)!;
  });
}

/** What the athlete confirmed about a story's laps. Groups are null until they were saved too. */
export type WorkoutLabels = {
  roles: readonly LapRole[];
  groups: readonly (number | null)[] | null;
};

/**
 * The activity with the athlete's own lap roles and groups; ignored when they no longer match its laps.
 * Groups that don't fit the roles (saved before groups existed, say) are suggested afresh.
 */
export function withWorkout(activity: Activity, labels: WorkoutLabels | null): Activity {
  if (!labels || labels.roles.length !== activity.laps.length) return activity;
  const roled = activity.laps.map((l, i) => ({ ...l, role: labels.roles[i] }));
  const saved = labels.groups;
  const fits =
    saved !== null &&
    saved.length === roled.length &&
    saved.every((g, i) => (g === null) === (roled[i].role !== 'main') && (g === null || (g >= 0 && g < MAX_GROUPS)));
  const groups = fits ? saved : suggestGroups(roled);
  if (roled.every((l, i) => l.role === activity.laps[i].role && groups[i] === activity.laps[i].group)) return activity;
  return { ...activity, laps: roled.map((l, i) => ({ ...l, group: groups[i] })) };
}

/** A session with recoveries or a warm-up between its efforts, rather than laps of one steady run. */
export function isWorkout(activity: Activity): boolean {
  return activity.laps.some((l) => l.role === 'main') && activity.laps.some((l) => l.role !== 'main');
}

/** The reps of one group, and their averages. */
export type LapGroup = {
  group: number;
  /** Indexes into Activity.laps, in order. */
  laps: number[];
  /** One rep on average: metres and seconds. */
  distance: number;
  seconds: number;
  /** m/s over all the reps together. */
  speed: number;
  avgHr: number | null;
  avgWatts: number | null;
  /** Point index range of each rep, end exclusive. */
  ranges: [number, number][];
};

export function lapGroups(activity: Activity): LapGroup[] {
  const pts = activity.points;
  const byGroup = new Map<number, number[]>();
  activity.laps.forEach((l, i) => {
    if (l.role !== 'main' || l.group === null) return;
    byGroup.set(l.group, [...(byGroup.get(l.group) ?? []), i]);
  });
  return [...byGroup.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([group, idx]) => {
      const reps = idx.map((i) => activity.laps[i]);
      const time = reps.reduce((a, l) => a + (l.end - l.start), 0);
      const dist = reps.reduce((a, l) => a + l.distance, 0);
      // Each lap's own average speed is over moving time, so the group's comes from those, weighted by time.
      const speed = time > 0 ? reps.reduce((a, l) => a + l.avgSpeed * (l.end - l.start), 0) / time : 0;
      const weighted = (v: (l: Lap) => number | null) => {
        const known = reps.filter((l) => v(l) !== null);
        const t = known.reduce((a, l) => a + (l.end - l.start), 0);
        return t > 0 ? Math.round(known.reduce((a, l) => a + v(l)! * (l.end - l.start), 0) / t) : null;
      };
      return {
        group,
        laps: idx,
        distance: dist / reps.length,
        seconds: time / reps.length,
        speed,
        avgHr: weighted((l) => l.avgHr),
        avgWatts: weighted((l) => l.avgWatts),
        ranges: reps.map((l) => {
          const a = Math.min(pts.length - 1, lowerBound(pts, l.start));
          return [a, Math.max(a + 1, Math.min(pts.length, lowerBound(pts, l.end) + 1))] as [number, number];
        }),
      };
    });
}

/** Point index range from the first main lap to the last, end exclusive; null without main laps. */
export function mainSpan(activity: Activity): [number, number] | null {
  const ranges = lapGroups(activity).flatMap((g) => g.ranges);
  if (ranges.length === 0) return null;
  return [Math.min(...ranges.map((r) => r[0])), Math.max(...ranges.map((r) => r[1]))];
}
