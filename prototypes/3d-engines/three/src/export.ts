// Export in the browser: render every frame, encode with WebCodecs, mux to MP4 with Mediabunny.

import { BufferTarget, CanvasSource, canEncodeVideo, Mp4OutputFormat, Output } from 'mediabunny';
import { FPS, FRAMES, H, W } from './data';
import type { Story } from './engine';

const BITRATE = 10_000_000;

export async function checkExportSupport(): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return 'This browser has no WebCodecs video encoder.';
  if (!(await canEncodeVideo('avc', { width: W, height: H, bitrate: BITRATE }))) return 'This browser cannot encode H.264 at 1080×1920.';
  return null;
}

export async function exportVideo(story: Story, onProgress?: (share: number) => void): Promise<Blob> {
  const problem = await checkExportSupport();
  if (problem) throw new Error(problem);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(story.canvas, { codec: 'avc', bitrate: BITRATE, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  for (let frame = 0; frame < FRAMES; frame++) {
    story.render(frame);
    // The promise holds back while the encoder and muxer are busy.
    await source.add(frame / FPS, 1 / FPS);
    if (frame % 10 === 9) {
      onProgress?.((frame + 1) / FRAMES);
      // Let the page breathe: progress paints and the GPU queue drains.
      await story.settle();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  await output.finalize();
  return new Blob([output.target.buffer!], { type: 'video/mp4' });
}
