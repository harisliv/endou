// Where the activity list and streams come from: Strava through Convex, or the made-up demo activities.

import type { Activity } from '@endou/core/model';
import { buildActivity, sportLabel } from '@endou/core/strava/group';
import type { StravaActivity, StravaStreams } from '@endou/core/strava/types';
import { sportIconOf, type SportIconName } from './SportIcon';

export type ActivityFeed = {
  list(page: number): Promise<{ activities: StravaActivity[]; hasMore: boolean }>;
  streams(id: number): Promise<StravaStreams>;
};

/** A story's activity, with what the stage shows about it and the Strava ids it came from (none for the sample). */
export type Picked = {
  key: string;
  activity: Activity;
  name: string;
  title: string;
  icon: SportIconName;
  ids: number[];
};

export const demoFeed: ActivityFeed = {
  list: async () => (await import('@endou/story/strava/demo')).demoActivities(),
  streams: async (id) => (await import('@endou/story/strava/demo')).demoStreams(id),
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
