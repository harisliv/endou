// Every story the bench can run on both engines: how to build ours and how to mount Remotion's.
// A porting agent adds one entry here when its story lands on the engine; the bench, the compare harness
// (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt) then run it by its key.
//
// Each side is a dynamic import, so the page that runs one engine never downloads the other.

import type { LapScene } from '@endou/core/story/lapTimeline';
import type { ThemeFamily } from '@endou/core/story/themes';
import type { Scene } from '@endou/engine/drawlist';
import type { StoryInput } from './story';

export type RemotionStory = {
  // oxlint-disable-next-line no-explicit-any -- each story's own props type
  component: React.ComponentType<any>;
  props: Record<string, unknown>;
};

export type StoryEntry = {
  /** The theme family a theme id is looked up in, and whose first theme is the default. */
  family: ThemeFamily;
  /** The demo activity (packages/story/src/strava/demo.ts) used when the URL names none. */
  demo: string;
  /** Builds our scene, with its faces' metrics loaded. */
  ours(input: StoryInput): Promise<Scene>;
  /** Remotion's component and props for the same story. */
  remotion(input: StoryInput): Promise<RemotionStory>;
};

/** The lap story in one of its views, on both engines (packages/engine stories/lap.ts, packages/story LapStory). */
function lapStory(scene: LapScene, family: ThemeFamily, demo: string): StoryEntry {
  return {
    family,
    demo,
    async ours(input) {
      const [{ lapFaces, lapScene }, { loadMetrics }] = await Promise.all([
        import('@endou/engine/stories/lap'),
        import('@endou/engine/text'),
      ]);
      await loadMetrics(lapFaces(input.theme));
      return lapScene({ ...input, scene, poolLength: POOL_LENGTH });
    },
    async remotion(input) {
      const { LapStory } = await import('@endou/story/story/LapStory');
      return { component: LapStory, props: { ...input, scene, poolLength: POOL_LENGTH } };
    },
  };
}

/** The pool the demo swims are drawn in (the app's default). */
const POOL_LENGTH = 25;

export const STORIES: Record<string, StoryEntry> = {
  lapTrack: lapStory('track', 'track', 'Track Tuesday 8×400'),
  lapTreadmill: lapStory('treadmill', 'treadmill', 'Treadmill 5×1 km'),
  lapPool: lapStory('pool', 'pool', 'Pool 10×100'),
  lapIndoor: lapStory('indoor', 'indoor', 'Trainer: 6×4 min'),
};

export const STORY_KEYS = Object.keys(STORIES);
