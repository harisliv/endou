// Frame timing for the lap story. Every lap gets screen time, weighted by the
// square root of its duration so a long warm-up does not swallow the reps.

import type { Activity, Lap } from '../model';
import { DRAW_END, INTRO_END, OUTRO_END } from './timeline';

export type LapScene = 'track' | 'treadmill' | 'pool' | 'indoor';

/** Rest laps are short and static; they get less screen time. */
const REST_WEIGHT = 0.5;

/** The activity's laps, or one lap covering it all when the watch recorded none. */
export function storyLaps(activity: Activity): Lap[] {
  const laps = activity.laps.filter((l) => l.end > l.start);
  if (laps.length) return laps;
  return [
    {
      start: 0,
      end: activity.duration,
      distance: activity.distance,
      avgSpeed: activity.duration > 0 ? activity.distance / activity.duration : 0,
      avgHr: activity.avgHr,
      avgWatts: null,
      avgCadence: null,
      effort: 'work',
    },
  ];
}

export type LapTimeline = {
  laps: Lap[];
  /** First frame of each lap, plus DRAW_END at the end. */
  frames: number[];
  /** Metres covered before each lap starts. */
  startDist: number[];
  /** Number shown for each lap; rest laps get none. */
  numbers: (number | null)[];
  workCount: number;
};

export function buildLapTimeline(activity: Activity): LapTimeline {
  const laps = storyLaps(activity);
  const weights = laps.map((l) => Math.sqrt(l.end - l.start) * (l.effort === 'rest' ? REST_WEIGHT : 1));
  const sum = weights.reduce((a, w) => a + w, 0) || 1;
  const frames = [INTRO_END];
  for (const w of weights) frames.push(frames[frames.length - 1] + (w / sum) * (DRAW_END - INTRO_END));
  frames[frames.length - 1] = DRAW_END;

  const startDist: number[] = [];
  let d = 0;
  for (const l of laps) {
    startDist.push(d);
    d += l.distance;
  }
  let n = 0;
  const numbers = laps.map((l) => (l.effort === 'rest' ? null : ++n));
  return { laps, frames, startDist, numbers, workCount: n };
}

export type LapFrame = {
  phase: 'intro' | 'draw' | 'outro' | 'totals';
  /** Activity seconds shown on the clock. */
  t: number;
  lap: number;
  /** Progress through the lap, 0..1. */
  u: number;
  /** Metres since the activity start, moving evenly through each lap. */
  dist: number;
};

export function lapFrameState(frame: number, tl: LapTimeline): LapFrame {
  const { laps, frames, startDist } = tl;
  const last = laps.length - 1;
  const at = (lap: number, u: number): LapFrame => {
    const l = laps[lap];
    return { phase: 'draw', t: l.start + u * (l.end - l.start), lap, u, dist: startDist[lap] + u * l.distance };
  };
  if (frame < INTRO_END) return { ...at(0, 0), phase: 'intro' };
  if (frame >= DRAW_END) return { ...at(last, 1), phase: frame < OUTRO_END ? 'outro' : 'totals' };
  let lap = 0;
  while (lap < last && frame >= frames[lap + 1]) lap++;
  return at(lap, Math.min(1, Math.max(0, (frame - frames[lap]) / (frames[lap + 1] - frames[lap]))));
}
