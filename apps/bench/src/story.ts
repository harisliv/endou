// The story both engines run, picked by the page's URL, and what each engine has to do for the bench.
// Demo data only; nothing here touches Strava.
//
//   story=lapTrack            a key of STORIES (stories.ts); default lapTrack
//   theme=track-paper         a theme id in the story's family (a route story's follows its sport); default the
//                             story's own theme, else the family's first
//   demo=Track Tuesday 8×400  a demo activity's name; default the story's own. Names joined with + make one
//                             activity of them (a race: demo=Triathlon swim+Triathlon ride+Triathlon run)
//   leg=2                     a race's leg, cut out with legActivity (the route stories draw one leg)
//                             (the triathlon's legs are 0 swim, 1 T1, 2 ride, 3 T2, 4 run)
//   theme=run-street-map      as above
//   tiles=off                 the map stories: no tiles, as with no network (the story without its map)
//   length=30                 30, 20, 15, 10 or 5
//   effects=slide,rise        the laps and totals effects (packages/core/src/story/effects.ts)
//   weather=1                 the demo weather under the title (outdoor stories)
//   frames=20,150,899         the frames the stills test renders; default checkFrames(length)
//   3d=1                      the options sheet's 3D switch: a route theme drawn as the wireframe
//   draw=whole                the route drawn whole with its splits chart, not split by split (route stories)
//   split=laps                split by lap, not by km: a workout shows its groups of reps (route stories)
//   tilejson=<url>            the map tiles' TileJSON: the golden compare replays recorded tiles from it

import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { legActivity, type Activity } from '@endou/core/model';
import { DEFAULT_EFFECTS, validEffects, type StoryEffects } from '@endou/core/story/effects';
import { THEMES, themeFor, type Theme, type ThemeFamily } from '@endou/core/story/themes';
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
  /** Route stories: build the map from the tiles (true) or the route alone, as with no network (false). */
  tiles: boolean;
  /** Route stories: split by split, or drawn whole with the splits charted under it. */
  routeDraw: 'splits' | 'whole';
  /** Route stories: splits by km (mile) or by lap. */
  splitBy: 'distance' | 'laps';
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
  const tileJson = params.get('tilejson');
  if (tileJson) (await import('@endou/story/map/tiles')).setTileIndex(tileJson);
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
  const family: ThemeFamily = entry.familyOf?.(activity) ?? entry.family;
  const themeId = params.get('theme') ?? entry.theme ?? null;
  if (themeId && !THEMES[family].some((t) => t.id === themeId))
    throw new Error(`No theme "${themeId}" in the ${family} family`);
  const picked = themeId ? themeFor(family, themeId) : (entry.defaultTheme?.(family) ?? themeFor(family, undefined));
  // The 3D switch draws any route theme as the wireframe (useStory).
  const theme: Theme = params.get('3d') === '1' && picked.layout !== 'wire' ? { ...picked, layout: 'wire' } : picked;
  const [laps, totals] = (params.get('effects') ?? '').split(',');
  return {
    story: STORY_KEY,
    activity,
    theme,
    maxHr: Math.max(DEFAULT_MAX_HR, activity.maxHr ?? 0),
    showHr: true,
    length: LENGTH,
    effects: validEffects({ laps: laps || DEFAULT_EFFECTS.laps, totals: totals || DEFAULT_EFFECTS.totals }),
    weather: params.get('weather') === '1' ? weatherDuring(demoWeather(activity), activity) : null,
    tiles: params.get('tiles') !== 'off',
    routeDraw: params.get('draw') === 'whole' ? 'whole' : 'splits',
    splitBy: params.get('split') === 'laps' ? 'laps' : 'distance',
  };
}

/** One line naming the run, for the log. */
export const describeInput = (i: StoryInput) =>
  `${i.story} · ${i.activity.legs[0]?.label ?? ''} "${params.get('demo') ?? STORIES[i.story]?.demo}"${params.has('leg') ? ` leg ${params.get('leg')}` : ''} · ${i.theme.id}${i.theme.layout === 'wire' ? ' (wire)' : ''} · ${i.length} s · effects ${i.effects.laps}/${i.effects.totals}${i.weather ? ' · weather' : ''}${i.tiles ? '' : ' · no tiles'}${i.routeDraw === 'whole' ? ' · whole' : ''}${i.splitBy === 'laps' ? ' · by lap' : ''}`;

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
