// Everything that decides the story on the stage: the picked activity, its view, leg and theme,
// the story options and the map. Turns them into a Story for the preview and export.

import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { isWorkout, mainSpan, withWorkout, type WorkoutLabels } from '@endou/core/laps';
import { legActivity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import type { EffectSection } from '@endou/core/story/effects';
import { reachMeters, type MapNames } from '@endou/core/story/mapNames';
import type { StoryPhoto } from '@endou/core/story/photos';
import { favoritesFor, lookFamily, sessionKind, type Favorite, type StoryLook } from '@endou/core/story/favorites';
import {
  DEFAULT_3D,
  familyFor,
  isPrism,
  isTriathlon,
  lapScenesFor,
  openingStory,
  routeLegs,
  type Route3D,
  type View,
} from '@endou/core/story/select';
import { themeFor, type Theme } from '@endou/core/story/themes';
import type { StoryLength } from '@endou/core/story/timeline';
import { weatherDuring } from '@endou/core/weather';
import type { AreaLevel, StoryMap } from '@endou/story/map/buildMap';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { buildRouteMap, lapStory, mapKey, routeStory, workoutStory, type Story } from '@endou/story/story/Story';
import type { RouteDraw } from '@endou/story/story/PiecesStory';
import { SAMPLE_KEY, type Picked } from './feed';
import { validMaxHr, type Preferences } from './prefs';
import type { SetPreferences } from './usePreferences';
import { useWeatherHours } from './useWeather';

export type StoryOptions = {
  view: View;
  routeLeg: number | null;
  splitBy: SplitBy;
  areaLevel: AreaLevel;
  trimMeters: number;
  showHr: boolean;
  poolLength: number;
  /** Draw the route story in 3D in the theme's own colours and type. */
  threeD: boolean;
  style3D: Route3D;
  singleLeg: boolean;
  /** Draw the route split by split, or whole as one line with its splits charted under it. */
  routeDraw: RouteDraw;
};

const DEFAULT_OPTIONS: StoryOptions = {
  view: 'route',
  routeLeg: null,
  splitBy: 'distance',
  areaLevel: 'city',
  trimMeters: 200,
  showHr: true,
  poolLength: 25,
  threeD: false,
  style3D: DEFAULT_3D,
  singleLeg: false,
  routeDraw: 'splits',
};

export function useStory(
  picked: Picked | null,
  labels: WorkoutLabels | null | undefined,
  prefs: Preferences,
  setPrefs: SetPreferences,
  /** The photos the athlete chose to end the story on. */
  photos: StoryPhoto[],
) {
  const base = picked?.activity ?? null;
  // The athlete's confirmed lap roles and groups replace the suggested ones.
  const activity = useMemo(() => base && withWorkout(base, labels ?? null), [base, labels]);
  const [options, setOptions] = useState<StoryOptions>(DEFAULT_OPTIONS);
  const [map, setMap] = useState<{ key: string; map: StoryMap } | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  // The favorite the story follows, for the activity it was applied to.
  const [applied, setApplied] = useState<{ key: string; id: string } | null>(null);

  // The athlete's favorites for this kind of session; the sample never takes one.
  const matches = useMemo(
    () => (base && picked?.key !== SAMPLE_KEY ? favoritesFor(prefs.favorites, base) : []),
    [base, picked?.key, prefs.favorites],
  );

  const applyLook = (activity: NonNullable<typeof base>, look: StoryLook, routeLeg: number | null) => {
    setOptions((o) => ({
      ...o,
      view: look.view,
      // Watch laps only where there are some to split by.
      splitBy: look.splitBy === 'laps' && activity.laps.length > 1 ? 'laps' : 'distance',
      areaLevel: look.areaLevel,
      trimMeters: look.trimMeters,
      showHr: look.showHr,
      poolLength: look.poolLength,
      threeD: !!look.style3D,
      style3D: look.style3D ?? DEFAULT_3D,
    }));
    const routeKind = routeLeg !== null ? activity.legs[routeLeg].kind : null;
    const lookFam = lookFamily(look.view, routeKind);
    setPrefs((p) => ({
      ...p,
      length: look.length,
      themes: lookFam ? { ...p.themes, [lookFam]: look.theme } : p.themes,
    }));
  };

  // A new activity opens on its own view and leg, a workout on its laps; the athlete's other options stay.
  // When exactly one favorite fits, it takes over from there.
  useEffect(() => {
    if (!base) return;
    setOptions((o) => ({
      ...o,
      ...openingStory(base),
      singleLeg: false,
      splitBy: isWorkout(base) ? 'laps' : 'distance',
      poolLength: 25,
    }));
    const favorite = matches.length === 1 ? matches[0] : null;
    setApplied(favorite && picked ? { key: picked.key, id: favorite.id } : null);
    if (favorite) applyLook(base, favorite.look, openingStory(base).routeLeg);
  }, [base]);

  const lapScenes = useMemo(() => (activity ? lapScenesFor(activity) : []), [activity]);
  const legsWithRoutes = useMemo(() => (activity ? routeLegs(activity) : []), [activity]);
  const scene = options.view !== 'route' && lapScenes.includes(options.view) ? options.view : null;
  const showRoute = !scene && options.routeLeg !== null && legsWithRoutes.includes(options.routeLeg);
  const family = familyFor(scene, showRoute ? (activity?.legs[options.routeLeg!]?.kind ?? null) : null);
  const pickedTheme: Theme | null = family ? themeFor(family, prefs.themes[family]) : null;
  const theme = useMemo<Theme | null>(
    () =>
      pickedTheme && !scene && (options.threeD || pickedTheme.layout === 'wire')
        ? { ...pickedTheme, layout: options.style3D }
        : pickedTheme,
    [pickedTheme, options.threeD, options.style3D, scene],
  );
  const canShowRace = !!activity && showRoute && isPrism(theme?.layout) && isTriathlon(activity);
  const fullRace = canShowRace && !options.singleLeg;
  const routeActivity = useMemo(() => {
    if (!activity || !showRoute) return null;
    return fullRace || activity.legs.length === 1 ? activity : legActivity(activity, options.routeLeg!);
  }, [activity, showRoute, fullRace, options.routeLeg]);

  // Weather shows on stories of an activity recorded outdoors that stay outdoors: its route, or laps on a track.
  const weatherFits = !!picked?.weather && (showRoute || scene === 'track');
  const weatherHours = useWeatherHours(picked, prefs.weather && weatherFits);
  // A race's route story reads the hours of the leg it shows.
  const weatherActivity = scene ? activity : routeActivity;
  const weather = useMemo(
    () => (weatherHours.hours && weatherActivity ? weatherDuring(weatherHours.hours, weatherActivity) : null),
    [weatherHours.hours, weatherActivity],
  );

  const themeMapKey = theme ? mapKey(theme) : '';

  useEffect(() => {
    if (theme) loadThemeFonts(theme).catch(() => {});
  }, [theme]);

  // A workout's map fits its main laps, so it follows the roles and the split.
  const fit =
    routeActivity && theme && workoutStory(routeActivity, theme, options.splitBy, options.routeDraw)
      ? mainSpan(routeActivity)
      : null;
  // A route drawn whole fits above its splits chart; the street-map story draws one way only.
  const draw = theme?.layout === 'map' || isPrism(theme?.layout) ? null : options.routeDraw;
  // The lap views draw their own venue; only route stories need a map.
  const wantedMap =
    routeActivity && theme
      ? JSON.stringify([
          picked?.key,
          fullRace ? 'race' : options.routeLeg,
          options.areaLevel,
          options.trimMeters,
          themeMapKey,
          fit,
          draw,
        ])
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
      draw: options.routeDraw,
    })
      .then((m) => requested.current === wantedMap && setMap({ key: wantedMap, map: m }))
      .catch((e) => {
        if (requested.current !== wantedMap) return;
        requested.current = null;
        setMapError(`Map failed: ${e instanceof Error ? e.message : String(e)}`);
      });
  }, [wantedMap, routeActivity, theme, options.areaLevel, options.trimMeters, options.splitBy, options.routeDraw]);
  const currentMap = map && map.key === wantedMap ? map.map : null;

  // Zones need the athlete's max heart rate; until they enter it, never assume one below what this activity reached.
  const maxHr = prefs.maxHr ?? Math.max(DEFAULT_MAX_HR, activity?.maxHr ?? 0);

  const story: Story | null = useMemo(() => {
    if (!activity || !theme) return null;
    const o = {
      theme,
      length: prefs.length,
      showHr: options.showHr,
      maxHr,
      effects: prefs.effects,
      weather,
      mapNames: prefs.mapNames,
      photos: photos.length ? photos : undefined,
    };
    if (scene) return lapStory(activity, scene, options.poolLength, o);
    if (!routeActivity || !currentMap) return null;
    return routeStory(routeActivity, currentMap, options.splitBy, o, options.routeDraw);
  }, [
    activity,
    theme,
    prefs.length,
    prefs.effects,
    prefs.mapNames,
    options,
    maxHr,
    scene,
    routeActivity,
    currentMap,
    weather,
    photos,
  ]);

  const look: StoryLook | null = theme && {
    view: scene ?? 'route',
    theme: theme.id,
    ...(isPrism(theme.layout) || theme.layout === 'wire' ? { style3D: theme.layout } : {}),
    length: prefs.length,
    splitBy: options.splitBy,
    areaLevel: options.areaLevel,
    trimMeters: options.trimMeters,
    showHr: options.showHr,
    poolLength: options.poolLength,
  };
  const favorite = (applied && applied.key === picked?.key && prefs.favorites.find((f) => f.id === applied.id)) || null;

  return {
    activity,
    story,
    theme,
    canShowRace,
    fullRace,
    selectLeg: (leg: number | null) =>
      setOptions((o) => ({
        ...o,
        // Changing sport can also change the picked theme. Keep the 3D race controls available.
        threeD: o.threeD || canShowRace,
        singleLeg: leg !== null,
        routeLeg: leg ?? o.routeLeg,
      })),
    /** The theme as picked, before the 3D override. */
    pickedTheme,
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
    setTheme: (t: Theme) => setPrefs((p) => ({ ...p, themes: { ...p.themes, [t.family]: t.id } })),
    setLength: (length: StoryLength) => setPrefs((p) => ({ ...p, length })),
    effects: prefs.effects,
    setEffect: (section: EffectSection, id: string) =>
      setPrefs((p) => ({ ...p, effects: { ...p.effects, [section]: id } })),
    setMaxHr: (v: number) => validMaxHr(v) && setPrefs((p) => ({ ...p, maxHr: v })),
    /** Whether this story can show the weather, whether it does, and what it was. */
    weather: { fits: weatherFits, on: prefs.weather, status: weatherHours.status, reading: weather },
    setShowWeather: (v: boolean) => setPrefs((p) => ({ ...p, weather: v })),
    /** Which names the wireframe's map shows, and how far each reach goes on this route in metres. */
    mapNames: prefs.mapNames,
    reachMeters: (reach: MapNames['reach']) => (routeActivity ? reachMeters(routeActivity.points, reach) : null),
    setMapNames: (change: Partial<MapNames>) => setPrefs((p) => ({ ...p, mapNames: { ...p.mapNames, ...change } })),

    /** The favorites that fit this activity. */
    matches,
    /** The favorite the story follows now, if any. */
    favorite,
    /** The story as it looks now, as a favorite would keep it. */
    look,
    /** Whether the story has moved away from its favorite since it was applied. */
    favoriteChanged:
      !!favorite &&
      !!look &&
      (Object.keys({ ...favorite.look, ...look }) as (keyof StoryLook)[]).some((k) => favorite.look[k] !== look[k]),
    applyFavorite: (f: Favorite) => {
      if (!base || !picked) return;
      setApplied({ key: picked.key, id: f.id });
      applyLook(base, f.look, options.routeLeg);
    },
    saveFavorite: (name: string) => {
      if (!base || !picked || !look) return;
      const f: Favorite = { id: crypto.randomUUID(), name, kind: sessionKind(base), look };
      setPrefs((p) => ({ ...p, favorites: [...p.favorites, f] }));
      setApplied({ key: picked.key, id: f.id });
    },
    /** Keeps the story's look in a favorite, and a new name when one is given. */
    updateFavorite: (id: string, name?: string) =>
      look &&
      setPrefs((p) => ({
        ...p,
        favorites: p.favorites.map((f) => (f.id === id ? { ...f, look, name: name ?? f.name } : f)),
      })),
    removeFavorite: (id: string) => setPrefs((p) => ({ ...p, favorites: p.favorites.filter((f) => f.id !== id) })),
  };
}

export type StoryState = ReturnType<typeof useStory>;
