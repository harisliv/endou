// The story factory (src/story.ts), the one call the app makes: each request gets the story its view and theme
// ask for, the map the right options, and the same request the same frames. In Node, with no network: route
// stories get the route alone, as they do when the tiles fail.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS } from '@endou/core/story/effects';
import { DEFAULT_MAP_NAMES } from '@endou/core/story/mapNames';
import { THEMES, type Theme } from '@endou/core/story/themes';
import { endFrame, pacing, STORY_LENGTHS } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '@endou/core/strava/demo';
import { routeOnlyMap } from '@endou/engine/map/buildMap';
import type { LoadedMap } from '../src/map';
import { checkStory } from '../src/shell';
import { kitFaces } from '../src/shell/kit';
import { makeStory, mapKey, storyKind, storyMapOptions, workoutStory, type StoryRequest } from '../src/story';
import { loadMetrics } from '../src/text';

const acts: Record<string, Activity> = {};

beforeAll(async () => {
  const { activities } = await demoActivities();
  for (const name of ['Morning Run', 'Track Tuesday 8×400', 'Treadmill 5×1 km', 'Pool 10×100', 'Trainer: 6×4 min'])
    acts[name] = buildActivity([
      {
        summary: activities.find((a) => a.name === name)!,
        streams: await demoStreams(activities.find((a) => a.name === name)!.id),
      },
    ]);
  await loadMetrics([...new Set(Object.values(THEMES).flat().flatMap(kitFaces))]);
});

const req = (
  activity: Activity,
  view: StoryRequest['view'],
  theme: Theme,
  over: Partial<StoryRequest> = {},
): StoryRequest => ({
  activity,
  view,
  theme,
  length: 30,
  showHr: true,
  maxHr: DEFAULT_MAX_HR,
  effects: DEFAULT_EFFECTS,
  weather: null,
  mapNames: DEFAULT_MAP_NAMES,
  splitBy: 'distance',
  routeDraw: 'splits',
  poolLength: 25,
  areaLevel: 'city',
  trimMeters: 200,
  ...over,
});

/** The route alone, as loadStoryMap returns it when the tiles fail. */
const offline = (r: StoryRequest): LoadedMap => ({
  map: routeOnlyMap(r.activity, storyMapOptions(r)!),
  image: null,
  tiles: 'failed',
  ms: 0,
  bytes: 0,
});

const theme = (family: keyof typeof THEMES, pick: (t: Theme) => boolean = () => true) => THEMES[family].find(pick)!;

describe('story factory', () => {
  test('each lap view gets the lap story, no map, the totals card where the pacing puts it', () => {
    const cases = [
      ['Track Tuesday 8×400', 'track'],
      ['Treadmill 5×1 km', 'treadmill'],
      ['Pool 10×100', 'pool'],
      ['Trainer: 6×4 min', 'indoor'],
    ] as const;
    for (const [name, view] of cases)
      for (const length of STORY_LENGTHS) {
        const r = req(acts[name], view, theme(view), { length });
        expect(storyKind(r)).toBe('laps');
        expect(storyMapOptions(r)).toBeNull();
        expect(mapKey(r)).toBeNull();
        const s = makeStory(r, null);
        expect(s.kind).toBe('laps');
        expect(s.scene.frames).toBe(pacing(length).durationFrames);
        expect(s.closingFrame).toBe(endFrame(length));
        expect(s.totalsFrame).toBe(Math.max(0, pacing(length).outroEnd));
        expect(checkStory(s.scene, r.activity).problems).toEqual([]);
      }
  });

  test('a route gets the street map, the pieces or the wireframe by its theme', () => {
    const run = acts['Morning Run'];
    const map = req(
      run,
      'route',
      theme('run', (t) => t.layout === 'map'),
    );
    const pieces = req(
      run,
      'route',
      theme('run', (t) => t.layout === 'pieces'),
    );
    const wire = req(
      run,
      'route',
      theme('run', (t) => t.layout === 'wire'),
    );
    // The 3D switch: any route theme drawn as the wireframe.
    const threeD = req(run, 'route', { ...theme('run', (t) => t.layout === 'pieces'), layout: 'wire' });
    expect([map, pieces, wire, threeD].map(storyKind)).toEqual(['splits', 'pieces', 'pieces', 'pieces']);
    expect(storyMapOptions(map)!.basemap).not.toBe(false);
    expect(storyMapOptions(pieces)!.basemap).toBe(true);
    expect(storyMapOptions(wire)!.basemap).toBe(false);
    expect(storyMapOptions(threeD)!.sketch).toBeDefined();
    for (const r of [map, pieces, wire, threeD]) {
      expect(() => makeStory(r, null)).toThrow(/needs its map/);
      const s = makeStory(r, offline(r));
      expect(s.scene.frames).toBe(900);
      expect(checkStory(s.scene, r.activity).problems).toEqual([]);
    }
    // The pieces' totals card arrives at 10 s, the others' at the pacing's.
    expect(makeStory(pieces, offline(pieces)).totalsFrame).toBe(300);
    expect(makeStory(map, offline(map)).totalsFrame).toBe(pacing(30).outroEnd);
  });

  test('the map key changes only with what changes the map', () => {
    const run = acts['Morning Run'];
    const pieces = THEMES.run.filter((t) => t.layout === 'pieces');
    const a = req(run, 'route', pieces[0]);
    const sameColors = pieces.find((t) => t !== pieces[0] && mapKey(req(run, 'route', t)) === mapKey(a));
    if (sameColors) expect(mapKey(req(run, 'route', sameColors))).toBe(mapKey(a));
    expect(mapKey({ ...a, length: 5, showHr: false, maxHr: 200 })).toBe(mapKey(a));
    expect(mapKey({ ...a, routeDraw: 'whole' })).not.toBe(mapKey(a));
    expect(mapKey({ ...a, areaLevel: 'hidden' })).not.toBe(mapKey(a));
    expect(mapKey({ ...a, theme: { ...a.theme, layout: 'wire' } })).not.toBe(mapKey(a));
    // The street map draws one way only.
    const map = req(
      run,
      'route',
      theme('run', (t) => t.layout === 'map'),
    );
    expect(mapKey({ ...map, routeDraw: 'whole' })).toBe(mapKey(map));
  });

  test("a workout split by lap fits its main laps; the track's demo is one", () => {
    const track = acts['Track Tuesday 8×400'];
    const r = req(
      track,
      'route',
      theme('run', (t) => t.layout === 'pieces'),
      { splitBy: 'laps' },
    );
    expect(workoutStory(r)).toBe(true);
    expect(storyMapOptions(r)!.fit).toBeDefined();
    expect(workoutStory({ ...r, routeDraw: 'whole' })).toBe(false);
    expect(workoutStory({ ...r, splitBy: 'distance' })).toBe(false);
  });

  test('the same request draws the same frames', () => {
    const run = acts['Morning Run'];
    for (const r of [
      req(
        run,
        'route',
        theme('run', (t) => t.layout === 'wire'),
      ),
      req(
        acts['Pool 10×100'],
        'pool',
        theme('pool', (t) => t.scene === 'cartoon'),
      ),
    ]) {
      const map = storyMapOptions(r) ? offline(r) : null;
      const [a, b] = [makeStory(r, map), makeStory(r, map)];
      for (const f of [0, 150, 450, 899])
        expect(JSON.stringify(a.scene.sceneAt(f))).toBe(JSON.stringify(b.scene.sceneAt(f)));
    }
  });
});
