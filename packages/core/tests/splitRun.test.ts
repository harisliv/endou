import { describe, expect, test } from 'vite-plus/test';
import { computeSplits, type Split } from '../src/splits';
import { easedWindow, runSchedule, validRunStory } from '../src/story/splitRun';
import { run } from './fixtures';

/** Splits of a run whose kilometres take the given seconds each (the last can be short). */
function splitsOf(seconds: number[], meters = seconds.map(() => 1000)): Split[] {
  let t = 0;
  let d = 0;
  return seconds.map((s, k) => {
    const split: Split = {
      label: `KM ${k + 1}`,
      start: t,
      end: t + s,
      distance: meters[k],
      distStart: d,
      distEnd: d + meters[k],
      speed: meters[k] / s,
      avgHr: null,
      gain: null,
      loss: null,
      firstPoint: 0,
      lastPoint: 0,
      rest: false,
    };
    t += s;
    d += meters[k];
    return split;
  });
}

describe('the runner eases in and out', () => {
  test('0 before, 1 after, never falls, and is half way at the middle', () => {
    let prev = -1;
    for (let f = 90; f <= 720; f += 0.5) {
      const u = easedWindow(f, 100, 700);
      expect(u).toBeGreaterThanOrEqual(prev);
      prev = u;
    }
    expect(easedWindow(50, 100, 700)).toBe(0);
    expect(easedWindow(800, 100, 700)).toBe(1);
    expect(easedWindow(400, 100, 700)).toBeCloseTo(0.5);
  });

  test('it starts slowly: the first frame moves less than a steady one', () => {
    const steady = 1 / (700 - 100);
    expect(easedWindow(101, 100, 700)).toBeLessThan(steady);
  });
});

describe('the run schedule', () => {
  test('each km is reached when its share of the time says, and the runner ends on the finish', () => {
    const s = runSchedule(splitsOf([300, 240, 360, 300]), 100, 700);
    expect(s.time).toBe(1200);
    expect(s.distance).toBe(4000);
    expect(s.reach[0]).toBe(100);
    expect(s.reach.at(-1)).toBe(700);
    for (let k = 1; k < s.reach.length; k++) expect(s.reach[k]).toBeGreaterThan(s.reach[k - 1]);
    // The 240 s km goes by quicker than the 360 s one.
    expect(s.reach[2] - s.reach[1]).toBeLessThan(s.reach[3] - s.reach[2]);
    // At each boundary the runner is exactly at that km.
    for (let k = 0; k < s.reach.length; k++) expect(s.at(s.reach[k]).dist).toBeCloseTo(k * 1000, 3);
    const end = s.at(700);
    expect(end).toMatchObject({ time: 1200, dist: 4000, split: 3, ran: 1 });
  });

  test('it never runs backwards, and it stands still before and after', () => {
    const s = runSchedule(splitsOf([280, 420, 260, 300, 90], [1000, 1000, 1000, 1000, 300]), 0, 500);
    let prev = 0;
    for (let f = -20; f <= 520; f += 0.25) {
      const p = s.at(f);
      expect(p.dist).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(p.ran).toBeGreaterThanOrEqual(0);
      expect(p.ran).toBeLessThanOrEqual(1);
      prev = p.dist;
    }
    expect(s.at(-20).dist).toBe(0);
    expect(s.at(520).dist).toBe(4300);
  });

  test('a standing rest holds the runner in place', () => {
    const splits = splitsOf([300, 120, 300], [1000, 0, 1000]);
    const s = runSchedule(splits, 0, 600);
    const a = s.at(s.reach[1] + 1).dist;
    const b = s.at(s.reach[2] - 1).dist;
    expect(b - a).toBeLessThan(1e-6);
  });

  test("on a real run's splits it ends on the run's own distance and time", () => {
    const splits = computeSplits(run(5300, 2.5), 'distance');
    const s = runSchedule(splits, 120, 720);
    expect(s.distance).toBeCloseTo(5300);
    expect(s.time).toBeCloseTo(2120);
    expect(s.at(720).split).toBe(splits.length - 1);
  });
});

test('an unknown run story falls back to the pieces', () => {
  expect(validRunStory('splitBySplit')).toBe('splitBySplit');
  expect(validRunStory('pieces')).toBe('pieces');
  expect(validRunStory('flyover')).toBe('pieces');
  expect(validRunStory(null)).toBe('pieces');
});
