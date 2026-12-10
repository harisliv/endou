// The engine's MP4 encoder: canvas frames in, an H.264 MP4 Blob out, on the user's own device.
//
// WebCodecs `VideoEncoder` encodes and Mediabunny muxes. Frames go through Mediabunny's
// `VideoSampleSource`, whose encoder wrapper already works around real browser bugs (Firefox's doubled
// SPS byte and shifted timestamps, Chrome reclaiming idle encoders). What matters stays in our hands:
//   - one config everywhere (plan §2): H.264 Constrained Baseline, level 4.0, 10 Mbps. High and Main
//     stall on iOS, so no device gets them;
//   - backpressure: every add is awaited, so at most a few 8 MB frames are in flight;
//   - stalls: a watchdog turns an encoder that silently stops into an error. No retry with another config.

import { BufferTarget, Mp4OutputFormat, Output, Quality, VideoSample, VideoSampleSource } from 'mediabunny';

/** Constrained Baseline (0x42, constraint_set1), level 4.0 (0x28). */
export const H264_CODEC = 'avc1.424028';
export const BITRATE = 10_000_000;
/** Visible time the encoder may make no progress before the export stops. */
export const STALL_MS = 5_000;

export type EncoderConfig = {
  codec: string;
  width: number;
  height: number;
  bitrate: number;
  bitrateMode: 'variable';
  framerate: number;
  latencyMode: 'quality';
  hardwareAcceleration: 'prefer-hardware' | 'no-preference';
  avc: { format: 'avc' };
};

const errorText = (e: unknown) => String((e as Error)?.message ?? e);

function timeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} gave no answer in ${ms / 1000} s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * The one config, with the hardware encoder when the device has one. The hardware preference is a hint
 * to the same encoder path, not a second format: the codec, level and bitrate never change.
 * Null when the device has no H.264 encoder for this size.
 */
export async function h264Config(width: number, height: number, fps: number): Promise<EncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
    const config: EncoderConfig = {
      codec: H264_CODEC,
      width,
      height,
      bitrate: BITRATE,
      bitrateMode: 'variable',
      framerate: fps,
      latencyMode: 'quality', // 'realtime' may drop frames; an export must keep every one
      hardwareAcceleration,
      avc: { format: 'avc' }, // length-prefixed NALUs plus a description, what MP4 needs
    };
    try {
      const res = await timeout(VideoEncoder.isConfigSupported(config), 5000, 'isConfigSupported');
      if (res?.supported) return config;
    } catch {
      /* try the next preference */
    }
  }
  return null;
}

/**
 * For the device matrix only: lets a run ask the encoder for Annex B packets (parameter sets inside the
 * stream, which the muxer then reads itself) instead of the default, to see whether that is the one
 * setting that works everywhere. The engine ships with exactly one of them.
 */
export const experiment: { avcFormat: 'avc' | 'annexb' } = { avcFormat: 'avc' };

export class EncoderStallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncoderStallError';
  }
}

/**
 * Rejects when `promise` has not settled after `ms` of visible time. Time while the page is hidden
 * doesn't count, and neither does more than 1 s between ticks, so a phone that suspends the tab and
 * resumes it later doesn't read as a stall.
 */
function watchdog<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let waited = 0;
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
      if (visible) waited += Math.min(now - last, 1000);
      last = now;
      if (waited >= ms) {
        clearInterval(tick);
        reject(new EncoderStallError(`The encoder stopped responding while ${what} (no progress for ${Math.round(ms / 1000)} s).`));
      }
    }, 250);
    promise.then(
      (v) => {
        clearInterval(tick);
        resolve(v);
      },
      (e) => {
        clearInterval(tick);
        reject(e);
      },
    );
  });
}

export type EncoderStats = { frames: number; packets: number; keyFrames: number; bytes: number; maxInFlight: number };

/**
 * Streams frames into an H.264 MP4 held in memory (fast start: the moov box goes first).
 *
 * Call `addCanvas` right after drawing, in the same task. Await every add before drawing the next frame;
 * that is the backpressure. Frame `i` is stamped `i / fps` s; a keyframe every 2 s.
 */
export async function createMp4Encoder({ width, height, fps, stallMs = STALL_MS }: { width: number; height: number; fps: number; stallMs?: number }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('This browser has no WebCodecs VideoEncoder, so it cannot make videos.');
  }
  if (width % 2 || height % 2) throw new Error(`H.264 needs even dimensions, got ${width}×${height}.`);
  const config = await h264Config(width, height, fps);
  if (!config) throw new Error(`This device has no H.264 encoder for ${width}×${height} at ${fps} fps.`);

  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const stats: EncoderStats = { frames: 0, packets: 0, keyFrames: 0, bytes: 0, maxInFlight: 0 };
  let used: unknown = null;

  const source = new VideoSampleSource({
    codec: 'avc',
    fullCodecString: config.codec,
    hardwareAcceleration: config.hardwareAcceleration,
    quality: new Quality({ bitrate: config.bitrate, bitrateMode: config.bitrateMode }),
    latencyMode: config.latencyMode,
    keyFrameInterval: 2,
    onEncoderConfig: (c) => {
      if (experiment.avcFormat === 'annexb') (c as VideoEncoderConfig).avc = { format: 'annexb' };
      used = JSON.parse(JSON.stringify(c));
    },
    onEncodedPacket: (packet) => {
      stats.packets++;
      stats.bytes += packet.byteLength;
      if (packet.type === 'key') stats.keyFrames++;
    },
  });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  const keyEvery = Math.max(1, Math.round(2 * fps));
  let state: 'open' | 'finished' | 'failed' | 'canceled' = 'open';
  let failure: Error | null = null;
  let lastIndex = -1;

  const describe = () => `${config.codec}, ${config.hardwareAcceleration}`;

  async function fail(e: unknown, where: string): Promise<never> {
    if (state === 'open') {
      state = 'failed';
      failure =
        e instanceof EncoderStallError
          ? new EncoderStallError(`${e.message} ${describe()}.`)
          : new Error(`H.264 encoding failed ${where} (${describe()}): ${errorText(e)}`, { cause: e });
      try {
        await timeout(output.cancel(), 3000, 'cancel');
      } catch {
        /* already broken */
      }
    }
    throw failure;
  }

  return {
    /** The config asked for, and (after the first frame) the one the encoder was configured with. */
    config,
    get used() {
      return used;
    },
    get stats(): EncoderStats {
      return { ...stats };
    },
    /** Snapshots the canvas now, encodes it, closes the snapshot. Resolves when the next frame may be drawn. */
    async addCanvas(canvas: HTMLCanvasElement | OffscreenCanvas, frameIndex: number) {
      if (state === 'failed') throw failure;
      if (state !== 'open') throw new Error(`The encoder is ${state}.`);
      if (!(frameIndex > lastIndex)) throw new Error(`Frames must come in order: got ${frameIndex} after ${lastIndex}.`);
      // Before any await: the canvas must be read in the caller's task.
      const frame = new VideoFrame(canvas, { timestamp: Math.round((frameIndex * 1e6) / fps), duration: Math.round(1e6 / fps) });
      lastIndex = frameIndex;
      const sample = new VideoSample(frame, { timestamp: frameIndex / fps, duration: 1 / fps });
      stats.frames++;
      stats.maxInFlight = Math.max(stats.maxInFlight, stats.frames - stats.packets);
      const adding = source.add(sample, { keyFrame: frameIndex % keyEvery === 0 });
      adding.catch(() => {}); // a watchdog timeout leaves it behind; its rejection is handled below
      try {
        // The first frame also sets up the encoder (and on Firefox runs a small detection encode).
        await watchdog(adding, frameIndex === 0 ? Math.max(stallMs, 20_000) : stallMs, `encoding frame ${frameIndex}`);
      } catch (e) {
        await fail(e, `at frame ${frameIndex}`);
      } finally {
        sample.close(); // closes the VideoFrame; encode() worked on its own copy
      }
    },
    /** Flushes the encoder, writes the MP4 and returns it. */
    async finish(): Promise<Blob> {
      if (state === 'failed') throw failure;
      if (state !== 'open') throw new Error(`The encoder is ${state}.`);
      try {
        await watchdog(output.finalize(), Math.max(stallMs * 2, 30_000), 'flushing the last frames');
      } catch (e) {
        await fail(e, 'while finishing the file');
      }
      state = 'finished';
      return new Blob([target.buffer!], { type: 'video/mp4' });
    },
    /** Stops encoding and frees the encoder. Safe to call at any time. */
    async cancel() {
      if (state !== 'open') return;
      state = 'canceled';
      try {
        await timeout(output.cancel(), 3000, 'cancel');
      } catch {
        /* nothing left to free */
      }
    },
  };
}
