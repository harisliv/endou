// Which story an activity gets: the route of one leg, or one of the lap views, and the theme family that goes with it.

import type { Activity } from '../model';
import type { LapScene } from './lapTimeline';
import type { ThemeFamily } from './themes';

/** What the story shows: the GPS route, or one of the lap views. */
export type View = 'route' | LapScene;

export const VIEW_LABEL: Record<View, string> = {
  route: 'Route',
  track: 'Laps on a track',
  treadmill: 'Treadmill',
  pool: 'Pool',
  indoor: 'Indoor ride',
};

export const SCENE_FAMILY: Record<LapScene, ThemeFamily> = {
  track: 'track',
  treadmill: 'treadmill',
  pool: 'pool',
  indoor: 'indoor',
};

export const FAMILY_LABEL: Record<ThemeFamily, string> = {
  run: 'Run',
  bike: 'Ride',
  swim: 'Swim',
  track: 'Track',
  treadmill: 'Treadmill',
  indoor: 'Indoor ride',
  pool: 'Pool',
};

/** Legs a route story can show: any sport with a GPS track. */
export function routeLegs(activity: Activity): number[] {
  return activity.legs.flatMap((l, i) => {
    if (l.kind === 'transition') return [];
    const gps = activity.points.slice(l.firstPoint, l.lastPoint).some((p) => p.lat !== null);
    return gps ? [i] : [];
  });
}

/** The lap views a single-sport activity can switch to. */
export function lapScenesFor(activity: Activity): LapScene[] {
  if (activity.legs.length !== 1) return [];
  const kind = activity.legs[0].kind;
  return kind === 'run' ? ['track', 'treadmill'] : kind === 'swim' ? ['pool'] : kind === 'bike' ? ['indoor'] : [];
}

/** The lap view the source says the activity happened in, if any. */
export function hintedScene(activity: Activity): LapScene | null {
  const h = activity.hints;
  return h.pool ? 'pool' : h.indoor ? 'indoor' : h.treadmill ? 'treadmill' : null;
}

/** How a freshly picked activity opens: which leg the route story shows, and which view. */
export function openingStory(activity: Activity): { view: View; routeLeg: number | null } {
  const legs = routeLegs(activity);
  return {
    // A race opens on its first leg out of the water: open-water GPS is the least flattering track.
    routeLeg: legs.find((i) => activity.legs[i].kind !== 'swim') ?? legs[0] ?? null,
    // Indoor and pool sessions open in their venue; without a GPS track a lap view is the only story.
    view: hintedScene(activity) ?? (legs.length ? 'route' : (lapScenesFor(activity)[0] ?? 'route')),
  };
}

/** The theme family for a lap view, or for the route story of a leg of this sport. */
export function familyFor(
  scene: LapScene | null,
  routeKind: Activity['legs'][number]['kind'] | null,
): ThemeFamily | null {
  if (scene) return SCENE_FAMILY[scene];
  if (!routeKind) return null;
  return routeKind === 'bike' ? 'bike' : routeKind === 'swim' ? 'swim' : 'run';
}

/** One separate ribbon per discipline, in race order. Transitions count towards the finish clock. */
export function isTriathlon(activity: Activity): boolean {
  const sports = activity.legs.filter((leg) => leg.kind !== 'transition');
  return sports.length === 3 && sports[0].kind === 'swim' && sports[1].kind === 'bike' && sports[2].kind === 'run';
}

export type Route3D = 'prism' | 'atlas' | 'wire';
export const isPrism = (layout?: string): layout is 'prism' | 'atlas' => layout === 'prism' || layout === 'atlas';
export const DEFAULT_3D: Route3D = 'prism';
