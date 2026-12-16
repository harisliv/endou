// Every story the bench can run on both engines: how to build ours and how to mount Remotion's.
// A porting agent adds one entry here when its story lands on the engine; the bench, the compare harness
// (lab/matrix/compare.sh) and the CI matrix (lab/matrix/ci/stories.txt) then run it by its key.
//
// Each side is a dynamic import, so the page that runs one engine never downloads the other.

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

export const STORIES: Record<string, StoryEntry> = {
  lapTrack: {
    family: 'track',
    demo: 'Track Tuesday 8×400',
    async ours(input) {
      const [{ lapTrackFaces, lapTrackScene }, { loadMetrics }] = await Promise.all([
        import('@endou/engine/stories/lapTrack'),
        import('@endou/engine/text'),
      ]);
      await loadMetrics(lapTrackFaces(input.theme));
      return lapTrackScene(input);
    },
    async remotion(input) {
      const { LapStory } = await import('@endou/story/story/LapStory');
      return { component: LapStory, props: { ...input, scene: 'track', poolLength: 25 } };
    },
  },
};

export const STORY_KEYS = Object.keys(STORIES);
