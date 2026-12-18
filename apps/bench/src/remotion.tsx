// Remotion's side of the bench: today's code, untouched but for Caveat's alternates (below). The same story
// components, the same export calls and the same font loader the app uses.

import { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Player, type PlayerRef } from '@remotion/player';
import { FPS, HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { checkExportSupport, renderStory, renderStoryStill } from '@endou/story/export/exportVideo';
import { loadThemeFonts } from '@endou/story/story/fonts';
import { STORIES } from './stories';
import { FRAMES, type EngineRunner, type StoryInput } from './story';

// The one change to Remotion's side: Caveat (the lap views' Chalk themes) swaps in contextual alternates in the
// browser, and the engine paints a face's default letters by design (packages/engine/PORTING.md, known
// differences), which is what the app will ship. So every Caveat face Remotion's font loader registers gets
// font-feature-settings "calt" 0. It has to be the face's own descriptor: Remotion's renderer paints text on a
// canvas, which reads no CSS feature settings, and a face's descriptor counts only when the face is created.
const NativeFontFace = window.FontFace;
function FontFaceWithoutAlternates(
  family: string,
  source: string | BufferSource,
  descriptors: FontFaceDescriptors = {},
) {
  const caveat = family.replace(/["']/g, '').trim() === 'Caveat';
  return new NativeFontFace(family, source, caveat ? { ...descriptors, featureSettings: '"calt" 0' } : descriptors);
}
FontFaceWithoutAlternates.prototype = NativeFontFace.prototype;
window.FontFace = FontFaceWithoutAlternates as unknown as typeof FontFace;

export async function createRunner(input: StoryInput): Promise<EngineRunner> {
  const { component: Story, props } = await STORIES[input.story].remotion(input);
  await loadThemeFonts(input.theme);
  return {
    async startup() {
      const t0 = performance.now();
      const reason = await checkExportSupport();
      return { ok: reason === null, reason: reason ?? undefined, ms: Math.round(performance.now() - t0) };
    },
    async exportVideo(onProgress) {
      const t0 = performance.now();
      const blob = await renderStory(Story, props, FRAMES, onProgress);
      return { blob, ms: performance.now() - t0 };
    },
    still: (frame) => renderStoryStill(Story, props, frame),
    async preview(host, seconds) {
      // The app's own player props (Story.tsx). Remotion's player ties its clock to an audio context, which a
      // browser only starts after a tap; the bench has no tap, so when the story does not move the player
      // is mounted again muted (the story has no sound) and the result says so.
      const mount = async (muted: boolean) => {
        const ref = createRef<PlayerRef>();
        const root = createRoot(host);
        root.render(
          <Player
            ref={ref}
            component={Story}
            inputProps={props}
            durationInFrames={FRAMES}
            fps={FPS}
            compositionWidth={WIDTH}
            compositionHeight={HEIGHT}
            style={{ width: '100%', height: '100%' }}
            controls={false}
            clickToPlay
            loop
            autoPlay
            initiallyMuted={muted}
            acknowledgeRemotionLicense
          />,
        );
        const t = performance.now();
        while (!ref.current && performance.now() - t < 10_000) await new Promise((r) => setTimeout(r, 20));
        if (!ref.current) throw new Error('The Remotion player did not mount.');
        return { player: ref.current, root };
      };
      const close = (m: { root: ReturnType<typeof createRoot> }) => {
        m.root.unmount();
        host.replaceChildren();
      };
      let m = await mount(false);
      await new Promise((r) => setTimeout(r, 1500));
      const playsUntapped = m.player.getCurrentFrame() > 0;
      if (!playsUntapped) {
        close(m);
        m = await mount(true);
        await new Promise((r) => setTimeout(r, 300));
      }
      const { player } = m;
      const seen = new Set<number>();
      const onFrame = (e: { detail: { frame: number } }) => seen.add(e.detail.frame);
      const from = player.getCurrentFrame();
      player.addEventListener('frameupdate', onFrame);
      const t0 = performance.now();
      await new Promise((r) => setTimeout(r, seconds * 1000));
      const elapsed = (performance.now() - t0) / 1000;
      const reached = player.getCurrentFrame();
      player.removeEventListener('frameupdate', onFrame);
      player.pause();
      close(m);
      return {
        fps: +(seen.size / elapsed).toFixed(1),
        shown: seen.size,
        seconds: +elapsed.toFixed(2),
        detail: { from, reachedFrame: reached, playsUntapped },
      };
    },
  };
}
