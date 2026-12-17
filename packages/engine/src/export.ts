// Export: every frame of a scene drawn by the backend and handed straight to the encoder, never kept.
// The preview, the still and the startup check all go through the same backend and this same loop.

import { createBackend, type Backend } from './canvas2d';
import type { Scene } from './drawlist';
import { createMp4Encoder, type EncoderStats } from './encode';

/** Yields to the event loop without waiting for a paint (works in hidden tabs; setTimeout(0) is clamped). */
let channel: MessageChannel | null = null;
const queue: (() => void)[] = [];
export function yieldNow(): Promise<void> {
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => queue.shift()?.();
  }
  return new Promise((r) => {
    queue.push(r);
    channel!.port2.postMessage(0);
  });
}

export type ExportResult = {
  blob: Blob;
  ms: number;
  /** Mean milliseconds per frame spent drawing and spent waiting on the encoder. */
  drawMs: number;
  encodeMs: number;
  encoder: EncoderStats;
  config: unknown;
  /** Full-size canvases the backend held beside the main one. */
  layers: number;
  /** The scene images it held decoded (the map raster), and their bytes. */
  images: { count: number; bytes: number };
  checks: Backend['checks'];
};

export async function exportScene(
  scene: Scene,
  {
    onProgress,
    signal,
    frames = scene.frames,
  }: { onProgress?: (p: number) => void; signal?: AbortSignal; frames?: number } = {},
): Promise<ExportResult> {
  const backend = await createBackend({
    width: scene.width,
    height: scene.height,
    faces: scene.faces,
    images: scene.images,
  });
  // The backend holds the scene's images: it must go back even when the encoder cannot start.
  const encoder = await createMp4Encoder({ width: scene.width, height: scene.height, fps: scene.fps }).catch(
    (e: unknown) => {
      backend.dispose();
      throw e;
    },
  );
  const start = performance.now();
  let draw = 0;
  let encode = 0;
  try {
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      const nodes = scene.sceneAt(i);
      // Font files a frame needs beyond the faces' Latin (Greek, a fallback face) load before it is drawn.
      const fontsReady = backend.prepare(nodes);
      if (fontsReady) await fontsReady;
      const a = performance.now();
      backend.draw(nodes);
      const b = performance.now();
      await encoder.addCanvas(backend.canvas, i);
      draw += b - a;
      encode += performance.now() - b;
      if (i % 15 === 14) {
        onProgress?.((i + 1) / frames);
        await yieldNow();
      }
    }
    const blob = await encoder.finish();
    onProgress?.(1);
    return {
      blob,
      ms: performance.now() - start,
      drawMs: draw / frames,
      encodeMs: encode / frames,
      encoder: encoder.stats,
      config: encoder.used ?? encoder.config,
      layers: backend.layers(),
      images: backend.images(),
      checks: backend.checks,
    };
  } catch (e) {
    await encoder.cancel();
    throw e;
  } finally {
    backend.dispose();
  }
}

/** One frame as a PNG. Needs only a canvas, so it works where video export does not. */
export async function renderStill(scene: Scene, frame: number): Promise<Blob> {
  // Read back once, as a PNG: a CPU canvas (canvas2d.ts READ_BACK), so it works where the GPU canvas cannot be read.
  const backend = await createBackend({
    width: scene.width,
    height: scene.height,
    faces: scene.faces,
    images: scene.images,
    cpu: true,
  });
  try {
    const nodes = scene.sceneAt(frame);
    await backend.prepare(nodes);
    backend.draw(nodes);
    return await new Promise<Blob>((resolve, reject) =>
      backend.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make a PNG'))), 'image/png'),
    );
  } finally {
    backend.dispose();
  }
}

/** Reads an MP4 back with a <video>: does it decode, and at what size and length. */
export function probeVideo(
  blob: Blob,
  timeoutMs = 15_000,
): Promise<{ ok: boolean; width?: number; height?: number; duration?: number; error?: string }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const url = URL.createObjectURL(blob);
    const done = (r: { ok: boolean; width?: number; height?: number; duration?: number; error?: string }) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      resolve(r);
    };
    const timer = setTimeout(() => done({ ok: false, error: `no metadata after ${timeoutMs / 1000} s` }), timeoutMs);
    video.addEventListener(
      'loadedmetadata',
      () =>
        done({ ok: true, width: video.videoWidth, height: video.videoHeight, duration: +video.duration.toFixed(3) }),
      { once: true },
    );
    video.addEventListener('error', () => done({ ok: false, error: video.error?.message || 'decode error' }), {
      once: true,
    });
    video.src = url;
    video.load();
  });
}
