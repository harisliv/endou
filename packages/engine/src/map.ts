// The street map for an engine story, built once before frame 0: the route's projection and the whole-route
// raster from OpenFreeMap's vector tiles (packages/story/src/map/buildMap.ts, the same code Remotion's stories
// use, so both paint the same pixels), as a scene image.
//
//   const m = await loadStoryMap(activity, mapOptions);       // never throws for the network
//   scene.images = m.image ? { map: m.image } : {};           // the story draws { type: 'image', id: 'map', ... }
//
// The tiles are the one thing a story needs the network for (issue #11, "Tiles at story time"). When they fail
// or take longer than `timeoutMs`, the result has the route's projection alone (`routeOnlyMap`: the same route
// space, no raster, no place name) and the story draws its route on the theme's background instead. A late
// answer is dropped, never swapped in mid-story.
//
// Memory: the raster is one canvas of the view (1080 × 1920 for the splits story), drawn, encoded (JPEG, or PNG
// when it fades out) and freed inside buildMap. What is kept is the encoded file; a backend decodes it while it
// draws (images.ts), 8.3 MB at 1080 × 1920, freed with the last backend.

import type { Activity } from '@endou/core/model';
import type { StoryMap } from '@endou/core/map/types';
import { buildStoryMap, routeOnlyMap, type MapOptions } from '@endou/story/map/buildMap';
import type { SceneImage } from './drawlist';
import { dataUrlBlob, sceneImage } from './images';

export type { MapOptions, StoryMap };

/** How long the tiles may take before the story goes on without its map. */
export const MAP_TIMEOUT_MS = 10_000;

export type LoadedMap = {
  /** Route space and the camera. Its layers keep their place and zoom; their pixels are in `image`, not here. */
  map: StoryMap;
  /** The whole-route street map, or null: no basemap asked for, or the tiles failed or were too slow. */
  image: SceneImage | null;
  /** 'ok' when the tiles came, else why there is no map. */
  tiles: 'ok' | 'failed' | 'timeout';
  error?: string;
  /** Milliseconds to the result, and the encoded raster's bytes (0 without one). */
  ms: number;
  bytes: number;
};

/**
 * The map for `activity` with the options a story builds it with (Story.tsx buildRouteMap's, for the same
 * picture as Remotion). Resolves within `timeoutMs` whatever the network does.
 */
export async function loadStoryMap(
  activity: Activity,
  opts: MapOptions,
  { timeoutMs = MAP_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<LoadedMap> {
  const start = performance.now();
  const done = (r: Omit<LoadedMap, 'ms'>): LoadedMap => ({ ...r, ms: Math.round(performance.now() - start) });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'timeout'>((resolve) => (timer = setTimeout(() => resolve('timeout'), timeoutMs)));
  try {
    const built = await Promise.race([buildStoryMap(activity, opts), late]);
    if (built === 'timeout')
      return done({ map: routeOnlyMap(activity, opts), image: null, tiles: 'timeout', bytes: 0 });
    const layer = built.layers[0];
    const blob = layer?.image ? dataUrlBlob(layer.image) : null;
    const image = blob && sceneImage(blob, Math.round(layer.rect.w * layer.s), Math.round(layer.rect.h * layer.s));
    // The data URL is the raster a second time; the scene keeps the blob.
    const map: StoryMap = { ...built, layers: built.layers.map((l) => ({ ...l, image: '' })) };
    return done({ map, image, tiles: 'ok', bytes: blob?.size ?? 0 });
  } catch (e) {
    return done({
      map: routeOnlyMap(activity, opts),
      image: null,
      tiles: 'failed',
      error: String((e as Error)?.message ?? e),
      bytes: 0,
    });
  } finally {
    clearTimeout(timer);
  }
}
