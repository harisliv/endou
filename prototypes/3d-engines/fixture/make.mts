// Builds race.json: the demo triathlon, its made-up weather and the map sketch, so every prototype draws the same input.
// Run from the repo root: pnpm dlx tsx prototypes/3d-engines/fixture/make.mts
import { writeFileSync } from 'node:fs';
import { buildActivity } from '../../../packages/core/src/strava/group';
import { legActivity } from '../../../packages/core/src/model';
import { weatherDuring, weatherText } from '../../../packages/core/src/weather';
import { demoActivities, demoStreams, demoWeather } from '../../../packages/story/src/strava/demo';
import { buildStoryMap } from '../../../packages/story/src/map/buildMap';

const { activities } = await demoActivities();
const parts = [];
for (const summary of activities.filter((a) => a.name.startsWith('Triathlon')).sort((a, b) => a.start.localeCompare(b.start)))
  parts.push({ summary, streams: await demoStreams(summary.id) });
const activity = buildActivity(parts);
const hours = demoWeather(activity);
const weather = weatherDuring(hours, activity);
const legWeather = activity.legs.map((_, i) => weatherDuring(hours, legActivity(activity, i)));
const map = await buildStoryMap(activity, {
  width: 1080,
  height: 1920,
  routeBox: [[120, 520], [960, 1320]],
  labelBox: [[80, 400], [1000, 1500]],
  areaLevel: 'city',
  trimMeters: 0,
  basemap: false,
  sketch: { cover: () => ({ x0: -1080, y0: -960, x1: 2160, y1: 2880 }) },
});
const out = { activity, weather, weatherText: weather && weatherText(weather), legWeather, map: { xs: map.xs, ys: map.ys, areaName: map.areaName, sketch: map.sketch } };
writeFileSync(new URL('./race.json', import.meta.url), JSON.stringify(out));
console.log(activity.legs, weather, map.areaName, map.sketch?.lines.length, map.sketch?.labels.length, activity.points.length, Object.keys(activity.points[0]));
