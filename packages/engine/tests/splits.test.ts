// The layout test from plan §1 for the street-map splits story: every map theme of the run, bike and swim
// families on its demo activity, at every length, on every frame; every totals effect; weather on and off; a
// race's legs; no map at all (no network); awkward data. Fails when any text leaves the box its layout promised,
// a credit goes missing (the map credit too), or an image node names an image the scene does not hold.
// Runs in Node with no browser: the map is the route's projection alone (routeOnlyMap, no tiles), with a
// stand-in image for the raster, which the draw list only names.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { StoryMap } from '@endou/core/map/types';
import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import { mapColors, THEMES, themeFor, type Theme, type ThemeFamily } from '@endou/core/story/themes';
import { endFrame, HEIGHT, STORY_LENGTHS, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { OPEN_METEO_CREDIT, weatherDuring, type Weather } from '@endou/core/weather';
import { routeOnlyMap } from '@endou/story/map/buildMap';
import { demoActivities, demoStreams, demoWeather } from '@endou/story/strava/demo';
import { textNodes, type Node, type SceneImage } from '../src/drawlist';
import { checkStory, imageNodes, MAP_CREDIT } from '../src/shell';
import {
  MAP_IMAGE,
  SPLITS_LABEL_BOX,
  SPLITS_ROUTE_BOX,
  splitsFaces,
  splitsScene,
  type SplitsProps,
} from '../src/stories/splits';
import { loadMetrics } from '../src/text';

const FAMILIES: ThemeFamily[] = ['run', 'bike', 'swim'];
const MAP_THEMES = FAMILIES.flatMap((f) => THEMES[f].filter((t) => t.layout === 'map'));
const DEMO: Record<string, string> = { run: 'Morning Run', bike: 'Gravel Loop', swim: 'Open water' };

/** Stands in for the raster: the draw list only names it, and Node never decodes it. */
const fakeImage: SceneImage = {
  width: WIDTH,
  height: HEIGHT,
  acquire: () => Promise.reject(new Error('no decoding in Node')),
  release: () => {},
};

async function demo(...names: string[]): Promise<Activity> {
  const { activities } = await demoActivities();
  return buildActivity(
    await Promise.all(
      names.map(async (name) => {
        const summary = activities.find((a) => a.name === name)!;
        return { summary, streams: await demoStreams(summary.id) };
      }),
    ),
  );
}

/** The map the app builds for a splits story, without its tiles: the route's projection, and the raster's layer. */
function mapFor(activity: Activity, theme: Theme, layer = true): StoryMap {
  const m = routeOnlyMap(activity, {
    width: WIDTH,
    height: HEIGHT,
    routeBox: SPLITS_ROUTE_BOX,
    labelBox: SPLITS_LABEL_BOX,
    areaLevel: 'city',
    trimMeters: 200,
    colors: mapColors(theme),
  });
  if (!layer) return m;
  return {
    ...m,
    areaName: 'Kallithea',
    layers: [{ s: 1, rect: { x: 0, y: 0, w: WIDTH, h: HEIGHT }, image: '', waterLabel: null }],
  };
}

const scene = (activity: Activity, theme: Theme, length: StoryLength, o: Partial<SplitsProps> = {}) =>
  splitsScene({
    activity,
    map: mapFor(activity, theme),
    mapImage: fakeImage,
    splitBy: 'distance',
    theme,
    maxHr: DEFAULT_MAX_HR,
    showHr: true,
    length,
    ...o,
  });

const problems = (s: ReturnType<typeof scene>, activity: Activity) => {
  const r = checkStory(s, activity);
  return [...r.problems, ...r.examples];
};

let acts: Record<string, Activity>;
let race: Activity;
let weather: Weather;
beforeAll(async () => {
  await loadMetrics([...new Set(MAP_THEMES.flatMap((t) => splitsFaces(t)))]);
  acts = {
    run: await demo(DEMO.run),
    bike: await demo(DEMO.bike),
    swim: await demo(DEMO.swim),
  };
  race = await demo('Triathlon swim', 'Triathlon ride', 'Triathlon run');
  weather = { ...weatherDuring(demoWeather(acts.run), acts.run)!, credit: OPEN_METEO_CREDIT };
});

describe('splits story on the street map', () => {
  test('there are map themes in every route family', () => {
    for (const f of FAMILIES) expect(MAP_THEMES.some((t) => t.family === f)).toBe(true);
  });

  test.each(MAP_THEMES.map((t) => [t.id, t] as [string, Theme]))(
    '%s passes the shell checks on every frame at every length',
    (_id, theme) => {
      const activity = acts[theme.family];
      for (const length of STORY_LENGTHS) expect(problems(scene(activity, theme, length), activity)).toEqual([]);
    },
  );

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes the shell checks', (totals) => {
    const theme = themeFor('run', 'run-street-map');
    for (const length of STORY_LENGTHS) {
      const s = scene(acts.run, theme, length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, acts.run)).toEqual([]);
    }
  });

  test('with the weather on, every family and length passes, and the closing card credits Open-Meteo', () => {
    for (const f of FAMILIES) {
      const theme = THEMES[f].find((t) => t.layout === 'map')!;
      for (const length of STORY_LENGTHS) {
        const s = scene(acts[f], theme, length, { weather });
        expect(problems(s, acts[f])).toEqual([]);
      }
    }
    const s = scene(acts.run, themeFor('run', 'run-street-map'), 30, { weather });
    expect(textNodes(s.sceneAt(200)).some((n) => n.text.endsWith('°C'))).toBe(true);
    expect(textNodes(s.sceneAt(s.frames - 1)).at(-1)!.text).toBe(
      `Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`,
    );
  });

  test('without the heart rate, by laps, and a race leg by leg (legActivity)', () => {
    const theme = themeFor('run', 'run-street-map');
    for (const length of STORY_LENGTHS) {
      expect(problems(scene(acts.run, theme, length, { showHr: false }), acts.run)).toEqual([]);
      expect(problems(scene(acts.run, theme, length, { splitBy: 'laps' }), acts.run)).toEqual([]);
    }
    // Swim, T1, ride, T2, run: the story is for the legs with a route.
    expect(race.legs.map((l) => l.kind)).toEqual(['swim', 'transition', 'bike', 'transition', 'run']);
    race.legs.forEach((leg, k) => {
      if (leg.kind === 'transition') return;
      const a = legActivity(race, k);
      const t = THEMES[leg.kind as ThemeFamily].find((x) => x.layout === 'map')!;
      for (const length of [30, 20, 5] as StoryLength[]) expect(problems(scene(a, t, length), a)).toEqual([]);
    });
  });

  test('a race must be cut into its legs, and a theme without the map layout is refused', () => {
    expect(() => scene(race, themeFor('run', 'run-street-map'), 30)).toThrow(/legActivity/);
    const pieces = THEMES.run.find((t) => t.layout === 'pieces')!;
    expect(() => scene(acts.run, pieces, 30)).toThrow(/street-map route themes/);
    expect(() => scene(acts.run, themeFor('track', undefined), 30)).toThrow(/street-map route themes/);
  });

  test('no network: the route on the theme background, no image, everything else the same', () => {
    const theme = themeFor('run', 'run-street-map');
    for (const length of STORY_LENGTHS) {
      const without = scene(acts.run, theme, length, { map: mapFor(acts.run, theme, false), mapImage: null });
      expect(problems(without, acts.run)).toEqual([]);
      expect(without.images).toEqual({});
      for (let f = 0; f < without.frames; f += 15) expect(imageNodes(without.sceneAt(f))).toEqual([]);
    }
    // With the map, the raster is on every journey frame once it starts fading in.
    const withMap = scene(acts.run, theme, 30);
    expect(Object.keys(withMap.images ?? {})).toEqual([MAP_IMAGE]);
    expect(imageNodes(withMap.sceneAt(300)).map((n) => n.id)).toEqual([MAP_IMAGE]);
  });

  test('the map pushes in 5% over the draw phase, about the route box, then holds', () => {
    const theme = themeFor('run', 'run-street-map');
    const s = scene(acts.run, theme, 30);
    const img = (f: number) => imageNodes(s.sceneAt(f))[0];
    expect(imageNodes(s.sceneAt(0))).toEqual([]); // fading in from frame 0
    expect(img(1).w).toBeCloseTo(WIDTH * (1 + 0.05 / 720), 6);
    expect(img(720).w).toBeCloseTo(WIDTH * 1.05, 6);
    expect(img(740).w).toBeCloseTo(WIDTH * 1.05, 6);
    // The route box's middle stays put.
    const cy = (SPLITS_ROUTE_BOX[0][1] + SPLITS_ROUTE_BOX[1][1]) / 2;
    expect(img(400).y + (cy / HEIGHT) * img(400).h).toBeCloseTo(cy, 6);
    // A 15-second story holds the pushed-in view from its first frame.
    expect(imageNodes(scene(acts.run, theme, 15).sceneAt(20))[0].w).toBeCloseTo(WIDTH * 1.05, 6);
  });

  test('the closing card carries the map credit at full strength, the same at every length', () => {
    const theme = themeFor('run', 'run-street-map');
    const card = (length: StoryLength) => {
      const s = scene(acts.run, theme, length);
      return textNodes(s.sceneAt(endFrame(length))).map((n) => `${n.text}@${n.x.toFixed(1)},${n.y.toFixed(1)}`);
    };
    const at30 = card(30);
    for (const t of MAP_CREDIT) expect(at30.some((x) => x.startsWith(`${t}@`))).toBe(true);
    for (const length of STORY_LENGTHS) expect(card(length)).toEqual(at30);
  });

  test('a very long device name shrinks, then ends in an ellipsis, and stays in its box', () => {
    const long: Activity = {
      ...acts.run,
      source: {
        ...acts.run.source,
        devices: [`Garmin Forerunner 965 ${'Solar Sapphire Titanium Anniversary Edition '.repeat(4)}`],
      },
    };
    const theme = themeFor('run', 'run-street-map');
    for (const w of [null, weather]) {
      const s = scene(long, theme, 30, { weather: w });
      expect(problems(s, long)).toEqual([]);
      const credits = textNodes(s.sceneAt(200)).filter((n) => n.text.startsWith('GARMIN'));
      expect(credits.length).toBe(1);
      expect(credits[0]!.text.endsWith('…')).toBe(true);
    }
    // Two whole-story checks: past the 5 s default on a CI runner, like the lap story's.
  }, 30_000);

  test('a Greek place name: every map theme, painted as written (the caption is not capitalised), no overflow', () => {
    const greekMap = (theme: Theme) => ({ ...mapFor(acts.run, theme), areaName: 'Άγιος Δημήτριος' });
    for (const theme of MAP_THEMES) {
      for (const length of [30, 5] as StoryLength[]) {
        const s = scene(acts.run, theme, length, { map: greekMap(theme) });
        expect(problems(s, acts.run), `${theme.id} ${length}s`).toEqual([]);
      }
    }
    const theme = themeFor('run', 'run-street-map');
    const texts = textNodes(scene(acts.run, theme, 30, { map: greekMap(theme) }).sceneAt(100)).map((n) => n.text);
    expect(texts).toContain('RUN · Άγιος Δημήτριος');
    // A whole-story check per map theme and length: about 6 s on a CI runner.
  }, 30_000);

  test('the same frame is the same draw list every time', () => {
    const s = scene(acts.run, themeFor('run', 'run-street-map'), 30, { weather });
    expect(JSON.stringify(s.sceneAt(431))).toBe(JSON.stringify(s.sceneAt(431)));
    const nodes: Node[] = s.sceneAt(431);
    expect(nodes.length).toBeGreaterThan(10);
  });
});
