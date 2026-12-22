// Development only: builds a story from the demo activities by name, so the port can be checked
// against the old app still for still (the old app has the same function in legacy/src/lab.ts).

import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_3D, familyFor, isTriathlon, openingStory, type View } from '@endou/core/story/select';
import { themeFor } from '@endou/core/story/themes';
import type { StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { demoActivities, demoStreams } from '@endou/story/strava/demo';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { buildRouteMap, lapStory, routeStory, type Story } from '@endou/story/story/Story';

export type LabParams = {
  /** Demo activity name; "Triathlon" joins the three triathlon parts. */
  demo: string;
  view?: View;
  leg?: number;
  threeD?: boolean | 'atlas';
  themeId?: string;
  length: StoryLength;
};

export async function labActivity(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const picked =
    name === 'Triathlon'
      ? activities.filter((a) => a.name.startsWith('Triathlon '))
      : activities.filter((a) => a.name === name);
  if (!picked.length) throw new Error(`No demo activity "${name}"`);
  return buildActivity(
    await Promise.all(picked.map(async (summary) => ({ summary, streams: await demoStreams(summary.id) }))),
  );
}

export async function labStory(p: LabParams): Promise<Story> {
  const activity = await labActivity(p.demo);
  const opening = openingStory(activity);
  const view = p.view ?? opening.view;
  const options = { length: p.length, showHr: true, maxHr: Math.max(DEFAULT_MAX_HR, activity.maxHr ?? 0) };
  if (view !== 'route') {
    const theme = themeFor(familyFor(view, null)!, p.themeId);
    await loadThemeFonts(theme);
    return lapStory(activity, view, 25, { ...options, theme });
  }
  const leg = p.leg ?? opening.routeLeg!;
  const race = p.threeD && p.leg === undefined && isTriathlon(activity);
  const routeActivity = !race && activity.legs.length > 1 ? legActivity(activity, leg) : activity;
  const picked = themeFor(familyFor(null, activity.legs[leg].kind)!, p.themeId);
  const theme = p.threeD ? { ...picked, layout: p.threeD === 'atlas' ? ('atlas' as const) : DEFAULT_3D } : picked;
  await loadThemeFonts(theme);
  const map = await buildRouteMap(routeActivity, theme, { areaLevel: 'city', trimMeters: 200, splitBy: 'distance' });
  return routeStory(routeActivity, map, 'distance', { ...options, theme });
}
