// Story preferences: the browser's copy first (signed out, and a fast first paint), then the account's
// copy in Convex once signed in. Changes go to both.

import { STORY_LENGTHS } from '@endou/core/story/timeline';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import { loadLocalPreferences, saveLocalPreferences, type Preferences } from './prefs';

export function usePreferences(enabled: boolean): [Preferences, (p: Preferences) => void] {
  const [prefs, setPrefsState] = useState<Preferences>(loadLocalPreferences);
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
    };
    setPrefsState(next);
    saveLocalPreferences(next);
  }, [remote]);

  const setPrefs = (p: Preferences) => {
    setPrefsState(p);
    saveLocalPreferences(p);
    if (signedIn) void save({ theme: p.themes as Record<string, string>, storyLength: p.length, maxHr: p.maxHr });
  };
  return [prefs, setPrefs];
}
