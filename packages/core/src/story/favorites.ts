// Favorites: a story look the athlete saved for one kind of session ("Track intervals", "Long run outdoor"),
// applied by itself to the next activity of that kind.

import { isWorkout } from '../laps';
import type { Activity, LegKind } from '../model';
import type { SplitBy } from '../splits';
import { familyFor, hintedScene, lapScenesFor, routeLegs, VIEW_LABEL, type Route3D, type View } from './select';
import type { ThemeFamily } from './themes';
import type { StoryLength } from './timeline';

/** What kind of session an activity is, as far as picking a favorite goes. */
export type SessionKind = {
  sport: Exclude<LegKind, 'transition'> | 'multisport';
  indoor: boolean;
  intervals: boolean;
};

/** Everything a story looks like apart from the activity: what a favorite brings back. */
export type StoryLook = {
  view: View;
  /** Theme id within the view's family. */
  theme: string;
  style3D?: Route3D;
  length: StoryLength;
  splitBy: SplitBy;
  areaLevel: 'city' | 'neighbourhood' | 'hidden';
  trimMeters: number;
  showHr: boolean;
  poolLength: number;
};

export type Favorite = { id: string; name: string; kind: SessionKind; look: StoryLook };

export function sessionKind(activity: Activity): SessionKind {
  const scene = hintedScene(activity);
  const sports = activity.legs.flatMap((l) => (l.kind === 'transition' ? [] : [l.kind]));
  return {
    sport: sports.length > 1 ? 'multisport' : (sports[0] ?? 'other'),
    // Trainer rides, treadmill runs and pool swims, or anything else without a GPS track. A track is outdoors.
    indoor: scene !== 'track' && (scene !== null || routeLegs(activity).length === 0),
    intervals: isWorkout(activity),
  };
}

const sameKind = (a: SessionKind, b: SessionKind) =>
  a.sport === b.sport && a.indoor === b.indoor && a.intervals === b.intervals;

/** The views this activity can show; a favorite whose view isn't one of them doesn't fit. */
export function viewsFor(activity: Activity): View[] {
  return [...(routeLegs(activity).length ? (['route'] as const) : []), ...lapScenesFor(activity)];
}

/** The favorites that fit this activity, in the order they were saved. */
export function favoritesFor(favorites: readonly Favorite[], activity: Activity): Favorite[] {
  const kind = sessionKind(activity);
  const views = viewsFor(activity);
  return favorites.filter((f) => sameKind(f.kind, kind) && views.includes(f.look.view));
}

/** The theme family a look's view uses on this activity (a route story takes the sport of the leg shown). */
export function lookFamily(view: View, routeKind: LegKind | null): ThemeFamily | null {
  return familyFor(view === 'route' ? null : view, view === 'route' ? routeKind : null);
}

const SPORT_NAME: Record<SessionKind['sport'], string> = {
  run: 'run',
  bike: 'ride',
  swim: 'swim',
  multisport: 'race',
  other: 'session',
};

/** A name to start from when saving, e.g. "Track intervals", "Outdoor run", "Pool swim". */
export function suggestName(kind: SessionKind, view: View): string {
  const what = kind.intervals ? 'intervals' : SPORT_NAME[kind.sport];
  const where = view === 'route' ? (kind.indoor ? 'Indoor' : 'Outdoor') : VIEW_LABEL[view].replace(/^Laps on a /, '');
  const name = view === 'indoor' && !kind.intervals ? 'Indoor ride' : `${where} ${what}`;
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}
