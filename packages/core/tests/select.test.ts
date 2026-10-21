import { describe, expect, test } from 'vite-plus/test';
import { buildActivity } from '../src/strava/group';
import { familyFor, lapScenesFor, openingStory, routeLegs } from '../src/story/select';
import { steady, summary } from './fixtures';

const ATHENS: [number, number] = [37.97, 23.73];
const one = (sportType: string, gps: boolean, trainer = false) =>
  buildActivity([
    {
      summary: summary({ sportType, trainer, start: '2026-10-14T07:00:00Z', elapsed: 60 }),
      streams: steady(60, 2, gps ? ATHENS : undefined),
    },
  ]);

describe('openingStory', () => {
  test('an outdoor run opens on its route', () => {
    expect(openingStory(one('Run', true))).toEqual({ view: 'route', routeLeg: 0 });
  });
  test('a treadmill run opens on the treadmill, a pool swim in the pool, a trainer ride indoors', () => {
    expect(openingStory(one('Run', true, true)).view).toBe('treadmill');
    expect(openingStory(one('Swim', false)).view).toBe('pool');
    expect(openingStory(one('Ride', false, true)).view).toBe('indoor');
  });
  test('without GPS or hints the first lap view is the only story', () => {
    expect(openingStory(one('Run', false))).toEqual({ view: 'treadmill', routeLeg: null });
  });
  test('a race opens on its first leg out of the water', () => {
    const race = buildActivity([
      {
        summary: summary({ sportType: 'Swim', start: '2026-10-14T07:00:00Z', elapsed: 60 }),
        streams: steady(60, 1, ATHENS),
      },
      {
        summary: summary({ sportType: 'Ride', start: '2026-10-14T07:02:00Z', elapsed: 60 }),
        streams: steady(60, 9, ATHENS),
      },
    ]);
    expect(routeLegs(race)).toEqual([0, 2]);
    expect(lapScenesFor(race)).toEqual([]);
    expect(openingStory(race)).toEqual({ view: 'route', routeLeg: 2 });
  });
});

test('familyFor', () => {
  expect(familyFor('pool', 'swim')).toBe('pool');
  expect(familyFor(null, 'bike')).toBe('bike');
  expect(familyFor(null, 'other')).toBe('run');
  expect(familyFor(null, null)).toBeNull();
});
