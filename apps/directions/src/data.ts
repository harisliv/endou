// The demo run every design direction draws: the "Morning Run" demo activity (an 8.4 km road loop with GPS,
// altitude and heart rate), built the way the app builds a Strava activity and summarised into plain numbers
// and strings (RunData in packages/engine/src/stories/directions/_types.ts). Demo data only; nothing here
// touches Strava or Open-Meteo.
//
// It lives in the harness, not the engine: the demo activities come from @endou/core/strava/demo, and the engine's
// stories never import demo data.

import { garminCredit, movingAt } from '@endou/core/model';
import { computeSplits, elevationProfile } from '@endou/core/splits';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { activityTitle } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { SKY_LABEL, weatherDuring, weatherText } from '@endou/core/weather';
import { WEATHER_ICONS, weatherIcon } from '@endou/core/weatherIcons';
import { pathAbs } from '@endou/engine/pathAbs';
import type { RoutePoint, RunData, Split } from '@endou/engine/stories/directions/_types';
import { demoActivities, demoStreams, demoWeather } from '@endou/core/strava/demo';

export const DEMO_RUN = 'Morning Run';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEPT', 'OCT', 'NOV', 'DEC'];
const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const EARTH_M_PER_DEG = 111_320;

export async function runData(): Promise<RunData> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === DEMO_RUN);
  if (!summary) throw new Error(`No demo activity "${DEMO_RUN}"`);
  const activity = buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
  const pts = activity.points;
  if (!pts.every((p) => p.lat !== null && p.lon !== null)) throw new Error(`"${DEMO_RUN}" has points without GPS`);

  // ----- route: equirectangular around the middle of the route's box, north up, longer side 1 -----
  const lats = pts.map((p) => p.lat!);
  const lons = pts.map((p) => p.lon!);
  const lat0 = Math.min(...lats);
  const lat1 = Math.max(...lats);
  const lon0 = Math.min(...lons);
  const lon1 = Math.max(...lons);
  const k = Math.cos((((lat0 + lat1) / 2) * Math.PI) / 180);
  const wM = (lon1 - lon0) * k * EARTH_M_PER_DEG;
  const hM = (lat1 - lat0) * EARTH_M_PER_DEG;
  const metersPerUnit = Math.max(wM, hM);
  const points: RoutePoint[] = pts.map((p) => ({
    x: ((p.lon! - lon0) * k * EARTH_M_PER_DEG) / metersPerUnit,
    y: ((lat1 - p.lat!) * EARTH_M_PER_DEG) / metersPerUnit,
    t: p.t,
    moving: movingAt(activity, p.t),
    dist: p.dist,
    alt: p.alt,
    speed: p.speed,
    pace: p.speed >= 0.5 ? 1000 / p.speed : null,
    hr: p.hr,
  }));

  // ----- elevation -----
  const elev = elevationProfile(pts);
  const elevation = elev.has ? Array.from(elev.alt, (alt, i) => ({ dist: pts[i].dist, alt })) : null;
  const elevationRange = elevation
    ? { min: Math.min(...elevation.map((e) => e.alt)), max: Math.max(...elevation.map((e) => e.alt)) }
    : null;
  const gain = elev.has ? Math.round(elev.gain[pts.length - 1]) : null;
  const loss = elev.has ? Math.round(elev.loss[pts.length - 1]) : null;

  // ----- per-km splits -----
  const splits: Split[] = computeSplits(activity, 'distance').map((s, i) => {
    const time = s.end - s.start;
    const pace = formatPace('run', s.speed);
    return {
      index: i + 1,
      label: s.label,
      distance: s.distance,
      time,
      pace: s.distance > 0 ? (time / s.distance) * 1000 : 0,
      paceText: `${pace.value}${pace.unit}`,
      avgHr: s.avgHr,
      gain: s.gain === null ? null : Math.round(s.gain),
      loss: s.loss === null ? null : Math.round(s.loss),
      elevationChange: elev.has ? Math.round(elev.alt[s.lastPoint - 1] - elev.alt[s.firstPoint]) : null,
      firstPoint: s.firstPoint,
      lastPoint: s.lastPoint,
      start: s.start,
      end: s.end,
    };
  });

  // ----- totals -----
  const speed = activity.moving > 0 ? activity.distance / activity.moving : 0;
  const start = new Date(activity.startTime);
  const hours = activity.moving >= 3600;

  // ----- made-up weather, as the app would print it -----
  const w = weatherDuring(demoWeather(activity), activity);

  return {
    activity,
    title: summary.name,
    sport: activityTitle(activity),
    date: {
      iso: activity.startTime,
      day: start.getUTCDate(),
      month: MONTHS[start.getUTCMonth()],
      year: start.getUTCFullYear(),
      weekday: WEEKDAYS[start.getUTCDay()],
      label: `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]} ${start.getUTCFullYear()}`,
      time: `${String(start.getUTCHours()).padStart(2, '0')}:${String(start.getUTCMinutes()).padStart(2, '0')}`,
    },
    deviceCredit: garminCredit(activity.source),
    closingCredit: ['Made with endou', activity.source.from === 'strava' ? 'Powered by Strava' : null]
      .filter(Boolean)
      .join(' · '),
    totals: {
      distance: activity.distance,
      moving: activity.moving,
      elapsed: activity.duration,
      pace: speed > 0 ? 1000 / speed : 0,
      avgHr: activity.avgHr === null ? null : Math.round(activity.avgHr),
      maxHr: activity.maxHr,
      gain,
      loss,
    },
    text: {
      distance: formatDistance(activity.distance),
      moving: formatClock(activity.moving, hours),
      pace: formatPace('run', speed),
      avgHr: activity.avgHr === null ? null : `${Math.round(activity.avgHr)} bpm`,
      maxHr: activity.maxHr === null ? null : `${activity.maxHr} bpm`,
      gain: gain === null ? null : `${gain} m`,
    },
    splits,
    route: { points, width: wM / metersPerUnit, height: hM / metersPerUnit, aspect: wM / hM, metersPerUnit },
    elevation,
    elevationRange,
    weather: w ? { ...weatherText(w), sky: SKY_LABEL[w.sky], icon: pathAbs(WEATHER_ICONS[weatherIcon(w)]) } : null,
  };
}
