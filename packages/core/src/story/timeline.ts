import { lowerBound, type Activity } from '../model';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
/** The longest story's frames; per-frame tables in the scenes are this long. */
export const MAX_FRAMES = 30 * FPS;

/** Story lengths the stage offers, longest first. */
export const STORY_LENGTHS = [30, 20, 15, 10, 5] as const;
export type StoryLength = (typeof STORY_LENGTHS)[number];

/**
 * What a story of each length plays. Shorter stories leave beats out rather than play faster:
 * every animation that does play keeps its own speed.
 * - full (30 s): the route draws and the laps run live, numbers count, then the totals card builds.
 * - steps (20 s): each split or lap lands whole, one after another, then the totals card.
 * - reveal (15 s): the finished route or scene fades in and holds, then the totals card.
 * - totals (10 s): straight to the totals card, building item by item.
 * - card (5 s): the closing card, everything fading in together, slowly.
 */
export type Beat = 'full' | 'steps' | 'reveal' | 'totals' | 'card';

export type Pacing = {
  beat: Beat;
  durationFrames: number;
  /**
   * The journey (route drawing, laps) runs from introEnd to drawEnd. Stories without one keep
   * a full-length journey that ended at frame 0, so everything is already finished when they start.
   */
  introEnd: number;
  drawEnd: number;
  /** The totals card arrives here. */
  outroEnd: number;
};

const s = (seconds: number) => Math.round(seconds * FPS);
/** A journey that has already happened when the story starts. */
const DONE = { introEnd: -s(23), drawEnd: 0 };

const PACING: Record<StoryLength, Pacing> = {
  30: { beat: 'full', durationFrames: s(30), introEnd: s(1), drawEnd: s(24), outroEnd: s(25) },
  20: { beat: 'steps', durationFrames: s(20), introEnd: s(1), drawEnd: s(13), outroEnd: s(14) },
  15: { beat: 'reveal', durationFrames: s(15), ...DONE, outroEnd: s(5) },
  10: { beat: 'totals', durationFrames: s(10), ...DONE, outroEnd: 0 },
  5: { beat: 'card', durationFrames: s(5), ...DONE, outroEnd: 0 },
};

export const pacing = (length: StoryLength): Pacing => PACING[length];

/** The closing card, fully in: the last frame, and what the image format shows. */
export const endFrame = (length: StoryLength) => PACING[length].durationFrames - 1;

/** Frames a split or lap takes to land in a `steps` story. */
const STEP_FRAMES = 12;

/** Progress (0..1, eased out) of a step that started `since` frames ago and has `span` frames before the next one. */
export function stepProgress(since: number, span: number): number {
  const x = Math.min(1, Math.max(0, since / Math.max(1, Math.min(STEP_FRAMES, span))));
  return 1 - (1 - x) ** 3;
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
