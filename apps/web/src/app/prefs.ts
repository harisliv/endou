// Story preferences kept in the browser: the signed-out fallback, and a fast first paint when signed in
// (Convex preferences take over once loaded, see usePreferences).

import { DEFAULT_EFFECTS, validEffects, type StoryEffects } from '@endou/core/story/effects';
import type { Favorite } from '@endou/core/story/favorites';
import { DEFAULT_MAP_NAMES, validMapNames, type MapNames } from '@endou/core/story/mapNames';
import { DEFAULT_RUN_STORY, validRunStory, type RunStory } from '@endou/core/story/splitRun';
import type { ThemeFamily } from '@endou/core/story/themes';
import { STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';

export type Preferences = {
  themes: Partial<Record<ThemeFamily, string>>;
  length: StoryLength;
  /** Null until the athlete sets one. */
  maxHr: number | null;
  /** Story looks saved per kind of session, applied by themselves to the next activity of that kind. */
  favorites: Favorite[];
  /** Animation effect picked for each story section. */
  effects: StoryEffects;
  /** Show the weather on outdoor stories. */
  weather: boolean;
  /** Which names the wireframe's map shows. */
  mapNames: MapNames;
  /** Which story a run's route plays as. */
  runStory: RunStory;
};

const KEYS = {
  themes: 'endou.themes',
  length: 'endou.length',
  maxHr: 'endou.maxHr',
  favorites: 'endou.favorites',
  effects: 'endou.effects',
  weather: 'endou.weather',
  mapNames: 'endou.mapNames',
  runStory: 'endou.runStory',
} as const;

export const validMaxHr = (v: number) => v >= 100 && v <= 240;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(read(key) ?? 'null') ?? fallback;
  } catch {
    // Unreadable: start over.
    return fallback;
  }
}

export function loadLocalPreferences(): Preferences {
  const length = STORY_LENGTHS.find((l) => l === Number(read(KEYS.length))) ?? 30;
  const hr = Number(read(KEYS.maxHr));
  const favorites = readJson<Favorite[]>(KEYS.favorites, []);
  return {
    themes: readJson(KEYS.themes, {}),
    length,
    maxHr: validMaxHr(hr) ? hr : null,
    favorites: Array.isArray(favorites) ? favorites : [],
    effects: validEffects(readJson(KEYS.effects, DEFAULT_EFFECTS)),
    weather: read(KEYS.weather) !== 'off',
    mapNames: validMapNames(readJson(KEYS.mapNames, DEFAULT_MAP_NAMES)),
    runStory: validRunStory(read(KEYS.runStory) ?? DEFAULT_RUN_STORY),
  };
}

export function saveLocalPreferences(p: Preferences) {
  write(KEYS.themes, JSON.stringify(p.themes));
  write(KEYS.length, String(p.length));
  if (p.maxHr !== null) write(KEYS.maxHr, String(p.maxHr));
  write(KEYS.favorites, JSON.stringify(p.favorites));
  write(KEYS.effects, JSON.stringify(p.effects));
  write(KEYS.weather, p.weather ? 'on' : 'off');
  write(KEYS.mapNames, JSON.stringify(p.mapNames));
  write(KEYS.runStory, p.runStory);
}
