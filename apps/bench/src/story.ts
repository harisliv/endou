// The one story both engines run: the demo track session as a 30 s lap story on the first track theme.
// Demo data only; nothing here touches Strava.

import { DEFAULT_MAX_HR } from '@endou/core/hrZones';
import type { Activity } from '@endou/core/model';
import { themeFor, type Theme } from '@endou/core/story/themes';
import { pacing, type StoryLength } from '@endou/core/story/timeline';
import { buildActivity } from '@endou/core/strava/group';
import { demoActivities, demoStreams } from '@endou/story/strava/demo';

export const DEMO = 'Track Tuesday 8×400';
export const LENGTH: StoryLength = 30;
export const FRAMES = pacing(LENGTH).durationFrames;
/** Scene fading in, the warm-up lap, three points in the reps, the totals card building, the closing card. */
export const CHECK_FRAMES = [20, 150, 400, 560, 700, 756, 899];

export type StoryInput = { activity: Activity; theme: Theme; maxHr: number; showHr: boolean; length: StoryLength };

export async function storyInput(): Promise<StoryInput> {
  const { activities } = await demoActivities();
  const summary = activities.find((a) => a.name === DEMO);
  if (!summary) throw new Error(`No demo activity "${DEMO}"`);
  const activity = buildActivity([{ summary, streams: await demoStreams(summary.id) }]);
  return {
    activity,
    theme: themeFor('track', undefined),
    maxHr: Math.max(DEFAULT_MAX_HR, activity.maxHr ?? 0),
    showHr: true,
    length: LENGTH,
  };
}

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
};
