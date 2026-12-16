// The story both engines run, picked by the page's URL, and what each engine has to do for the bench.
// Demo data only; nothing here touches Strava.
//
//   story=lapTrack            a key of STORIES (stories.ts); default lapTrack
//   theme=track-paper         a theme id in the story's family; default the family's first theme
//   demo=Track Tuesday 8×400  a demo activity's name; default the story's own. Names joined with + make one
//                             activity of them (a race: demo=Triathlon swim+Triathlon ride+Triathlon run)
//   leg=2                     a race's leg, cut out with legActivity (the route stories draw one leg)
//   theme=run-street-map      as above
//   tiles=off                 the map stories: no tiles, as with no network (the story without its map)
//   length=30                 30, 20, 15, 10 or 5
//   effects=slide,rise        the laps and totals effects (packages/core/src/story/effects.ts)
//   weather=1                 the demo weather under the title (outdoor stories)
//   frames=20,150,899         the frames the stills test renders; default checkFrames(length)

import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, validEffects, type StoryEffects } from '@endou/core/story/effects';
import { THEMES, themeFor, type Theme } from '@endou/core/story/themes';
import { pacing, STORY_LENGTHS, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { weatherDuring, type Weather } from '@endou/core/weather';
import { demoActivities, demoStreams, demoWeather } from '@endou/story/strava/demo';
import type { FontsResult } from './fonts';
import { STORIES, STORY_KEYS } from './stories';

export type StoryInput = {
  story: string;
  activity: Activity;
  theme: Theme;
  maxHr: number;
  showHr: boolean;
  length: StoryLength;
  effects: StoryEffects;
  weather: Weather | null;
};

const params = new URLSearchParams(location.search);

/** The frames worth looking at for a length: the scene coming in, the journey, the card arriving and done. */
export function checkFrames(length: StoryLength): number[] {
  const p = pacing(length);
  const end = p.durationFrames - 1;
  const out = new Set<number>([20]);
  if (p.introEnd >= 0 && p.drawEnd > p.introEnd)
    for (const u of [0.15, 0.5, 0.75]) out.add(Math.round(p.introEnd + u * (p.drawEnd - p.introEnd)));
  if (p.outroEnd > 0) {
    out.add(p.outroEnd - 10);
    out.add(p.outroEnd + 6);
  }
  out.add(Math.min(end, p.outroEnd + 40));
  out.add(end);
  return [...out].filter((f) => f >= 0 && f <= end).sort((a, b) => a - b);
}

export const STORY_KEY = params.get('story') ?? 'lapTrack';
const lengthParam = Number(params.get('length') ?? 30);
export const LENGTH: StoryLength = (STORY_LENGTHS as readonly number[]).includes(lengthParam)
  ? (lengthParam as StoryLength)
  : 30;
export const FRAMES = pacing(LENGTH).durationFrames;
export const CHECK_FRAMES = params.get('frames')
  ? params
      .get('frames')!
      .split(',')
      .map(Number)
      .filter((f) => Number.isInteger(f) && f >= 0 && f < FRAMES)
  : checkFrames(LENGTH);

export async function storyInput(): Promise<StoryInput> {
  const entry = STORIES[STORY_KEY];
  if (!entry) throw new Error(`No story "${STORY_KEY}"; there are: ${STORY_KEYS.join(', ')}`);
  const demo = params.get('demo') ?? entry.demo;
  const { activities } = await demoActivities();
  const parts = await Promise.all(
    demo.split('+').map(async (name) => {
      const summary = activities.find((a) => a.name === name);
      if (!summary) throw new Error(`No demo activity "${name}"`);
      return { summary, streams: await demoStreams(summary.id) };
    }),
  );
  const grouped = buildActivity(parts);
  const leg = params.get('leg');
  const activity = leg === null ? grouped : legActivity(grouped, Number(leg));
  const themeId = params.get('theme') ?? entry.theme ?? null;
  if (themeId && !THEMES[entry.family].some((t) => t.id === themeId))
    throw new Error(`No theme "${themeId}" in the ${entry.family} family`);
  const [laps, totals] = (params.get('effects') ?? '').split(',');
  return {
    story: STORY_KEY,
    activity,
    theme: themeFor(entry.family, themeId ?? undefined),
    maxHr: Math.max(DEFAULT_MAX_HR, activity.maxHr ?? 0),
    showHr: true,
    length: LENGTH,
    effects: validEffects({ laps: laps || DEFAULT_EFFECTS.laps, totals: totals || DEFAULT_EFFECTS.totals }),
    weather: params.get('weather') === '1' ? weatherDuring(demoWeather(activity), activity) : null,
  };
}

/** One line naming the run, for the log. */
export const describeInput = (i: StoryInput) =>
  `${i.story} · ${i.activity.legs[0]?.label ?? ''} "${params.get('demo') ?? STORIES[i.story]?.demo}" · ${i.theme.id} · ${i.length} s · effects ${i.effects.laps}/${i.effects.totals}${i.weather ? ' · weather' : ''}`;

/** What each engine has to do for the bench. */
export type EngineRunner = {
  /** The engine's own "can this device export?" check. */
  startup(): Promise<{ ok: boolean; reason?: string; ms: number; detail?: unknown }>;
  exportVideo(onProgress: (p: number) => void): Promise<{ blob: Blob; ms: number; detail?: unknown }>;
  /** One frame as a PNG, through the same painter the export uses. */
  still(frame: number): Promise<Blob>;
  /** Plays the preview from the start for `seconds` and counts the frames it showed. */
  preview(
    host: HTMLElement,
    seconds: number,
  ): Promise<{ fps: number; shown: number; seconds: number; detail?: unknown }>;
  /** What building the story found, for the report (how its map came, its raster's size). */
  detail?: Record<string, unknown>;
  /** Ours only: the shell's per-frame checks (text in its box, credits on every frame). */
  checks?(): { ok: boolean; problems: string[]; examples: string[] };
  /** Ours only: every face file and fallback run paints at the layout's widths here (fonts.ts). */
  fonts?(specimens: string[]): Promise<FontsResult>;
};
