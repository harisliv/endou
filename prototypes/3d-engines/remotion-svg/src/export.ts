import { canRenderMediaOnWeb, renderMediaOnWeb, renderStillOnWeb } from '@remotion/web-renderer';
import { FPS, FRAMES, HEIGHT, WIDTH } from './scene';
import { Story, type StoryProps } from './Story';

// Remotion is free for individuals and companies of up to 3 people.
const licenseKey = 'free-license';
const BITRATE = 10_000_000;

const composition = (props: StoryProps) => ({
  id: 'story',
  component: Story,
  durationInFrames: FRAMES,
  fps: FPS,
  width: WIDTH,
  height: HEIGHT,
  defaultProps: props,
});

export async function exportSupport(): Promise<string | null> {
  try {
    const res = await canRenderMediaOnWeb({
      width: WIDTH,
      height: HEIGHT,
      container: 'mp4',
      videoCodec: 'h264',
      videoBitrate: BITRATE,
      muted: true,
    });
    return res.canRender ? null : res.issues.map((i) => i.message).join(' ') || 'This browser cannot export video.';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export async function exportVideo(props: StoryProps, onProgress: (p: number) => void): Promise<Blob> {
  const { getBlob } = await renderMediaOnWeb({
    composition: composition(props),
    inputProps: props,
    container: 'mp4',
    videoCodec: 'h264',
    videoBitrate: BITRATE,
    muted: true,
    licenseKey,
    onProgress: (p) => onProgress(p.progress),
  });
  return getBlob();
}

export async function exportStill(props: StoryProps, frame: number): Promise<Blob> {
  const still = await renderStillOnWeb({ composition: composition(props), inputProps: props, frame, licenseKey });
  return still.blob({ format: 'png' });
}
