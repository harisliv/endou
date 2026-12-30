import { describe, expect, test } from 'vite-plus/test';
import { buildActivity, chainProblem, legKindOf, sportLabel } from '../src/strava/group';
import { steady, summary } from './fixtures';

const ATHENS: [number, number] = [37.97, 23.73];

describe('sport types', () => {
  test('map to leg kinds', () => {
    expect(legKindOf('Swim')).toBe('swim');
    expect(legKindOf('VirtualRide')).toBe('bike');
    expect(legKindOf('GravelRide')).toBe('bike');
    expect(legKindOf('TrailRun')).toBe('run');
    expect(legKindOf('Hike')).toBe('run');
    expect(legKindOf('Rowing')).toBe('other');
  });
  test('label as the story shows them', () => {
    expect(sportLabel('Ride')).toBe('BIKE');
    expect(sportLabel('TrailRun')).toBe('RUN');
    expect(sportLabel('StandUpPaddling')).toBe('STAND UP PADDLING');
  });
});

describe('chainProblem', () => {
  const a = summary({ start: '2026-10-14T07:00:00Z', elapsed: 600, endLatLng: ATHENS });
  test('accepts back-to-back activities in any order', () => {
    const b = summary({ start: '2026-10-14T07:12:00Z', elapsed: 600, startLatLng: ATHENS });
    expect(chainProblem([b, a])).toBeNull();
  });
  test('refuses a gap over 30 minutes', () => {
    const b = summary({ start: '2026-10-14T07:41:00Z', elapsed: 600 });
    expect(chainProblem([a, b])).toBe('More than 30 min apart');
  });
  test('refuses overlaps past a minute', () => {
    const b = summary({ start: '2026-10-14T07:08:00Z', elapsed: 600 });
    expect(chainProblem([a, b])).toBe('Overlaps in time');
  });
  test('refuses a start more than 2 km from the last finish', () => {
    const b = summary({ start: '2026-10-14T07:12:00Z', elapsed: 600, startLatLng: [ATHENS[0] + 0.03, ATHENS[1]] });
    expect(chainProblem([a, b])).toBe('Starts 3.3 km away');
  });
});

describe('buildActivity', () => {
  const swim = summary({
    id: 1,
    sportType: 'Swim',
    start: '2026-10-14T07:00:00Z',
    elapsed: 1200,
    distance: 1500,
    avgHr: 140,
    device: 'Garmin Forerunner 965',
  });
  const ride = summary({
    id: 2,
    sportType: 'Ride',
    start: '2026-10-14T07:23:00Z',
    elapsed: 3600,
    distance: 36000,
    avgHr: 150,
    device: 'Garmin Edge 840',
  });
  const runS = summary({
    id: 3,
    sportType: 'Run',
    start: '2026-10-14T08:25:00Z',
    elapsed: 1800,
    distance: 6000,
    avgHr: 160,
    device: 'Garmin Forerunner 965',
  });
  const race = buildActivity([
    { summary: runS, streams: steady(1800, 6000 / 1800, ATHENS, 160) },
    { summary: swim, streams: steady(1200, 1.25, ATHENS, 140) },
    { summary: ride, streams: steady(3600, 10, ATHENS, 150) },
  ]);

  test('joins a triathlon in start order with synthesized T1 and T2', () => {
    expect(race.legs.map((l) => l.label)).toEqual(['SWIM', 'T1', 'BIKE', 'T2', 'RUN']);
    expect(race.legs[1]).toMatchObject({ kind: 'transition', start: 1200, end: 1380, distance: 0 });
    expect(race.legs[3]).toMatchObject({ kind: 'transition', start: 4980, end: 5100 });
    expect(race.isMultisport).toBe(true);
    expect(race.duration).toBe(6900);
  });

  test('moving time leaves out pauses inside each leg but keeps the transitions', () => {
    const paused = buildActivity([
      { summary: { ...runS, moving: 1700 }, streams: steady(1800, 6000 / 1800, ATHENS, 160) },
      { summary: swim, streams: steady(1200, 1.25, ATHENS, 140) },
      { summary: ride, streams: steady(3600, 10, ATHENS, 150) },
    ]);
    expect(race.moving).toBe(6900);
    expect(paused.duration).toBe(6900);
    expect(paused.moving).toBe(6800);
    expect(paused.legs[4].moving).toBe(1700);
  });

  test('distance is cumulative across legs', () => {
    expect(race.distance).toBe(43500);
    const bike = race.legs[2];
    expect(race.points[bike.firstPoint].dist).toBe(1500);
    expect(race.points.at(-1)!.dist).toBe(43500);
  });

  test('a transition connects the last point before it to the first after it', () => {
    const t1 = race.legs[1];
    expect(t1.firstPoint).toBe(race.legs[0].lastPoint - 1);
    expect(t1.lastPoint).toBe(race.legs[2].firstPoint + 1);
  });

  test('times never run backwards and heart rate is time-weighted', () => {
    expect(race.points.every((p, i) => i === 0 || p.t >= race.points[i - 1].t)).toBe(true);
    expect(race.avgHr).toBe(Math.round((140 * 1200 + 150 * 3600 + 160 * 1800) / 6600));
    expect(race.maxHr).toBe(160);
  });

  test('keeps every recording device for the credits', () => {
    expect(race.source.devices).toEqual(['Garmin Forerunner 965', 'Garmin Edge 840', 'Garmin Forerunner 965']);
  });

  test('a small overlap lets the next activity win', () => {
    const early = summary({ sportType: 'Run', start: '2026-10-14T07:19:30Z', elapsed: 600, distance: 2000 });
    const joined = buildActivity([
      { summary: swim, streams: steady(1200, 1.25) },
      { summary: early, streams: steady(600, 3.3) },
    ]);
    expect(joined.legs.map((l) => l.label)).toEqual(['SWIM', 'RUN']);
    expect(joined.legs[0].end).toBe(1170);
  });

  test('scene hints: a trainer run on the treadmill unless it has GPS, a virtual run always, GPS-less swim in the pool, virtual ride indoors', () => {
    const one = (sportType: string, gps: boolean, trainer = false) =>
      buildActivity([
        {
          summary: summary({ sportType, trainer, start: '2026-10-14T07:00:00Z', elapsed: 60 }),
          // 60 m from end to end: however small, a route is a route.
          streams: steady(60, 1, gps ? ATHENS : undefined),
        },
      ]).hints;
    const none = { pool: false, indoor: false, treadmill: false, track: false };
    expect(one('Run', false, true)).toEqual({ ...none, treadmill: true });
    expect(one('Run', true, true)).toEqual(none);
    expect(one('Run', true)).toEqual(none);
    expect(one('VirtualRun', true)).toEqual({ ...none, treadmill: true });
    expect(one('Run', false)).toEqual({ ...none, track: true });
    expect(one('Swim', false)).toMatchObject({ pool: true });
    expect(one('Swim', true)).toMatchObject({ pool: false });
    expect(one('VirtualRide', true)).toMatchObject({ indoor: true });
  });

  test('a multisport race has no scene hints', () => {
    expect(race.hints).toEqual({});
  });

  test('laps are rebased to the race start and classified', () => {
    const streams = steady(600, 3);
    streams.laps = [
      {
        start: '2026-10-14T08:25:00Z',
        elapsed: 300,
        distance: 900,
        avgSpeed: 3,
        avgHr: 150.4,
        avgWatts: null,
        avgCadence: 85.6,
      },
      {
        start: '2026-10-14T08:30:00Z',
        elapsed: 60,
        distance: 0,
        avgSpeed: 0,
        avgHr: null,
        avgWatts: null,
        avgCadence: null,
      },
    ];
    const a = buildActivity([
      { summary: swim, streams: steady(1200, 1.25) },
      { summary: runS, streams },
    ]);
    expect(a.laps).toEqual([
      expect.objectContaining({ start: 5100, end: 5400, avgHr: 150, avgCadence: 86, role: 'main' }),
      expect.objectContaining({ start: 5400, role: 'cooldown' }),
    ]);
  });

  test('refuses an activity without recorded data', () => {
    const empty = steady(0, 0);
    empty.time = [];
    expect(() => buildActivity([{ summary: swim, streams: empty }])).toThrow('has no recorded data');
  });
});
