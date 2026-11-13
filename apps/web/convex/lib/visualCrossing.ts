// Visual Crossing's Timeline Weather API, trimmed to the hourly shape the story reads (`WeatherHours` in
// @endou/core/weather). Its free plan allows commercial use: 1,000 records a day, one record per hour asked
// for, with attribution. The key stays on the server (VISUAL_CROSSING_API_KEY).

import type { Sky, WeatherHours, WeatherWindow } from '@endou/core/weather';

const API = 'https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline';

/** The attribution the free plan asks for; the closing card prints it under our own credits. */
export const VISUAL_CROSSING_CREDIT = 'Weather data provided by Visual Crossing';

/**
 * The window's hours at its place. The times are UTC date-times (`timezone=Z`), so only those hours come back
 * and are billed, not whole days.
 */
export function timelineUrl(w: WeatherWindow, key: string): string {
  const at = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  const url = new URL(`${API}/${w.lat},${w.lon}/${at(w.from)}/${at(w.to)}`);
  url.search = new URLSearchParams({
    key,
    unitGroup: 'metric',
    include: 'hours',
    iconSet: 'icons2',
    timezone: 'Z',
    contentType: 'json',
  }).toString();
  return url.toString();
}

/**
 * The sky an hour's icon names. Read loosely, so any of Visual Crossing's icon sets works ("thunder-showers-day",
 * "snow-showers-night", "sleet", ...); "wind" and unknown icons fall back to the cloud cover.
 */
export function skyOfIcon(icon: unknown, cloudcover: unknown): Sky | null {
  const name = typeof icon === 'string' ? icon : '';
  if (name.includes('thunder')) return 'thunder';
  if (/snow|sleet|hail/.test(name)) return 'snow';
  if (/rain|showers/.test(name)) return 'rain';
  if (name.includes('fog')) return 'fog';
  if (name.startsWith('clear')) return 'clear';
  if (name.startsWith('partly-cloudy')) return 'partly';
  if (name === 'cloudy') return 'cloudy';
  if (typeof cloudcover !== 'number' || !Number.isFinite(cloudcover)) return null;
  return cloudcover < 20 ? 'clear' : cloudcover < 70 ? 'partly' : 'cloudy';
}

type TimelineHour = Record<string, unknown>;
type TimelineDay = { datetime?: unknown; hours?: unknown };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The window's hours from a Timeline response, in time order; hours outside the window are left out. */
export function parseTimeline(json: unknown, w: WeatherWindow): WeatherHours {
  const out: WeatherHours = { time: [], temp: [], sky: [], wind: [], windFrom: [], credit: VISUAL_CROSSING_CREDIT };
  const days = (json as { days?: unknown } | null)?.days;
  if (!Array.isArray(days)) return out;
  const rows: { t: number; hour: TimelineHour }[] = [];
  for (const day of days as TimelineDay[]) {
    if (!Array.isArray(day.hours)) continue;
    for (const hour of day.hours as TimelineHour[]) {
      // With timezone=Z the local date and time are UTC too, should the epoch be missing.
      const epoch = num(hour.datetimeEpoch);
      const t = epoch !== null ? epoch * 1000 : Date.parse(`${String(day.datetime)}T${String(hour.datetime)}Z`);
      if (Number.isFinite(t) && t >= w.from && t <= w.to) rows.push({ t, hour });
    }
  }
  rows.sort((a, b) => a.t - b.t);
  for (const { t, hour } of rows) {
    out.time.push(t);
    out.temp.push(num(hour.temp));
    out.sky.push(skyOfIcon(hour.icon, hour.cloudcover));
    out.wind.push(num(hour.windspeed));
    out.windFrom.push(num(hour.winddir));
  }
  return out;
}
