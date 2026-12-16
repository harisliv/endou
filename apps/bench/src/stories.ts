// Every story the bench can run on both engines: how to build ours and how to mount Remotion's.
// A porting agent adds one entry here when its story lands on the engine; the bench, the compare harness
// (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt) then run it by its key.
//
// Each side is a dynamic import, so the page that runs one engine never downloads the other.

import type { Activity } from '@endou/core/model';
import type { LapScene } from '@endou/core/story/lapTimeline';
import { THEMES, type Theme, type ThemeFamily } from '@endou/core/story/themes';
import type { Scene } from '@endou/engine/drawlist';
import type { StoryMap } from '@endou/core/map/types';
import type { StoryInput } from './story';

export type RemotionStory = {
  // oxlint-disable-next-line no-explicit-any -- each story's own props type
  component: React.ComponentType<any>;
  props: Record<string, unknown>;
};

export type StoryEntry = {
  /** The theme family a theme id is looked up in, and whose first theme is the default. */
  family: ThemeFamily;
  /** Route stories: the family follows the activity's sport (run, bike or swim). */
  familyOf?: (activity: Activity) => ThemeFamily;
  /** Route stories: the theme when neither the URL nor `theme` names one (the family's first pieces theme, say). */
  defaultTheme?: (family: ThemeFamily) => Theme;
  /** The demo activity (packages/story/src/strava/demo.ts) used when the URL names none. */
  demo: string;
  /** The theme used when the URL names none; default the family's first. */
  theme?: string;
  /** Builds our scene, with its faces' metrics loaded (and `detail` for the report: how its map came, say). */
  ours(input: StoryInput): Promise<Scene & { detail?: Record<string, unknown> }>;
  /** Remotion's component and props for the same story. */
  remotion(input: StoryInput): Promise<RemotionStory>;
};

/** The lap story in one of its views, on both engines (packages/engine stories/lap.ts, packages/story LapStory). */
function lapStory(scene: LapScene, family: ThemeFamily, demo: string): StoryEntry {
  return {
    family,
    demo,
    async ours(input) {
      const [{ lapFaces, lapScene }, { loadMetrics }] = await Promise.all([
        import('@endou/engine/stories/lap'),
        import('@endou/engine/text'),
      ]);
      await loadMetrics(lapFaces(input.theme));
      return lapScene({ ...input, scene, poolLength: POOL_LENGTH });
    },
    async remotion(input) {
      const { LapStory } = await import('@endou/story/story/LapStory');
      return { component: LapStory, props: { ...input, scene, poolLength: POOL_LENGTH } };
    },
  };
}

/** The pool the demo swims are drawn in (the app's default). */
const POOL_LENGTH = 25;

export const STORIES: Record<string, StoryEntry> = {
  lapTrack: lapStory('track', 'track', 'Track Tuesday 8×400'),
  lapTreadmill: lapStory('treadmill', 'treadmill', 'Treadmill 5×1 km'),
  lapPool: lapStory('pool', 'pool', 'Pool 10×100'),
  lapIndoor: lapStory('indoor', 'indoor', 'Trainer: 6×4 min'),
};

const params = new URLSearchParams(location.search);

/**
 * The street-map splits story, one entry per route family (run, ride, open-water swim). Both sides build the
 * map from the same tiles with the same code (buildMap.ts), each on its own page load; ours goes through
 * loadStoryMap, which falls back to the route alone when the tiles fail or are slow (tiles=off forces that).
 */
function splitsEntry(family: ThemeFamily, demo: string, theme: string): StoryEntry {
  return {
    family,
    demo,
    theme,
    async ours(input) {
      const [{ splitsFaces, splitsMapOptions, splitsScene }, { loadMetrics }, { loadStoryMap }] = await Promise.all([
        import('@endou/engine/stories/splits'),
        import('@endou/engine/text'),
        import('@endou/engine/map'),
      ]);
      await loadMetrics(splitsFaces(input.theme));
      const off = params.get('tiles') === 'off';
      const loaded = await loadStoryMap(input.activity, splitsMapOptions(input.theme), {
        timeoutMs: off ? 0 : undefined,
      });
      const scene = splitsScene({ ...input, map: loaded.map, mapImage: loaded.image, splitBy: 'distance' });
      const raster = loaded.map.layers[0];
      return Object.assign(scene, {
        detail: {
          map: {
            tiles: loaded.tiles,
            error: loaded.error,
            ms: loaded.ms,
            encodedBytes: loaded.bytes,
            raster: raster && loaded.image ? `${loaded.image.width}×${loaded.image.height}` : null,
            decodedBytes: loaded.image ? loaded.image.width * loaded.image.height * 4 : 0,
            areaName: loaded.map.areaName,
          },
        },
      });
    },
    async remotion(input) {
      const [{ SplitsStory }, { buildRouteMap }, { routeOnlyMap }, { splitsMapOptions }] = await Promise.all([
        import('@endou/story/story/SplitsStory'),
        import('@endou/story/story/Story'),
        import('@endou/story/map/buildMap'),
        import('@endou/engine/stories/splits'),
      ]);
      // tiles=off: the route alone on both sides, so the story without its map is compared too.
      const map =
        params.get('tiles') === 'off'
          ? routeOnlyMap(input.activity, splitsMapOptions(input.theme))
          : await buildRouteMap(input.activity, input.theme, {
              areaLevel: 'city',
              trimMeters: 200,
              splitBy: 'distance',
            });
      return { component: SplitsStory, props: { ...input, map, splitBy: 'distance' } };
    },
  };
}

STORIES.splits = splitsEntry('run', 'Morning Run', 'run-street-map');
STORIES.splitsBike = splitsEntry('bike', 'Gravel Loop', 'bike-street-map');
STORIES.splitsSwim = splitsEntry('swim', 'Open water', 'swim-coastline');

/** A route story's family: its sport's. */
const routeFamily = (activity: Activity): ThemeFamily => {
  const kind = activity.legs[0]?.kind;
  if (kind === 'run' || kind === 'bike' || kind === 'swim') return kind;
  throw new Error(`A route story needs a run, ride or swim, not a ${kind}`);
};

/**
 * The map both engines draw a route story on, built once per page from the same tiles: Remotion takes it as
 * it is, ours with the street map as a scene image. Without tiles (tiles=off) it is the route alone, as
 * @endou/engine/map gives a story when the network is off.
 */
let routeMap: Promise<{ map: StoryMap; image: string | null }> | null = null;
function routeMapFor(input: StoryInput) {
  routeMap ??= (async () => {
    const [{ buildStoryMap, routeOnlyMap }, { piecesMapOptions }] = await Promise.all([
      import('@endou/story/map/buildMap'),
      import('@endou/engine/stories/pieces'),
    ]);
    const opts = piecesMapOptions(input.activity, input.theme, { splitBy: input.splitBy, draw: input.routeDraw });
    const map = input.tiles ? await buildStoryMap(input.activity, opts) : routeOnlyMap(input.activity, opts);
    return { map, image: map.layers[0]?.image || null };
  })();
  return routeMap;
}

const pieces: StoryEntry = {
  family: 'run',
  familyOf: routeFamily,
  defaultTheme: (family) => THEMES[family].find((t) => t.layout === 'pieces')!,
  demo: 'Morning Run',
  async ours(input) {
    const [{ piecesFaces, piecesScene }, { loadMetrics }, { imageFromDataUrl }, { map, image }] = await Promise.all([
      import('@endou/engine/stories/pieces'),
      import('@endou/engine/text'),
      import('@endou/engine/images'),
      routeMapFor(input),
    ]);
    await loadMetrics(piecesFaces(input.theme));
    const layer = map.layers[0];
    const mapImage =
      image && layer
        ? imageFromDataUrl(image, Math.round(layer.rect.w * layer.s), Math.round(layer.rect.h * layer.s))
        : null;
    return piecesScene({ ...input, map, mapImage, splitBy: input.splitBy, draw: input.routeDraw });
  },
  async remotion(input) {
    const [{ PiecesStory }, { map }] = await Promise.all([
      import('@endou/story/story/PiecesStory'),
      routeMapFor(input),
    ]);
    return { component: PiecesStory, props: { ...input, map, splitBy: input.splitBy, draw: input.routeDraw } };
  },
};

STORIES.pieces = pieces;
/** The wireframe: the family's own wireframe themes by default; any route theme with 3d=1. */
STORIES.wire = { ...pieces, defaultTheme: (family) => THEMES[family].find((t) => t.layout === 'wire')! };

export const STORY_KEYS = Object.keys(STORIES);
