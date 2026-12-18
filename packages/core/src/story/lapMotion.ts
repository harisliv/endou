// Per-frame motion of the lap views' line figures (the runner, the treadmill belt, the swimmer, the rider's speed
// lines), so the figures move the same frame by frame in the preview and the export. Every table is summed in 32-bit
// floats, once per story; a frame only looks its values up. Plain TypeScript: no DOM, no React.

import { lapFrameState, type LapTimeline } from './lapTimeline';
import { rideMotion, type Series } from './ride';
import { FPS, MAX_FRAMES } from './timeline';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** A frame clamped to the motion tables. */
export const motionFrame = (f: number) => Math.min(MAX_FRAMES - 1, Math.max(0, f));

/** How far the speed lines move each frame, and how strong they are, at a given effort (0 to 1). */
export const linesStep = (strength: number) => 0.02 + 0.05 * strength;

/** The speed lines' strength at a pace: none while walking or swimming easy. */
export const speedOf = (pace: number) => clamp01((pace - 0.3) / 0.7);

/** Where a speed line is along its drift (0 just behind the figure, 1 gone), for row `k` of `rows`. */
export const lineDrift = (travel: number, k: number, rows: number) => (((travel + k / rows) % 1) + 1) % 1;

/**
 * Per-frame motion for a run or a pool swim. `pace` goes from 0, walking (or swimming easy), to 1, flat out:
 * quicker on faster laps, back to 0 on rests, the intro and the totals, and eased between laps so the
 * figure never jumps into a new pose. Everything else adds up from it, so a change of pace never jumps
 * either: the legs' stride turns, the treadmill belt, the swim stroke, the water's drift and the speed lines,
 * which fade out as the pace drops to an easy one.
 */
export function lapMotion(tl: LapTimeline) {
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));
  const n = MAX_FRAMES + 1;
  const [pace, turns, belt, stroke, water, travel] = Array.from({ length: 6 }, () => new Float32Array(n));
  for (let f = 0; f < MAX_FRAMES; f++) {
    const st = lapFrameState(f, tl);
    const lap = tl.laps[st.lap];
    const rest = lap.role === 'rest' || st.phase === 'intro' || st.phase === 'totals';
    const p = pace[f];
    pace[f + 1] = p + ((rest ? 0 : 0.45 + 0.55 * (lap.avgSpeed / top)) - p) * 0.12;
    turns[f + 1] = turns[f] + (0.85 + p) / FPS;
    belt[f + 1] = belt[f] + (70 + 210 * p) / FPS;
    stroke[f + 1] = stroke[f] + (0.45 + 0.75 * p) / FPS;
    water[f + 1] = water[f] + 0.08 + 0.3 * p;
    travel[f + 1] = travel[f] + linesStep(speedOf(p));
  }
  return { pace, turns, belt, stroke, water, travel };
}

export type LapMotion = ReturnType<typeof lapMotion>;

/** The ride's speed lines: as strong as the effort, a little even when easy, none on rests. */
export const rideLines = (effort: number, resting: boolean) => (resting ? 0 : (0.3 + effort) / 1.3);

/** The minimal rider's motion: the pedalling effort and crank turns, and its speed lines' drift. */
export function minimalRideMotion(tl: LapTimeline, series: Series) {
  const m = rideMotion(tl, series);
  const travel = new Float32Array(MAX_FRAMES + 1);
  for (let f = 0; f < MAX_FRAMES; f++) travel[f + 1] = travel[f] + linesStep(rideLines(m.effort[f], false));
  return { ...m, travel };
}
