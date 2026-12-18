// The layout test from plan §1 for the lap story: lay it out for every lap view, every theme of the view's
// family, every demo activity the view opens, every length and every totals effect, and fail when any text
// leaves the box its layout promised or a credit goes missing (shell checkStory). Runs in Node with no
// browser, because the engine measures text from the font files' own numbers.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import type { LapScene } from '@endou/core/story/lapTimeline';
import { THEMES, themeFor, type Theme, type ThemeFamily } from '@endou/core/story/themes';
import { endFrame, pacing, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { OPEN_METEO_CREDIT, weatherDuring, type Weather } from '@endou/core/weather';
import { demoActivities, demoStreams, demoWeather } from '@endou/story/strava/demo';
import { textNodes } from '../src/drawlist';
import { checkStory } from '../src/shell';
import { lapFaces, lapScene, type LapStoryProps } from '../src/stories/lap';
import { loadMetrics } from '../src/text';

/** Each view, its theme family and the demo activities it opens (runs on the track or the treadmill, ...). */
const VIEWS: { scene: LapScene; family: ThemeFamily; demos: string[] }[] = [
  { scene: 'track', family: 'track', demos: ['Track Tuesday 8×400', 'Track 3×[2000·1000·400]', 'Treadmill 5×1 km'] },
  { scene: 'treadmill', family: 'treadmill', demos: ['Treadmill 5×1 km', 'Track Tuesday 8×400'] },
  { scene: 'pool', family: 'pool', demos: ['Pool 10×100'] },
  { scene: 'indoor', family: 'indoor', demos: ['Trainer: 6×4 min'] },
];
const DEMOS = [...new Set(VIEWS.flatMap((v) => v.demos))];

const activities = new Map<string, Activity>();
let weather: Weather;
beforeAll(async () => {
  await loadMetrics([...new Set(VIEWS.flatMap((v) => THEMES[v.family].flatMap((t) => lapFaces(t))))]);
  const { activities: list } = await demoActivities();
  for (const name of DEMOS) {
    const summary = list.find((a) => a.name === name)!;
    activities.set(name, buildActivity([{ summary, streams: await demoStreams(summary.id) }]));
  }
  const track = activities.get('Track Tuesday 8×400')!;
  weather = { ...weatherDuring(demoWeather(track), track)!, credit: OPEN_METEO_CREDIT };
});

const scene = (view: LapScene, activity: Activity, length: StoryLength, o: Partial<LapStoryProps> = {}) =>
  lapScene({
    activity,
    scene: view,
    poolLength: 25,
    theme: themeFor(VIEWS.find((v) => v.scene === view)!.family, undefined),
    maxHr: DEFAULT_MAX_HR,
    showHr: true,
    length,
    ...o,
  });

/** Every frame where something lands (laps, the card), and every 9th frame between. */
function sampled(length: StoryLength): number[] {
  const p = pacing(length);
  const out = new Set<number>();
  for (let f = 0; f < p.durationFrames; f += 9) out.add(f);
  for (const f of [p.introEnd, p.drawEnd, p.outroEnd, p.outroEnd + 10, endFrame(length)])
    if (f >= 0 && f < p.durationFrames) out.add(f);
  return [...out].sort((a, b) => a - b);
}

const problems = (s: ReturnType<typeof scene>, activity: Activity, frames?: number[]) => {
  const r = checkStory(s, activity, { frames });
  return [...r.problems, ...r.examples];
};

describe.each(VIEWS)('the $scene lap story', ({ scene: view, family, demos }) => {
  const themes = THEMES[family];

  test.each(STORY_LENGTHS)('every frame of its demos passes the shell checks at %i s', (length) => {
    for (const name of demos) {
      const a = activities.get(name)!;
      expect(problems(scene(view, a, length), a), name).toEqual([]);
    }
  });

  test.each(themes.map((t) => [t.name, t] as [string, Theme]))(
    'the %s theme passes the shell checks at every length, with and without the weather',
    (_name, theme) => {
      for (const name of demos)
        for (const length of STORY_LENGTHS)
          for (const w of [null, weather]) {
            const a = activities.get(name)!;
            const s = scene(view, a, length, { theme, weather: w });
            expect(problems(s, a, sampled(length)), `${name} ${length} s`).toEqual([]);
          }
    },
  );

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes the shell checks', (totals) => {
    const a = activities.get(demos[0])!;
    for (const length of STORY_LENGTHS) {
      const s = scene(view, a, length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, a), `${length} s`).toEqual([]);
    }
  });

  test('a theme from another family is refused', () => {
    const a = activities.get(demos[0])!;
    expect(() => scene(view, a, 30, { theme: themeFor('run', undefined) })).toThrow(/themes only/);
  });

  test('a very long device name shrinks, then ends in an ellipsis, and stays in its box', () => {
    const a = activities.get(demos[0])!;
    const long: Activity = {
      ...a,
      source: {
        ...a.source,
        devices: [`Garmin Forerunner 965 ${'Solar Sapphire Titanium Anniversary Edition '.repeat(4)}`],
      },
    };
    for (const w of [null, weather]) {
      const s = scene(view, long, 30, { weather: w });
      expect(problems(s, long)).toEqual([]);
      const credits = textNodes(s.sceneAt(200)).filter((n) => n.text.startsWith('GARMIN'));
      expect(credits.length).toBe(1);
      expect(credits[0]!.text.endsWith('…')).toBe(true);
      expect(credits[0]!.size).toBeLessThan(24);
    }
    // Two whole-story checks: about 3 s on a laptop, past the 5 s default on a CI runner.
  }, 30_000);

  test('the closing card is the same at every length (Image export renders it)', () => {
    const a = activities.get(demos[0])!;
    for (const theme of themes) {
      const card = (length: StoryLength) =>
        textNodes(scene(view, a, length, { theme }).sceneAt(endFrame(length))).map(
          (n) => `${n.text}@${n.x.toFixed(1)},${n.y.toFixed(1)}`,
        );
      const at30 = card(30);
      for (const length of STORY_LENGTHS) expect(card(length), `${theme.id} ${length} s`).toEqual(at30);
    }
  });

  test('the same frame is the same draw list every time', () => {
    const a = activities.get(demos[0])!;
    for (const theme of themes) {
      const s = scene(view, a, 30, { theme, weather });
      for (const f of [12, 431, 700])
        expect(JSON.stringify(s.sceneAt(f)), `${theme.id} frame ${f}`).toBe(JSON.stringify(s.sceneAt(f)));
    }
  });
});

describe('the weather and the closing credits', () => {
  test('the weather sits across from the credit and the closing card credits Open-Meteo', () => {
    const track = activities.get('Track Tuesday 8×400')!;
    const s = scene('track', track, 30, { weather });
    const texts = textNodes(s.sceneAt(200)).map((n) => n.text);
    expect(texts.some((x) => x.endsWith('°C'))).toBe(true);
    const last = textNodes(s.sceneAt(s.frames - 1)).at(-1)!;
    expect(last.text).toBe(`Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`);
  });
});
