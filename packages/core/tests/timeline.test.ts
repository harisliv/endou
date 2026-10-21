import { describe, expect, test } from 'vite-plus/test';
import {
  FPS,
  MAX_FRAMES,
  STORY_LENGTHS,
  activityTitle,
  endFrame,
  pacing,
  pointAt,
  stepProgress,
} from '../src/story/timeline';
import { run } from './fixtures';

describe('pacing', () => {
  test.each(STORY_LENGTHS)('%i s lasts exactly that long and fits the frame tables', (length) => {
    const p = pacing(length);
    expect(p.durationFrames).toBe(length * FPS);
    expect(p.durationFrames).toBeLessThanOrEqual(MAX_FRAMES);
    expect(endFrame(length)).toBe(p.durationFrames - 1);
    expect(p.introEnd).toBeLessThan(p.drawEnd);
    expect(p.drawEnd).toBeLessThanOrEqual(p.outroEnd);
    expect(p.outroEnd).toBeLessThan(p.durationFrames);
  });

  test('beats drop rather than speed up', () => {
    expect(STORY_LENGTHS.map((l) => pacing(l).beat)).toEqual(['full', 'steps', 'reveal', 'totals', 'card']);
  });

  test('30 s and 20 s play a journey; shorter ones start with it finished', () => {
    expect(pacing(30)).toMatchObject({ introEnd: 30, drawEnd: 720, outroEnd: 750 });
    expect(pacing(20)).toMatchObject({ introEnd: 30, drawEnd: 390, outroEnd: 420 });
    for (const l of [15, 10, 5] as const) {
      expect(pacing(l).introEnd).toBeLessThan(0);
      expect(pacing(l).drawEnd).toBe(0);
    }
    expect(pacing(15).outroEnd).toBe(150);
    expect(pacing(10).outroEnd).toBe(0);
  });
});

test('stepProgress eases from 0 to 1 within a step', () => {
  expect(stepProgress(-5, 40)).toBe(0);
  expect(stepProgress(0, 40)).toBe(0);
  expect(stepProgress(6, 40)).toBeCloseTo(0.875);
  expect(stepProgress(12, 40)).toBe(1);
  // A span shorter than a step lands within the span.
  expect(stepProgress(4, 4)).toBe(1);
});

test('pointAt interpolates between samples', () => {
  const a = run(100, 2);
  expect(pointAt(a, 0)).toEqual({ i: 0, frac: 0 });
  expect(pointAt(a, 10.25)).toEqual({ i: 10, frac: 0.25 });
  expect(pointAt(a, 1e9).i).toBe(a.points.length - 2);
});

test('activityTitle names multisport races', () => {
  const a = run(100, 2);
  const leg = a.legs[0];
  expect(activityTitle(a)).toBe('RUN');
  const legs = (...kinds: ('swim' | 'bike' | 'run')[]) => ({ ...a, legs: kinds.map((kind) => ({ ...leg, kind })) });
  expect(activityTitle(legs('swim', 'bike', 'run'))).toBe('TRIATHLON');
  expect(activityTitle(legs('swim', 'run'))).toBe('AQUATHLON');
  expect(activityTitle(legs('bike', 'run'))).toBe('DUATHLON');
});
