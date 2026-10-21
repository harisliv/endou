// Development only: answers the new app's /lab page (in an iframe) with stills rendered by this code,
// so the port can be compared pixel for pixel. Mirrors apps/web/src/lab/labStory.ts.

import { legActivity, type Activity } from './model';
import { buildActivity } from './strava/group';
import { demoActivities, demoStreams } from './strava/demo';
import { themeFor, type ThemeFamily } from './story/themes';
import { loadThemeFonts } from './story/fonts';
import { buildStoryMap } from './map/buildMap';
import { HEIGHT, WIDTH, type StoryLength } from './story/timeline';
import { PIECES_ROUTE_BOX } from './story/piecesLayout';
import { SPLITS_LABEL_BOX, SPLITS_ROUTE_BOX, SplitsStory } from './story/SplitsStory';
import { PiecesStory } from './story/PiecesStory';
import { LapStory } from './story/LapStory';
import { mapColors } from './story/themes';
import { renderStoryStill } from './export/exportVideo';
import { DEFAULT_MAX_HR } from './hrZones';
import type { LapScene } from './story/lapTimeline';

type LabParams = { demo: string; view?: 'route' | LapScene; leg?: number; themeId?: string; length: StoryLength };

async function labActivity(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const picked = name === 'Triathlon' ? activities.filter((a) => a.name.startsWith('Triathlon ')) : activities.filter((a) => a.name === name);
  return buildActivity(await Promise.all(picked.map(async (summary) => ({ summary, streams: await demoStreams(summary.id) }))));
}

function routeLegs(activity: Activity): number[] {
  return activity.legs.flatMap((l, i) => (l.kind !== 'transition' && activity.points.slice(l.firstPoint, l.lastPoint).some((p) => p.lat !== null) ? [i] : []));
}

async function still(p: LabParams, frame: number): Promise<Blob> {
  const activity = await labActivity(p.demo);
  const h = activity.hints;
  const legs = routeLegs(activity);
  const kind = activity.legs[0].kind;
  const scenes: LapScene[] = activity.legs.length !== 1 ? [] : kind === 'run' ? ['track', 'treadmill'] : kind === 'swim' ? ['pool'] : kind === 'bike' ? ['indoor'] : [];
  const hinted: LapScene | null = h.pool ? 'pool' : h.indoor ? 'indoor' : h.treadmill ? 'treadmill' : null;
  const view = p.view ?? hinted ?? (legs.length ? 'route' : (scenes[0] ?? 'route'));
  const maxHr = Math.max(DEFAULT_MAX_HR, activity.maxHr ?? 0);
  if (view !== 'route') {
    const theme = themeFor(view as ThemeFamily, p.themeId);
    await loadThemeFonts(theme);
    return renderStoryStill(LapStory, { activity, scene: view, poolLength: 25, showHr: true, theme, maxHr, length: p.length }, frame);
  }
  const leg = p.leg ?? legs.find((i) => activity.legs[i].kind !== 'swim') ?? legs[0];
  const ra = activity.legs.length > 1 ? legActivity(activity, leg) : activity;
  const family: ThemeFamily = ({ bike: 'bike', swim: 'swim' } as Record<string, ThemeFamily>)[ra.legs[0].kind] ?? 'run';
  const theme = themeFor(family, p.themeId);
  await loadThemeFonts(theme);
  const pieces = theme.layout !== 'map';
  const map = await buildStoryMap(ra, {
    width: WIDTH,
    height: HEIGHT,
    routeBox: pieces ? PIECES_ROUTE_BOX : SPLITS_ROUTE_BOX,
    labelBox: SPLITS_LABEL_BOX,
    areaLevel: 'city',
    trimMeters: 200,
    basemap: !pieces,
    colors: pieces ? undefined : mapColors(theme),
  });
  const props = { activity: ra, map, splitBy: 'distance' as const, showHr: true, theme, maxHr, length: p.length };
  return pieces ? renderStoryStill(PiecesStory, props, frame) : renderStoryStill(SplitsStory, props, frame);
}

export function startLab() {
  window.addEventListener('message', async (e: MessageEvent<{ id: number; params: LabParams; frame: number }>) => {
    if (!e.data || typeof e.data.id !== 'number') return;
    try {
      const blob = await still(e.data.params, e.data.frame);
      const png = await blob.arrayBuffer();
      (e.source as Window).postMessage({ id: e.data.id, png }, { targetOrigin: e.origin, transfer: [png] });
    } catch (err) {
      (e.source as Window).postMessage({ id: e.data.id, error: String(err) }, { targetOrigin: e.origin });
    }
  });
  window.parent.postMessage({ ready: true }, '*');
}
