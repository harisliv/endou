// The indoor ride's numbers, shared by every way a lap story draws a ride (the power graph, the cartoon room,
// the minimal rider) on both engines: which metric the ride has, its series over the session, a lap's
// average, and the per-frame pedalling effort. Plain TypeScript: no DOM, no React.

import type { Activity, Lap } from '../model';
import { lapFrameState, type LapTimeline } from './lapTimeline';
import { FPS, MAX_FRAMES } from './timeline';

export type RideMetric = 'watts' | 'speed' | 'hr';

/** Power when a meter recorded it, else speed, else heart rate. */
export function rideMetric(activity: Activity): RideMetric | null {
  if (activity.points.some((p) => (p.watts ?? 0) > 0)) return 'watts';
  if (activity.points.some((p) => p.speed > 0.5)) return 'speed';
  if (activity.points.some((p) => p.hr !== null)) return 'hr';
  return null;
}

export const METRIC_UNIT: Record<RideMetric, string> = { watts: 'W', speed: 'km/h', hr: 'bpm' };

export function lapMetric(lap: Lap, metric: RideMetric | null): number | null {
  if (metric === 'watts') return lap.avgWatts;
  if (metric === 'speed') return lap.avgSpeed > 0 ? lap.avgSpeed * 3.6 : null;
  if (metric === 'hr') return lap.avgHr;
  return null;
}

/** A metric as the lap story prints it: speed with one decimal, the rest whole. */
export const formatMetric = (v: number, metric: RideMetric) =>
  metric === 'speed' ? v.toFixed(1) : String(Math.round(v));

function pointMetric(p: Activity['points'][number], metric: RideMetric): number | null {
  if (metric === 'watts') return p.watts;
  if (metric === 'speed') return p.speed * 3.6;
  return p.hr;
}

export type Series = { t: number; v: number }[];

/** The metric resampled evenly over [t0, t1], each sample averaged over its neighbourhood. */
export function rideSeries(activity: Activity, metric: RideMetric, t0: number, t1: number, n = 260): Series {
  const pts = activity.points;
  const half = Math.max(8, (t1 - t0) / n);
  const out: Series = [];
  let k = 0;
  for (let s = 0; s <= n; s++) {
    const t = t0 + ((t1 - t0) * s) / n;
    while (k < pts.length && pts[k].t < t - half) k++;
    let sum = 0;
    let cnt = 0;
    for (let j = k; j < pts.length && pts[j].t <= t + half; j++) {
      const v = pointMetric(pts[j], metric);
      if (v !== null) {
        sum += v;
        cnt++;
      }
    }
    if (cnt) out.push({ t, v: sum / cnt });
  }
  return out;
}

export function seriesAt(series: Series, t: number): number | null {
  if (!series.length) return null;
  let i = 0;
  while (i < series.length - 1 && series[i + 1].t <= t) i++;
  const a = series[i];
  const b = series[Math.min(i + 1, series.length - 1)];
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return a.v + (b.v - a.v) * f;
}

/** A round step for a chart's gridlines: about a quarter of `max`. */
export function niceStep(max: number) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

/** Per-frame effort (0..1) and cumulative crank turns, so the legs speed up and slow down smoothly. */
export function rideMotion(tl: LapTimeline, series: Series) {
  const sorted = series.map((s) => s.v).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.97)] ?? 1;
  const effort = new Float32Array(MAX_FRAMES);
  const turns = new Float32Array(MAX_FRAMES + 1);
  for (let f = 0; f < MAX_FRAMES; f++) {
    const st = lapFrameState(f, tl);
    const lap = tl.laps[st.lap];
    let e: number;
    if (lap.role === 'rest') e = 0.04;
    else if (sorted.length) e = Math.min(1, Math.max(0.1, ((seriesAt(series, st.t) ?? lo) - lo) / (hi - lo || 1)));
    else e = lap.role === 'main' ? 0.75 : 0.35;
    if (st.phase === 'intro') e = 0.3;
    effort[f] = e;
    turns[f + 1] = turns[f] + (0.5 + 1.7 * e) / FPS;
  }
  return { effort, turns };
}

type Pt = { x: number; y: number };

/** Knee or elbow of a two-segment limb from `a` to `b`, bending to the given side. */
export function joint(a: Pt, b: Pt, l1: number, l2: number, side: 1 | -1): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.min(Math.hypot(dx, dy), (l1 + l2) * 0.995);
  const base = Math.atan2(dy, dx);
  const bend = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  return { x: a.x + l1 * Math.cos(base - side * bend), y: a.y + l1 * Math.sin(base - side * bend) };
}
