import { canRenderMediaOnWeb, renderMediaOnWeb, renderStillOnWeb } from '@remotion/web-renderer';
import { FPS, HEIGHT, WIDTH } from '@endou/core/story/timeline';

export async function checkExportSupport(): Promise<string | null> {
  try {
    const res = await canRenderMediaOnWeb({ width: WIDTH, height: HEIGHT, container: 'mp4', videoCodec: 'h264' });
    if (res.canRender) return null;
    return res.issues.map((i) => i.message).join(' ') || 'This browser cannot export video.';
  } catch (e) {
    return e instanceof Error ? e.message : 'This browser cannot export video.';
  }
}

function composition<P extends Record<string, unknown>>(
  component: React.ComponentType<P>,
  props: P,
  durationInFrames: number,
) {
  return { id: 'story', component, durationInFrames, fps: FPS, width: WIDTH, height: HEIGHT, defaultProps: props };
}

// Remotion is free for individuals and companies of up to 3 people.
const licenseKey = 'free-license';

export async function renderStory<P extends Record<string, unknown>>(
  component: React.ComponentType<P>,
  props: P,
  durationInFrames: number,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const { getBlob } = await renderMediaOnWeb({
    composition: composition(component, props, durationInFrames),
    inputProps: props,
    container: 'mp4',
    videoCodec: 'h264',
    videoBitrate: 'high',
    muted: true,
    licenseKey,
    // The export screen moves without the main thread, so give the page a turn only often enough for Cancel.
    pageResponsiveness: 'low',
    onProgress: (p) => onProgress(p.progress),
    signal: signal ?? null,
  });
  return getBlob();
}

/** One frame as a PNG. Needs only a canvas, so unlike video it works without WebCodecs. */
export async function renderStoryStill<P extends Record<string, unknown>>(
  component: React.ComponentType<P>,
  props: P,
  frame: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const still = await renderStillOnWeb({
    composition: composition(component, props, frame + 1),
    inputProps: props,
    frame,
    licenseKey,
    signal: signal ?? null,
  });
  return still.blob({ format: 'png' });
}

export function toMp4File(blob: Blob, filename: string): File {
  return new File([blob], filename, { type: 'video/mp4' });
}

export function toPngFile(blob: Blob, filename: string): File {
  return new File([blob], filename, { type: 'image/png' });
}

/** True on phones whose share sheet accepts this file (iOS Safari, Android Chrome). */
export function canShareFile(file: File): boolean {
  return !!navigator.canShare?.({ files: [file] });
}

/**
 * Opens the share sheet with the file; the user picks Instagram → Story from there.
 * Must run directly inside a tap handler: browsers drop the user gesture after a few
 * seconds, so never await anything slow (like rendering) before calling this.
 */
export async function shareFile(file: File): Promise<'shared' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
