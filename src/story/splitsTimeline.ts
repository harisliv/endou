import type { Split } from '../splits';
import { DRAW_END, INTRO_END } from './timeline';

/** Frames the newest split row takes to drop in. */
export const ROW_DROP_FRAMES = 10;
/** No split, however short, gets less than this share of an average split's time. */
const MIN_SHARE = 0.4;

export type SplitSegment = { f0: number; f1: number };

/** Draw-phase frames per split, by distance (or time for laps), with a floor so short ones stay readable. */
export function buildSplitSegments(splits: Split[]): SplitSegment[] {
  const byDistance = splits.every((s) => s.distance > 0);
  const raw = splits.map((s) => (byDistance ? s.distance : s.end - s.start));
  const mean = raw.reduce((a, w) => a + w, 0) / (raw.length || 1);
  const weights = raw.map((w) => Math.max(w, mean * MIN_SHARE));
  const sum = weights.reduce((a, w) => a + w, 0) || 1;
  const frames = DRAW_END - INTRO_END;
  let f = INTRO_END;
  return weights.map((w, i) => {
    const f0 = f;
    f += (w / sum) * frames;
    return { f0, f1: i === weights.length - 1 ? DRAW_END : f };
  });
}

export type SplitFrame = {
  phase: 'intro' | 'draw' | 'outro' | 'totals';
  /** Activity seconds at the dot. */
  t: number;
  index: number;
  /** Progress through the current split, 0..1. */
  progress: number;
  /** Frames since the current split started. */
  sinceStart: number;
};

export function splitFrame(frame: number, segments: SplitSegment[], splits: Split[], outroEnd: number): SplitFrame {
  const last = splits.length - 1;
  if (frame < INTRO_END) return { phase: 'intro', t: splits[0].start, index: 0, progress: 0, sinceStart: 0 };
  if (frame >= DRAW_END) {
    return { phase: frame < outroEnd ? 'outro' : 'totals', t: splits[last].end, index: last, progress: 1, sinceStart: frame - segments[last].f0 };
  }
  const index = Math.max(0, segments.findIndex((s) => frame < s.f1));
  const seg = segments[index];
  const progress = Math.min(1, Math.max(0, (frame - seg.f0) / (seg.f1 - seg.f0)));
  const s = splits[index];
  return { phase: 'draw', t: s.start + progress * (s.end - s.start), index, progress, sinceStart: frame - seg.f0 };
}
