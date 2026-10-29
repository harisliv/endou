import { describe, expect, test } from 'vite-plus/test';
import type { Lap } from '../src/model';
import { computeSplits, elevationProfile, relativeSpeeds, splitUnit } from '../src/splits';
import { run } from './fixtures';

describe('distance splits', () => {
  test('a 5.3 km run splits every kilometre with a short last one', () => {
    const splits = computeSplits(run(5300, 2.5), 'distance');
    expect(splits.map((s) => s.label)).toEqual(['KM 1', 'KM 2', 'KM 3', 'KM 4', 'KM 5', 'KM 5.3']);
    expect(splits[0]).toMatchObject({ start: 0, end: 400, distance: 1000, speed: 2.5, avgHr: 140 });
    expect(splits.at(-1)!.distance).toBeCloseTo(300);
  });

  test('a tail under 50 m joins the split before it', () => {
    const splits = computeSplits(run(3030, 2.5), 'distance');
    expect(splits.map((s) => s.label)).toEqual(['KM 1', 'KM 2', 'KM 3']);
    expect(splits.at(-1)!.distance).toBeCloseTo(1030);
  });

  test('rides and anything past a half marathon split every 5 km', () => {
    const r = run(1000, 2.5);
    expect(splitUnit(r.legs[0])).toBe(1000);
    expect(splitUnit({ ...r.legs[0], kind: 'bike' })).toBe(5000);
    expect(splitUnit({ ...r.legs[0], distance: 42195 })).toBe(5000);
  });
});

describe('lap splits', () => {
  const lap = (start: number, end: number, distance: number, role: Lap['role']): Lap => ({
    start,
    end,
    distance,
    avgSpeed: distance / (end - start),
    avgHr: 150,
    avgWatts: null,
    avgCadence: null,
    role,
    group: null,
  });

  test('use the watch laps, numbering only the moving ones', () => {
    const a = run(2000, 2.5);
    a.laps = [lap(0, 400, 1000, 'main'), lap(400, 460, 0, 'rest'), lap(460, 800, 850, 'main')];
    const splits = computeSplits(a, 'laps');
    expect(splits.map((s) => s.label)).toEqual(['LAP 1', 'REST', 'LAP 2']);
    expect(splits[1].rest).toBe(true);
    expect(splits[2].avgHr).toBe(150);
  });

  test('fall back to distance with fewer than two laps', () => {
    const a = run(2000, 2.5);
    a.laps = [lap(0, 800, 2000, 'main')];
    expect(computeSplits(a, 'laps')[0].label).toBe('KM 1');
  });
});

describe('elevation', () => {
  test('counts climbs and drops past the 2 m threshold', () => {
    // Up 30 m over the first 300 s, then down 30 m.
    const a = run(1500, 2.5, (i) => (i <= 300 ? i / 10 : 60 - i / 10));
    const elev = elevationProfile(a.points);
    expect(elev.has).toBe(true);
    expect(elev.gain.at(-1)).toBeGreaterThan(26);
    expect(elev.gain.at(-1)).toBeLessThanOrEqual(30);
    expect(elev.loss.at(-1)).toBeGreaterThan(26);
  });

  test('ignores jitter on the flat', () => {
    const a = run(1000, 2.5, (i) => 100 + (i % 2) * 1.5);
    const elev = elevationProfile(a.points);
    expect(elev.gain.at(-1)).toBe(0);
    expect(elev.loss.at(-1)).toBe(0);
  });

  test('splits carry null elevation without altitude', () => {
    expect(computeSplits(run(1000, 2.5), 'distance')[0].gain).toBeNull();
  });
});

test('relativeSpeeds scales moving splits 0..1 and leaves rest out', () => {
  const base = computeSplits(run(3000, 2.5), 'distance');
  const splits = [
    { ...base[0], speed: 3 },
    { ...base[1], speed: 4, rest: true },
    { ...base[2], speed: 5 },
  ];
  expect(relativeSpeeds(splits)).toEqual([0, null, 1]);
  expect(relativeSpeeds([splits[0], { ...splits[2], speed: 3.03 }])).toEqual([0.5, 0.5]);
});
