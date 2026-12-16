// The layout test from plan §1: lay the story out for every length, theme, effect and awkward data, on every
// frame, and fail when any text leaves the box its layout promised or a credit goes missing (shell checkStory).
// Runs in Node with no browser, because the engine measures text from the font files' own numbers.

import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, TOTALS_EFFECTS } from '@endou/core/story/effects';
import { THEMES, themeFor, type Theme } from '@endou/core/story/themes';
import { endFrame, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { OPEN_METEO_CREDIT, weatherDuring, type Weather } from '@endou/core/weather';
import { demoActivities, demoStreams, demoWeather } from '@endou/story/strava/demo';
import { textNodes } from '../src/drawlist';
import { checkStory } from '../src/shell';
import { lapTrackFaces, lapTrackScene, type LapTrackProps } from '../src/stories/lapTrack';
import { loadMetrics } from '../src/text';

const MINIMAL_TRACK = THEMES.track.filter((t) => t.scene === 'minimal');

async function demo(name: string): Promise<Activity> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === name)!;
  return buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
}

const scene = (activity: Activity, length: StoryLength, o: Partial<LapTrackProps> = {}) =>
  lapTrackScene({
    activity,
    theme: themeFor('track', undefined),
    maxHr: DEFAULT_MAX_HR,
    showHr: true,
    length,
    ...o,
  });

const problems = (s: ReturnType<typeof scene>, activity: Activity) => {
  const r = checkStory(s, activity);
  return [...r.problems, ...r.examples];
};

let track: Activity;
let weather: Weather;
beforeAll(async () => {
  await loadMetrics([...new Set(MINIMAL_TRACK.flatMap((t) => lapTrackFaces(t)))]);
  track = await demo('Track Tuesday 8×400');
  weather = { ...weatherDuring(demoWeather(track), track)!, credit: OPEN_METEO_CREDIT };
});

describe('lap story on the track', () => {
  test.each(STORY_LENGTHS)('every frame passes the shell checks at %i s', (length) => {
    expect(problems(scene(track, length), track)).toEqual([]);
  });

  test.each(MINIMAL_TRACK.map((t) => [t.name, t] as [string, Theme]))(
    'the %s theme passes the shell checks, with the weather on',
    (_name, theme) => {
      for (const length of [30, 5] as StoryLength[]) {
        const s = scene(track, length, { theme, weather });
        expect(problems(s, track)).toEqual([]);
      }
    },
  );

  test.each(TOTALS_EFFECTS.map((e) => e.id))('the %s totals effect passes the shell checks', (totals) => {
    for (const length of STORY_LENGTHS) {
      const s = scene(track, length, { effects: { ...DEFAULT_EFFECTS, totals } });
      expect(problems(s, track)).toEqual([]);
    }
  });

  test('a theme from another family is refused', () => {
    expect(() => scene(track, 30, { theme: themeFor('run', undefined) })).toThrow(/minimal track themes/);
  });

  test('a very long device name shrinks, then ends in an ellipsis, and stays in its box', () => {
    const long: Activity = {
      ...track,
      source: {
        ...track.source,
        devices: [`Garmin Forerunner 965 ${'Solar Sapphire Titanium Anniversary Edition '.repeat(4)}`],
      },
    };
    for (const w of [null, weather]) {
      const s = scene(long, 30, { weather: w });
      expect(problems(s, long)).toEqual([]);
      const credits = textNodes(s.sceneAt(200)).filter((n) => n.text.startsWith('GARMIN'));
      expect(credits.length).toBe(1);
      expect(credits[0]!.text.endsWith('…')).toBe(true);
      expect(credits[0]!.size).toBeLessThan(24);
    }
  });

  test('the weather sits across from the credit and the closing card credits Open-Meteo', () => {
    const s = scene(track, 30, { weather });
    const texts = textNodes(s.sceneAt(200)).map((n) => n.text);
    expect(texts.some((x) => x.endsWith('°C'))).toBe(true);
    const last = textNodes(s.sceneAt(s.frames - 1)).at(-1)!;
    expect(last.text).toBe(`Made with endou · Powered by Strava · ${OPEN_METEO_CREDIT}`);
  });

  test('the closing card is the same at every length (Image export renders it)', () => {
    const card = (length: StoryLength) => {
      const s = scene(track, length);
      return textNodes(s.sceneAt(endFrame(length))).map((n) => `${n.text}@${n.x.toFixed(1)},${n.y.toFixed(1)}`);
    };
    const at30 = card(30);
    for (const length of STORY_LENGTHS) expect(card(length)).toEqual(at30);
  });

  test('the same frame is the same draw list every time', () => {
    const s = scene(track, 30, { weather });
    expect(JSON.stringify(s.sceneAt(431))).toBe(JSON.stringify(s.sceneAt(431)));
  });
});
