import { lowerBound } from '../fit/parseFit';
import type { Activity, Leg } from '../model';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const DURATION_FRAMES = 30 * FPS;
/** Map fades in and the camera flies to the first leg. */
export const INTRO_END = Math.round(1.0 * FPS);
/** Route drawing ends here. */
export const DRAW_END = Math.round(24.0 * FPS);
/** Camera pulls back to show the whole route, then the totals card. */
export const OUTRO_END = Math.round(25.0 * FPS);

/** Relative share of the draw phase per leg kind. Swim gets extra time to read its pace. */
const KIND_WEIGHT: Record<Leg['kind'], number> = {
  swim: 1.3,
  bike: 1.2,
  run: 1.0,
  other: 1.0,
  transition: 0.3,
};

export type Segment = { leg: number; f0: number; f1: number; t0: number; t1: number };

export function buildSegments(activity: Activity): Segment[] {
  const legs = activity.legs;
  const drawFrames = DRAW_END - INTRO_END;
  const weights = legs.map((l) => KIND_WEIGHT[l.kind]);
  const sum = weights.reduce((a, w) => a + w, 0) || 1;

  let f = INTRO_END;
  return legs.map((l, i) => {
    const f0 = f;
    f += (weights[i] / sum) * drawFrames;
    return { leg: i, f0, f1: i === legs.length - 1 ? DRAW_END : f, t0: l.start, t1: l.end };
  });
}

export type FrameState = {
  phase: 'intro' | 'draw' | 'outro' | 'totals';
  /** Real activity seconds shown on the clock. */
  t: number;
  legIndex: number;
  /** Progress through the current leg, 0..1. */
  legProgress: number;
};

export function frameState(frame: number, segments: Segment[], activity: Activity): FrameState {
  if (frame < INTRO_END) return { phase: 'intro', t: 0, legIndex: 0, legProgress: 0 };
  if (frame >= DRAW_END) {
    return { phase: frame < OUTRO_END ? 'outro' : 'totals', t: activity.duration, legIndex: segments.length - 1, legProgress: 1 };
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
