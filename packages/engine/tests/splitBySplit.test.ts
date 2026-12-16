// Split by split, laid out for every run theme, demo run, length and effect, in Node: no text may leave the box
// its layout promised and no credit may go missing (shell checkStory). The maps are built with no network: the
// route alone (what the story gets when the tiles fail), and the same with a stand-in for the faded street map.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { StoryMap } from '@endou/core/map/types';
import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, LAP_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import { THEMES, themeFor, type Theme } from '@endou/core/story/themes';
import { endFrame, pacing, STORY_LENGTHS, WIDTH, HEIGHT, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams, demoWeather } from '@endou/core/strava/demo';
import { OPEN_METEO_CREDIT, weatherDuring, type Weather } from '@endou/core/weather';
import { routeOnlyMap } from '@endou/engine/map/buildMap';
import { textNodes, type Node, type SceneImage } from '../src/drawlist';
import { checkStory, imageNodes } from '../src/shell';
import { kitFaces } from '../src/shell/kit';
import { mapKey, storyKind, type StoryRequest } from '../src/story';
import {
  splitBySplitMapOptions,
  splitBySplitScene,
  splitBySplitTotalsStart,
  type SplitBySplitProps,
} from '../src/stories/splitBySplit';
import { loadMetrics } from '../src/text';

const RUN = THEMES.run;
/** The pieces' one-line map credit (pieces/parts.ts mapCredit), on the card when the street map is under the route. */
const MAP_CREDIT = '© OpenMapTiles · Map data © OpenStreetMap contributors';
const AFTERGLOW = themeFor('run', 'run-afterglow');

const fakeImage: SceneImage = {
  width: WIDTH,
  height: HEIGHT,
  acquire: () => Promise.reject(new Error('no decoding in Node')),
  release: () => {},
};

async function demo(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === name)!;
  return buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
}

async function triathlonRun(): Promise<Activity> {
  const { activities } = await demoActivities();
  const parts = await Promise.all(
    ['Triathlon swim', 'Triathlon ride', 'Triathlon run'].map(async (name) => {
      const summary = activities.find((a) => a.name === name)!;
      return { summary, streams: await demoStreams(summary.id) };
    }),
  );
  const tri = buildActivity(parts);
  return legActivity(
    tri,
    tri.legs.findIndex((l) => l.kind === 'run'),
  );
}

type Demo = { name: string; activity: Activity; weather: Weather };
let demos: Demo[];

/** The route alone, as with no tiles; `tiles` adds a stand-in for the faded street map and a place name. */
function mapFor(activity: Activity, theme: Theme, tiles: boolean): StoryMap {
  const map = routeOnlyMap(activity, splitBySplitMapOptions(theme));
  return tiles
    ? {
        ...map,
        areaName: 'Athens',
        layers: [{ s: 1, rect: { x: 0, y: 0, w: WIDTH, h: HEIGHT }, image: '', waterLabel: null }],
      }
    : map;
}

const scene = (
  d: Demo,
  theme: Theme,
  length: StoryLength,
  o: Partial<SplitBySplitProps> & { tiles?: boolean } = {},
) => {
  const tiles = o.tiles ?? true;
  return splitBySplitScene({
    activity: d.activity,
    map: mapFor(d.activity, theme, tiles),
    mapImage: tiles ? fakeImage : null,
    splitBy: 'distance',
    showHr: true,
    theme,
    maxHr: DEFAULT_MAX_HR,
    length,
    ...o,
  });
};

const problems = (s: ReturnType<typeof scene>, activity: Activity, frames?: number[]) => {
  const r = checkStory(s, activity, { frames });
  return [...r.problems, ...r.examples];
};

/** The frames worth looking at for a length: in, the journey, the card arriving and done, every 15th between. */
function sampled(length: StoryLength): number[] {
  const p = pacing(length);
  const ts = splitBySplitTotalsStart(length);
  const out = new Set<number>([0, 10, 20, endFrame(length)]);
  for (let f = 0; f < p.durationFrames; f += 15) out.add(f);
  for (const f of [ts - 1, ts, ts + 6, ts + 20, ts + 60]) if (f >= 0 && f < p.durationFrames) out.add(f);
  return [...out].sort((a, b) => a - b);
}

/** Checking every frame of every demo takes a few seconds here and about three times that on a CI runner. */
const EVERY_FRAME_MS = 60_000;

const texts = (nodes: Node[]) => textNodes(nodes).map((n) => n.text);

beforeAll(async () => {
  await loadMetrics([...new Set(RUN.flatMap((t) => kitFaces(t)))]);
  const list: [string, Activity][] = [
    ['Morning Run', await demo('Morning Run')],
    ['Sunday Long Run', await demo('Sunday Long Run')],
    ['Shakeout 3K', await demo('Shakeout 3K')],
    ['Triathlon run', await triathlonRun()],
  ];
  demos = list.map(([name, activity]) => ({
    name,
    activity,
    weather: { ...weatherDuring(demoWeather(activity), activity)!, credit: OPEN_METEO_CREDIT },
  }));
});

describe('split by split', () => {
  test('the demo runs: a 10K-ish run, a long run, a short run and a race leg', () => {
    expect(demos.map((d) => `${d.name}:${d.activity.legs[0].kind}:${d.activity.legs.length}`)).toEqual([
      'Morning Run:run:1',
      'Sunday Long Run:run:1',
      'Shakeout 3K:run:1',
      'Triathlon run:run:1',
    ]);
  });

  test.each(STORY_LENGTHS)(
    'every frame of every demo run passes the shell checks at %i s, with the weather',
    (length) => {
      for (const d of demos)
        expect(problems(scene(d, AFTERGLOW, length, { weather: d.weather }), d.activity), d.name).toEqual([]);
    },
    EVERY_FRAME_MS,
  );

  test.each(RUN.map((t) => [t.id, t] as [string, Theme]))(
    'the %s theme passes on every demo run at every length',
    (_id, theme) => {
      for (const d of demos)
        for (const length of STORY_LENGTHS)
          expect(problems(scene(d, theme, length), d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
    },
  );

  test.each(LAP_EFFECTS.map((e) => e.id))('the %s laps effect passes at every length', (laps) => {
    for (const d of demos.slice(0, 2))
      for (const length of STORY_LENGTHS) {
        const s = scene(d, AFTERGLOW, length, { effects: { ...DEFAULT_EFFECTS, laps } });
        expect(problems(s, d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
      }
  });

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes at every length', (totals) => {
    const d = demos[0];
    for (const length of STORY_LENGTHS) {
      const s = scene(d, AFTERGLOW, length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, d.activity)).toEqual([]);
    }
  });

  test('by watch laps and without the heart rate', () => {
    for (const d of demos)
      for (const length of [30, 20] as const) {
        const s = scene(d, AFTERGLOW, length, { splitBy: 'laps', showHr: false });
        expect(problems(s, d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
      }
  });

  test('the pieces land with their callouts, then the runner runs and the readout follows it', () => {
    const d = demos[0];
    const s = scene(d, AFTERGLOW, 30);
    const landed = texts(s.sceneAt(100));
    expect(landed).toContain('RUN · Athens');
    for (const km of ['1', '2', '3', '4', '5', '6', '7', '8', '8.4']) expect(landed).toContain(km);
    // Mid-run the readout names this km and its pace; the distance counts up.
    const mid = texts(s.sceneAt(450));
    expect(mid).toContain('THIS KM');
    expect(mid).toContain('DISTANCE');
    expect(mid.some((x) => /^\d+:\d\d$/.test(x))).toBe(true);
  });

  test('the closing card is the same at every length (Image export renders it), with the map credit', () => {
    const d = demos[0];
    const card = (length: StoryLength) => {
      const s = scene(d, AFTERGLOW, length);
      return textNodes(s.sceneAt(endFrame(length))).map((n) => `${n.text}@${n.x.toFixed(1)},${n.y.toFixed(1)}`);
    };
    const at30 = card(30);
    expect(at30.some((x) => x.startsWith(`${MAP_CREDIT}@`))).toBe(true);
    for (const length of STORY_LENGTHS) expect(card(length)).toEqual(at30);
  });

  test('the weather sits under the title and the closing card credits Open-Meteo', () => {
    const d = demos[0];
    const s = scene(d, AFTERGLOW, 30, { weather: d.weather });
    expect(texts(s.sceneAt(200)).some((x) => x.endsWith('°C'))).toBe(true);
    expect(textNodes(s.sceneAt(s.frames - 1)).at(-1)!.text).toBe(
      `Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`,
    );
  });

  test('a very long device name stays in its box', () => {
    const d = demos[0];
    const long: Demo = {
      ...d,
      activity: {
        ...d.activity,
        source: {
          ...d.activity.source,
          devices: [`Garmin Forerunner 965 ${'Solar Sapphire Titanium Anniversary Edition '.repeat(4)}`],
        },
      },
    };
    const s = scene(long, AFTERGLOW, 30, { weather: d.weather });
    expect(problems(s, long.activity, sampled(30))).toEqual([]);
    const credits = textNodes(s.sceneAt(200)).filter((n) => n.text.startsWith('GARMIN'));
    expect(credits.length).toBe(1);
    expect(credits[0]!.text.endsWith('…')).toBe(true);
  });

  test('a Greek place name passes in every run theme', () => {
    const d = demos[0];
    for (const theme of RUN) {
      const map = { ...mapFor(d.activity, theme, true), areaName: 'Νέα Σμύρνη' };
      const s = splitBySplitScene({
        activity: d.activity,
        map,
        mapImage: fakeImage,
        splitBy: 'distance',
        showHr: true,
        theme,
        maxHr: DEFAULT_MAX_HR,
        length: 30,
      });
      expect(problems(s, d.activity, sampled(30)), theme.id).toEqual([]);
    }
  });

  test('with no tiles it draws the route alone: no street map, no place name, no map credit', () => {
    const d = demos[0];
    const s = scene(d, AFTERGLOW, 30, { tiles: false });
    expect(problems(s, d.activity, sampled(30))).toEqual([]);
    expect(s.images).toBeUndefined();
    expect(imageNodes(s.sceneAt(450))).toEqual([]);
    const at = texts(s.sceneAt(250));
    expect(at).toContain('RUN');
    expect(at.filter((x) => x.startsWith('RUN ·'))).toEqual([]);
    const card = texts(s.sceneAt(endFrame(30)));
    expect(card.some((x) => x.includes('OpenStreetMap'))).toBe(false);
  });

  test('with tiles the faded street map is one image under everything, and it never moves', () => {
    const d = demos[0];
    const s = scene(d, AFTERGLOW, 30);
    expect(Object.keys(s.images ?? {})).toEqual(['map']);
    const rects = [60, 300, 450, 700].map((f) => JSON.stringify(imageNodes(s.sceneAt(f))));
    expect(new Set(rects).size).toBe(1);
  });

  test('the same frame is the same draw list every time', () => {
    for (const d of demos) {
      const s = scene(d, AFTERGLOW, 30, { weather: d.weather });
      for (const f of [0, 75, 131, 333, 450, 719, 760, 899])
        expect(JSON.stringify(s.sceneAt(f)), `${d.name} ${f}`).toBe(JSON.stringify(s.sceneAt(f)));
      // And a fresh scene of the same request draws the same frame.
      const again = scene(d, AFTERGLOW, 30, { weather: d.weather });
      expect(JSON.stringify(again.sceneAt(450))).toBe(JSON.stringify(s.sceneAt(450)));
    }
  });

  test('a ride or swim theme is refused: Split by split is for runs', () => {
    expect(() => scene(demos[0], THEMES.bike[0], 30)).toThrow(/run themes/);
  });
});

describe('the story factory', () => {
  const request = (o: Partial<StoryRequest>): StoryRequest => ({
    activity: demos[0].activity,
    view: 'route',
    theme: AFTERGLOW,
    length: 30,
    showHr: true,
    maxHr: DEFAULT_MAX_HR,
    splitBy: 'distance',
    routeDraw: 'splits',
    poolLength: 25,
    areaLevel: 'city',
    trimMeters: 200,
    ...o,
  });

  test('a run route picks Split by split in any run theme, whatever its layout or the 3D switch', () => {
    for (const theme of RUN) {
      expect(storyKind(request({ theme, runStory: 'splitBySplit' })), theme.id).toBe('splitBySplit');
      expect(storyKind(request({ theme: { ...theme, layout: 'wire' }, runStory: 'splitBySplit' }))).toBe(
        'splitBySplit',
      );
    }
    expect(storyKind(request({ runStory: 'pieces' }))).toBe('pieces');
    expect(storyKind(request({}))).toBe('pieces');
  });

  test('never for a lap view, a ride or a swim', () => {
    expect(storyKind(request({ view: 'track', runStory: 'splitBySplit' }))).toBe('laps');
    expect(storyKind(request({ theme: THEMES.bike[0], runStory: 'splitBySplit' }))).not.toBe('splitBySplit');
  });

  test('its map is rebuilt for new map colours or trimming, not for a new theme that shares them', () => {
    const key = (o: Partial<StoryRequest>) => mapKey(request({ runStory: 'splitBySplit', ...o }));
    expect(key({})).toBe(key({ length: 15 }));
    expect(key({})).not.toBe(key({ trimMeters: 500 }));
    expect(key({})).not.toBe(mapKey(request({ runStory: 'pieces' })));
  });
});
