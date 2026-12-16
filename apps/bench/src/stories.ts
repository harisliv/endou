// Every story the bench can run on both engines: how to build ours and how to mount Remotion's.
// A porting agent adds one entry here when its story lands on the engine; the bench, the compare harness
// (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt) then run it by its key.
//
// Each side is a dynamic import, so the page that runs one engine never downloads the other.

import type { ThemeFamily } from '@endou/core/story/themes';
import type { Scene } from '@endou/engine/drawlist';
import type { StoryInput } from './story';

export type RemotionStory = {
  // oxlint-disable-next-line no-explicit-any -- each story's own props type
  component: React.ComponentType<any>;
  props: Record<string, unknown>;
};

export type StoryEntry = {
  /** The theme family a theme id is looked up in, and whose first theme is the default. */
  family: ThemeFamily;
  /** The demo activity (packages/story/src/strava/demo.ts) used when the URL names none. */
  demo: string;
  /** The theme used when the URL names none; default the family's first. */
  theme?: string;
  /** Builds our scene, with its faces' metrics loaded (and `detail` for the report: how its map came, say). */
  ours(input: StoryInput): Promise<Scene & { detail?: Record<string, unknown> }>;
  /** Remotion's component and props for the same story. */
  remotion(input: StoryInput): Promise<RemotionStory>;
};

export const STORIES: Record<string, StoryEntry> = {
  lapTrack: {
    family: 'track',
    demo: 'Track Tuesday 8×400',
    async ours(input) {
      const [{ lapTrackFaces, lapTrackScene }, { loadMetrics }] = await Promise.all([
        import('@endou/engine/stories/lapTrack'),
        import('@endou/engine/text'),
      ]);
      await loadMetrics(lapTrackFaces(input.theme));
      return lapTrackScene(input);
    },
    async remotion(input) {
      const { LapStory } = await import('@endou/story/story/LapStory');
      return { component: LapStory, props: { ...input, scene: 'track', poolLength: 25 } };
    },
  },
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

export const STORY_KEYS = Object.keys(STORIES);
