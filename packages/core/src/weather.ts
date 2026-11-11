// The weather during an outdoor activity, from Open-Meteo's hourly model data: where and when to ask,
// how to read the answer, and what the story shows. The app does the asking (apps/web useWeather.ts) only
// for activities recorded outdoors, and only while the athlete has weather switched on.
//
// Open-Meteo's data is CC BY 4.0, so a story that shows it credits Open-Meteo on its closing card.
// Its free API is for non-commercial use; a paid launch needs one of its API plans.

import type { Activity } from './model';

/** What the sky did, from calm to wild: when it changes during an activity, the wildest wins. */
export const SKIES = ['clear', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'thunder'] as const;
export type Sky = (typeof SKIES)[number];

export const SKY_LABEL: Record<Sky, string> = {
  clear: 'Clear',
  partly: 'Partly cloudy',
  cloudy: 'Cloudy',
  fog: 'Fog',
  drizzle: 'Drizzle',
  rain: 'Rain',
  snow: 'Snow',
  thunder: 'Thunderstorm',
};

/** Hourly readings around an activity, as the weather source gives them. */
export type WeatherHours = {
  /** Each reading's time, ms since the epoch, on the hour. */
  time: number[];
  /** °C, 2 m above the ground. */
  temp: (number | null)[];
  /** WMO weather interpretation code. */
  code: (number | null)[];
  /** km/h, 10 m above the ground. */
  wind: (number | null)[];
  /** Degrees the wind blows from, clockwise from north. */
  windFrom: (number | null)[];
  /** Who the closing card credits for it; null for made-up weather. */
  credit: string | null;
};

/** The weather during one activity, as its story shows it. */
export type Weather = {
  sky: Sky;
  /** The sun was down halfway through, so a clear or partly cloudy sky shows the moon. */
  night: boolean;
  /** °C, averaged over the activity. */
  temp: number;
  /** km/h, averaged over the activity. */
  wind: number;
  /** Degrees the wind blew from, on average; null in a calm. */
  windFrom: number | null;
  credit: string | null;
};

export const OPEN_METEO_CREDIT = 'Weather by Open-Meteo';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Temperature and wind are read this often across the activity, between the hourly readings. */
const SAMPLE_MS = 10 * 60_000;
/** Below this the wind has no direction worth naming. */
const CALM_KMH = 2;
/** Open-Meteo's forecast API keeps about three months of past hours; older days come from its archive. */
const RECENT_DAYS = 80;
const HOURLY = 'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m';

/**
 * Whether the activity was recorded outdoors: it has a GPS track, and it isn't a trainer ride, a treadmill
 * run or a pool swim. Virtual rides have GPS from their game world, but the trainer hint rules them out.
 */
export function isOutdoor(activity: Activity): boolean {
  const h = activity.hints;
  return activity.hasGps && !h.indoor && !h.treadmill && !h.pool;
}

/**
 * Where to ask for the weather: the track point halfway through the activity, rounded to 0.01° (about 1 km).
 * Close enough for the weather, which comes on a coarser grid, and never the athlete's front door.
 */
export function weatherPlace(activity: Activity): { lat: number; lon: number } | null {
  const mid = activity.duration / 2;
  let best: { lat: number; lon: number; dt: number } | null = null;
  for (const p of activity.points) {
    if (p.lat === null || p.lon === null) continue;
    const dt = Math.abs(p.t - mid);
    if (!best || dt < best.dt) best = { lat: p.lat, lon: p.lon, dt };
  }
  if (!best) return null;
  const round = (v: number) => Math.round(v * 100) / 100;
  return { lat: round(best.lat), lon: round(best.lon) };
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Open-Meteo URLs to try in turn for the hours around an activity; none without a GPS track. */
export function weatherUrls(activity: Activity, now = Date.now()): string[] {
  const place = weatherPlace(activity);
  if (!place) return [];
  const start = Date.parse(activity.startTime);
  const end = start + activity.duration * 1000;
  // An hour either side, so the readings bracket the whole activity even across midnight.
  const query =
    `latitude=${place.lat}&longitude=${place.lon}&hourly=${HOURLY}` +
    `&start_date=${isoDay(start - HOUR)}&end_date=${isoDay(end + HOUR)}` +
    '&timezone=GMT&timeformat=unixtime&wind_speed_unit=kmh';
  const forecast = `https://api.open-meteo.com/v1/forecast?${query}`;
  const archive = `https://archive-api.open-meteo.com/v1/archive?${query}`;
  // The archive runs a few days behind; the forecast API only reaches back so far.
  return now - end < RECENT_DAYS * DAY ? [forecast, archive] : [archive];
}

/** Reads an Open-Meteo response with `timeformat=unixtime`. */
export function parseWeatherHours(json: unknown, credit: string | null = OPEN_METEO_CREDIT): WeatherHours {
  const hourly = (json as { hourly?: Record<string, unknown> } | null)?.hourly;
  if (!hourly || !Array.isArray(hourly.time)) throw new Error('No hourly weather in the response.');
  const time = (hourly.time as unknown[]).map((s) => (typeof s === 'number' ? s * 1000 : NaN));
  const series = (key: string) => {
    const values = Array.isArray(hourly[key]) ? (hourly[key] as unknown[]) : [];
    return time.map((_, i) => {
      const v = values[i];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    });
  };
  return {
    time,
    temp: series('temperature_2m'),
    code: series('weather_code'),
    wind: series('wind_speed_10m'),
    windFrom: series('wind_direction_10m'),
    credit,
  };
}

/** The sky a WMO weather code describes; null for codes that name no weather. */
export function skyOf(code: number): Sky | null {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'thunder';
  return null;
}

/** A reading at `t`, straight between the hours either side of it; null where either is missing. */
function between(time: number[], values: (number | null)[], t: number): number | null {
  let i = 0;
  while (i < time.length && time[i] < t) i++;
  if (i < time.length && time[i] === t) return values[i];
  if (i === 0 || i === time.length) return null;
  const a = values[i - 1];
  const b = values[i];
  if (a === null || b === null) return null;
  return a + ((b - a) * (t - time[i - 1])) / (time[i] - time[i - 1]);
}

/** Index of the reading closest in time to `t`. */
function nearest(time: number[], t: number): number {
  let best = 0;
  for (let i = 1; i < time.length; i++) if (Math.abs(time[i] - t) < Math.abs(time[best] - t)) best = i;
  return best;
}

/**
 * The weather during an activity (or one leg of a race, cut out with legActivity): temperature and wind
 * averaged over it, and the wildest sky of the hours it touched, so a shower in its last hour shows as rain.
 * Null when the readings don't cover it.
 */
export function weatherDuring(hours: WeatherHours, activity: Activity): Weather | null {
  if (hours.time.length === 0) return null;
  const start = Date.parse(activity.startTime);
  const end = start + Math.max(0, activity.duration) * 1000;
  const samples = Math.max(1, Math.ceil((end - start) / SAMPLE_MS));
  let temp = 0;
  let temps = 0;
  let wind = 0;
  let winds = 0;
  // The wind's direction averages as a vector, so north-west and north-east make north.
  let east = 0;
  let north = 0;
  for (let k = 0; k <= samples; k++) {
    const t = start + ((end - start) * k) / samples;
    const c = between(hours.time, hours.temp, t);
    if (c !== null) {
      temp += c;
      temps++;
    }
    const w = between(hours.time, hours.wind, t);
    if (w !== null) {
      wind += w;
      winds++;
      const from = hours.windFrom[nearest(hours.time, t)];
      if (from !== null) {
        east += w * Math.sin((from * Math.PI) / 180);
        north += w * Math.cos((from * Math.PI) / 180);
      }
    }
  }
  if (temps === 0) return null;

  // The hours nearest the activity: those within half an hour of it.
  let sky: Sky | null = null;
  for (let i = 0; i < hours.time.length; i++) {
    const code = hours.code[i];
    if (hours.time[i] < start - HOUR / 2 || hours.time[i] >= end + HOUR / 2 || code === null) continue;
    const s = skyOf(code);
    if (s && (!sky || SKIES.indexOf(s) > SKIES.indexOf(sky))) sky = s;
  }
  if (!sky) {
    const code = hours.code[nearest(hours.time, (start + end) / 2)];
    sky = code === null ? null : skyOf(code);
  }

  const avgWind = winds ? wind / winds : 0;
  const place = weatherPlace(activity);
  return {
    sky: sky ?? 'clear',
    night: place ? sunAltitude(place.lat, place.lon, (start + end) / 2) < SUNSET_ALTITUDE : false,
    temp: temp / temps,
    wind: avgWind,
    windFrom: avgWind < CALM_KMH || (east === 0 && north === 0) ? null : compassDegrees(east, north),
    credit: hours.credit,
  };
}

const compassDegrees = (east: number, north: number) => ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;

/** The sun's centre is this far below the horizon at sunset, refraction and its radius included. */
const SUNSET_ALTITUDE = -0.833;

/** The sun's height above the horizon in degrees, at `ms` over `lat`, `lon`; the low-precision almanac formulae (about 1°). */
export function sunAltitude(lat: number, lon: number, ms: number): number {
  const rad = Math.PI / 180;
  const d = ms / DAY - 10957.5; // Days since J2000.0.
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const ecliptic = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const tilt = (23.439 - 0.00000036 * d) * rad;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic));
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic));
  const siderealHours = 18.697374558 + 24.06570982441908 * d;
  const hourAngle = (siderealHours * 15 + lon) * rad - rightAscension;
  const altitude = Math.asin(
    Math.sin(lat * rad) * Math.sin(declination) + Math.cos(lat * rad) * Math.cos(declination) * Math.cos(hourAngle),
  );
  return altitude / rad;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** Eight-point compass name for a bearing in degrees. */
export const compassPoint = (degrees: number) => COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];

/** "18°C" and "WIND 12 KM/H NW" (or "CALM"), as the story prints them. */
export function weatherText(w: Weather): { temp: string; wind: string } {
  const kmh = Math.round(w.wind);
  return {
    // `|| 0` keeps a reading just below zero from printing as "-0".
    temp: `${Math.round(w.temp) || 0}°C`,
    wind: kmh < CALM_KMH ? 'CALM' : `WIND ${kmh} KM/H${w.windFrom === null ? '' : ` ${compassPoint(w.windFrom)}`}`,
  };
}
