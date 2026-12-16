// The route pieces story and the wireframe, laid out for every route theme, demo, length and effect, in Node:
// no text may leave the box its layout promised and no credit may go missing (shell checkStory), the map's
// names and flags included. The maps are built with no network: the route alone (what a story gets when the
// tiles fail), and the same with a made-up sketch around it (streets, water, parks, buildings and names,
// awkward ones included), so the wireframe's map and names are laid out too.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Sketch, StoryMap } from '@endou/core/map/types';
import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, LAP_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import { THEMES, type Theme } from '@endou/core/story/themes';
import { endFrame, pacing, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { OPEN_METEO_CREDIT, weatherDuring, type Weather } from '@endou/core/weather';
import { routeOnlyMap } from '@endou/story/map/buildMap';
import { demoActivities, demoStreams, demoWeather } from '@endou/story/strava/demo';
import { svgBaseline } from '../src/canvas2d';
import { textNodes, type Node } from '../src/drawlist';
import { checkStory } from '../src/shell';
import { piecesFaces, piecesMapOptions, piecesScene, piecesTotalsStart, type PiecesProps } from '../src/stories/pieces';
import { loadMetrics } from '../src/text';

const ROUTE = [...THEMES.run, ...THEMES.bike, ...THEMES.swim];
const PIECES = ROUTE.filter((t) => t.layout === 'pieces');
/** The wireframe themes, and any route theme with the 3D switch on (useStory gives it layout 'wire'). */
const WIRE = ROUTE.map((t): Theme => (t.layout === 'wire' ? t : { ...t, layout: 'wire' }));
const first = (family: string, layout: Theme['layout']) =>
  WIRE.concat(PIECES).find((t) => t.family === family && t.layout === layout)!;

/** A route-space sketch around the route: a street grid, main roads, a river, parks, buildings and names. */
function madeUpSketch(map: StoryMap): Sketch {
  const xs = map.xs.filter((x): x is number => x !== null);
  const ys = map.ys.filter((y): y is number => y !== null);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(x1 - x0, y1 - y0);
  const lines: Sketch['lines'] = [];
  for (const zone of ['near', 'far'] as const) {
    const pad = zone === 'near' ? span * 0.2 : span * 1.5;
    const step = zone === 'near' ? span / 12 : span / 4;
    for (let x = x0 - pad; x <= x1 + pad; x += step)
      lines.push({ kind: Math.round(x / step) % 4 ? 'street' : 'major', zone, xy: [x, y0 - pad, x, y1 + pad] });
    for (let y = y0 - pad; y <= y1 + pad; y += step)
      lines.push({ kind: Math.round(y / step) % 4 ? 'street' : 'major', zone, xy: [x0 - pad, y, x1 + pad, y] });
    lines.push({ kind: 'water', zone, xy: [x0 - pad, y1 + pad / 2, (x0 + x1) / 2, y1, x1 + pad, y1 + pad / 3] });
    lines.push({ kind: 'green', zone, xy: [x0, y0, x0 + span / 5, y0, x0 + span / 5, y0 + span / 5, x0, y0] });
  }
  for (let k = 0; k < 40; k++) {
    const bx = x0 + ((k * 37) % 100) * (span / 100);
    const by = y0 + ((k * 53) % 100) * (span / 100);
    lines.push({ kind: 'building', zone: 'near', xy: [bx, by, bx + 6, by, bx + 6, by + 4, bx, by + 4, bx, by] });
  }
  const areas: Sketch['areas'] = [
    { zone: 'near', xy: [x0, y0, x0 + span / 5, y0, x0 + span / 5, y0 + span / 5, x0, y0 + span / 5] },
    { zone: 'far', xy: [x0 - span, y0 - span, x0, y0 - span, x0, y0, x0 - span, y0] },
  ];
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const labels: Sketch['labels'] = [
    { kind: 'peak', text: 'Lycabettus', x: cx + span * 0.3, y: cy - span * 0.3, ele: 277 },
    { kind: 'peak', text: 'Hymettus', x: cx - span * 0.4, y: cy + span * 0.2, ele: 1026 },
    { kind: 'park', text: 'National Garden', x: cx, y: cy + span * 0.05 },
    { kind: 'water', text: 'Saronic Gulf', x: cx, y: y1 + span * 0.1 },
    {
      kind: 'road',
      text: 'Leoforos Vasilisis Sofias kai Konstantinou Karamanli Avenue of the Very Long Name',
      x: x0 - span * 0.05,
      y: cy,
    },
    { kind: 'street', text: 'Odos Irodou Attikou', x: x1 + span * 0.05, y: cy },
    { kind: 'park', text: 'Λόφος Φιλοπάππου', x: cx - span * 0.1, y: cy - span * 0.1 },
  ];
  return { lines, areas, labels };
}

async function demo(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === name)!;
  return buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
}

async function triathlon(): Promise<Activity> {
  const { activities } = await demoActivities();
  const parts = await Promise.all(
    ['Triathlon swim', 'Triathlon ride', 'Triathlon run'].map(async (name) => {
      const summary = activities.find((a) => a.name === name)!;
      return { summary, streams: await demoStreams(summary.id) };
    }),
  );
  return buildActivity(parts);
}

type Demo = { name: string; activity: Activity; weather: Weather };
let demos: Demo[];

/** The map a theme's story is built on, with no tiles; `sketch` adds the made-up one and a place name. */
function mapFor(
  activity: Activity,
  theme: Theme,
  sketch: boolean,
  o: Pick<PiecesProps, 'splitBy' | 'draw'> = { splitBy: 'distance' },
): StoryMap {
  const map = routeOnlyMap(activity, piecesMapOptions(activity, theme, o) as Parameters<typeof routeOnlyMap>[1]);
  return sketch ? { ...map, sketch: madeUpSketch(map), areaName: 'Athens' } : map;
}

const scene = (d: Demo, theme: Theme, length: StoryLength, o: Partial<PiecesProps> & { sketch?: boolean } = {}) =>
  piecesScene({
    activity: d.activity,
    map: mapFor(d.activity, theme, o.sketch ?? true, { splitBy: o.splitBy ?? 'distance', draw: o.draw }),
    splitBy: 'distance',
    showHr: true,
    theme,
    maxHr: DEFAULT_MAX_HR,
    length,
    ...o,
  });

const problems = (s: ReturnType<typeof scene>, activity: Activity, frames?: number[]) => {
  const r = checkStory(s, activity, { frames });
  return [...r.problems, ...r.examples];
};

/** The frames worth looking at for a length: in, the journey, the card arriving and done, every 15th between. */
function sampled(
  length: StoryLength,
  ts = piecesTotalsStart({ activity: demos[0].activity, splitBy: 'distance', theme: PIECES[0], length }),
): number[] {
  const p = pacing(length);
  const out = new Set<number>([0, 10, 20, endFrame(length)]);
  for (let f = 0; f < p.durationFrames; f += 15) out.add(f);
  for (const f of [ts - 1, ts, ts + 6, ts + 20, ts + 60]) if (f >= 0 && f < p.durationFrames) out.add(f);
  return [...out].sort((a, b) => a - b);
}

/** Checking every frame of every demo takes about 2 s here and nearly three times that on a CI runner. */
const EVERY_FRAME_MS = 30_000;

const demoFor = (theme: Theme) => demos.filter((d) => d.activity.legs[0].kind === theme.family);

beforeAll(async () => {
  await loadMetrics([...new Set(ROUTE.flatMap((t) => piecesFaces(t)))]);
  const tri = await triathlon();
  const list: [string, Activity][] = [
    ['Morning Run', await demo('Morning Run')],
    ['Gravel Loop', await demo('Gravel Loop')],
    ['Open water', await demo('Open water')],
    ...tri.legs.flatMap((l, i): [string, Activity][] =>
      l.kind === 'transition' ? [] : [[`Triathlon ${l.kind}`, legActivity(tri, i)]],
    ),
  ];
  demos = list.map(([name, activity]) => ({
    name,
    activity,
    weather: { ...weatherDuring(demoWeather(activity), activity)!, credit: OPEN_METEO_CREDIT },
  }));
});

describe('route pieces', () => {
  test('the demos cover runs, rides and swims, the triathlon legs among them', () => {
    expect(demos.map((d) => `${d.name}:${d.activity.legs[0].kind}`)).toEqual([
      'Morning Run:run',
      'Gravel Loop:bike',
      'Open water:swim',
      'Triathlon swim:swim',
      'Triathlon bike:bike',
      'Triathlon run:run',
    ]);
  });

  test.each(STORY_LENGTHS)(
    'every frame of every demo passes the shell checks at %i s',
    (length) => {
      for (const d of demos) {
        const theme = first(d.activity.legs[0].kind, 'pieces');
        expect(problems(scene(d, theme, length, { weather: d.weather }), d.activity), d.name).toEqual([]);
      }
    },
    EVERY_FRAME_MS,
  );

  test.each(PIECES.map((t) => [t.id, t] as [string, Theme]))(
    'the %s theme passes on every demo of its sport at every length',
    (_id, theme) => {
      for (const d of demoFor(theme))
        for (const length of STORY_LENGTHS)
          expect(problems(scene(d, theme, length), d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
    },
  );

  test.each(LAP_EFFECTS.map((e) => e.id))('the %s laps effect passes at every length', (laps) => {
    for (const d of demos.slice(0, 3))
      for (const length of STORY_LENGTHS) {
        const theme = first(d.activity.legs[0].kind, 'pieces');
        const s = scene(d, theme, length, { effects: { ...DEFAULT_EFFECTS, laps } });
        expect(problems(s, d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
      }
  });

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes at every length', (totals) => {
    const d = demos[0];
    for (const length of STORY_LENGTHS) {
      const s = scene(d, first('run', 'pieces'), length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, d.activity)).toEqual([]);
    }
  });

  test('every piece lands, its callout shows, and the place name is in the header', () => {
    const d = demos[0];
    const s = scene(d, first('run', 'pieces'), 30);
    const texts = textNodes(s.sceneAt(250)).map((n) => n.text);
    expect(texts).toContain('RUN · Athens');
    // One km badge per split: 8.4 km is eight kilometres and the last 0.4.
    for (const km of ['1', '2', '3', '4', '5', '6', '7', '8', '8.4']) expect(texts).toContain(km);
  });

  test('with no tiles the story still draws: the route, no place name, no street map', () => {
    const d = demos[0];
    const s = scene(d, first('run', 'pieces'), 30, { sketch: false });
    expect(problems(s, d.activity, sampled(30))).toEqual([]);
    expect(s.images).toBeUndefined();
    const texts = textNodes(s.sceneAt(250)).map((n) => n.text);
    expect(texts).toContain('RUN');
    expect(texts.filter((x) => x.startsWith('RUN ·'))).toEqual([]);
  });
});

describe('wireframe', () => {
  test.each(STORY_LENGTHS)(
    'every frame of every demo passes the shell checks at %i s',
    (length) => {
      for (const d of demos) {
        const theme = first(d.activity.legs[0].kind, 'wire');
        expect(problems(scene(d, theme, length, { weather: d.weather }), d.activity), d.name).toEqual([]);
      }
    },
    EVERY_FRAME_MS,
  );

  test.each(WIRE.map((t) => [t.id, t] as [string, Theme]))(
    'the %s theme as a wireframe passes on every demo of its sport at every length',
    (_id, theme) => {
      for (const d of demoFor(theme))
        for (const length of STORY_LENGTHS)
          expect(problems(scene(d, theme, length), d.activity, sampled(length)), `${d.name} ${length} s`).toEqual([]);
    },
  );

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes at every length', (totals) => {
    const d = demos[1];
    for (const length of STORY_LENGTHS) {
      const s = scene(d, first('bike', 'wire'), length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, d.activity, sampled(length))).toEqual([]);
    }
  });

  test('names follow the options: none, many, local script, hills', () => {
    const d = demos[0];
    const names = (o: Partial<NonNullable<PiecesProps['mapNames']>>) => {
      const s = scene(d, first('run', 'wire'), 30, {
        mapNames: { reach: 'screen', count: 8, hills: true, localScript: true, overRoute: true, ...o },
      });
      expect(problems(s, d.activity, sampled(30))).toEqual([]);
      const ink = textNodes(s.sceneAt(endFrame(30))).filter((n) => n.size === 26 && n.tracking === 0.16);
      return ink.map((n) => n.text);
    };
    expect(names({ count: 0 })).toEqual([]);
    const all = names({});
    expect(all).toEqual(['LYCABETTUS', 'ΛΟΦΟΣ ΦΙΛΟΠΑΠΠΟΥ']);
    // Lycabettus is 277 m, under the hills' 300; the Greek name has no Latin spelling.
    expect(names({ hills: false })).toEqual(['ΛΟΦΟΣ ΦΙΛΟΠΑΠΠΟΥ']);
    expect(names({ localScript: false })).toEqual(['LYCABETTUS']);
  });

  test('flags rise with a halo under their pace', () => {
    const d = demos[0];
    const s = scene(d, first('run', 'wire'), 30);
    const halos = textNodes(s.sceneAt(endFrame(30))).filter((n) => n.halo);
    expect(halos.length).toBeGreaterThan(2);
    for (const h of halos) expect(h.halo!.paint).toBe(first('run', 'wire').bg);
  });

  test('with no tiles it draws the route, the grid and the flags, and no map credit', () => {
    const d = demos[0];
    const s = scene(d, first('run', 'wire'), 30, { sketch: false });
    expect(problems(s, d.activity)).toEqual([]);
    const texts = textNodes(s.sceneAt(200)).map((n) => n.text);
    expect(texts).not.toContain('© OpenStreetMap');
    expect(textNodes(s.sceneAt(endFrame(30))).filter((n) => n.halo).length).toBeGreaterThan(2);
  });

  test('the sketch is capped at 22,000 points a frame', () => {
    const d = demos[1];
    const theme = first('bike', 'wire');
    const map = mapFor(d.activity, theme, true);
    // A dense city: 400 × 400 streets in each ring.
    const dense: Sketch = { ...map.sketch!, lines: [...map.sketch!.lines] };
    const xs = map.xs.filter((x): x is number => x !== null);
    const [x0, x1] = [Math.min(...xs) - 2000, Math.max(...xs) + 2000];
    for (const zone of ['near', 'far'] as const)
      for (let k = 0; k < 400; k++) {
        const x = x0 + ((x1 - x0) * k) / 400;
        const pts: number[] = [];
        for (let y = -2000; y < 3000; y += 3) pts.push(x, y);
        dense.lines.push({ kind: 'street', zone, xy: pts });
      }
    const s = piecesScene({
      activity: d.activity,
      map: { ...map, sketch: dense },
      splitBy: 'distance',
      showHr: true,
      theme,
      maxHr: DEFAULT_MAX_HR,
      length: 30,
    });
    let points = 0;
    const walk = (ns: Node[]) => {
      for (const n of ns) {
        if (n.type === 'group') walk(n.children);
        else if (n.type === 'path' && n.width !== undefined && n.width <= 1.5)
          points += (n.d.match(/[ML]/g) ?? []).length;
      }
    };
    walk(s.sceneAt(450));
    // The sketch's lines plus the grid, the curtains and the ground shadow, which are outside the cap.
    expect(points).toBeLessThan(22000 + 3000);
    expect(problems(s, d.activity, [0, 450, 899])).toEqual([]);
  });
});

describe('both', () => {
  test.each([
    ['pieces', 'pieces'],
    ['wire', 'wire'],
  ] as const)('the %s closing card is the same at every length (Image export renders it)', (_n, layout) => {
    const d = demos[0];
    const card = (length: StoryLength) => {
      const s = scene(d, first('run', layout), length);
      return textNodes(s.sceneAt(endFrame(length))).map((n) => `${n.text}@${n.x.toFixed(1)},${n.y.toFixed(1)}`);
    };
    const at30 = card(30);
    for (const length of STORY_LENGTHS) expect(card(length)).toEqual(at30);
  });

  test('the weather sits across from the credit and the closing card credits Open-Meteo', () => {
    const d = demos[0];
    for (const layout of ['pieces', 'wire'] as const) {
      const s = scene(d, first('run', layout), 30, { weather: d.weather });
      expect(textNodes(s.sceneAt(200)).some((x) => x.text.endsWith('°C'))).toBe(true);
      expect(textNodes(s.sceneAt(s.frames - 1)).at(-1)!.text).toBe(
        `Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`,
      );
    }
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
    for (const layout of ['pieces', 'wire'] as const) {
      const s = scene(long, first('run', layout), 30, { weather: d.weather });
      expect(problems(s, long.activity, sampled(30))).toEqual([]);
    }
  });

  test('the same frame is the same draw list every time', () => {
    const d = demos[0];
    for (const layout of ['pieces', 'wire'] as const) {
      const s = scene(d, first('run', layout), 30, { weather: d.weather });
      expect(JSON.stringify(s.sceneAt(131))).toBe(JSON.stringify(s.sceneAt(131)));
    }
  });

  test('a map theme is refused: that is the splits story', () => {
    const map = ROUTE.find((t) => t.layout === 'map')!;
    expect(() => scene(demos[0], map, 30)).toThrow(/layout 'pieces' or 'wire'/);
  });
});

const texts = (nodes: Node[]) => textNodes(nodes).map((n) => n.text);

describe('route drawn whole', () => {
  test.each(STORY_LENGTHS)(
    'every frame of every demo passes the shell checks at %i s, flat and wireframe',
    (length) => {
      for (const d of demos)
        for (const layout of ['pieces', 'wire'] as const) {
          const theme = first(d.activity.legs[0].kind, layout);
          const s = scene(d, theme, length, { weather: d.weather, draw: 'whole' });
          expect(problems(s, d.activity), `${d.name} ${layout}`).toEqual([]);
        }
    },
    EVERY_FRAME_MS,
  );

  test.each(PIECES.map((t) => [t.id, t] as [string, Theme]))(
    'the %s theme passes drawn whole on every demo of its sport at every length',
    (_id, theme) => {
      for (const d of demoFor(theme))
        for (const length of STORY_LENGTHS)
          expect(
            problems(scene(d, theme, length, { draw: 'whole' }), d.activity, sampled(length)),
            `${d.name} ${length} s`,
          ).toEqual([]);
    },
  );

  test.each(WIRE.map((t) => [t.id, t] as [string, Theme]))('the %s wireframe passes drawn whole', (_id, theme) => {
    for (const d of demoFor(theme))
      expect(problems(scene(d, theme, 30, { draw: 'whole' }), d.activity, sampled(30)), d.name).toEqual([]);
  });

  test('the chart reads out the split being run, then the fastest; the wireframe drawn whole has no flags', () => {
    const d = demos[0];
    const s = scene(d, first('run', 'pieces'), 30, { draw: 'whole' });
    const p = pacing(30);
    const during = texts(s.sceneAt(p.introEnd + 100));
    expect(during.some((t) => /^KM \d$/.test(t))).toBe(true);
    const done = texts(
      s.sceneAt(piecesTotalsStart({ ...d, splitBy: 'distance', theme: first('run', 'pieces'), length: 30 }) - 2),
    );
    expect(done.some((t) => t.startsWith('FASTEST · KM'))).toBe(true);
    const w = scene(d, first('run', 'wire'), 30, { draw: 'whole' });
    const end = w.sceneAt(endFrame(30));
    // No km badges: the splits are charted, not flagged.
    expect(texts(end).filter((t) => /^\d$/.test(t))).toEqual([]);
  });
});

describe('workout', () => {
  let workouts: Demo[];
  beforeAll(async () => {
    workouts = await Promise.all(
      ['Track Tuesday 8×400', 'Track 3×[2000·1000·400]'].map(async (name) => {
        const activity = await demo(name);
        return {
          name,
          activity,
          weather: { ...weatherDuring(demoWeather(activity), activity)!, credit: OPEN_METEO_CREDIT },
        };
      }),
    );
  });
  const laps = (d: Demo, theme: Theme, length: StoryLength, o: Partial<PiecesProps> = {}) =>
    scene(d, theme, length, { splitBy: 'laps', ...o });
  const totalsAt = (d: Demo, theme: Theme, length: StoryLength) =>
    piecesTotalsStart({ activity: d.activity, splitBy: 'laps', theme, length });

  test('the totals arrive at 6 s, and the map fits the main laps', () => {
    const theme = first('run', 'pieces');
    expect(totalsAt(workouts[0], theme, 30)).toBe(180);
    expect(piecesTotalsStart({ activity: workouts[0].activity, splitBy: 'distance', theme, length: 30 })).toBe(300);
    expect(piecesMapOptions(workouts[0].activity, theme, { splitBy: 'laps' }).fit).toBeDefined();
  });

  test.each(STORY_LENGTHS)('every frame of both workouts passes the shell checks at %i s', (length) => {
    for (const d of workouts)
      expect(problems(laps(d, first('run', 'pieces'), length, { weather: d.weather }), d.activity), d.name).toEqual([]);
  });

  test.each(PIECES.filter((t) => t.family === 'run').map((t) => [t.id, t] as [string, Theme]))(
    'the %s theme passes on both workouts at every length',
    (_id, theme) => {
      for (const d of workouts)
        for (const length of STORY_LENGTHS)
          expect(
            problems(laps(d, theme, length), d.activity, sampled(length, totalsAt(d, theme, length))),
            `${d.name} ${length} s`,
          ).toEqual([]);
    },
  );

  test.each(LAP_EFFECTS.map((e) => e.id))('the %s laps effect lands every group', (effect) => {
    const theme = first('run', 'pieces');
    for (const d of workouts)
      for (const length of STORY_LENGTHS) {
        const s = laps(d, theme, length, { effects: { ...DEFAULT_EFFECTS, laps: effect } });
        expect(problems(s, d.activity, sampled(length, totalsAt(d, theme, length))), `${d.name} ${length} s`).toEqual(
          [],
        );
      }
  });

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes', (effect) => {
    const theme = first('run', 'pieces');
    for (const d of workouts)
      for (const length of STORY_LENGTHS) {
        const s = laps(d, theme, length, { effects: { ...DEFAULT_EFFECTS, totals: effect } });
        expect(problems(s, d.activity, sampled(length, totalsAt(d, theme, length))), `${d.name} ${length} s`).toEqual(
          [],
        );
      }
  });

  test('each group lands with its letter and its row of averages', () => {
    const theme = first('run', 'pieces');
    const d = workouts[1];
    const end = texts(laps(d, theme, 30).sceneAt(endFrame(30)));
    expect(end).toEqual(expect.arrayContaining(['A', 'B', 'C', 'MOVING TIME']));
    expect(end.filter((t) => t.includes('×'))).toHaveLength(3);
    // The 3D switch still draws the wireframe, split by lap.
    const w = laps(d, { ...theme, layout: 'wire' }, 30);
    expect(texts(w.sceneAt(endFrame(30)))).not.toContain('A');
  });
});

describe('SVG baselines', () => {
  // Measured in headless Chromium with an SVG drawn as an image, translate(0 ty) scale(s): the device baseline
  // at which a glyph first draws a pixel lower. A canvas rounds .5 up whatever the transform.
  test.each([
    [0.9644, -300.77, 100.5112, 100],
    [0.9644, -300.77, 100.5116, 101],
    [0.9644, -37.123, 100.5, 100],
    [0.9644, -37.123, 100.502, 101],
    [0.9644, 300.77, 100.4884, 100],
    [0.9644, 300.77, 100.4888, 101],
    [1, -300.77, 100.5, 100],
    [1, 0, 100.5, 101],
    [0.7, -11.5, 100.5, 101],
    [1.37, -5, 100.5, 101],
  ])('scale %f, translate %f: a baseline at %f draws on row %i', (s, ty, device, row) => {
    expect(Math.round(s * svgBaseline((device - ty) / s, s) + ty)).toBe(row);
  });

  test('the SVG labels are marked, the HTML text is not', () => {
    const d = demos[0];
    const texts = textNodes(scene(d, first('run', 'wire'), 30).sceneAt(endFrame(30) - 1));
    const svg = texts.filter((n) => n.svg).map((n) => n.text);
    expect(svg).toContain('1');
    const time = texts.find((n) => n.text === 'MOVING TIME');
    expect(time).toBeDefined();
    expect(time!.svg).toBeUndefined();
  });
});
