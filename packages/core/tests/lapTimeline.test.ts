import { describe, expect, test } from 'vite-plus/test';
import type { Lap } from '../src/model';
import { buildLapTimeline, lapFrameState, sessionFrame, storyLaps } from '../src/story/lapTimeline';
import { pacing } from '../src/story/timeline';
import { run } from './fixtures';

const lap = (start: number, end: number, role: Lap['role']): Lap => ({
  start,
  end,
  distance: role === 'rest' ? 0 : (end - start) * 4,
  avgSpeed: role === 'rest' ? 0 : 4,
  avgHr: null,
  avgWatts: null,
  avgCadence: null,
  role,
  group: null,
});

const session = () => {
  const a = run(4000, 4);
  a.laps = [lap(0, 400, 'warmup'), lap(400, 500, 'main'), lap(500, 560, 'rest'), lap(560, 660, 'main')];
  return a;
};

test('an activity without laps is one lap', () => {
  const a = run(1000, 2.5);
  expect(storyLaps(a)).toEqual([
    expect.objectContaining({ start: 0, end: 400, distance: 1000, avgSpeed: 2.5, role: 'main' }),
  ]);
});

describe('buildLapTimeline', () => {
  const tl = buildLapTimeline(session(), pacing(30));

  test('spreads the journey over the laps, by the square root of duration', () => {
    expect(tl.frames[0]).toBe(30);
    expect(tl.frames.at(-1)).toBe(720);
    expect(tl.frames.every((f, i) => i === 0 || f > tl.frames[i - 1])).toBe(true);
    const span = (i: number) => tl.frames[i + 1] - tl.frames[i];
    // 400 s gets twice the time of 100 s, not four times.
    expect(span(0) / span(1)).toBeCloseTo(2);
    // Rest counts half.
    expect(span(2) / span(3)).toBeCloseTo(0.5 * Math.sqrt(60 / 100));
  });

  test('numbers the moving laps only', () => {
    expect(tl.numbers).toEqual([1, 2, null, 3]);
    expect(tl.workCount).toBe(3);
    expect(tl.startDist).toEqual([0, 1600, 2000, 2000]);
  });
});

describe('lapFrameState', () => {
  test('30 s plays each lap through', () => {
    const tl = buildLapTimeline(session(), pacing(30));
    expect(lapFrameState(0, tl).phase).toBe('intro');
    const mid = (tl.frames[1] + tl.frames[2]) / 2;
    expect(lapFrameState(mid, tl)).toMatchObject({ phase: 'draw', lap: 1, u: expect.closeTo(0.5), t: 450 });
    expect(lapFrameState(730, tl)).toMatchObject({ phase: 'outro', lap: 3, u: 1 });
    expect(lapFrameState(800, tl).phase).toBe('totals');
  });

  test('20 s lands each lap whole', () => {
    const tl = buildLapTimeline(session(), pacing(20));
    expect(lapFrameState(tl.frames[1] + 12, tl)).toMatchObject({ lap: 1, u: 1 });
    expect(sessionFrame(tl.frames[1] + 12, tl)).toBeCloseTo(tl.frames[2]);
  });

  test('shorter stories start finished', () => {
    for (const length of [15, 10, 5] as const) {
      const tl = buildLapTimeline(session(), pacing(length));
      expect(lapFrameState(0, tl)).toMatchObject({ lap: 3, u: 1 });
    }
  });
});
