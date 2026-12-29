import { describe, expect, test } from 'vite-plus/test';
import type { Activity, Lap, LapRole } from '../src/model';
import { buildActivity } from '../src/strava/group';
import {
  favoritesFor,
  lookFamily,
  sessionKind,
  suggestName,
  type Favorite,
  type SessionKind,
  type StoryLook,
} from '../src/story/favorites';
import { steady, summary } from './fixtures';

const ATHENS: [number, number] = [37.97, 23.73];
const one = (sportType: string, gps: boolean, trainer = false) =>
  buildActivity([
    {
      summary: summary({ sportType, trainer, start: '2026-10-14T07:00:00Z', elapsed: 60 }),
      streams: steady(60, 2, gps ? ATHENS : undefined),
    },
  ]);

const lap = (role: LapRole): Lap => ({
  start: 0,
  end: 10,
  distance: 20,
  avgSpeed: 2,
  avgHr: null,
  avgWatts: null,
  avgCadence: null,
  role,
  group: null,
});
const intervals = (a: Activity): Activity => ({ ...a, laps: [lap('warmup'), lap('main'), lap('rest'), lap('main')] });

const look = (over: Partial<StoryLook> = {}): StoryLook => ({
  view: 'route',
  theme: 'any',
  length: 30,
  splitBy: 'distance',
  areaLevel: 'city',
  trimMeters: 200,
  showHr: true,
  poolLength: 25,
  ...over,
});
const fav = (name: string, kind: SessionKind, over: Partial<StoryLook> = {}): Favorite => ({
  id: name,
  name,
  kind,
  look: look(over),
});

describe('sessionKind', () => {
  test('an outdoor run, a treadmill run, a pool swim', () => {
    expect(sessionKind(one('Run', true))).toEqual({ sport: 'run', indoor: false, intervals: false });
    expect(sessionKind(one('Run', false, true))).toEqual({ sport: 'run', indoor: true, intervals: false });
    expect(sessionKind(one('Swim', false))).toEqual({ sport: 'swim', indoor: true, intervals: false });
  });
  test('reps with recoveries are intervals', () => {
    expect(sessionKind(intervals(one('Run', true))).intervals).toBe(true);
  });
});

describe('favoritesFor', () => {
  const outdoorRun = { sport: 'run', indoor: false, intervals: false } as const;
  const outdoorReps = { sport: 'run', indoor: false, intervals: true } as const;
  const favorites = [
    fav('Long run outdoor', outdoorRun),
    fav('Track intervals', outdoorReps, { view: 'track' }),
    fav('Intervals outdoor', outdoorReps),
    fav('Treadmill', { sport: 'run', indoor: true, intervals: false }, { view: 'treadmill' }),
  ];

  test('matches on sport, indoor or outdoor, and intervals', () => {
    expect(favoritesFor(favorites, one('Run', true)).map((f) => f.name)).toEqual(['Long run outdoor']);
    expect(favoritesFor(favorites, intervals(one('Run', true))).map((f) => f.name)).toEqual([
      'Track intervals',
      'Intervals outdoor',
    ]);
    expect(favoritesFor(favorites, one('Run', false, true)).map((f) => f.name)).toEqual(['Treadmill']);
    expect(favoritesFor(favorites, one('Ride', true))).toEqual([]);
  });
  test('a favorite whose view the activity cannot show does not fit', () => {
    const noGps = [fav('Route', { sport: 'run', indoor: true, intervals: false })];
    expect(favoritesFor(noGps, one('Run', false))).toEqual([]);
  });
});

describe('lookFamily', () => {
  test('a lap view keeps its venue family; a route takes the sport', () => {
    expect(lookFamily('track', 'run')).toBe('track');
    expect(lookFamily('route', 'bike')).toBe('bike');
    expect(lookFamily('route', null)).toBeNull();
  });
});

describe('suggestName', () => {
  test('names the place and the session', () => {
    expect(suggestName({ sport: 'run', indoor: false, intervals: true }, 'track')).toBe('Track intervals');
    expect(suggestName({ sport: 'run', indoor: false, intervals: false }, 'route')).toBe('Outdoor run');
    expect(suggestName({ sport: 'run', indoor: false, intervals: true }, 'route')).toBe('Outdoor intervals');
    expect(suggestName({ sport: 'swim', indoor: true, intervals: false }, 'pool')).toBe('Pool swim');
    expect(suggestName({ sport: 'bike', indoor: true, intervals: false }, 'indoor')).toBe('Indoor ride');
  });
});
