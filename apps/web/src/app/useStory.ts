// Everything that decides the story on the stage: the picked activity, its view, leg and theme,
// the story options and the map. Turns them into an engine story (@endou/engine/story makeStory) for the preview
// and the export; the map's tiles and the theme's fonts load before its first frame.

import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { isWorkout, withWorkout, type WorkoutLabels } from '@endou/core/laps';
import { legActivity } from '@endou/core/model';
import type { SplitBy } from '@endou/core/splits';
import type { EffectSection } from '@endou/core/story/effects';
import { reachMeters, type MapNames } from '@endou/core/story/mapNames';
import type { RunStory } from '@endou/core/story/splitRun';
import { favoritesFor, lookFamily, sessionKind, type Favorite, type StoryLook } from '@endou/core/story/favorites';
import { familyFor, lapScenesFor, openingStory, routeLegs, type View } from '@endou/core/story/select';
import { themeFor, type Theme } from '@endou/core/story/themes';
import type { StoryLength } from '@endou/core/story/timeline';
import { weatherDuring } from '@endou/core/weather';
import type { LoadedMap } from '@endou/engine/map';
import {
  makeStory,
  mapKey,
  prepareStory,
  storyMapOptions,
  type AreaLevel,
  type RouteDraw,
  type Story,
  type StoryRequest,
} from '@endou/engine/story';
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
  /** Draw the route story as the 3D wireframe in the theme's own colours and type. */
  threeD: boolean;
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
  routeDraw: 'splits',
};

export function useStory(
  picked: Picked | null,
  labels: WorkoutLabels | null | undefined,
  prefs: Preferences,
  setPrefs: SetPreferences,
) {
  const base = picked?.activity ?? null;
  // The athlete's confirmed lap roles and groups replace the suggested ones.
  const activity = useMemo(() => base && withWorkout(base, labels ?? null), [base, labels]);
  const [options, setOptions] = useState<StoryOptions>(DEFAULT_OPTIONS);
  const [map, setMap] = useState<{ key: string; map: LoadedMap } | null>(null);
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
  // A multisport route story covers one leg, as an activity of its own.
  const routeActivity = useMemo(
    () =>
      activity && showRoute ? (activity.legs.length > 1 ? legActivity(activity, options.routeLeg!) : activity) : null,
    [activity, showRoute, options.routeLeg],
  );

  // Weather shows on stories of an activity recorded outdoors that stay outdoors: its route, or laps on a track.
  const weatherFits = !!picked?.weather && (showRoute || scene === 'track');
  const weatherHours = useWeatherHours(picked, prefs.weather && weatherFits);
  // A race's route story reads the hours of the leg it shows.
  const weatherActivity = scene ? activity : routeActivity;
  const weather = useMemo(
    () => (weatherHours.hours && weatherActivity ? weatherDuring(weatherHours.hours, weatherActivity) : null),
    [weatherHours.hours, weatherActivity],
  );

  const family = familyFor(scene, routeActivity?.legs[0].kind ?? null);
  const pickedTheme: Theme | null = family ? themeFor(family, prefs.themes[family]) : null;
  // 3D draws any route theme as the wireframe; the Wireframe themes always are.
  const theme: Theme | null = useMemo(
    () =>
      pickedTheme && options.threeD && !scene && pickedTheme.layout !== 'wire'
        ? { ...pickedTheme, layout: 'wire' }
        : pickedTheme,
    [pickedTheme, options.threeD, scene],
  );
  // Zones need the athlete's max heart rate; until they enter it, never assume one below what this activity reached.
  const maxHr = prefs.maxHr ?? Math.max(DEFAULT_MAX_HR, activity?.maxHr ?? 0);

  // What the engine's story factory is asked for: a lap view of the activity, or the route of one leg.
  const request: StoryRequest | null = useMemo(() => {
    const storyActivity = scene ? activity : routeActivity;
    if (!storyActivity || !theme) return null;
    return {
      activity: storyActivity,
      view: scene ?? 'route',
      theme,
      length: prefs.length,
      showHr: options.showHr,
      maxHr,
      effects: prefs.effects,
      weather,
      mapNames: prefs.mapNames,
      runStory: prefs.runStory,
      splitBy: options.splitBy,
      routeDraw: options.routeDraw,
      poolLength: options.poolLength,
      areaLevel: options.areaLevel,
      trimMeters: options.trimMeters,
    };
  }, [
    activity,
    routeActivity,
    scene,
    theme,
    prefs.length,
    prefs.effects,
    prefs.mapNames,
    prefs.runStory,
    options,
    maxHr,
    weather,
  ]);

  // Only route stories need a map. Themes with the same layout and map colours share one, so a theme change often
  // needs no rebuild. The tiles never fail the story: without them it draws on the theme's background.
  const routeMapKey = request && mapKey(request);
  const wantedMap = routeMapKey ? JSON.stringify([picked?.key, options.routeLeg, routeMapKey]) : null;
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (!wantedMap || !request || requested.current === wantedMap) return;
    requested.current = wantedMap;
    // The map builder (vector tiles, projection) loads with the first route story.
    void import('@endou/engine/map')
      .then(({ loadStoryMap }) => loadStoryMap(request.activity, storyMapOptions(request)!))
      .then((m) => requested.current === wantedMap && setMap({ key: wantedMap, map: m }));
  }, [wantedMap, request]);
  const currentMap = map && map.key === wantedMap ? map.map : null;

  // The theme's faces (metrics and Latin files) load before the story is laid out. They ship with the app.
  const fontKey = theme ? `${theme.font}|${theme.body}` : null;
  const [fonts, setFonts] = useState<{ ready: Set<string>; error: string | null }>({ ready: new Set(), error: null });
  useEffect(() => {
    if (!theme || !fontKey || fonts.ready.has(fontKey)) return;
    let live = true;
    prepareStory({ theme }).then(
      () => setFonts((f) => ({ ready: new Set(f.ready).add(fontKey), error: null })),
      (e) => live && setFonts((f) => ({ ...f, error: `Fonts failed: ${e instanceof Error ? e.message : String(e)}` })),
    );
    return () => {
      live = false;
    };
  }, [fontKey]);
  const fontsReady = !!fontKey && fonts.ready.has(fontKey);

  const built: Story | null = useMemo(() => {
    if (!request || !fontsReady) return null;
    if (request.view === 'route' && !currentMap) return null;
    return makeStory(request, request.view === 'route' ? currentMap : null);
  }, [request, fontsReady, currentMap]);

  // While a new theme's fonts load, the story it replaces stays up (the same activity only).
  const [held, setHeld] = useState<{ key: string | undefined; story: Story } | null>(null);
  useEffect(() => {
    if (built) setHeld({ key: picked?.key, story: built });
  }, [built]);
  const mapPending = !!wantedMap && !currentMap;
  const story = built ?? (!fontsReady && !mapPending && held && held.key === picked?.key ? held.story : null);

  const look: StoryLook | null = theme && {
    view: scene ?? 'route',
    theme: theme.id,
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
    /** The theme as picked, before 3D turns it into the wireframe. */
    pickedTheme,
    family,
    scene,
    showRoute,
    routeActivity,
    lapScenes,
    legsWithRoutes,
    options,
    maxHr,
    /** The map is being drawn (the tiles load), or the theme's fonts. */
    building: mapPending,
    preparing: !!request && !fontsReady && !fonts.error,
    mapError: fonts.error,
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
    /** Which story a run's route plays as. */
    runStory: prefs.runStory,
    setRunStory: (runStory: RunStory) => setPrefs((p) => ({ ...p, runStory })),

    /** The favorites that fit this activity. */
    matches,
    /** The favorite the story follows now, if any. */
    favorite,
    /** The story as it looks now, as a favorite would keep it. */
    look,
    /** Whether the story has moved away from its favorite since it was applied. */
    favoriteChanged:
      !!favorite && !!look && (Object.keys(look) as (keyof StoryLook)[]).some((k) => favorite.look[k] !== look[k]),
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
