// Frame timing for the lap story. Every lap gets screen time, weighted by the
// square root of its duration so a long warm-up does not swallow the reps.

import type { Activity, Lap } from '../model';
import { stepProgress, type Pacing } from './timeline';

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
      role: 'main',
      group: 0,
    },
  ];
}

export type LapTimeline = {
  laps: Lap[];
  pacing: Pacing;
  /** First frame of each lap, plus the pacing's drawEnd at the end. */
  frames: number[];
  /** Metres covered before each lap starts. */
  startDist: number[];
  /** Number shown for each lap; rest laps get none. */
  numbers: (number | null)[];
  workCount: number;
};

export function buildLapTimeline(activity: Activity, pacing: Pacing): LapTimeline {
  const { introEnd, drawEnd } = pacing;
  const laps = storyLaps(activity);
  const weights = laps.map((l) => Math.sqrt(l.end - l.start) * (l.role === 'rest' ? REST_WEIGHT : 1));
  const sum = weights.reduce((a, w) => a + w, 0) || 1;
  const frames = [introEnd];
  for (const w of weights) frames.push(frames[frames.length - 1] + (w / sum) * (drawEnd - introEnd));
  frames[frames.length - 1] = drawEnd;

  const startDist: number[] = [];
  let d = 0;
  for (const l of laps) {
    startDist.push(d);
    d += l.distance;
  }
  let n = 0;
  const numbers = laps.map((l) => (l.role === 'rest' ? null : ++n));
  return { laps, pacing, frames, startDist, numbers, workCount: n };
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
  const { introEnd, drawEnd, outroEnd, beat } = tl.pacing;
  const last = laps.length - 1;
  const at = (lap: number, u: number): LapFrame => {
    const l = laps[lap];
    return { phase: 'draw', t: l.start + u * (l.end - l.start), lap, u, dist: startDist[lap] + u * l.distance };
  };
  if (frame < introEnd) return { ...at(0, 0), phase: 'intro' };
  if (frame >= drawEnd) return { ...at(last, 1), phase: frame < outroEnd ? 'outro' : 'totals' };
  let lap = 0;
  while (lap < last && frame >= frames[lap + 1]) lap++;
  const span = frames[lap + 1] - frames[lap];
  // A steps story lands each lap whole in a few frames instead of playing it out.
  if (beat === 'steps') return at(lap, stepProgress(frame - frames[lap], span));
  return at(lap, Math.min(1, Math.max(0, (frame - frames[lap]) / span)));
}

/** The frame the session has reached on the lap timeline: the frame itself, or in a steps story where the landing lap is. */
export function sessionFrame(frame: number, tl: LapTimeline): number {
  const st = lapFrameState(frame, tl);
  if (st.phase !== 'draw') return frame;
  return tl.frames[st.lap] + st.u * (tl.frames[st.lap + 1] - tl.frames[st.lap]);
}
