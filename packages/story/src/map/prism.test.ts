import { expect, test, vi } from 'vite-plus/test';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '../strava/demo';
import { prismModel } from '@endou/core/story/prism';
import * as tiles from './tiles';
import { buildStoryMap } from './buildMap';

test('a combined race trims each land leg independently, keeps the swim and needs no tiles when names are hidden', async () => {
  const { activities } = await demoActivities();
  const race = buildActivity(
    await Promise.all(
      activities
        .filter((a) => a.name.startsWith('Triathlon '))
        .map(async (summary) => ({ summary, streams: await demoStreams(summary.id) })),
    ),
  );
  const { xs, ys, areaName, layers } = await buildStoryMap(race, {
    width: 1080,
    height: 1920,
    routeBox: [
      [70, 500],
      [1010, 1300],
    ],
    labelBox: [
      [0, 0],
      [1080, 1920],
    ],
    basemap: false,
    areaLevel: 'hidden',
    trimMeters: 200,
  });
  expect(areaName).toBeNull();
  expect(layers).toEqual([]);
  for (const leg of race.legs) {
    if (leg.kind === 'transition') continue;
    expect(xs[leg.firstPoint] === null).toBe(leg.kind !== 'swim');
    expect(ys[leg.lastPoint - 1] === null).toBe(leg.kind !== 'swim');
    expect(xs.slice(leg.firstPoint, leg.lastPoint).some((x) => x !== null)).toBe(true);
  }
});

test('Atlas registers real street coordinates against the trimmed route, with no lookup for a hidden course', async () => {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === 'Long Run')!;
  const streams = await demoStreams(summary.id);
  const run = buildActivity([{ summary, streams }]);
  const opts = {
    width: 1080,
    height: 1920,
    routeBox: [
      [70, 500],
      [1010, 1300],
    ],
    labelBox: [
      [0, 0],
      [1080, 1920],
    ],
    basemap: false,
    areaLevel: 'hidden',
    trimMeters: 0,
    atlas: true,
  } satisfies Parameters<typeof buildStoryMap>[1];
  const road = streams.latlng!.slice(0, 2).map(([lat, lon]): tiles.LonLat => [lon, lat]);
  const fetch = vi.spyOn(tiles, 'fetchTiles').mockResolvedValue([
    { type: 2, layer: 'transportation', props: { class: 'primary' }, geometry: [road] },
    // Both endpoints lie outside the disc, but the river crosses the middle.
    {
      type: 2,
      layer: 'waterway',
      props: { class: 'river' },
      geometry: [
        [
          [road[0][0], 37],
          [road[0][0], 39],
        ],
      ],
    },
  ]);
  try {
    const map = await buildStoryMap(run, opts);
    const track = prismModel(run, map, 'distance').tracks[0];
    const [x, y] = track.vertices[0].point;
    const [mx, my] = map.atlas![0]!.roads[0];
    expect(map.atlas![0]!.rivers).toHaveLength(1);
    expect(mx).toBeCloseTo(x, 1);
    expect(my).toBeCloseTo(y, 1);
    expect(map.areaName).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0].length).toBeLessThanOrEqual(16);
    const hidden = await buildStoryMap(run, { ...opts, trimMeters: run.distance });
    expect(hidden.atlas).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockRejectedValue(new Error('offline'));
    const offline = await buildStoryMap(run, opts);
    expect(offline.atlas).toEqual([null]);
    expect(offline.xs).toEqual(map.xs);
  } finally {
    fetch.mockRestore();
  }
});
