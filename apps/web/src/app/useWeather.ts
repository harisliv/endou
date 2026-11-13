// The weather during the picked activity: from Open-Meteo for Strava activities, made up for the demo and the
// sample. Asked for only when a story will show it (an outdoor activity, weather switched on), once per activity.

import type { Activity } from '@endou/core/model';
import { parseWeatherHours, weatherDuring, weatherUrls, type WeatherHours } from '@endou/core/weather';
import { useEffect, useState } from 'react';
import type { Picked } from './feed';

/**
 * The hourly readings around an activity from the first Open-Meteo API that has them, or null. The browser asks
 * directly, as it does for map tiles: Open-Meteo sees the activity's date, a place rounded to about a kilometre,
 * and the athlete's IP address.
 */
export async function openMeteoWeather(activity: Activity): Promise<WeatherHours | null> {
  for (const url of weatherUrls(activity)) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const hours = parseWeatherHours(await res.json());
      if (weatherDuring(hours, activity)) return hours;
    } catch {
      // Offline, or an answer we can't read: try the next API.
    }
  }
  return null;
}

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
