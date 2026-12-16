// Split by split, the run story's geometry and timing: where the route sits (above the readout and the split
// bars), and where the runner is on each frame while it runs the route.
//
// The runner covers the whole route in the story's run window. Each split takes a share of that window in
// proportion to the time the athlete took over it, so a fast km goes by quicker than a slow one and a standing
// rest stands still. Its speed changes smoothly from one split to the next (a monotone cubic through the split
// boundaries, so it never runs backwards and passes each boundary exactly when the clock says it should), and it
// eases off the start line and into the finish. Plain numbers: no camera, no zoom, the map never moves.

import type { Split } from '../splits';

/**
 * Which story a run's route gets: the route pieces (or the street map or the wireframe, as the theme says), or
 * Split by split, where a runner runs the route km by km. The athlete picks it in the options sheet (runs only);
 * it is kept in their preferences, in the browser and in Convex.
 */
export type RunStory = 'pieces' | 'splitBySplit';
export const RUN_STORIES: readonly RunStory[] = ['pieces', 'splitBySplit'];
/** Today's story, until the owner says otherwise. */
export const DEFAULT_RUN_STORY: RunStory = 'pieces';
export const validRunStory = (v: unknown): RunStory =>
  RUN_STORIES.includes(v as RunStory) ? (v as RunStory) : DEFAULT_RUN_STORY;

/** The route is fitted between the callout columns, above the readout and the split bars. */
export const SPLIT_RUN_ROUTE_BOX: [[number, number], [number, number]] = [
  [250, 520],
  [830, 1150],
];
/** Callouts stay between these heights, clear of the readout under the route. */
export const SPLIT_RUN_LABELS = { top: 520, bottom: 1170 } as const;
/** Frames the runner takes to get up to speed off the start, and to slow down into the finish. */
export const RUN_EASE_FRAMES = 14;

export type RunPosition = {
  /** Seconds of the athlete's time since the first split started (the clock reads movingAt of this). */
  time: number;
  /** Metres since the first split started. */
  dist: number;
  /** The split the runner is in (the last one once it has finished). */
  split: number;
  /** How much of that split's time is done, 0..1. */
  ran: number;
};

export type RunSchedule = {
  from: number;
  to: number;
  /** The athlete's time over all the splits, seconds. */
  time: number;
  /** Metres over all the splits. */
  distance: number;
  /** Frame the runner reaches the start of split k; `reach[splits.length]` is the finish. */
  reach: number[];
  at(frame: number): RunPosition;
};

/**
 * How far through the window `frame` is, 0..1: speeding up evenly over `ease` frames, steady, then slowing down
 * evenly over the last `ease` frames (a trapezoid of speed), so the clock never jumps at either end.
 */
export function easedWindow(frame: number, from: number, to: number, ease = RUN_EASE_FRAMES): number {
  const span = to - from;
  if (span <= 0) return frame >= to ? 1 : 0;
  const r = Math.min(ease, span / 2);
  const x = Math.min(span, Math.max(0, frame - from));
  const v = 1 / (span - r);
  if (r <= 0) return x / span;
  if (x < r) return (v * x * x) / (2 * r);
  if (x <= span - r) return v * (r / 2) + v * (x - r);
  const y = span - x;
  return 1 - (v * y * y) / (2 * r);
}

/** Monotone cubic (Fritsch–Carlson) slopes through the knots (xs strictly increasing, ys non-decreasing). */
function monotoneSlopes(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const h = xs.slice(1).map((x, k) => x - xs[k]);
  const d = h.map((hk, k) => (ys[k + 1] - ys[k]) / hk);
  if (n === 2) return [d[0], d[0]];
  const m = xs.map(() => 0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] <= 0 || d[k] <= 0) continue;
    const w1 = 2 * h[k] + h[k - 1];
    const w2 = h[k] + 2 * h[k - 1];
    m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  }
  // A flat stretch next to an end keeps that end flat too, so a standing rest never creeps.
  if (d[0] <= 0) m[0] = 0;
  if (d[n - 2] <= 0) m[n - 1] = 0;
  return m;
}

/**
 * The runner's timetable: it runs the splits from frame `from` to frame `to`, each split taking its share of the
 * window by the athlete's own time over it. Splits must follow one another (computeSplits gives them so).
 */
export function runSchedule(splits: Split[], from: number, to: number): RunSchedule {
  const t0 = splits[0].start;
  const d0 = splits[0].distStart;
  // One knot per split boundary, time strictly increasing, distance never falling.
  const xs: number[] = [];
  const ys: number[] = [];
  const knot = (t: number, d: number) => {
    const prev = xs.length ? xs[xs.length - 1] : -Infinity;
    xs.push(Math.max(t - t0, prev + 1e-3));
    ys.push(Math.max(d - d0, ys.length ? ys[ys.length - 1] : 0));
  };
  splits.forEach((s) => knot(s.start, s.distStart));
  const last = splits[splits.length - 1];
  knot(last.end, last.distEnd);
  const time = xs[xs.length - 1];
  const distance = ys[ys.length - 1];
  const m = monotoneSlopes(xs, ys);

  /** The knot interval holding `t`. */
  const interval = (t: number) => {
    let lo = 0;
    let hi = xs.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xs[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const distAt = (t: number) => {
    const k = interval(t);
    const h = xs[k + 1] - xs[k];
    const s = Math.min(1, Math.max(0, (t - xs[k]) / h));
    const s2 = s * s;
    const s3 = s2 * s;
    const d =
      (2 * s3 - 3 * s2 + 1) * ys[k] +
      (s3 - 2 * s2 + s) * h * m[k] +
      (-2 * s3 + 3 * s2) * ys[k + 1] +
      (s3 - s2) * h * m[k + 1];
    return Math.min(ys[k + 1], Math.max(ys[k], d));
  };
  /** The frame the window reaches share `u`, by halving (the window's easing is monotone). */
  const frameAt = (u: number) => {
    if (u <= 0) return from;
    if (u >= 1) return to;
    let lo = from;
    let hi = to;
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      if (easedWindow(mid, from, to) < u) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const reach = xs.map((x) => frameAt(x / time));

  return {
    from,
    to,
    time,
    distance,
    reach,
    at(frame) {
      const t = time * easedWindow(frame, from, to);
      const k = Math.min(splits.length - 1, interval(t));
      return { time: t, dist: distAt(t), split: k, ran: Math.min(1, Math.max(0, (t - xs[k]) / (xs[k + 1] - xs[k]))) };
    },
  };
}
