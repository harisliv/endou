// Story preferences: the browser's copy first (signed out, and a fast first paint), then the account's
// copy in Convex once signed in. Changes go to both.

import { validEffects } from '@endou/core/story/effects';
import { validMapNames } from '@endou/core/story/mapNames';
import { validRunStory } from '@endou/core/story/splitRun';
import { STORY_LENGTHS } from '@endou/core/story/timeline';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import { loadLocalPreferences, saveLocalPreferences, type Preferences } from './prefs';

/** Takes the new preferences, or a function of the latest ones (several changes in one go never undo each other). */
export type SetPreferences = (p: Preferences | ((prev: Preferences) => Preferences)) => void;

export function usePreferences(enabled: boolean): [Preferences, SetPreferences] {
  const [prefs, setPrefsState] = useState<Preferences>(loadLocalPreferences);
  const latest = useRef(prefs);
  latest.current = prefs;
  const { isAuthenticated } = useConvexAuth();
  const signedIn = enabled && isAuthenticated;
  const remote = useQuery(api.preferences.get, signedIn ? {} : 'skip');
  const save = useMutation(api.preferences.set);
  const adopted = useRef(false);

  // The account's preferences win once, when they first arrive.
  useEffect(() => {
    if (!remote || adopted.current) return;
    adopted.current = true;
    const next: Preferences = {
      themes: remote.theme,
      length: STORY_LENGTHS.find((l) => l === remote.storyLength) ?? 30,
      maxHr: remote.maxHr,
      // An account saved before favorites existed keeps the browser's.
      favorites: (remote.favorites as Preferences['favorites'] | undefined) ?? latest.current.favorites,
      // An account saved before effects existed keeps the browser's pick.
      effects: remote.effects ? validEffects(remote.effects) : latest.current.effects,
      // And one saved before weather existed keeps the browser's choice.
      weather: remote.weather ?? latest.current.weather,
      // And one saved before map names existed keeps the browser's.
      mapNames: remote.mapNames ? validMapNames(remote.mapNames) : latest.current.mapNames,
      // And one saved before the run story choice existed keeps the browser's.
      runStory: remote.runStory ? validRunStory(remote.runStory) : latest.current.runStory,
    };
    latest.current = next;
    setPrefsState(next);
    saveLocalPreferences(next);
  }, [remote]);

  const setPrefs: SetPreferences = (update) => {
    const p = typeof update === 'function' ? update(latest.current) : update;
    latest.current = p;
    setPrefsState(p);
    saveLocalPreferences(p);
    if (signedIn)
      void save({
        theme: p.themes as Record<string, string>,
        storyLength: p.length,
        maxHr: p.maxHr,
        favorites: p.favorites,
        effects: p.effects,
        weather: p.weather,
        mapNames: p.mapNames,
        runStory: p.runStory,
      });
  };
  return [prefs, setPrefs];
}
