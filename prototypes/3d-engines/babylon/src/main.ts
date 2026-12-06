// The page: a phone-shaped preview with play and scrub, and a client-side MP4 export (Mediabunny + WebCodecs).
// No Remotion: our own frame loop.

import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/greek-600.css';
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo, Input, BlobSource, ALL_FORMATS, VideoSampleSink } from 'mediabunny';
import { FPS, FRAMES, H, W, areaName, conditions } from './data';
import { createRenderer, type Renderer } from './scene';
import { drawOverlay, FONT_SAMPLES } from './overlay';

const BITRATE = 10_000_000;
const params = new URLSearchParams(location.search);
const cond = conditions(params);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $<HTMLCanvasElement>('view');
view.width = W;
view.height = H;
const ctx = view.getContext('2d', { alpha: false })!;
const scrub = $<HTMLInputElement>('scrub');
const playButton = $<HTMLButtonElement>('play');
const exportButton = $<HTMLButtonElement>('export');
const status = $('status');
const download = $<HTMLAnchorElement>('download');

let renderer: Renderer;
let frame = 0;
let playing = false;
let exporting = false;

/** One frame of the story: 3D, then the overlay. A pure function of the frame number. */
function draw(f: number) {
  renderer.render(f);
  ctx.drawImage(renderer.canvas, 0, 0, W, H);
  drawOverlay(ctx, f, cond);
}

function show(f: number) {
  frame = f;
  scrub.value = String(f);
  $('time').textContent = `${(f / FPS).toFixed(1)}s`;
  draw(f);
}

function loop(start: number, from: number) {
  if (!playing || exporting) return;
  requestAnimationFrame((now) => {
    if (!playing || exporting) return;
    show((from + Math.floor(((now - start) / 1000) * FPS)) % FRAMES);
    loop(start, from);
  });
}

function setPlaying(p: boolean) {
  playing = p;
  playButton.textContent = p ? 'Pause' : 'Play';
  if (p) loop(performance.now(), frame);
}

export type ExportResult = { seconds: number; bytes: number; blob: Blob; codec: string; renderMs: number };

async function exportMp4(onProgress: (u: number) => void): Promise<ExportResult> {
  if (!('VideoEncoder' in window)) throw new Error('This browser has no WebCodecs VideoEncoder.');
  if (!(await canEncodeVideo('avc', { width: W, height: H, bitrate: BITRATE }))) throw new Error('This browser cannot encode H.264 at 1080×1920.');
  const started = performance.now();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  let codec = '';
  const source = new CanvasSource(view, {
    codec: 'avc',
    bitrate: BITRATE,
    keyFrameInterval: 2,
    latencyMode: 'quality',
    onEncoderConfig: (c) => {
      codec = c.codec;
    },
  });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  let renderMs = 0;
  for (let f = 0; f < FRAMES; f++) {
    const t = performance.now();
    draw(f);
    renderMs += performance.now() - t;
    // Resolves when the encoder can take more: the loop is paced by the slower of the two.
    await source.add(f / FPS, 1 / FPS);
    if (f % 5 === 0) {
      onProgress(f / FRAMES);
      await new Promise((r) => setTimeout(r));
    }
  }
  await output.finalize();
  const blob = new Blob([output.target.buffer!], { type: 'video/mp4' });
  return { seconds: (performance.now() - started) / 1000, bytes: blob.size, blob, codec, renderMs };
}

/** Decodes an exported MP4: how many frames really come out, and the frames asked for, as PNG data URLs. */
async function inspect(blob: Blob, wanted: number[]) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = (await input.getPrimaryVideoTrack())!;
  const sink = new VideoSampleSink(track);
  const canvas = document.createElement('canvas');
  canvas.width = await track.getDisplayWidth();
  canvas.height = await track.getDisplayHeight();
  const c = canvas.getContext('2d')!;
  const shots: Record<number, string> = {};
  let decoded = 0;
  for await (const sample of sink.samples()) {
    if (wanted.includes(decoded)) {
      sample.draw(c, 0, 0);
      shots[decoded] = canvas.toDataURL('image/png');
    }
    sample.close();
    decoded++;
  }
  const duration = await input.computeDuration();
  const codec = await track.getCodecParameterString();
  return { decoded, width: canvas.width, height: canvas.height, duration, codec, shots };
}

async function start() {
  status.textContent = 'Loading…';
  await Promise.all(FONT_SAMPLES.map((f) => document.fonts.load(f, `TRIATHLON ${areaName} Σ`)));
  renderer = await createRenderer(cond, params.get('gl') === '1');
  await renderer.ready();
  scrub.max = String(FRAMES - 1);
  scrub.addEventListener('input', () => {
    setPlaying(false);
    show(Number(scrub.value));
  });
  playButton.addEventListener('click', () => setPlaying(!playing));
  exportButton.addEventListener('click', async () => {
    setPlaying(false);
    exporting = true;
    exportButton.disabled = true;
    download.hidden = true;
    try {
      const r = await exportMp4((u) => (status.textContent = `Exporting ${Math.round(u * 100)}%`));
      download.href = URL.createObjectURL(r.blob);
      download.download = 'endou-triathlon-3d.mp4';
      download.hidden = false;
      status.textContent = `Done in ${r.seconds.toFixed(1)} s · ${(r.bytes / 1e6).toFixed(1)} MB`;
    } catch (e) {
      status.textContent = `Export failed: ${(e as Error).message}`;
    }
    exporting = false;
    exportButton.disabled = false;
    show(frame);
  });
  const info = `${renderer.gpu}`;
  status.textContent = info;
  show(Number(params.get('frame') ?? 0));
  for (const el of [scrub, playButton, exportButton]) el.disabled = false;

  (window as any).proto = {
    info: () => ({ api: renderer.api, gpu: renderer.gpu, ...renderer.stats() }),
    show: (f: number) => {
      setPlaying(false);
      show(f);
    },
    png: (f: number) => {
      draw(f);
      return view.toDataURL('image/png');
    },
    async export(wanted: number[]) {
      setPlaying(false);
      exporting = true;
      const r = await exportMp4(() => {});
      exporting = false;
      const check = await inspect(r.blob, wanted);
      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(r.blob);
      });
      return { seconds: r.seconds, bytes: r.bytes, renderSeconds: r.renderMs / 1000, encoder: r.codec, check, base64 };
    },
  };
  if (!params.has('frame') && !params.has('bench')) setPlaying(true);
}

start().catch((e) => {
  console.error(e);
  status.textContent = `Could not start: ${(e as Error).message}`;
  (window as any).protoError = String((e as Error).stack ?? e);
});
