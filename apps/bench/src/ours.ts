// Our engine's side of the bench.

import { exportScene, renderStill } from '@endou/engine/export';
import { createPlayer } from '@endou/engine/player';
import { startupCheck } from '@endou/engine/startup';
import { checkStory, overflows } from '@endou/engine/shell';
import { fontsTest } from './fonts';
import { STORIES } from './stories';
import type { EngineRunner, StoryInput } from './story';

export async function createRunner(input: StoryInput): Promise<EngineRunner> {
  const scene = await STORIES[input.story].ours(input);
  return {
    detail: scene.detail,
    async startup() {
      const r = await startupCheck({ force: true });
      return { ok: r.ok, reason: r.reason, ms: r.ms, detail: r.detail };
    },
    async exportVideo(onProgress) {
      const r = await exportScene(scene, { onProgress });
      // No text may leave the box its layout promised, on any frame.
      let overflow = 0;
      for (let f = 0; f < scene.frames; f += 3) overflow += overflows(scene.sceneAt(f)).length;
      return {
        blob: r.blob,
        ms: r.ms,
        detail: {
          drawMs: +r.drawMs.toFixed(2),
          encodeMs: +r.encodeMs.toFixed(2),
          encoder: r.encoder,
          config: r.config,
          layers: r.layers,
          images: r.images,
          checks: r.checks,
          textOverflows: overflow,
        },
      };
    },
    still: (frame) => renderStill(scene, frame),
    fonts: (specimens) => fontsTest(input.activity, specimens),
    checks() {
      const r = checkStory(scene, input.activity);
      return { ok: r.problems.length === 0, problems: r.problems, examples: r.examples };
    },
    async preview(host, seconds) {
      const canvas = document.createElement('canvas');
      host.replaceChildren(canvas);
      const player = await createPlayer(canvas, scene, { loop: false });
      const t0 = performance.now();
      player.play();
      await new Promise((r) => setTimeout(r, seconds * 1000));
      player.pause();
      const elapsed = (performance.now() - t0) / 1000;
      // Did the preview show anything? A machine with no GPU canvas for Safari (GitHub's macOS runners since
      // 2026-12-16) draws every frame into a canvas that stays empty, and the frame count alone cannot tell.
      const tiny = document.createElement('canvas');
      tiny.width = tiny.height = 8;
      const tctx = tiny.getContext('2d', { willReadFrequently: true })!;
      tctx.drawImage(canvas, 0, 0, 8, 8);
      const painted = tctx.getImageData(0, 0, 8, 8).data.some((v) => v > 0);
      const s = player.stats();
      player.dispose();
      host.replaceChildren();
      return {
        fps: +(s.drawn / elapsed).toFixed(1),
        shown: s.drawn,
        seconds: +elapsed.toFixed(2),
        detail: { skipped: s.skipped, drawMs: +(s.drawMs / Math.max(1, s.drawn)).toFixed(2), painted },
      };
    },
  };
}
