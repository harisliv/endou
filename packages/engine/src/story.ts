// The story factory: the one place that turns what the athlete picked (an activity, its view, a theme and the
// story options) into an engine story. The app's preview, its export and its image all draw what this returns,
// and the bench builds its stories here too, so the golden compare checks the same code the app ships.
//
//   const req: StoryRequest = { activity, view, theme, length, ... };
//   const map = await loadStoryMap(req.activity, storyMapOptions(req)!);   // route stories only, once per mapKey
//   await prepareStory(req);                                                // the faces' metrics and Latin files
//   const story = makeStory(req, map);                                      // pure: the same request, the same story
//
// Which story a request gets:
//   - a lap view (track, treadmill, pool, indoor): the lap story in the view's venue (stories/lap.ts);
//   - a route with a `layout: 'map'` theme: the street-map splits story (stories/splits.ts);
//   - any other route theme, or any route theme with the 3D switch on (the caller gives it `layout: 'wire'`):
//     the route pieces or the wireframe (stories/pieces.ts);
//   - a run's route with the Split by split story picked (`runStory`): that story, in any run theme, whatever
//     its layout or the 3D switch (stories/splitBySplit.ts).
// Without tiles (offline, or slower than map.ts's timeout) a route story draws on the theme's background, as the
// ports do; the request needs nothing different.

import { isWorkout } from '@endou/core/laps';
import type { Activity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import type { StoryEffects } from '@endou/core/story/effects';
import type { LapScene } from '@endou/core/story/lapTimeline';
import type { RunStory } from '@endou/core/story/splitRun';
import type { MapNames } from '@endou/core/story/mapNames';
import { mapColors, type Theme } from '@endou/core/story/themes';
import { endFrame, pacing, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import type { Scene } from './drawlist';
import { loadFaces } from './fonts';
import type { LoadedMap, MapOptions } from './map';
import { kitFaces } from './shell/kit';
import { lapScene } from './stories/lap';
import { piecesMapOptions, piecesScene, piecesTotalsStart, type RouteDraw } from './stories/pieces';
import { splitBySplitMapOptions, splitBySplitScene, splitBySplitTotalsStart } from './stories/splitBySplit';
import { splitsMapOptions, splitsScene } from './stories/splits';
import { loadMetrics } from './text';

export type { RouteDraw, RunStory };

/** How much of the place a map story names: the city, the neighbourhood, or none. */
export type AreaLevel = 'city' | 'neighbourhood' | 'hidden';

/** What the story shows: the GPS route (of one leg), or a lap view. */
export type StoryView = 'route' | LapScene;

export type StoryRequest = {
  /** The activity; for a route story of a race, its leg cut out with legActivity. */
  activity: Activity;
  view: StoryView;
  /** A theme of the view's family. The 3D switch is already applied: the theme then has `layout: 'wire'`. */
  theme: Theme;
  length: StoryLength;
  showHr: boolean;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  effects?: StoryEffects;
  /** The weather during the activity; only outdoor stories get it, null otherwise. */
  weather?: Weather | null;
  /** Which names the wireframe's map shows. */
  mapNames?: MapNames;
  splitBy: SplitBy;
  /** Route pieces split by split, or the route drawn whole with its splits charted under it. */
  routeDraw: RouteDraw;
  /** Metres; the pool view only. */
  poolLength: number;
  areaLevel: AreaLevel;
  trimMeters: number;
  /** A run's route story; today's pieces when left out. */
  runStory?: RunStory;
};

export type StoryKind = 'laps' | 'splits' | 'pieces' | 'splitBySplit';

export type Story = {
  scene: Scene;
  kind: StoryKind;
  length: StoryLength;
  /** The frame the totals card arrives: where a new totals effect is shown from. */
  totalsFrame: number;
  /** The closing card, fully in: the frame the image format shows and exports. */
  closingFrame: number;
  /** The map the story was built on (route stories), with how its tiles came. */
  map: LoadedMap | null;
};

/** Whether a request gets Split by split: picked, a run's route, a run theme. */
export const splitBySplitStory = (r: Pick<StoryRequest, 'view' | 'theme' | 'activity' | 'runStory'>) =>
  r.view === 'route' && r.runStory === 'splitBySplit' && r.theme.family === 'run' && r.activity.legs[0]?.kind === 'run';

export const storyKind = (r: Pick<StoryRequest, 'view' | 'theme' | 'activity' | 'runStory'>): StoryKind =>
  r.view !== 'route' ? 'laps' : splitBySplitStory(r) ? 'splitBySplit' : r.theme.layout === 'map' ? 'splits' : 'pieces';

/** The route pieces of a workout split by lap: its groups of reps land, on a map fitted to its main laps. */
export const workoutStory = (r: Pick<StoryRequest, 'activity' | 'theme' | 'splitBy' | 'routeDraw'>) =>
  r.theme.layout === 'pieces' && r.routeDraw === 'splits' && r.splitBy === 'laps' && isWorkout(r.activity);

/** The map a request's story is built on (map.ts loadStoryMap's options), or null for a lap view. */
export function storyMapOptions(r: StoryRequest): MapOptions | null {
  const { areaLevel, trimMeters } = r;
  switch (storyKind(r)) {
    case 'laps':
      return null;
    case 'splits':
      return splitsMapOptions(r.theme, { areaLevel, trimMeters });
    case 'pieces':
      return piecesMapOptions(r.activity, r.theme, { areaLevel, trimMeters, splitBy: r.splitBy, draw: r.routeDraw });
    case 'splitBySplit':
      return splitBySplitMapOptions(r.theme, { areaLevel, trimMeters });
  }
}

/**
 * What decides whether a change needs a new map, besides the activity: the layout and the map colours (themes
 * that share both share one map, so most theme changes need none), the place names, the trim, a workout's fit
 * and how the route is drawn. Null for a lap view, which draws its own venue.
 */
export function mapKey(r: StoryRequest): string | null {
  const kind = storyKind(r);
  if (kind === 'laps') return null;
  if (kind === 'splitBySplit') return JSON.stringify([kind, mapColors(r.theme), r.areaLevel, r.trimMeters]);
  return JSON.stringify([
    r.theme.layout,
    mapColors(r.theme),
    r.areaLevel,
    r.trimMeters,
    workoutStory(r),
    kind === 'pieces' ? r.routeDraw : null,
  ]);
}

/** Loads what laying the story out and painting it needs: its faces' metrics and their Latin files. */
export async function prepareStory(r: Pick<StoryRequest, 'theme'>): Promise<void> {
  const faces = kitFaces(r.theme);
  await Promise.all([loadMetrics(faces), loadFaces(faces)]);
}

/**
 * The story for a request, on its map (route stories: from loadStoryMap with storyMapOptions; a lap view takes
 * none). Call prepareStory first. Pure: it lays everything out once and returns the scene.
 */
export function makeStory(r: StoryRequest, map: LoadedMap | null): Story {
  const kind = storyKind(r);
  const common = {
    activity: r.activity,
    theme: r.theme,
    length: r.length,
    showHr: r.showHr,
    maxHr: r.maxHr,
    effects: r.effects,
    weather: r.weather ?? null,
  };
  const closingFrame = endFrame(r.length);
  if (kind === 'laps') {
    const scene = lapScene({ ...common, scene: r.view as LapScene, poolLength: r.poolLength });
    return { scene, kind, length: r.length, totalsFrame: Math.max(0, pacing(r.length).outroEnd), closingFrame, map };
  }
  if (!map) throw new Error('A route story needs its map (loadStoryMap)');
  if (kind === 'splits') {
    const scene = splitsScene({ ...common, map: map.map, mapImage: map.image, splitBy: r.splitBy });
    return { scene, kind, length: r.length, totalsFrame: Math.max(0, pacing(r.length).outroEnd), closingFrame, map };
  }
  if (kind === 'splitBySplit') {
    const scene = splitBySplitScene({ ...common, map: map.map, mapImage: map.image, splitBy: r.splitBy });
    return { scene, kind, length: r.length, totalsFrame: splitBySplitTotalsStart(r.length), closingFrame, map };
  }
  const props = { ...common, map: map.map, mapImage: map.image, splitBy: r.splitBy, draw: r.routeDraw };
  const scene = piecesScene({ ...props, mapNames: r.mapNames });
  return { scene, kind, length: r.length, totalsFrame: piecesTotalsStart(props), closingFrame, map };
}
