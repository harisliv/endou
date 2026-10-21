// Splits of a single-sport activity: fixed distances (every km) or the watch's laps,
// each with its pace, heart rate and elevation change. Shared by every story that shows splits.

import { lowerBound, type Activity, type Leg, type TrackPoint } from './model';

export type SplitBy = 'distance' | 'laps';

export type Split = {
  /** "KM 3", "LAP 2", "REST". */
  label: string;
  /** Seconds since activity start. */
  start: number;
  end: number;
  /** Metres covered in the split. */
  distance: number;
  /** Cumulative metres since activity start where the split begins and ends. */
  distStart: number;
  distEnd: number;
  /** m/s. */
  speed: number;
  avgHr: number | null;
  /** Metres climbed and descended; null when the activity has no altitude. */
  gain: number | null;
  loss: number | null;
  /** Index range into Activity.points, end exclusive. */
  firstPoint: number;
  lastPoint: number;
  rest: boolean;
};

/** Past this distance kilometre splits get too many to read, so they become 5 km. */
const LONG_LEG_M = 22000;

/** Split length: kilometres, or 5 km for rides and for anything longer than a half marathon. */
export function splitUnit(leg: Leg): number {
  return leg.kind === 'bike' || leg.distance > LONG_LEG_M ? 5000 : 1000;
}

/** A trailing piece shorter than this joins the split before it. */
const MIN_TAIL_M = 50;

export function computeSplits(activity: Activity, by: SplitBy): Split[] {
  const leg = activity.legs[0];
  const elev = elevationProfile(activity.points);
  if (by === 'laps' && activity.laps.length > 1) return lapSplits(activity, elev);
  return distanceSplits(activity, leg, elev);
}

function distanceSplits(activity: Activity, leg: Leg, elev: ElevationProfile): Split[] {
  const pts = activity.points;
  const unit = splitUnit(leg);
  const from = leg.firstPoint;
  const to = Math.max(from + 1, leg.lastPoint);
  const d0 = pts[from].dist;
  const dEnd = pts[to - 1].dist;

  // Boundaries in metres since the leg started, interpolated between samples.
  const marks = [0];
  for (let m = unit; m < dEnd - d0 - MIN_TAIL_M; m += unit) marks.push(m);
  marks.push(dEnd - d0);

  const splits: Split[] = [];
  for (let k = 0; k < marks.length - 1; k++) {
    const a = timeAtDist(pts, d0 + marks[k], from, to);
    const b = timeAtDist(pts, d0 + marks[k + 1], from, to);
    const isTail = k === marks.length - 2 && marks[k + 1] - marks[k] < unit - 1;
    const km = marks[k + 1] / 1000;
    const label = `KM ${isTail ? km.toFixed(1) : Math.round(km)}`;
    splits.push(makeSplit(activity, elev, label, a, b, d0 + marks[k], d0 + marks[k + 1], null, null, false));
  }
  return splits;
}

function lapSplits(activity: Activity, elev: ElevationProfile): Split[] {
  const pts = activity.points;
  let n = 0;
  return activity.laps.map((lap) => {
    const rest = lap.effort === 'rest';
    const i = Math.min(pts.length - 1, lowerBound(pts, lap.start));
    const label = rest ? 'REST' : `LAP ${++n}`;
    return makeSplit(
      activity,
      elev,
      label,
      lap.start,
      lap.end,
      pts[i].dist,
      pts[i].dist + lap.distance,
      lap.avgSpeed,
      lap.avgHr,
      rest,
    );
  });
}

function makeSplit(
  activity: Activity,
  elev: ElevationProfile,
  label: string,
  start: number,
  end: number,
  distStart: number,
  distEnd: number,
  speed: number | null,
  avgHr: number | null,
  rest: boolean,
): Split {
  const pts = activity.points;
  const firstPoint = Math.min(pts.length - 1, lowerBound(pts, start));
  const lastPoint = Math.max(firstPoint + 1, Math.min(pts.length, lowerBound(pts, end) + 1));
  const distance = distEnd - distStart;
  return {
    label,
    start,
    end,
    distance,
    distStart,
    distEnd,
    speed: speed ?? (end > start ? distance / (end - start) : 0),
    avgHr: avgHr ?? meanHr(pts, firstPoint, lastPoint),
    gain: elev.has ? elev.gain[lastPoint - 1] - elev.gain[firstPoint] : null,
    loss: elev.has ? elev.loss[lastPoint - 1] - elev.loss[firstPoint] : null,
    firstPoint,
    lastPoint,
    rest,
  };
}

/** Time the athlete reached `dist`, interpolated between samples. */
function timeAtDist(pts: TrackPoint[], dist: number, from: number, to: number): number {
  let lo = from;
  let hi = to - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].dist < dist) lo = mid + 1;
    else hi = mid;
  }
  const b = pts[lo];
  const a = pts[Math.max(from, lo - 1)];
  if (b.dist <= a.dist) return b.t;
  return a.t + ((dist - a.dist) / (b.dist - a.dist)) * (b.t - a.t);
}

function meanHr(pts: TrackPoint[], from: number, to: number): number | null {
  let sum = 0;
  let n = 0;
  for (let k = from; k < to; k++) {
    const h = pts[k].hr;
    if (h !== null) {
      sum += h;
      n++;
    }
  }
  return n ? Math.round(sum / n) : null;
}

// ---- elevation ----

export type ElevationProfile = {
  has: boolean;
  /** Smoothed metres per point; gaps are filled from the nearest reading. */
  alt: Float64Array;
  /** Cumulative metres climbed and descended up to each point. */
  gain: Float64Array;
  loss: Float64Array;
};

/** Samples averaged on each side, to calm barometer and GPS noise. */
const SMOOTH_HALF_WINDOW = 5;
/** Climb or drop needed before it counts, so jitter on the flat adds nothing. */
const GAIN_THRESHOLD_M = 2;

export function elevationProfile(points: TrackPoint[]): ElevationProfile {
  const n = points.length;
  const raw = new Float64Array(n);
  const firstKnown = points.findIndex((p) => p.alt !== null);
  const has = firstKnown >= 0;
  let last = has ? points[firstKnown].alt! : 0;
  for (let k = 0; k < n; k++) {
    if (points[k].alt !== null) last = points[k].alt!;
    raw[k] = last;
  }

  const alt = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0;
    let c = 0;
    for (let j = Math.max(0, k - SMOOTH_HALF_WINDOW); j <= Math.min(n - 1, k + SMOOTH_HALF_WINDOW); j++) {
      sum += raw[j];
      c++;
    }
    alt[k] = sum / c;
  }

  const gain = new Float64Array(n);
  const loss = new Float64Array(n);
  let anchor = alt[0] ?? 0;
  let up = 0;
  let down = 0;
  for (let k = 0; k < n; k++) {
    const d = alt[k] - anchor;
    if (d >= GAIN_THRESHOLD_M) {
      up += d;
      anchor = alt[k];
    } else if (d <= -GAIN_THRESHOLD_M) {
      down -= d;
      anchor = alt[k];
    }
    gain[k] = up;
    loss[k] = down;
  }
  return { has, alt, gain, loss };
}

/**
 * Each split's speed on a 0 (slowest) to 1 (fastest) scale against the other moving splits,
 * or null for rest. Splits within 2% of each other all sit in the middle.
 */
export function relativeSpeeds(splits: Split[]): (number | null)[] {
  const moving = splits.filter((s) => !s.rest && s.speed > 0).map((s) => s.speed);
  const lo = Math.min(...moving);
  const hi = Math.max(...moving);
  return splits.map((s) => {
    if (s.rest || s.speed <= 0) return null;
    if (!(hi > lo * 1.02)) return 0.5;
    return (s.speed - lo) / (hi - lo);
  });
}
