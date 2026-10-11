import { canRenderMediaOnWeb, renderMediaOnWeb } from '@remotion/web-renderer';
import { DURATION_FRAMES, FPS, HEIGHT, WIDTH } from '../story/timeline';

export async function checkExportSupport(): Promise<string | null> {
  try {
    const res = await canRenderMediaOnWeb({ width: WIDTH, height: HEIGHT, container: 'mp4', videoCodec: 'h264' });
    if (res.canRender) return null;
    return res.issues.map((i) => i.message).join(' ') || 'This browser cannot export video.';
  } catch (e) {
    return e instanceof Error ? e.message : 'This browser cannot export video.';
  }
}

export async function renderStory<P extends Record<string, unknown>>(
  component: React.ComponentType<P>,
  props: P,
  onProgress: (p: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const { getBlob } = await renderMediaOnWeb({
    composition: {
      id: 'story',
      component,
      durationInFrames: DURATION_FRAMES,
      fps: FPS,
      width: WIDTH,
      height: HEIGHT,
      defaultProps: props,
    },
    inputProps: props,
    container: 'mp4',
    videoCodec: 'h264',
    videoBitrate: 'high',
    muted: true,
    // Remotion is free for individuals and companies of up to 3 people.
    licenseKey: 'free-license',
    onProgress: (p) => onProgress(p.progress),
    signal: signal ?? null,
  });
  return getBlob();
}

export function toMp4File(blob: Blob, filename: string): File {
  return new File([blob], filename, { type: 'video/mp4' });
}

/** True on phones whose share sheet accepts video files (iOS Safari, Android Chrome). */
export function canShareFile(file: File): boolean {
  return !!navigator.canShare?.({ files: [file] });
}

/**
 * Opens the share sheet with the MP4; the user picks Instagram → Story from there.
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
