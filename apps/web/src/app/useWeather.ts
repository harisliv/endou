// The weather during the picked activity: from Visual Crossing through endou's backend for Strava activities
// (convex/weather.ts), made up for the demo and the sample. Asked for only when a story will show it (an
// outdoor activity, weather switched on), once per activity.

import type { WeatherHours } from '@endou/core/weather';
import { useEffect, useState } from 'react';
import type { Picked } from './feed';

/** One lookup per activity for the whole visit; a failed one is forgotten, so the next pick asks again. */
const asked = new Map<string, Promise<WeatherHours | null>>();

export type WeatherStatus = 'off' | 'loading' | 'ready' | 'unavailable';

/** The picked activity's hourly weather, looked up while `enabled`. */
export function useWeatherHours(picked: Picked | null, enabled: boolean) {
  const [got, setGot] = useState<{ key: string; hours: WeatherHours | null } | null>(null);
  const load = enabled ? picked?.weather : null;

  useEffect(() => {
    if (!picked || !load) return;
    const key = picked.key;
    let promise = asked.get(key);
    if (!promise) {
      promise = load().catch(() => null);
      asked.set(key, promise);
      void promise.then((hours) => hours || asked.delete(key));
    }
    let live = true;
    void promise.then((hours) => live && setGot({ key, hours }));
    return () => {
      live = false;
    };
  }, [picked, load]);

  const mine = got && picked && got.key === picked.key ? got : null;
  const status: WeatherStatus = !load ? 'off' : !mine ? 'loading' : mine.hours ? 'ready' : 'unavailable';
  return { status, hours: load ? (mine?.hours ?? null) : null };
}
