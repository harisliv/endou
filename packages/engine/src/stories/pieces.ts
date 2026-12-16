// The route pieces story on our engine: the port of packages/story's PiecesStory for route themes with
// `layout: 'pieces'` (the route in palette pieces landing in the laps effect, callouts, the faded street map
// under them) and `layout: 'wire'` (the wireframe; a route theme with the 3D switch on gets layout 'wire' too).
//
//   const faces = piecesFaces(theme); await loadMetrics(faces);
//   const m = await loadStoryMap(activity, piecesMapOptions(activity, theme, { areaLevel, trimMeters }));
//   const scene = piecesScene({ activity, map: m.map, mapImage: m.image, splitBy, theme, ... });
//
// The map (route space, the faded street map, the wireframe's sketch and names) is built once, before frame 0,
// by @endou/engine/map; `sceneAt` stays pure. With no tiles (network off) the map is the route alone: the
// pieces draw on the theme's background, the wireframe draws its route, grid and flags.
//
// Not ported yet: the route drawn whole (`draw: 'whole'`) and a workout's groups of laps (splitBy 'laps' on a
// workout). Both throw, so nothing falls back to a different picture.

import { isWorkout } from '@endou/core/laps';
import type { StoryMap } from '@endou/core/map/types';
import type { Activity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import type { StoryEffects } from '@endou/core/story/effects';
import type { MapNames } from '@endou/core/story/mapNames';
import { PIECES_ROUTE_BOX, WORKOUT_ROUTE_BOX } from '@endou/core/story/piecesLayout';
import { mapColors, type Theme } from '@endou/core/story/themes';
import { HEIGHT, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import type { Scene, SceneImage } from '../drawlist';
import { kitFaces, storyKit } from '../shell';
import { flatPieces } from './pieces/flat';
import { totalsStartOf } from './pieces/parts';
import { wireframe, wireMapCover } from './pieces/wire';

export { wireMapCover };

export type PiecesProps = {
  activity: Activity;
  /** Route space and, for the wireframe, the sketch and names: @endou/engine/map loadStoryMap's `map`. */
  map: StoryMap;
  /** The faded street map under the pieces (loadStoryMap's `image`); null without tiles or for the wireframe. */
  mapImage?: SceneImage | null;
  splitBy: SplitBy;
  showHr: boolean;
  /** A route theme (run, bike or swim) with layout 'pieces' or 'wire'. */
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor stories only. */
  weather?: Weather | null;
  length: StoryLength;
  /** Split by split in the palette; the route drawn whole is not ported yet. */
  draw?: 'splits';
  /** Which names the wireframe's map shows; the defaults when left out. */
  mapNames?: MapNames;
};

/** The faces a theme's route story draws with: load their metrics (text.ts `loadMetrics`) before building it. */
export const piecesFaces = (theme: Theme) => kitFaces(theme);

/** Frame the totals card arrives: 10 s, or sooner in a shorter story (PiecesStory piecesTotalsStart). */
export const piecesTotalsStart = (length: StoryLength) => totalsStartOf(length);

/** Pieces fade the map out around the route so it floats on the theme's background (Story.tsx). */
const PIECES_MAP_FEATHER = 190;
/** Where a water label may be placed on the street map (SplitsStory SPLITS_LABEL_BOX). */
const LABEL_BOX: [[number, number], [number, number]] = [
  [40, 460],
  [1040, 1110],
];

/**
 * The map a route story is built on, as Story.tsx buildRouteMap asks for it: pieces fit the route between the
 * callout columns over a street map faded out around it; the wireframe takes no street map, only the sketch of
 * the streets, water and names around the route, as far as its screen shows.
 */
export function piecesMapOptions(
  activity: Activity,
  theme: Theme,
  {
    areaLevel = 'city',
    trimMeters = 200,
  }: { areaLevel?: 'city' | 'neighbourhood' | 'hidden'; trimMeters?: number } = {},
) {
  const wire = theme.layout === 'wire';
  const box = wire ? WORKOUT_ROUTE_BOX : PIECES_ROUTE_BOX;
  return {
    width: WIDTH,
    height: HEIGHT,
    routeBox: box,
    labelBox: LABEL_BOX,
    areaLevel,
    trimMeters,
    basemap: !wire,
    sketch: wire
      ? { cover: (xs: (number | null)[], ys: (number | null)[]) => wireMapCover(activity, xs, ys) }
      : undefined,
    colors: mapColors(theme),
    fade: wire ? undefined : { box, feather: PIECES_MAP_FEATHER },
  };
}

export function piecesScene({
  activity,
  map,
  mapImage = null,
  splitBy,
  showHr,
  theme,
  maxHr,
  effects,
  weather = null,
  length,
  draw = 'splits',
  mapNames,
}: PiecesProps): Scene {
  if (!['run', 'bike', 'swim'].includes(theme.family) || theme.layout === 'map')
    throw new Error(`Theme ${theme.id}: the pieces story draws the route themes with layout 'pieces' or 'wire'.`);
  if (draw !== 'splits') throw new Error('The route drawn whole is not ported to the engine yet.');
  if (theme.layout === 'pieces' && splitBy === 'laps' && isWorkout(activity))
    throw new Error("A workout's groups of laps are not ported to the engine yet.");
  const kit = storyKit({ theme, maxHr, effects, weather });
  if (theme.layout === 'wire') return wireframe(kit, { activity, map, splitBy, showHr, length, mapNames });
  const scene = flatPieces(kit, { activity, map, splitBy, showHr, length, mapImage: mapImage !== null });
  return mapImage ? { ...scene, images: { map: mapImage } } : scene;
}
