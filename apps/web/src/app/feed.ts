// Where the activity list and streams come from: Strava through Convex, or the made-up demo activities.
// The weather comes with them: from Visual Crossing through Convex for Strava activities, made up for the demo ones.

import type { Activity } from '@endou/core/model';
import { buildActivity, sportLabel } from '@endou/core/strava/group';
import type { StravaActivity, StravaStreams } from '@endou/core/strava/types';
import { isOutdoor, type WeatherHours } from '@endou/core/weather';
import { sportIconOf, type SportIconName } from './SportIcon';

export type ActivityFeed = {
  list(page: number): Promise<{ activities: StravaActivity[]; hasMore: boolean }>;
  streams(id: number): Promise<StravaStreams>;
  /** Hourly weather around an outdoor activity, or null when there is none to be had. */
  weather(activity: Activity): Promise<WeatherHours | null>;
};

/** A story's activity, with what the stage shows about it and the Strava ids it came from (none for the sample). */
export type Picked = {
  key: string;
  activity: Activity;
  name: string;
  title: string;
  icon: SportIconName;
  ids: number[];
  /** Looks up the weather during the activity; null when it wasn't outdoors. */
  weather: (() => Promise<WeatherHours | null>) | null;
};

export const demoFeed: ActivityFeed = {
  list: async () => (await import('@endou/story/strava/demo')).demoActivities(),
  streams: async (id) => (await import('@endou/story/strava/demo')).demoStreams(id),
  weather: async (activity) => (await import('@endou/story/strava/demo')).demoWeather(activity),
};

/** One activity, or back-to-back ones joined into a race. */
export async function pickActivities(feed: ActivityFeed, list: StravaActivity[]): Promise<Picked> {
  const streams = await Promise.all(list.map((a) => feed.streams(a.id)));
  const activity = buildActivity(list.map((summary, i) => ({ summary, streams: streams[i] })));
  return {
    key: list.map((a) => a.id).join('+'),
    activity,
    name: `strava-${list[0].start.slice(0, 10)}`,
    title: list.length > 1 ? list.map((a) => sportLabel(a.sportType)).join(' → ') : list[0].name,
    icon: sportIconOf(list),
    ids: list.map((a) => a.id),
    weather: isOutdoor(activity) ? () => feed.weather(activity) : null,
  };
}

export const SAMPLE_KEY = 'sample';

/** Until the athlete picks an activity, a made-up run plays behind the list (no Strava calls). */
export async function loadSample(): Promise<Picked> {
  const { activities } = await demoFeed.list(1);
  const summary = activities.find((a) => a.name === 'Morning Run') ?? activities[0];
  const picked = await pickActivities(demoFeed, [summary]);
  return { ...picked, key: SAMPLE_KEY, name: 'endou-sample', title: 'Sample story', ids: [] };
}
