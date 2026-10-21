// Story preferences kept in the browser: the signed-out fallback, and a fast first paint when signed in
// (Convex preferences take over once loaded, see usePreferences).

import type { ThemeFamily } from '@endou/core/story/themes';
import { STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';

export type Preferences = {
  themes: Partial<Record<ThemeFamily, string>>;
  length: StoryLength;
  /** Null until the athlete sets one. */
  maxHr: number | null;
};

const KEYS = { themes: 'endou.themes', length: 'endou.length', maxHr: 'endou.maxHr' } as const;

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

export function loadLocalPreferences(): Preferences {
  let themes: Preferences['themes'] = {};
  try {
    themes = JSON.parse(read(KEYS.themes) ?? '{}');
  } catch {
    // Unreadable: start over.
  }
  const length = STORY_LENGTHS.find((l) => l === Number(read(KEYS.length))) ?? 30;
  const hr = Number(read(KEYS.maxHr));
  return { themes, length, maxHr: validMaxHr(hr) ? hr : null };
}

export function saveLocalPreferences(p: Preferences) {
  write(KEYS.themes, JSON.stringify(p.themes));
  write(KEYS.length, String(p.length));
  if (p.maxHr !== null) write(KEYS.maxHr, String(p.maxHr));
}
