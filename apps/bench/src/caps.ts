// The encoder-caps probe (docs/research/2026-12-android-encoder-caps.md): which H.264 configs this device's
// WebCodecs says yes to, which of them really encode, and whether a landscape file with a 90° rotation
// plays back as portrait. Research only: the engine is untouched. Runs only when asked for (tests=caps).
//
// Inside the Android test shell it also reads the platform's own MediaCodec caps for every AVC encoder
// (lab/android-shell, AndroidCaps), so Chromium's answer can be checked against what the codec declares.

import { BufferTarget, Mp4OutputFormat, Output, Quality, VideoSample, VideoSampleSource } from 'mediabunny';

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

const SIZES: [number, number][] = [
  [1080, 1920], // what we export today
  [1920, 1080], // the same frame turned on its side (the CDD's 1080p profile)
  [1088, 1920],
  [1920, 1088],
  [1008, 1792], // fits a 1008×2048 box (Google's software encoder as Chrome ≤ 131 sees it)
  [720, 1280],
  [1280, 720],
];

const CODECS = [
  'avc1.424028', // Constrained Baseline 4.0, the engine's
  'avc1.42402a', // Constrained Baseline 4.2
  'avc1.424033', // Constrained Baseline 5.1
  'avc1.42e028', // Constrained Baseline 4.0, constraint_set0 too
  'avc1.4d0028', // Main 4.0
  'avc1.640028', // High 4.0
];

const ACCELERATIONS = ['prefer-hardware', 'no-preference', 'prefer-software'] as const;
type Acceleration = (typeof ACCELERATIONS)[number];

function config(codec: string, width: number, height: number, hardwareAcceleration: Acceleration): VideoEncoderConfig {
  return {
    codec,
    width,
    height,
    bitrate: 10_000_000,
    bitrateMode: 'variable',
    framerate: 30,
    latencyMode: 'quality',
    hardwareAcceleration,
    avc: { format: 'annexb' },
  };
}

/** isConfigSupported over the whole grid. Each answer, or the error it threw. */
async function grid() {
  const out: { size: string; codec: string; hw: Acceleration; supported: boolean | null; error?: string }[] = [];
  for (const [w, h] of SIZES)
    for (const codec of CODECS)
      for (const hw of ACCELERATIONS) {
        try {
          const res = await timeout(VideoEncoder.isConfigSupported(config(codec, w, h, hw)), 5000, 'isConfigSupported');
          out.push({ size: `${w}x${h}`, codec, hw, supported: res.supported ?? false });
        } catch (e) {
          out.push({ size: `${w}x${h}`, codec, hw, supported: null, error: errorText(e) });
        }
      }
  return out;
}

function paint(ctx: CanvasRenderingContext2D, w: number, h: number, i: number) {
  ctx.fillStyle = `hsl(${i * 6} 70% 50%)`;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.fillRect((i * 13) % (w - 200), (i * 29) % (h - 200), 200, 200);
}

/** 60 frames straight through VideoEncoder: does it say yes, and does it then really return every frame? */
async function encode(w: number, h: number, hw: Acceleration) {
  const c = config('avc1.424028', w, h, hw);
  const trial: Record<string, unknown> = { size: `${w}x${h}`, codec: c.codec, hw };
  const t0 = performance.now();
  try {
    trial.supported = (await timeout(VideoEncoder.isConfigSupported(c), 5000, 'isConfigSupported')).supported ?? false;
    if (!trial.supported) return trial;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    let packets = 0;
    let error: string | null = null;
    const enc = new VideoEncoder({
      output: (_chunk, meta) => {
        const d = meta?.decoderConfig;
        if (d && !trial.described)
          trial.described = { codec: d.codec, codedWidth: d.codedWidth, codedHeight: d.codedHeight };
        packets++;
      },
      error: (e) => void (error = e.message),
    });
    enc.configure(c);
    for (let i = 0; i < 60 && !error; i++) {
      paint(ctx, w, h, i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30), duration: Math.round(1e6 / 30) });
      enc.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();
      while (enc.encodeQueueSize > 4 && !error) await new Promise((r) => setTimeout(r, 5));
    }
    trial.flushed = await timeout(enc.flush(), 15_000, 'flush').then(
      () => true,
      (e) => errorText(e),
    );
    trial.packets = packets;
    trial.error = error;
    trial.works = trial.flushed === true && packets === 60 && !error;
    try {
      enc.close();
    } catch {
      /* closed by an error */
    }
  } catch (e) {
    trial.error = errorText(e);
    trial.works = false;
  }
  trial.ms = Math.round(performance.now() - t0);
  return trial;
}

/**
 * The one-code-path candidate: a portrait picture drawn turned 90° counter-clockwise into 1920×1080 frames,
 * muxed by Mediabunny with a 90° (clockwise) rotation in the track header. Does this browser's own player
 * show it 1080×1920 and upright? (A dark bar along the portrait picture's top tells which way is up.)
 */
async function rotated(hw: Acceleration) {
  const out: Record<string, unknown> = { hw };
  const t0 = performance.now();
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1920;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d')!;
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const source = new VideoSampleSource({
      codec: 'avc',
      fullCodecString: 'avc1.424028',
      hardwareAcceleration: hw,
      quality: new Quality({ bitrate: 10_000_000, bitrateMode: 'variable' }),
      latencyMode: 'quality',
      keyFrameInterval: 2,
      onEncoderConfig: (c) => {
        (c as VideoEncoderConfig).avc = { format: 'annexb' };
      },
    });
    output.addVideoTrack(source, { frameRate: 30, rotation: 90 });
    await output.start();
    for (let i = 0; i < 60; i++) {
      // Portrait space (1080×1920), turned so that rotating the stored frame 90° clockwise stands it up.
      ctx.setTransform(0, -1, 1, 0, 0, 1080);
      ctx.fillStyle = '#e4572e';
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = '#1b1b1b';
      ctx.fillRect(0, 0, 1080, 160); // the top
      ctx.fillRect(100 + ((i * 10) % 700), 900, 200, 200);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / 30), duration: Math.round(1e6 / 30) });
      const sample = new VideoSample(frame, { timestamp: i / 30, duration: 1 / 30 });
      await timeout(source.add(sample, { keyFrame: i % 60 === 0 }), 20_000, `frame ${i}`);
      sample.close();
    }
    await timeout(output.finalize(), 30_000, 'finalize');
    const blob = new Blob([target.buffer!], { type: 'video/mp4' });
    out.bytes = blob.size;
    // The browser's own player: does it apply the rotation?
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(blob);
    try {
      video.src = url;
      await timeout(
        new Promise<void>((resolve, reject) => {
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error(video.error?.message || 'decode error'));
        }),
        15_000,
        'loadeddata',
      );
      out.videoWidth = video.videoWidth;
      out.videoHeight = video.videoHeight;
      // Which edge is dark: top means upright.
      const c2 = document.createElement('canvas');
      c2.width = video.videoWidth;
      c2.height = video.videoHeight;
      const x = c2.getContext('2d')!;
      x.drawImage(video, 0, 0);
      const dark = (px: number, py: number) => {
        const [r, g, b] = x.getImageData(px, py, 1, 1).data;
        return r + g + b < 150;
      };
      const W = c2.width;
      const H = c2.height;
      out.darkEdge = dark(W / 2, 20)
        ? 'top'
        : dark(W / 2, H - 20)
          ? 'bottom'
          : dark(20, H / 2)
            ? 'left'
            : dark(W - 20, H / 2)
              ? 'right'
              : 'none';
      out.upright = out.videoWidth === 1080 && out.videoHeight === 1920 && out.darkEdge === 'top';
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (e) {
    out.error = errorText(e);
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

type AndroidCaps = { avcEncoders: () => string };

export async function capsProbe() {
  const nativeCaps = (window as unknown as { AndroidCaps?: AndroidCaps }).AndroidCaps;
  let mediaCodec: unknown = null;
  if (nativeCaps) {
    try {
      mediaCodec = JSON.parse(nativeCaps.avcEncoders());
    } catch (e) {
      mediaCodec = { error: errorText(e) };
    }
  }
  if (typeof VideoEncoder === 'undefined')
    return { userAgent: navigator.userAgent, mediaCodec, error: 'no VideoEncoder' };
  const answers = await grid();
  const encodes = [];
  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080],
  ] as const)
    for (const hw of ['prefer-hardware', 'no-preference'] as const) encodes.push(await encode(w, h, hw));
  const rotations = [];
  for (const hw of ['prefer-hardware', 'no-preference'] as const) rotations.push(await rotated(hw));
  return { userAgent: navigator.userAgent, mediaCodec, grid: answers, encodes, rotated: rotations };
}
