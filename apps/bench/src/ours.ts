// Our engine's side of the bench.

import { exportScene, renderStill } from '@endou/engine/export';
import { createPlayer } from '@endou/engine/player';
import { startupCheck } from '@endou/engine/startup';
import { LAP_TRACK_FACES, lapTrackScene } from '@endou/engine/stories/lapTrack';
import { textNodes } from '@endou/engine/drawlist';
import { loadMetrics, textExtent } from '@endou/engine/text';
import type { EngineRunner, StoryInput } from './story';

export async function createRunner(input: StoryInput): Promise<EngineRunner> {
  await loadMetrics(LAP_TRACK_FACES);
  const scene = lapTrackScene(input);
  return {
    async startup() {
      const r = await startupCheck({ force: true });
      return { ok: r.ok, reason: r.reason, ms: r.ms, detail: r.detail };
    },
    async exportVideo(onProgress) {
      const r = await exportScene(scene, { onProgress });
      // No text may leave the box its layout promised, on any frame.
      let overflow = 0;
      for (let f = 0; f < scene.frames; f += 3) {
        for (const n of textNodes(scene.sceneAt(f))) {
          const [x0, x1] = textExtent(n);
          if (n.box && (x0 < n.box[0] - 0.5 || x1 > n.box[1] + 0.5)) overflow++;
        }
      }
      return {
        blob: r.blob,
        ms: r.ms,
        detail: {
          drawMs: +r.drawMs.toFixed(2),
          encodeMs: +r.encodeMs.toFixed(2),
          encoder: r.encoder,
          config: r.config,
          layers: r.layers,
          checks: r.checks,
          textOverflows: overflow,
        },
      };
    },
    still: (frame) => renderStill(scene, frame),
    async preview(host, seconds) {
      const canvas = document.createElement('canvas');
      host.replaceChildren(canvas);
      const player = await createPlayer(canvas, scene, { loop: false });
      const t0 = performance.now();
      player.play();
      await new Promise((r) => setTimeout(r, seconds * 1000));
      player.pause();
      const elapsed = (performance.now() - t0) / 1000;
      const s = player.stats();
      player.dispose();
      host.replaceChildren();
      return {
        fps: +(s.drawn / elapsed).toFixed(1),
        shown: s.drawn,
        seconds: +elapsed.toFixed(2),
        detail: { skipped: s.skipped, drawMs: +(s.drawMs / Math.max(1, s.drawn)).toFixed(2) },
      };
    },
  };
}
