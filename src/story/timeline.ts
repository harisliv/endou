import { lowerBound, type Activity } from '../model';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const DURATION_FRAMES = 30 * FPS;
/** Map fades in before the route starts drawing. */
export const INTRO_END = Math.round(1.0 * FPS);
/** Route drawing ends here. */
export const DRAW_END = Math.round(24.0 * FPS);
/** Short hold on the finished route, then the totals card. */
export const OUTRO_END = Math.round(25.0 * FPS);
/** The closing card, fully in: what the image format shows. */
export const END_FRAME = DURATION_FRAMES - 1;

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
