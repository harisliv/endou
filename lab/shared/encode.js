// The engine's MP4 encoder: canvas frames in, an H.264 MP4 Blob out, on the user's own device.
//
// WebCodecs `VideoEncoder` encodes and Mediabunny 1.66.0 (vendored, MPL-2.0) muxes. Frames go
// through Mediabunny's `VideoSampleSource` instead of a `VideoEncoder` we drive ourselves,
// because its encoder wrapper already works around real browser bugs we would otherwise copy:
// Firefox writing a doubled SPS byte into the avcC record (bugzilla 2082867), Firefox shifting
// H.264 chunk timestamps by one frame (bugzilla 2082890), and Chrome reclaiming idle encoders
// in background tabs. What matters on phones stays in our hands:
//   - the config: `pickH264Config` picks codec string, profile, level and hardware preference;
//   - backpressure: every add is awaited, and Mediabunny only resolves it once the encoder queue
//     is under 4 frames and the muxer has caught up, so at most a few 8 MB frames are in flight;
//   - stalls: a watchdog turns an encoder that silently stops emitting (Safari 27's H.264
//     Main/High bug, WebKit PR 74602) into an error instead of an export that never ends.

const MEDIABUNNY_URL = '../vendor/mediabunny.mjs';

// H.264 levels we offer, from Table A-1: max frame size and max rate in macroblocks, max bitrate
// in kbit/s for Baseline/Main (High allows 1.25×).
const LEVELS = [
  { id: '4.0', hex: '28', maxFs: 8192, maxMbps: 245760, maxKbps: 20000 },
  { id: '4.2', hex: '2a', maxFs: 8704, maxMbps: 522240, maxKbps: 50000 },
  { id: '5.1', hex: '33', maxFs: 36864, maxMbps: 983040, maxKbps: 240000 },
];

// profile_idc + constraint flags. Baseline is constrained baseline (constraint_set1), the form
// Mediabunny uses itself on WebKit.
const PROFILES = [
  { id: 'high', name: 'High', prefix: '6400', kbpsFactor: 1.25 },
  { id: 'main', name: 'Main', prefix: '4d00', kbpsFactor: 1 },
  { id: 'baseline', name: 'Baseline', prefix: '4240', kbpsFactor: 1 },
];

const HARDWARE = ['prefer-hardware', 'no-preference'];

// Other codecs, probed for information only (MP4 for Instagram means H.264 for now).
const OTHER_CODECS = [
  { family: 'hevc', label: 'HEVC Main 4.1', codec: 'hvc1.1.6.L123.B0' },
  { family: 'vp9', label: 'VP9 profile 0 4.0', codec: 'vp09.00.40.08' },
  { family: 'av1', label: 'AV1 Main 4.0', codec: 'av01.0.08M.08' },
];

/** True in Safari and every iOS browser (all WebKit underneath), like Mediabunny's own check. */
export function isWebKit() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent ?? '';
  return !!(
    /apple/i.test(navigator.vendor ?? '') ||
    (/AppleWebKit/.test(ua) && !/Chrome/.test(ua)) ||
    /\b(iPad|iPhone|iPod)\b/.test(ua)
  );
}

/** "High 4.0" for an avc1 codec string, or the string itself for anything else. */
export function describeCodec(codec) {
  const m = /^avc1\.([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(codec ?? '');
  if (!m) return codec ?? '';
  const profile = { 64: 'High', '4d': 'Main', 42: 'Baseline' }[m[1].toLowerCase()] ?? `profile 0x${m[1]}`;
  const level = parseInt(m[3], 16);
  return `${profile} ${Math.floor(level / 10)}.${level % 10}`;
}

function levelFits(level, profile, { width, height, fps, bitrate }) {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  return mbs <= level.maxFs && mbs * fps <= level.maxMbps && bitrate <= level.maxKbps * 1000 * profile.kbpsFactor;
}

function h264Config(profile, level, hardwareAcceleration, { width, height, fps, bitrate }) {
  return {
    codec: `avc1.${profile.prefix}${level.hex}`,
    width,
    height,
    bitrate,
    bitrateMode: 'variable',
    framerate: fps,
    latencyMode: 'quality', // 'realtime' may drop frames; an export must keep every one
    hardwareAcceleration,
    avc: { format: 'avc' }, // length-prefixed NALUs plus a description, what MP4 needs
  };
}

const errorText = (e) => String(e?.message ?? e);

function timeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} gave no answer in ${ms / 1000} s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function isSupported(config) {
  try {
    const res = await timeout(VideoEncoder.isConfigSupported(config), 5000, 'isConfigSupported');
    return { supported: !!res?.supported };
  } catch (e) {
    return { supported: false, error: errorText(e) };
  }
}

/**
 * Which encoder configs this device supports, for 1080×1920 @ 30 fps by default. Never throws.
 * H.264 Baseline/Main/High × levels 4.0/4.2/5.1 × prefer-hardware/no-preference, then HEVC, VP9
 * and AV1 for information. Queries run one at a time: some Android encoders misbehave when asked
 * in parallel.
 */
export async function probeEncoders({ width = 1080, height = 1920, fps = 30, bitrate = 10_000_000 } = {}) {
  const dims = { width, height, fps, bitrate };
  const rows = [];
  for (const profile of PROFILES) {
    for (const level of LEVELS) {
      for (const hw of HARDWARE) {
        rows.push({
          label: `H.264 ${profile.name} ${level.id}`,
          family: 'h264',
          profile: profile.id,
          level: level.id,
          config: h264Config(profile, level, hw, dims),
        });
      }
    }
  }
  for (const other of OTHER_CODECS) {
    for (const hw of HARDWARE) {
      rows.push({
        label: other.label,
        family: other.family,
        config: { codec: other.codec, width, height, bitrate, framerate: fps, hardwareAcceleration: hw },
      });
    }
  }

  const out = [];
  for (const { config, ...row } of rows) {
    const base = { ...row, codec: config.codec, hardwareAcceleration: config.hardwareAcceleration };
    if (typeof VideoEncoder === 'undefined') {
      out.push({ ...base, supported: false, error: 'VideoEncoder is missing' });
      continue;
    }
    out.push({ ...base, ...(await isSupported(config)) });
  }
  return out;
}

/**
 * The best supported H.264 config, or null. Order: prefer-hardware before no-preference, then
 * High → Main → Baseline, each at the lowest of 4.0/4.2/5.1 that fits the size, rate and bitrate.
 * On WebKit, Baseline goes first: Safari 27.0's H.264 encoder never emits output for Main or High
 * in 'quality' mode (mediabunny#541, fixed by WebKit PR 74602 but not yet shipped everywhere).
 */
export async function pickH264Config({ width = 1080, height = 1920, fps = 30, bitrate = 10_000_000 } = {}) {
  if (typeof VideoEncoder === 'undefined') return null;
  const dims = { width, height, fps, bitrate };
  const profiles = isWebKit() ? [PROFILES[2], PROFILES[0], PROFILES[1]] : PROFILES;
  for (const hw of HARDWARE) {
    for (const profile of profiles) {
      for (const level of LEVELS) {
        if (!levelFits(level, profile, dims)) continue;
        const config = h264Config(profile, level, hw, dims);
        if ((await isSupported(config)).supported) return config;
      }
    }
  }
  return null;
}

/** H.264 configs for one profile, best first, for tests that want to try a specific one. */
export async function findH264Config(profileId, { width = 1080, height = 1920, fps = 30, bitrate = 10_000_000 } = {}) {
  if (typeof VideoEncoder === 'undefined') return null;
  const dims = { width, height, fps, bitrate };
  const profile = PROFILES.find((p) => p.id === profileId);
  if (!profile) return null;
  for (const hw of HARDWARE) {
    for (const level of LEVELS) {
      if (!levelFits(level, profile, dims)) continue;
      const config = h264Config(profile, level, hw, dims);
      if ((await isSupported(config)).supported) return config;
    }
  }
  return null;
}

let mediabunny = null;
/** Loads the vendored Mediabunny on first use, so pages that only probe never pay for it. */
export function loadMediabunny() {
  if (!mediabunny) {
    mediabunny = import(MEDIABUNNY_URL).catch((e) => {
      mediabunny = null;
      throw new Error(`Could not load Mediabunny (${MEDIABUNNY_URL}): ${errorText(e)}`);
    });
  }
  return mediabunny;
}

export class EncoderStallError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EncoderStallError';
  }
}

/**
 * Rejects when `promise` has not settled after `ms` of visible time. Time while the page is
 * hidden doesn't count, and neither does more than 1 s between ticks, so a phone that suspends
 * the tab and resumes it later doesn't read as a stall.
 */
function watchdog(promise, ms, what) {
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
        reject(
          new EncoderStallError(
            `The encoder stopped responding while ${what} (no progress for ${Math.round(ms / 1000)} s).`,
          ),
        );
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

/**
 * Streams frames into an H.264 MP4 held in memory (fast start: the moov box goes first).
 *
 * Call `addCanvas` right after drawing, in the same task: it snapshots the canvas into a
 * VideoFrame before its first await, so a WebGL canvas still holds its pixels. Await every add
 * before drawing the next frame; that is the backpressure. Frame `i` is stamped `i * 1e6 / fps` µs
 * and lasts `1e6 / fps` µs; every `2 * fps`-th frame is a keyframe.
 *
 * @param {object} options
 * @param {number} options.width
 * @param {number} options.height
 * @param {number} options.fps
 * @param {number} [options.bitrate] bits per second, variable bitrate
 * @param {VideoEncoderConfig} [options.config] skip `pickH264Config` and use this config
 * @param {number} [options.stallMs] visible time an add or the final flush may take before it counts as a stall
 */
export async function createMp4Encoder({
  width,
  height,
  fps,
  bitrate = 10_000_000,
  config: forced,
  stallMs = 10_000,
} = {}) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('This browser has no WebCodecs VideoEncoder, so it cannot encode MP4 on the device.');
  }
  if (width % 2 || height % 2) throw new Error(`H.264 needs even dimensions, got ${width}×${height}.`);

  const picked = forced ?? (await pickH264Config({ width, height, fps, bitrate }));
  if (!picked) throw new Error(`No H.264 encoder on this device accepts ${width}×${height} at ${fps} fps.`);

  const mb = await loadMediabunny();
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target });

  let used = null;
  const stats = {
    frames: 0, // frames handed to the encoder
    packets: 0, // encoded packets back out
    keyFrames: 0,
    bytes: 0,
    maxInFlight: 0, // frames handed in but not yet back out as packets (queue + encoder pipeline)
    maxEncodeQueueSize: null, // VideoEncoder.encodeQueueSize right after encode(), when readable
  };

  const source = new mb.VideoSampleSource({
    codec: 'avc',
    fullCodecString: picked.codec,
    hardwareAcceleration: picked.hardwareAcceleration ?? 'no-preference',
    quality: new mb.Quality({ bitrate: picked.bitrate ?? bitrate, bitrateMode: picked.bitrateMode ?? 'variable' }),
    latencyMode: picked.latencyMode ?? 'quality',
    keyFrameInterval: 2,
    onEncoderConfig: (c) => {
      used = JSON.parse(JSON.stringify(c));
    },
    onEncodedSample: () => {
      // Best effort: Mediabunny keeps its VideoEncoder private. Read right before encode(), so the
      // queue right after is one more.
      const q = source._encoder?.encoder?.encodeQueueSize;
      if (typeof q === 'number') stats.maxEncodeQueueSize = Math.max(stats.maxEncodeQueueSize ?? 0, q + 1);
    },
    onEncodedPacket: (packet) => {
      stats.packets++;
      stats.bytes += packet.byteLength;
      if (packet.type === 'key') stats.keyFrames++;
    },
  });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();

  const durationUs = Math.round(1e6 / fps);
  const keyEvery = Math.max(1, Math.round(2 * fps));
  let state = 'open'; // 'open' | 'finished' | 'failed' | 'canceled'
  let failure = null;
  let lastIndex = -1;
  let mimeType = 'video/mp4';

  const describe = () =>
    `${picked.codec} ${describeCodec(picked.codec)}, ${picked.hardwareAcceleration ?? 'no-preference'}`;

  async function fail(e, where) {
    if (state === 'open') {
      state = 'failed';
      const err =
        e instanceof EncoderStallError
          ? e
          : new Error(`H.264 encoding failed ${where} (${describe()}): ${errorText(e)}`, { cause: e });
      if (e instanceof EncoderStallError) err.message += ` ${describe()}.`;
      failure = err;
      try {
        await timeout(output.cancel(), 3000, 'cancel');
      } catch {
        /* already broken */
      }
    }
    throw failure;
  }

  function checkOpen(frameIndex) {
    if (state === 'failed') throw failure;
    if (state !== 'open') throw new Error(`The encoder is ${state}.`);
    if (!(frameIndex > lastIndex)) throw new Error(`Frames must come in order: got ${frameIndex} after ${lastIndex}.`);
  }

  async function encode(frame, frameIndex) {
    lastIndex = frameIndex;
    const sample = new mb.VideoSample(frame, { timestamp: frameIndex / fps, duration: 1 / fps });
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
  }

  return {
    /** The VideoEncoderConfig Mediabunny configured the encoder with (the picked one until the first frame). */
    get config() {
      return used ?? picked;
    },
    /** The config `pickH264Config` chose (or the one passed in). */
    picked,
    /** The file's full MIME type with codecs, e.g. 'video/mp4; codecs="avc1.640028"', once finished. */
    get mimeType() {
      return mimeType;
    },
    /** Counters for reports; `maxEncodeQueueSize` is null where the encoder's queue isn't readable. */
    get stats() {
      return { ...stats };
    },
    /** Snapshots the canvas now, encodes it, closes the snapshot. Resolves when the next frame may be drawn. */
    async addCanvas(canvas, frameIndex) {
      checkOpen(frameIndex);
      // Before any await: the canvas must be read in the caller's task.
      const frame = new VideoFrame(canvas, { timestamp: Math.round((frameIndex * 1e6) / fps), duration: durationUs });
      await encode(frame, frameIndex);
    },
    /** Encodes a caller-made VideoFrame and closes it. */
    async addFrame(frame, frameIndex) {
      try {
        checkOpen(frameIndex);
      } catch (e) {
        frame.close();
        throw e;
      }
      await encode(frame, frameIndex);
    },
    /** Flushes the encoder, writes the MP4 and returns it. */
    async finish() {
      if (state === 'failed') throw failure;
      if (state !== 'open') throw new Error(`The encoder is ${state}.`);
      try {
        await watchdog(output.finalize(), Math.max(stallMs * 2, 30_000), 'flushing the last frames');
      } catch (e) {
        await fail(e, 'while finishing the file');
      }
      state = 'finished';
      try {
        mimeType = await timeout(output.getMimeType(), 1000, 'getMimeType');
      } catch {
        /* the plain type is fine */
      }
      return new Blob([target.buffer], { type: 'video/mp4' });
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
