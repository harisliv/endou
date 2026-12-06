// Client-side export with Remotion's web renderer: every frame rendered by React and three.js, composed to a
// canvas and encoded with WebCodecs.
import { canRenderMediaOnWeb, renderMediaOnWeb, renderStillOnWeb } from '@remotion/web-renderer';
import { DURATION, FPS, HEIGHT, WIDTH } from './data';
import { fontsReady } from './fonts';
import { Story, type StoryProps } from './Story';

export const BITRATE = 10_000_000;

export async function checkSupport(): Promise<{ supported: boolean; why: string | null }> {
  if (typeof VideoEncoder === 'undefined') return { supported: false, why: 'This browser has no WebCodecs VideoEncoder.' };
  const res = await canRenderMediaOnWeb({ container: 'mp4', videoCodec: 'h264', width: WIDTH, height: HEIGHT, muted: true, videoBitrate: BITRATE });
  const errors = res.issues.filter((i) => i.severity === 'error').map((i) => i.message);
  return { supported: res.canRender, why: errors.join(' ') || null };
}

export async function exportStory(props: StoryProps, onProgress: (u: number) => void): Promise<Blob> {
  await fontsReady();
  const { getBlob } = await renderMediaOnWeb({
    composition: { id: 'triathlon-3d', component: Story, durationInFrames: DURATION, fps: FPS, width: WIDTH, height: HEIGHT, defaultProps: props },
    inputProps: props,
    container: 'mp4',
    videoCodec: 'h264',
    videoBitrate: BITRATE,
    muted: true,
    // Keep the tab painting but don't trade much speed for it.
    pageResponsiveness: 'low',
    licenseKey: 'free-license',
    // A prototype's renders are not production renders.
    isProduction: false,
    delayRenderTimeoutInMilliseconds: 60_000,
    onProgress: ({ progress }) => onProgress(progress),
  });
  return getBlob();
}

/** One frame through the export path, for checking stills without encoding a video. */
export async function exportFrame(props: StoryProps, frame: number): Promise<Blob> {
  await fontsReady();
  const still = await renderStillOnWeb({
    composition: { id: 'triathlon-3d', component: Story, durationInFrames: DURATION, fps: FPS, width: WIDTH, height: HEIGHT, defaultProps: props },
    inputProps: props,
    frame,
    licenseKey: 'free-license',
    isProduction: false,
    delayRenderTimeoutInMilliseconds: 60_000,
  });
  return still.blob({ format: 'png' });
}
