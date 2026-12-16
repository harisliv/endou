// Export: the story as an MP4, or its closing card as a PNG, through the engine (@endou/engine/export), the same
// draw list and painter the preview uses. Video needs the device's H.264 encoder, so it is gated by the engine's
// startup check: a real two-second test encode through the export path, cached per browser and OS version.

// The encoder and its muxer load with the first export or check, not with the app.

import type { StartupResult } from '@endou/engine/startup';
import type { Story } from '@endou/engine/story';

/** What Export makes: the video, or a still of its closing card. */
export type Format = 'video' | 'image';

let check: Promise<StartupResult> | null = null;

/** Whether this device can make videos: the startup check, run once per page (and cached across visits). */
export function canMakeVideos(): Promise<StartupResult> {
  check ??= import('@endou/engine/startup')
    .then((m) => m.startupCheck())
    .catch((e: unknown): StartupResult => ({
      ok: false,
      reason: String((e as Error)?.message ?? e),
      ms: 0,
      cached: false,
    }));
  return check;
}

/** Renders the story as an MP4 (video) or its closing card as a PNG (image). */
export async function exportStory(
  story: Story,
  format: Format,
  fileName: string,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<File> {
  const { exportScene, renderStill } = await import('@endou/engine/export');
  if (format === 'image') {
    const png = await renderStill(story.scene, story.closingFrame);
    return new File([png], `${fileName}.png`, { type: 'image/png' });
  }
  const { blob } = await exportScene(story.scene, { onProgress, signal });
  return new File([blob], `${fileName}.mp4`, { type: 'video/mp4' });
}
