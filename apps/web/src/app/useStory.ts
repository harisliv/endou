// Everything that decides the story on the stage: the picked activity, its view, leg and theme,
// the story options and the map. Turns them into a Story for the preview and export.

import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { isWorkout, mainSpan, withWorkout, type WorkoutLabels } from '@endou/core/laps';
import { legActivity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import { familyFor, lapScenesFor, openingStory, routeLegs, type View } from '@endou/core/story/select';
import { themeFor, type Theme } from '@endou/core/story/themes';
import type { StoryLength } from '@endou/core/story/timeline';
import type { AreaLevel, StoryMap } from '@endou/story/map/buildMap';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { buildRouteMap, lapStory, mapKey, routeStory, workoutStory, type Story } from '@endou/story/story/Story';
import type { Picked } from './feed';
import { validMaxHr, type Preferences } from './prefs';

export type StoryOptions = {
  view: View;
  routeLeg: number | null;
  splitBy: SplitBy;
  areaLevel: AreaLevel;
  trimMeters: number;
  showHr: boolean;
  poolLength: number;
};

const DEFAULT_OPTIONS: StoryOptions = {
  view: 'route',
  routeLeg: null,
  splitBy: 'distance',
  areaLevel: 'city',
  trimMeters: 200,
  showHr: true,
  poolLength: 25,
};

export function useStory(
  picked: Picked | null,
  labels: WorkoutLabels | null | undefined,
  prefs: Preferences,
  setPrefs: (p: Preferences) => void,
) {
  const base = picked?.activity ?? null;
  // The athlete's confirmed lap roles and groups replace the suggested ones.
  const activity = useMemo(() => base && withWorkout(base, labels ?? null), [base, labels]);
  const [options, setOptions] = useState<StoryOptions>(DEFAULT_OPTIONS);
  const [map, setMap] = useState<{ key: string; map: StoryMap } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  // A new activity opens on its own view and leg, a workout on its laps; the athlete's other options stay.
  useEffect(() => {
    if (!base) return;
    setOptions((o) => ({
      ...o,
      ...openingStory(base),
      splitBy: isWorkout(base) ? 'laps' : 'distance',
      poolLength: 25,
    }));
  }, [base]);

  const lapScenes = useMemo(() => (activity ? lapScenesFor(activity) : []), [activity]);
  const legsWithRoutes = useMemo(() => (activity ? routeLegs(activity) : []), [activity]);
  const scene = options.view !== 'route' && lapScenes.includes(options.view) ? options.view : null;
  const showRoute = !scene && options.routeLeg !== null && legsWithRoutes.includes(options.routeLeg);
  // A multisport route story covers one leg, as an activity of its own.
  const routeActivity = useMemo(
    () =>
      activity && showRoute ? (activity.legs.length > 1 ? legActivity(activity, options.routeLeg!) : activity) : null,
    [activity, showRoute, options.routeLeg],
  );

  const family = familyFor(scene, routeActivity?.legs[0].kind ?? null);
  const theme: Theme | null = family ? themeFor(family, prefs.themes[family]) : null;
  const themeMapKey = theme ? mapKey(theme) : '';

  useEffect(() => {
    if (theme) loadThemeFonts(theme).catch(() => {});
  }, [theme]);

  // A workout's map fits its main laps, so it follows the roles and the split.
  const fit =
    routeActivity && theme && workoutStory(routeActivity, theme, options.splitBy) ? mainSpan(routeActivity) : null;
  // The lap views draw their own venue; only route stories need a map.
  const wantedMap =
    routeActivity && theme
      ? JSON.stringify([picked?.key, options.routeLeg, options.areaLevel, options.trimMeters, themeMapKey, fit])
      : null;
  const requested = useRef<string | null>(null);
  useEffect(() => {
    // Themes with the same layout and map colours share one map, so a theme change often needs no rebuild.
    if (!wantedMap || !routeActivity || !theme || requested.current === wantedMap) return;
    requested.current = wantedMap;
    setMapError(null);
    buildRouteMap(routeActivity, theme, {
      areaLevel: options.areaLevel,
      trimMeters: options.trimMeters,
      splitBy: options.splitBy,
    })
      .then((m) => requested.current === wantedMap && setMap({ key: wantedMap, map: m }))
      .catch((e) => {
        if (requested.current !== wantedMap) return;
        requested.current = null;
        setMapError(`Map failed: ${e instanceof Error ? e.message : String(e)}`);
      });
  }, [wantedMap, routeActivity, theme, options.areaLevel, options.trimMeters, options.splitBy]);
  const currentMap = map && map.key === wantedMap ? map.map : null;

  // Zones need the athlete's max heart rate; until they enter it, never assume one below what this activity reached.
  const maxHr = prefs.maxHr ?? Math.max(DEFAULT_MAX_HR, activity?.maxHr ?? 0);

  const story: Story | null = useMemo(() => {
    if (!activity || !theme) return null;
    const o = { theme, length: prefs.length, showHr: options.showHr, maxHr };
    if (scene) return lapStory(activity, scene, options.poolLength, o);
    if (!routeActivity || !currentMap) return null;
    return routeStory(routeActivity, currentMap, options.splitBy, o);
  }, [activity, theme, prefs.length, options, maxHr, scene, routeActivity, currentMap]);

  return {
    activity,
    story,
    theme,
    family,
    scene,
    showRoute,
    routeActivity,
    lapScenes,
    legsWithRoutes,
    options,
    maxHr,
    building: !!wantedMap && !currentMap && !mapError,
    mapError,
    setOption: <K extends keyof StoryOptions>(k: K, v: StoryOptions[K]) => setOptions((o) => ({ ...o, [k]: v })),
    setTheme: (t: Theme) => setPrefs({ ...prefs, themes: { ...prefs.themes, [t.family]: t.id } }),
    setLength: (length: StoryLength) => setPrefs({ ...prefs, length }),
    setMaxHr: (v: number) => validMaxHr(v) && setPrefs({ ...prefs, maxHr: v }),
  };
}

export type StoryState = ReturnType<typeof useStory>;
