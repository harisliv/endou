// The weather during an outdoor activity, for the story's weather line, from Visual Crossing (free for
// commercial use). The browser sends only the hours and a place rounded to about a kilometre, never the
// track; Visual Crossing sees our server, not the athlete. Nothing is stored. Without VISUAL_CROSSING_API_KEY
// in the Convex environment, stories simply go without weather.

import type { WeatherHours, WeatherWindow } from '@endou/core/weather';
import { v } from 'convex/values';
import { action } from './_generated/server';
import { limits } from './limits';
import { parseTimeline, timelineUrl } from './lib/visualCrossing';
import { requireUser } from './users';

const HOUR = 3_600_000;
/** The most hours one story asks about: a day and a half, for the longest single-day events. */
const MAX_HOURS = 37;
/** Visual Crossing's history starts in 1970. */
const EARLIEST = Date.UTC(1970, 0, 1);

/** The window as asked, snapped to whole hours and the place rounded again; null when it isn't one we'd ask about. */
export function checkedWindow({ lat, lon, from, to }: WeatherWindow, now = Date.now()): WeatherWindow | null {
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  const start = Math.floor(from / HOUR) * HOUR;
  const end = Math.ceil(to / HOUR) * HOUR;
  if (!(start >= EARLIEST && end >= start && end <= now + HOUR)) return null;
  if ((end - start) / HOUR + 1 > MAX_HOURS) return null;
  const round = (n: number) => Math.round(n * 100) / 100;
  return { lat: round(lat), lon: round(lon), from: start, to: end };
}

/** Hourly weather for a window, or null: not configured, refused, over the daily allowance, or no answer. */
export const hours = action({
  args: { lat: v.number(), lon: v.number(), from: v.number(), to: v.number() },
  handler: async (ctx, args): Promise<WeatherHours | null> => {
    const user = await requireUser(ctx);
    const key = process.env.VISUAL_CROSSING_API_KEY;
    if (!key) return null;
    const w = checkedWindow(args);
    if (!w) return null;
    // Visual Crossing bills a record per hour.
    const count = (w.to - w.from) / HOUR + 1;
    for (const [name, k] of [
      ['weatherHoursPerUser', user._id],
      ['weatherHoursDaily', undefined],
    ] as const) {
      if (!(await limits.limit(ctx, name, { count, key: k })).ok) return null;
    }
    let res: Response;
    try {
      res = await fetch(timelineUrl(w, key));
    } catch {
      return null;
    }
    if (!res.ok) {
      console.warn(`Visual Crossing answered ${res.status}`);
      return null;
    }
    const json: unknown = await res.json();
    // What it billed, to check against the hours asked for (never the place: that stays out of the logs).
    console.log(
      `Visual Crossing: ${count} hours asked, query cost ${String((json as { queryCost?: unknown }).queryCost)}`,
    );
    const out = parseTimeline(json, w);
    return out.time.length ? out : null;
  },
});
