import { canRenderMediaOnWeb, renderMediaOnWeb } from '@remotion/web-renderer';
import { FullBleed, type StoryProps } from '../story/FullBleed';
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

export async function renderStory(props: StoryProps, onProgress: (p: number) => void, signal?: AbortSignal): Promise<Blob> {
  const { getBlob } = await renderMediaOnWeb({
    composition: {
      id: 'story',
      component: FullBleed,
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

/** Opens the share sheet with the MP4 when supported (phones), otherwise downloads it. */
export async function shareOrDownload(blob: Blob, filename: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: 'video/mp4' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
