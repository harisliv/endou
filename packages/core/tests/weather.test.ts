import { describe, expect, test } from 'vite-plus/test';
import { legActivity } from '../src/model';
import { buildActivity } from '../src/strava/group';
import {
  compassPoint,
  isOutdoor,
  OPEN_METEO_CREDIT,
  parseWeatherHours,
  skyOf,
  sunAltitude,
  weatherDuring,
  weatherPlace,
  weatherText,
  weatherUrls,
  type Weather,
  type WeatherHours,
} from '../src/weather';
import { weatherIcon } from '../src/weatherIcons';
import { steady, summary } from './fixtures';

const ATHENS: [number, number] = [37.97149, 23.73651];
/** 10:00 in Athens: the sun is well up. */
const MORNING = '2026-10-14T07:00:00Z';

/** An hour-long outdoor run from `start`, one point a second. */
const outdoorRun = (start = MORNING, over = {}) =>
  buildActivity([
    { summary: summary({ start, elapsed: 3601, hasGps: true, ...over }), streams: steady(3600, 3, ATHENS) },
  ]);

/** A URL's host and query, without the DOM's URL (core keeps to plain ES). */
const host = (url: string) => url.split('/')[2];
const query = (url: string) =>
  Object.fromEntries(
    url
      .split('?')[1]
      .split('&')
      .map((kv) => kv.split('=') as [string, string]),
  );

/** Hourly readings from `from` (ISO), one per entry. */
function hours(from: string, rows: { temp: number | null; code: number | null; wind: number; from: number }[]) {
  const t0 = Date.parse(from);
  return {
    time: rows.map((_, i) => t0 + i * 3_600_000),
    temp: rows.map((r) => r.temp),
    code: rows.map((r) => r.code),
    wind: rows.map((r) => r.wind),
    windFrom: rows.map((r) => r.from),
    credit: OPEN_METEO_CREDIT,
  } satisfies WeatherHours;
}

describe('isOutdoor', () => {
  test('a run with a GPS track is outdoors', () => {
    expect(isOutdoor(outdoorRun())).toBe(true);
  });
  test('trainer, virtual and GPS-less sessions are not', () => {
    expect(isOutdoor(outdoorRun(MORNING, { sportType: 'VirtualRun' }))).toBe(false);
    const zwift = buildActivity([
      {
        summary: summary({ start: MORNING, elapsed: 3601, sportType: 'VirtualRide', hasGps: true }),
        streams: steady(3600, 9, [-11.6, 166.9]),
      },
    ]);
    expect(isOutdoor(zwift)).toBe(false);
    const pool = buildActivity([
      { summary: summary({ start: MORNING, elapsed: 1801, sportType: 'Swim' }), streams: steady(1800, 1) },
    ]);
    expect(isOutdoor(pool)).toBe(false);
  });
});

describe('where and when to ask', () => {
  test('the place is the point halfway through, rounded to about a kilometre', () => {
    const place = weatherPlace(outdoorRun())!;
    // Halfway is 5.4 km east of the start along the fixture's line of latitude.
    expect(place).toEqual({ lat: 37.97, lon: Math.round((ATHENS[1] + 5400 / 88_000) * 100) / 100 });
  });

  test('a recent activity asks the forecast API first, then the archive, for the days around it', () => {
    const urls = weatherUrls(outdoorRun('2026-10-14T23:30:00Z'), Date.parse('2026-10-20T00:00:00Z'));
    expect(urls.map(host)).toEqual(['api.open-meteo.com', 'archive-api.open-meteo.com']);
    const q = query(urls[0]);
    expect(q.start_date).toBe('2026-10-14');
    // It ends after midnight, so the next day is asked for too.
    expect(q.end_date).toBe('2026-10-15');
    expect(q.timezone).toBe('GMT');
    expect(q.timeformat).toBe('unixtime');
    expect(q.latitude).toBe('37.97');
  });

  test('an old activity asks the archive only', () => {
    const urls = weatherUrls(outdoorRun('2024-05-01T07:00:00Z'), Date.parse('2026-10-20T00:00:00Z'));
    expect(urls.map(host)).toEqual(['archive-api.open-meteo.com']);
  });

  test('without a GPS track there is nowhere to ask about', () => {
    const indoor = buildActivity([{ summary: summary({ start: MORNING, elapsed: 61 }), streams: steady(60, 3) }]);
    expect(weatherUrls(indoor)).toEqual([]);
  });
});

describe('parseWeatherHours', () => {
  test('reads unix seconds as milliseconds and keeps gaps as null', () => {
    const h = parseWeatherHours({
      hourly: {
        time: [1_760_425_200, 1_760_428_800],
        temperature_2m: [18.2, null],
        weather_code: [2, 61],
        wind_speed_10m: [11, 14],
        wind_direction_10m: [315, 330],
      },
    });
    expect(h.time).toEqual([1_760_425_200_000, 1_760_428_800_000]);
    expect(h.temp).toEqual([18.2, null]);
    expect(h.code).toEqual([2, 61]);
    expect(h.credit).toBe(OPEN_METEO_CREDIT);
  });
  test('an error answer throws', () => {
    expect(() => parseWeatherHours({ error: true, reason: 'Parameter start_date is out of range' })).toThrow();
  });
});

describe('weatherDuring', () => {
  test('averages the temperature across the activity, between the hours', () => {
    // 07:00 → 08:00 warms from 16 to 20 °C: the hour's average is 18.
    const h = hours('2026-10-14T06:00:00Z', [
      { temp: 14, code: 0, wind: 10, from: 0 },
      { temp: 16, code: 0, wind: 10, from: 0 },
      { temp: 20, code: 0, wind: 10, from: 0 },
      { temp: 21, code: 0, wind: 10, from: 0 },
    ]);
    const w = weatherDuring(h, outdoorRun())!;
    expect(w.temp).toBeCloseTo(18, 1);
    expect(w.wind).toBeCloseTo(10, 5);
    expect(w.sky).toBe('clear');
    expect(w.night).toBe(false);
    expect(w.credit).toBe(OPEN_METEO_CREDIT);
  });

  test('the wildest sky of the hours it touched wins', () => {
    const h = hours('2026-10-14T06:00:00Z', [
      { temp: 15, code: 95, wind: 5, from: 0 },
      { temp: 15, code: 2, wind: 5, from: 0 },
      { temp: 15, code: 63, wind: 5, from: 0 },
      { temp: 15, code: 99, wind: 5, from: 0 },
    ]);
    // 07:00 to 08:00 touches the 07:00 and 08:00 hours, not the thunder either side.
    expect(weatherDuring(h, outdoorRun())!.sky).toBe('rain');
  });

  test('the wind direction averages as a vector', () => {
    const h = hours('2026-10-14T06:00:00Z', [
      { temp: 15, code: 0, wind: 12, from: 300 },
      { temp: 15, code: 0, wind: 12, from: 300 },
      { temp: 15, code: 0, wind: 12, from: 60 },
      { temp: 15, code: 0, wind: 12, from: 60 },
    ]);
    // Half the samples from WNW, half from ENE: from the north overall, never from the south.
    const w = weatherDuring(h, outdoorRun())!;
    expect(compassPoint(w.windFrom!)).toBe('N');
  });

  test('a calm has no direction', () => {
    const h = hours('2026-10-14T06:00:00Z', [
      { temp: 15, code: 0, wind: 1, from: 90 },
      { temp: 15, code: 0, wind: 1, from: 90 },
      { temp: 15, code: 0, wind: 1, from: 90 },
    ]);
    expect(weatherDuring(h, outdoorRun())!.windFrom).toBeNull();
  });

  test('after dark a clear sky shows the moon', () => {
    // 21:00 in Athens.
    const h = hours('2026-10-14T17:00:00Z', [
      { temp: 15, code: 1, wind: 5, from: 0 },
      { temp: 15, code: 1, wind: 5, from: 0 },
      { temp: 15, code: 1, wind: 5, from: 0 },
    ]);
    const w = weatherDuring(h, outdoorRun('2026-10-14T18:00:00Z'))!;
    expect(w.night).toBe(true);
    expect(weatherIcon(w)).toBe('moon');
  });

  test('one leg of a race reads the hours of that leg', () => {
    const t0 = Date.parse(MORNING);
    const race = buildActivity([
      { summary: summary({ start: MORNING, elapsed: 3601, hasGps: true }), streams: steady(3600, 3, ATHENS) },
      {
        summary: summary({ start: new Date(t0 + 2 * 3_600_000).toISOString(), elapsed: 3601, hasGps: true }),
        streams: steady(3600, 3, ATHENS),
      },
    ]);
    const h = hours('2026-10-14T06:00:00Z', [
      { temp: 10, code: 0, wind: 5, from: 0 },
      { temp: 10, code: 0, wind: 5, from: 0 },
      { temp: 10, code: 0, wind: 5, from: 0 },
      { temp: 20, code: 0, wind: 5, from: 0 },
      { temp: 20, code: 0, wind: 5, from: 0 },
      { temp: 20, code: 0, wind: 5, from: 0 },
    ]);
    const second = race.legs.findIndex((l, i) => i > 0 && l.kind === 'run');
    expect(weatherDuring(h, legActivity(race, 0))!.temp).toBeCloseTo(10, 2);
    expect(weatherDuring(h, legActivity(race, second))!.temp).toBeCloseTo(20, 2);
  });

  test('null when the readings miss the activity', () => {
    const h = hours('2026-10-15T06:00:00Z', [
      { temp: 15, code: 0, wind: 5, from: 0 },
      { temp: 15, code: 0, wind: 5, from: 0 },
    ]);
    expect(weatherDuring(h, outdoorRun())).toBeNull();
    expect(weatherDuring({ ...h, time: [], temp: [], code: [], wind: [], windFrom: [] }, outdoorRun())).toBeNull();
  });
});

test('skyOf reads the WMO codes', () => {
  expect([0, 1, 2, 3, 45, 53, 61, 81, 66, 73, 86, 95].map(skyOf)).toEqual([
    'clear',
    'clear',
    'partly',
    'cloudy',
    'fog',
    'drizzle',
    'rain',
    'rain',
    'rain',
    'snow',
    'snow',
    'thunder',
  ]);
  expect(skyOf(42)).toBeNull();
});

test('sunAltitude: overhead at an equinox noon on the equator, below the horizon at midnight', () => {
  expect(sunAltitude(0, 0, Date.parse('2026-03-20T12:07:00Z'))).toBeGreaterThan(85);
  expect(sunAltitude(0, 0, Date.parse('2026-03-20T00:07:00Z'))).toBeLessThan(-85);
  // Athens, mid-October: about 30° up at 10:00 local time, set by 21:00.
  expect(sunAltitude(37.97, 23.74, Date.parse(MORNING))).toBeGreaterThan(20);
  expect(sunAltitude(37.97, 23.74, Date.parse('2026-10-14T18:00:00Z'))).toBeLessThan(-10);
});

describe('weatherText', () => {
  const w: Weather = { sky: 'clear', night: false, temp: 17.6, wind: 12.4, windFrom: 310, credit: null };
  test('rounds the temperature and names the wind', () => {
    expect(weatherText(w)).toEqual({ temp: '18°C', wind: 'WIND 12 KM/H NW' });
  });
  test('a calm, and never "-0"', () => {
    expect(weatherText({ ...w, temp: -0.3, wind: 1, windFrom: null })).toEqual({ temp: '0°C', wind: 'CALM' });
  });
});

test('weatherIcon follows the sky', () => {
  expect(weatherIcon({ sky: 'partly', night: false })).toBe('cloud-sun');
  expect(weatherIcon({ sky: 'partly', night: true })).toBe('cloud-moon');
  expect(weatherIcon({ sky: 'rain', night: true })).toBe('cloud-rain');
  expect(weatherIcon({ sky: 'drizzle', night: false })).toBe('cloud-rain');
});
