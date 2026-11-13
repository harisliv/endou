// The weather action against an in-memory Convex with Visual Crossing mocked.

import rateLimiter from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test';
import { api } from './_generated/api';
import { parseTimeline, skyOfIcon, timelineUrl, VISUAL_CROSSING_CREDIT } from './lib/visualCrossing';
import schema from './schema';
import { checkedWindow } from './weather';

const modules = import.meta.glob('./**/*.ts');

const HOUR = 3_600_000;
const FROM = Date.parse('2026-10-14T07:00:00Z');
/** A morning run in Athens: 07:00 to 09:00 UTC, three hours. */
const WINDOW = { lat: 37.97, lon: 23.74, from: FROM, to: FROM + 2 * HOUR };

/** A Timeline answer in Visual Crossing's shape: days, each with its hours. */
function timeline(from: number, count: number) {
  const hours = Array.from({ length: count }, (_, i) => {
    const t = from + i * HOUR;
    return {
      datetime: new Date(t).toISOString().slice(11, 19),
      datetimeEpoch: t / 1000,
      temp: 18 + i,
      windspeed: 12,
      winddir: 315,
      cloudcover: 40,
      icon: i === 1 ? 'showers-day' : 'partly-cloudy-day',
      conditions: 'Partially cloudy',
    };
  });
  return { queryCost: count, resolvedAddress: '37.97,23.74', days: [{ datetime: '2026-10-14', hours }] };
}

let asked: string[];

beforeEach(() => {
  asked = [];
  vi.stubEnv('VISUAL_CROSSING_API_KEY', 'vc-key');
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input);
    asked.push(url);
    if (!url.startsWith('https://weather.visualcrossing.com/')) throw new Error(`Unexpected fetch ${url}`);
    if (url.includes('/2025-')) return new Response('Bad API key', { status: 401 });
    return Response.json(timeline(FROM, 3));
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const ann = t.withIdentity({ subject: 'user_ann', email: 'ann@example.com', name: 'ann' });
  return { t, ann };
}

describe('weather.hours', () => {
  test('asks Visual Crossing for the window and returns its hours with the credit', async () => {
    const { ann } = setup();
    await ann.mutation(api.users.ensure, {});
    const h = await ann.action(api.weather.hours, WINDOW);
    expect(h).toEqual({
      time: [FROM, FROM + HOUR, FROM + 2 * HOUR],
      temp: [18, 19, 20],
      sky: ['partly', 'rain', 'partly'],
      wind: [12, 12, 12],
      windFrom: [315, 315, 315],
      credit: VISUAL_CROSSING_CREDIT,
    });
    expect(asked).toHaveLength(1);
    const url = new URL(asked[0]);
    expect(url.pathname).toBe(
      '/VisualCrossingWebServices/rest/services/timeline/37.97,23.74/2026-10-14T07:00:00/2026-10-14T09:00:00',
    );
    expect(url.searchParams.get('key')).toBe('vc-key');
    expect(url.searchParams.get('timezone')).toBe('Z');
    expect(url.searchParams.get('unitGroup')).toBe('metric');
  });

  test('signed out is refused', async () => {
    const { t } = setup();
    await expect(t.action(api.weather.hours, WINDOW)).rejects.toThrow(/Not signed in/);
    expect(asked).toHaveLength(0);
  });

  test('without a key there is no weather, and no request', async () => {
    vi.stubEnv('VISUAL_CROSSING_API_KEY', '');
    const { ann } = setup();
    await ann.mutation(api.users.ensure, {});
    expect(await ann.action(api.weather.hours, WINDOW)).toBeNull();
    expect(asked).toHaveLength(0);
  });

  test('a refused request is no weather, not an error', async () => {
    const { ann } = setup();
    await ann.mutation(api.users.ensure, {});
    const from = Date.parse('2025-06-01T07:00:00Z');
    expect(await ann.action(api.weather.hours, { ...WINDOW, from, to: from + HOUR })).toBeNull();
  });

  test('one athlete gets 120 hours an hour, then waits', async () => {
    const { ann } = setup();
    await ann.mutation(api.users.ensure, {});
    // 37 hours each: three fit in 120, the fourth doesn't.
    const day = { ...WINDOW, to: FROM + 36 * HOUR - 1 };
    for (let i = 0; i < 3; i++) expect(await ann.action(api.weather.hours, day)).not.toBeNull();
    expect(await ann.action(api.weather.hours, day)).toBeNull();
    expect(asked).toHaveLength(3);
  });
});

describe('checkedWindow', () => {
  const now = FROM + 10 * HOUR;
  test('snaps to whole hours and rounds the place again', () => {
    expect(checkedWindow({ lat: 37.97149, lon: 23.73651, from: FROM + 600_000, to: FROM + HOUR + 1 }, now)).toEqual({
      lat: 37.97,
      lon: 23.74,
      from: FROM,
      to: FROM + 2 * HOUR,
    });
  });
  test('refuses what no story would ask for', () => {
    expect(checkedWindow({ ...WINDOW, lat: 91 }, now)).toBeNull();
    expect(checkedWindow({ ...WINDOW, from: WINDOW.to, to: WINDOW.from }, now)).toBeNull();
    expect(checkedWindow({ ...WINDOW, to: FROM + 40 * HOUR }, FROM + 50 * HOUR)).toBeNull();
    expect(checkedWindow({ ...WINDOW, from: now + 5 * HOUR, to: now + 6 * HOUR }, now)).toBeNull();
  });
});

describe('Visual Crossing', () => {
  test('the URL never carries anything but the window and the key', () => {
    const url = timelineUrl(WINDOW, 'k');
    expect(url).toContain('/timeline/37.97,23.74/2026-10-14T07:00:00/2026-10-14T09:00:00?');
  });

  test('hours outside the window are left out, and a missing epoch reads the UTC date and time', () => {
    const answer = timeline(FROM - HOUR, 5);
    delete (answer.days[0].hours[1] as { datetimeEpoch?: number }).datetimeEpoch;
    const h = parseTimeline(answer, WINDOW);
    expect(h.time).toEqual([FROM, FROM + HOUR, FROM + 2 * HOUR]);
    expect(h.temp).toEqual([19, 20, 21]);
  });

  test('an answer without days has no hours', () => {
    expect(parseTimeline({ errorCode: 999 }, WINDOW).time).toEqual([]);
  });

  test('every icon set reads as our skies', () => {
    expect(
      [
        'clear-night',
        'partly-cloudy-day',
        'cloudy',
        'fog',
        'rain',
        'showers-night',
        'snow-showers-day',
        'sleet',
        'thunder-rain',
        'thunder-showers-day',
      ].map((i) => skyOfIcon(i, null)),
    ).toEqual(['clear', 'partly', 'cloudy', 'fog', 'rain', 'rain', 'snow', 'snow', 'thunder', 'thunder']);
    expect([skyOfIcon('wind', 10), skyOfIcon('wind', 50), skyOfIcon('wind', 90), skyOfIcon('wind', null)]).toEqual([
      'clear',
      'partly',
      'cloudy',
      null,
    ]);
  });
});
