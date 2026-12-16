// Every story the bench can run on both engines: how to build ours and how to mount Remotion's.
// A porting agent adds one entry here when its story lands on the engine; the bench, the compare harness
// (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt) then run it by its key.
//
// Each side is a dynamic import, so the page that runs one engine never downloads the other.

import type { Activity } from '@endou/core/model';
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
  /** The theme when the URL names none; the family's first when left out. */
  defaultTheme?: (family: ThemeFamily) => Theme;
  /** The demo activity (packages/story/src/strava/demo.ts) used when the URL names none. */
  demo: string;
  /** Builds our scene, with its faces' metrics loaded. */
  ours(input: StoryInput): Promise<Scene>;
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

/** A route story's family: its sport's. */
const routeFamily = (activity: Activity): ThemeFamily => {
  const kind = activity.legs[0]?.kind;
  if (kind === 'run' || kind === 'bike' || kind === 'swim') return kind;
  throw new Error(`A route story needs a run, ride or swim, not a ${kind}`);
};

/**
 * The map both engines draw a route story on, built once per page from the same tiles: Remotion takes it as
 * it is, ours with the street map as a scene image. Without tiles (tiles=0) it is the route alone, as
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
