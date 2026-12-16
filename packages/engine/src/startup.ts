// The startup check (plan §0): a real test encode, about 2 s of frames through the exact export path,
// cached per browser and OS version. `isConfigSupported` is not enough: on iOS it said yes to a config
// whose encoder then stalled. A device that fails sees "this device can't make videos", never an export
// that might break.

import { circlePath, type Node, type Scene } from './drawlist';
import { exportScene, probeVideo } from './export';

/**
 * Cached startup results are keyed by this; bump it whenever the export path changes. 2: Annex B packets. 3: the
 * export draws on a CPU canvas (canvas2d.ts READ_BACK), so a browser that failed on the GPU canvas checks again.
 */
export const ENGINE_VERSION = 3;
const FPS = 30;
const FRAMES = 60;
const FACE = 'space-grotesk-700';

/** Two seconds that use every kind of node the draw list has, at the export size. */
export const checkScene: Scene = {
  width: 1080,
  height: 1920,
  fps: FPS,
  frames: FRAMES,
  faces: [FACE],
  sceneAt(frame) {
    const u = frame / FRAMES;
    const nodes: Node[] = [
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: 1080,
        h: 1920,
        fill: {
          linear: [0, 0, 0, 1920],
          stops: [
            [0, '#f4f1ea'],
            [1, '#e4572e'],
          ],
        },
      },
      {
        type: 'group',
        blur: 60,
        opacity: 0.6,
        children: [{ type: 'path', d: circlePath(540 + 300 * Math.cos(u * 6.28), 960, 260), fill: '#1b1b1b' }],
      },
      {
        type: 'group',
        x: 540,
        y: 960,
        rotate: u * 90,
        scale: 1 + 0.2 * u,
        blend: 'multiply',
        clip: { rect: [-300, -300, 600, 600, 80] },
        children: [
          { type: 'rect', x: -300, y: -300, w: 600, h: 600, r: 80, fill: 'rgba(228,87,46,0.8)' },
          { type: 'path', d: 'M-200 0L200 0', stroke: '#1b1b1b', width: 24, cap: 'round' },
        ],
      },
      {
        type: 'text',
        text: `CHECK ${String(frame).padStart(2, '0')}`,
        x: 540,
        y: 400,
        size: 160,
        face: FACE,
        fill: '#1b1b1b',
        align: 'center',
        tracking: 0.04,
      },
    ];
    return nodes;
  },
};

export type StartupResult = {
  ok: boolean;
  /** Why not, in words a person can read. */
  reason?: string;
  ms: number;
  cached: boolean;
  detail?: Record<string, unknown>;
};

const cacheKey = () => `endou-engine-check:v${ENGINE_VERSION}:${navigator.userAgent}`;

/** Runs the check, or returns the answer this browser version already gave. `force` runs it again. */
export async function startupCheck({ force = false }: { force?: boolean } = {}): Promise<StartupResult> {
  if (!force) {
    try {
      const hit = localStorage.getItem(cacheKey());
      if (hit) return { ...(JSON.parse(hit) as StartupResult), cached: true };
    } catch {
      /* no storage: run the check */
    }
  }
  const start = performance.now();
  const result = await runCheck();
  result.ms = Math.round(performance.now() - start);
  try {
    localStorage.setItem(cacheKey(), JSON.stringify(result));
  } catch {
    /* no storage: the check runs again next time */
  }
  return result;
}

async function runCheck(): Promise<StartupResult> {
  const fail = (reason: string, detail?: Record<string, unknown>): StartupResult => ({
    ok: false,
    reason,
    ms: 0,
    cached: false,
    detail,
  });
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined')
    return fail('This browser has no video encoder (WebCodecs).');
  try {
    const out = await exportScene(checkScene);
    const detail: Record<string, unknown> = {
      bytes: out.blob.size,
      encoder: out.encoder,
      config: out.config,
      checks: out.checks,
    };
    if (out.encoder.packets !== FRAMES)
      return fail(`The encoder returned ${out.encoder.packets} of ${FRAMES} frames.`, detail);
    if (out.encoder.keyFrames < 1 || out.blob.size < 2000) return fail('The encoder returned an empty video.', detail);
    const { faces, blends, roundClip, colors } = out.checks;
    const badFace = Object.entries(faces).find(([, f]) => !f.loaded);
    if (badFace) return fail(`The font ${badFace[0]} did not load.`, detail);
    if (!blends || !roundClip || !colors)
      return fail('This browser draws the canvas differently from what the engine needs.', detail);
    const played = await probeVideo(out.blob);
    detail.playback = played;
    if (!played.ok) return fail(`The test video does not play back (${played.error}).`, detail);
    if (played.width !== checkScene.width || played.height !== checkScene.height)
      return fail(`The test video came out ${played.width}×${played.height}.`, detail);
    if (Math.abs((played.duration ?? 0) - FRAMES / FPS) > 0.2)
      return fail(`The test video is ${played.duration} s long instead of ${FRAMES / FPS} s.`, detail);
    return { ok: true, ms: 0, cached: false, detail };
  } catch (e) {
    return fail(String((e as Error)?.message ?? e));
  }
}
