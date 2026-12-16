// Every story the bench can run, by key. Each is built by the engine's story factory (@endou/engine/story), the
// same call the app makes, so the golden compare (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt)
// check what the app ships.

import type { Activity } from '@endou/core/model';
import type { LapScene } from '@endou/core/story/lapTimeline';
import { THEMES, type Theme, type ThemeFamily } from '@endou/core/story/themes';
import type { Scene } from '@endou/engine/drawlist';
import type { RunStory, StoryView } from '@endou/engine/story';
import type { StoryInput } from './story';

export type StoryEntry = {
  /** The theme family a theme id is looked up in, and whose first theme is the default. */
  family: ThemeFamily;
  /** Route stories: the family follows the activity's sport (run, bike or swim). */
  familyOf?: (activity: Activity) => ThemeFamily;
  /** Route stories: the theme when neither the URL nor `theme` names one (the family's first pieces theme, say). */
  defaultTheme?: (family: ThemeFamily) => Theme;
  /** The demo activity (packages/core/src/strava/demo.ts) used when the URL names none. */
  demo: string;
  /** The theme used when the URL names none; default the family's first. */
  theme?: string;
  view: StoryView;
  /** A run's route story: Split by split instead of the pieces. */
  runStory?: RunStory;
};

/** The pool the demo swims are drawn in (the app's default). */
const POOL_LENGTH = 25;

const lap = (view: LapScene, demo: string): StoryEntry => ({ family: view, demo, view });

/** A route story's family: its sport's. */
const routeFamily = (activity: Activity): ThemeFamily => {
  const kind = activity.legs[0]?.kind;
  if (kind === 'run' || kind === 'bike' || kind === 'swim') return kind;
  throw new Error(`A route story needs a run, ride or swim, not a ${kind}`);
};

export const STORIES: Record<string, StoryEntry> = {
  lapTrack: lap('track', 'Track Tuesday 8×400'),
  lapTreadmill: lap('treadmill', 'Treadmill 5×1 km'),
  lapPool: lap('pool', 'Pool 10×100'),
  lapIndoor: lap('indoor', 'Trainer: 6×4 min'),
  /** The street-map splits story, one per route family (run, ride, open-water swim). */
  splits: { family: 'run', demo: 'Morning Run', theme: 'run-street-map', view: 'route' },
  splitsBike: { family: 'bike', demo: 'Gravel Loop', theme: 'bike-street-map', view: 'route' },
  splitsSwim: { family: 'swim', demo: 'Open water', theme: 'swim-coastline', view: 'route' },
  /** The route pieces; the family follows the demo's sport. */
  pieces: {
    family: 'run',
    familyOf: routeFamily,
    defaultTheme: (family) => THEMES[family].find((t) => t.layout === 'pieces')!,
    demo: 'Morning Run',
    view: 'route',
  },
  /** Split by split: a runner runs the route km by km over the faded street map (runs only, any run theme). */
  splitBySplit: { family: 'run', demo: 'Morning Run', theme: 'run-afterglow', view: 'route', runStory: 'splitBySplit' },
  /** The wireframe: the family's own wireframe themes by default; any route theme with 3d=1. */
  wire: {
    family: 'run',
    familyOf: routeFamily,
    defaultTheme: (family) => THEMES[family].find((t) => t.layout === 'wire')!,
    demo: 'Morning Run',
    view: 'route',
  },
};

export const STORY_KEYS = Object.keys(STORIES);

/**
 * Builds the story through the app's factory, with its faces loaded and, for a route story, its map from the
 * tiles (or the route alone when tiles=off, as with no network). `detail` says how the map came.
 */
export async function buildScene(input: StoryInput): Promise<Scene & { detail?: Record<string, unknown> }> {
  const [{ makeStory, prepareStory, storyMapOptions }, { loadStoryMap }, { routeOnlyMap }] = await Promise.all([
    import('@endou/engine/story'),
    import('@endou/engine/map'),
    import('@endou/engine/map/buildMap'),
  ]);
  (globalThis as unknown as { __probe?: (t: string) => void }).__probe?.('after-story-imports'); // TEMPORARY diagnostic
  const req = {
    activity: input.activity,
    view: STORIES[input.story].view,
    theme: input.theme,
    length: input.length,
    showHr: input.showHr,
    maxHr: input.maxHr,
    effects: input.effects,
    weather: input.weather,
    splitBy: input.splitBy,
    routeDraw: input.routeDraw,
    runStory: STORIES[input.story].runStory,
    poolLength: POOL_LENGTH,
    areaLevel: 'city' as const,
    trimMeters: 200,
  };
  const mapOptions = storyMapOptions(req);
  // tiles=off: the route alone, as loadStoryMap gives a story when the tiles fail.
  const offline = (opts: NonNullable<typeof mapOptions>) => ({
    map: routeOnlyMap(input.activity, opts),
    image: null,
    tiles: 'failed' as const,
    error: 'tiles=off',
    ms: 0,
    bytes: 0,
  });
  const [map] = await Promise.all([
    mapOptions ? (input.tiles ? loadStoryMap(input.activity, mapOptions) : offline(mapOptions)) : null,
    prepareStory(req),
  ]);
  (globalThis as unknown as { __probe?: (t: string) => void }).__probe?.('after-prepare'); // TEMPORARY diagnostic
  const { scene } = makeStory(req, map);
  if (!map) return scene;
  const raster = map.map.layers[0];
  return Object.assign(scene, {
    detail: {
      map: {
        tiles: map.tiles,
        error: map.error,
        ms: map.ms,
        encodedBytes: map.bytes,
        raster: raster && map.image ? `${map.image.width}×${map.image.height}` : null,
        decodedBytes: map.image ? map.image.width * map.image.height * 4 : 0,
        areaName: map.map.areaName,
      },
    },
  });
}
