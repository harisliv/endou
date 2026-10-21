import { describe, expect, test } from 'vite-plus/test';
import { garminCredit, legActivity, lowerBound } from '../src/model';
import { buildActivity } from '../src/strava/group';
import { steady, summary } from './fixtures';

describe('garminCredit', () => {
  test('names the Garmin device', () => {
    expect(garminCredit({ from: 'strava', devices: ['Garmin Forerunner 965'] })).toBe('Garmin Forerunner 965');
  });
  test('adds the brand when the device name lacks it, and lists each device once', () => {
    expect(garminCredit({ from: 'strava', devices: ['Edge 840 (Garmin)', 'Edge 840 (Garmin)'] })).toBe(
      'Garmin Edge 840 (Garmin)',
    );
  });
  test('is null without a Garmin device', () => {
    expect(garminCredit({ from: 'strava', devices: ['Apple Watch Ultra', 'Wahoo ELEMNT'] })).toBeNull();
    expect(garminCredit({ from: 'strava', devices: [] })).toBeNull();
  });
});

test('lowerBound finds the first point at or after a time', () => {
  const pts = [0, 1, 1, 4, 9].map((t) => ({
    t,
    lat: null,
    lon: null,
    dist: 0,
    speed: 0,
    hr: null,
    watts: null,
    alt: null,
  }));
  expect(lowerBound(pts, -1)).toBe(0);
  expect(lowerBound(pts, 1)).toBe(1);
  expect(lowerBound(pts, 2)).toBe(3);
  expect(lowerBound(pts, 10)).toBe(5);
});

test('legActivity rebases one leg of a race to start at zero', () => {
  const race = buildActivity([
    {
      summary: summary({ sportType: 'Swim', start: '2026-10-14T07:00:00Z', elapsed: 100, distance: 100 }),
      streams: steady(100, 1),
    },
    {
      summary: summary({ sportType: 'Run', start: '2026-10-14T07:03:00Z', elapsed: 200, distance: 600 }),
      streams: steady(200, 3),
    },
  ]);
  const runLeg = race.legs.findIndex((l) => l.kind === 'run');
  const leg = legActivity(race, runLeg);
  expect(leg.startTime).toBe('2026-10-14T07:03:00.000Z');
  expect(leg.duration).toBe(200);
  expect(leg.points[0]).toMatchObject({ t: 0, dist: 0 });
  expect(leg.points.at(-1)).toMatchObject({ t: 200, dist: 600 });
  expect(leg.legs).toEqual([expect.objectContaining({ kind: 'run', start: 0, end: 200, firstPoint: 0 })]);
  expect(leg.isMultisport).toBe(false);
});
