import { lowerBound } from '../fit/parseFit';
import type { Activity, Leg } from '../model';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const DURATION_FRAMES = 15 * FPS;
export const INTRO_END = Math.round(0.8 * FPS);
export const DRAW_END = Math.round(11.3 * FPS);

/** Share of the draw phase each transition gets, so short transitions stay visible. */
const TRANSITION_SHARE = 0.07;
/** Smallest share a real leg gets, so a short swim is not a blink. */
const MIN_LEG_SHARE = 0.14;

export type Segment = { leg: number; f0: number; f1: number; t0: number; t1: number };

export function buildSegments(activity: Activity): Segment[] {
  const legs = activity.legs;
  const drawFrames = DRAW_END - INTRO_END;
  const nTrans = legs.filter((l) => l.kind === 'transition').length;
  const transShare = legs.length > 1 ? Math.min(0.25, nTrans * TRANSITION_SHARE) / Math.max(1, nTrans) : 0;
  const real = legs.filter((l) => l.kind !== 'transition');
  const realTime = real.reduce((a, l) => a + (l.end - l.start), 0) || 1;
  const raw = legs.map((l) => (l.kind === 'transition' ? transShare : Math.max(MIN_LEG_SHARE, (l.end - l.start) / realTime)));
  const realRaw = raw.reduce((a, w, i) => a + (legs[i].kind === 'transition' ? 0 : w), 0) || 1;
  const realBudget = 1 - transShare * nTrans;
  const shares = raw.map((w, i) => (legs[i].kind === 'transition' ? w : (w / realRaw) * realBudget));

  let f = INTRO_END;
  return legs.map((l, i) => {
    const f0 = f;
    f += shares[i] * drawFrames;
    return { leg: i, f0, f1: i === legs.length - 1 ? DRAW_END : f, t0: l.start, t1: l.end };
  });
}

export type FrameState = {
  phase: 'intro' | 'draw' | 'totals';
  /** Real activity seconds shown on the clock. */
  t: number;
  legIndex: number;
  /** Progress through the current leg, 0..1. */
  legProgress: number;
};

export function frameState(frame: number, segments: Segment[], activity: Activity): FrameState {
  if (frame < INTRO_END) return { phase: 'intro', t: 0, legIndex: 0, legProgress: 0 };
  if (frame >= DRAW_END) {
    return { phase: 'totals', t: activity.duration, legIndex: segments.length - 1, legProgress: 1 };
  }
  const seg = segments.find((s) => frame < s.f1) ?? segments[segments.length - 1];
  const u = Math.min(1, Math.max(0, (frame - seg.f0) / (seg.f1 - seg.f0)));
  return { phase: 'draw', t: seg.t0 + u * (seg.t1 - seg.t0), legIndex: seg.leg, legProgress: u };
}

/** Fractional point index for a time, for smooth dot movement between samples. */
export function pointAt(activity: Activity, t: number) {
  const pts = activity.points;
  const i = Math.min(pts.length - 1, lowerBound(pts, t));
  if (i === 0) return { i: 0, frac: 0 };
  const a = pts[i - 1];
  const b = pts[i];
  const frac = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
  return { i: i - 1, frac };
}

export function activityTitle(activity: Activity): string {
  const kinds = new Set(activity.legs.map((l) => l.kind));
  if (kinds.has('swim') && kinds.has('bike') && kinds.has('run')) return 'TRIATHLON';
  if (kinds.has('swim') && kinds.has('run') && activity.legs.length > 1) return 'AQUATHLON';
  if (kinds.has('bike') && kinds.has('run') && activity.legs.length > 1) return 'DUATHLON';
  return activity.legs[0]?.label ?? 'ACTIVITY';
}

export function legAvgSpeed(leg: Leg) {
  const dt = leg.end - leg.start;
  return dt > 0 ? leg.distance / dt : 0;
}
