// The web host: loads CanvasKit, hands react-native-skia's web adapter to the scene, plays it with its own
// frame loop and exports it with Mediabunny over WebCodecs.
import CanvasKitInit, { type CanvasKit, type Surface } from 'canvaskit-wasm';
import wasmUrl from 'canvaskit-wasm/bin/canvaskit.wasm?url';
import { JsiSkApi } from '@shopify/react-native-skia/lib/module/skia/web/JsiSkia';
import { JsiSkCanvas } from '@shopify/react-native-skia/lib/module/skia/web/JsiSkCanvas';
import {
  ALL_FORMATS, BlobSource, BufferTarget, CanvasSource, Input, Mp4OutputFormat, Output, VideoSampleSink, canEncodeVideo,
} from 'mediabunny';
import semiUrl from '@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.ttf?url';
import boldUrl from '@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf?url';
import heavyUrl from '@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf?url';
import textUrl from '@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf?url';
import raceUrl from '../../../fixture/race.json?url';
import { SKIES, type Sky } from '../../../../../packages/core/src/weather';
import { FPS, FRAMES, H, W, type Typefaces } from '../scene/kit';
import { createScene } from '../scene/render';
import type { Skia } from '../scene/sk';
import type { Race } from '../scene/types';
import { buildWorld } from '../scene/world';

const BITRATE = 10_000_000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLCanvasElement>('stage');
const status = $('status');
const scrub = $<HTMLInputElement>('scrub');
const playButton = $<HTMLButtonElement>('play');
const exportButton = $<HTMLButtonElement>('export');
const skySelect = $<HTMLSelectElement>('sky');

const params = new URLSearchParams(location.search);

function rendererName(canvas: HTMLCanvasElement): string {
  const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
  if (!gl) return 'none (CPU raster)';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

type Target = { surface: Surface; gpu: boolean };
let ck: CanvasKit;

/** A surface of the given pixel size on the stage canvas: WebGL, or CPU raster when there is none. */
function makeTarget(width: number, height: number): Target {
  stage.width = width;
  stage.height = height;
  const gl = ck.MakeWebGLCanvasSurface(stage);
  if (gl) return { surface: gl, gpu: true };
  const sw = ck.MakeSWCanvasSurface(stage);
  if (!sw) throw new Error('Skia could not make a surface');
  return { surface: sw, gpu: false };
}

async function boot() {
  const began = performance.now();
  const bytes = async (url: string) => (await fetch(url)).arrayBuffer();
  const [canvasKit, race, ...fontData] = await Promise.all([
    CanvasKitInit({ locateFile: () => wasmUrl }),
    fetch(raceUrl).then((r) => r.json() as Promise<Race>),
    bytes(semiUrl), bytes(boldUrl), bytes(heavyUrl), bytes(textUrl),
  ]);
  ck = canvasKit;
  const Skia = JsiSkApi(ck) as unknown as Skia;
  const [semi, bold, heavy, body] = fontData.map((d) => {
    const face = Skia.Typeface.MakeFreeTypeFaceFromData(Skia.Data.fromBytes(new Uint8Array(d)));
    if (!face) throw new Error('A font did not load');
    return face;
  });
  const faces: Typefaces = { semi, bold, heavy, text: body };
  const world = buildWorld(race);

  const wanted = params.get('sky') as Sky | null;
  let sky: Sky | undefined = wanted && SKIES.includes(wanted) ? wanted : undefined;
  const night = params.has('night') ? params.get('night') === '1' : undefined;
  let scene = createScene(Skia, faces, race, world, { sky, night });
  for (const s of SKIES) skySelect.add(new Option(s, s, false, s === scene.weather.sky));

  // The preview draws at the size it shows; the export draws at full size.
  const previewScale = () => Math.min(1, Math.max(0.5, (stage.clientWidth * devicePixelRatio) / W));
  let scale = previewScale();
  let target = makeTarget(Math.round(W * scale), Math.round(H * scale));
  let frame = Number(params.get('frame') ?? 0);
  let playing = !params.has('frame') && !params.has('bench');
  let exporting = false;

  const render = (f: number, s: number) => {
    // getCanvas also makes this surface's GL context current.
    const raw = target.surface.getCanvas();
    const canvas = new JsiSkCanvas(ck, raw);
    raw.save();
    raw.scale(s, s);
    scene.draw(canvas as never, f);
    raw.restore();
    target.surface.flush();
  };
  const show = () => {
    render(frame, stage.width / W);
    scrub.value = String(frame);
  };

  let clock = performance.now();
  let started = frame;
  const loop = (now: number) => {
    if (playing && !exporting) {
      const next = (started + Math.floor(((now - clock) / 1000) * FPS)) % FRAMES;
      if (next !== frame) {
        frame = next;
        show();
      }
    }
    requestAnimationFrame(loop);
  };
  const setPlaying = (p: boolean) => {
    playing = p;
    clock = performance.now();
    started = frame;
    playButton.textContent = p ? 'Pause' : 'Play';
  };
  playButton.onclick = () => setPlaying(!playing);
  scrub.oninput = () => {
    setPlaying(false);
    frame = Number(scrub.value);
    show();
  };
  skySelect.onchange = () => {
    sky = skySelect.value as Sky;
    scene = createScene(Skia, faces, race, world, { sky, night });
    show();
  };

  async function exportVideo(onProgress?: (done: number) => void) {
    if (!('VideoEncoder' in window) || !(await canEncodeVideo('avc', { width: W, height: H, bitrate: BITRATE }))) {
      throw new Error('This browser cannot encode H.264 with WebCodecs.');
    }
    exporting = true;
    const was = playing;
    setPlaying(false);
    target.surface.delete();
    target = makeTarget(W, H);
    try {
      const t0 = performance.now();
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
      const video = new CanvasSource(stage, { codec: 'avc', bitrate: BITRATE, keyFrameInterval: 2 });
      output.addVideoTrack(video, { frameRate: FPS });
      await output.start();
      let drawMs = 0;
      let wasmPeak = 0;
      for (let f = 0; f < FRAMES; f++) {
        const d0 = performance.now();
        render(f, 1);
        drawMs += performance.now() - d0;
        // Captured synchronously, before the browser can clear the drawing buffer.
        await video.add(f / FPS, 1 / FPS);
        if (f % 15 === 0) {
          wasmPeak = Math.max(wasmPeak, (ck as unknown as { HEAPU8: Uint8Array }).HEAPU8?.byteLength ?? 0);
          onProgress?.(f / FRAMES);
          await new Promise((r) => setTimeout(r));
        }
      }
      await output.finalize();
      const seconds = (performance.now() - t0) / 1000;
      const blob = new Blob([output.target.buffer!], { type: 'video/mp4' });
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return {
        blob,
        stats: {
          seconds, drawMsPerFrame: drawMs / FRAMES, gpu: target.gpu ? rendererName(stage) : 'none (CPU raster)',
          wasmHeapMB: Math.round(wasmPeak / 1e6), jsHeapMB: memory ? Math.round(memory.usedJSHeapSize / 1e6) : null,
        },
      };
    } finally {
      target.surface.delete();
      target = makeTarget(Math.round(W * scale), Math.round(H * scale));
      exporting = false;
      show();
      setPlaying(was);
    }
  }

  let lastUrl = '';
  exportButton.onclick = async () => {
    exportButton.disabled = true;
    try {
      const { blob, stats } = await exportVideo((p) => (status.textContent = `Exporting ${Math.round(p * 100)}%`));
      const file = new File([blob], 'endou-triathlon.mp4', { type: 'video/mp4' });
      URL.revokeObjectURL(lastUrl);
      lastUrl = URL.createObjectURL(blob);
      status.textContent = `${(blob.size / 1e6).toFixed(1)} MB in ${stats.seconds.toFixed(1)} s · `;
      const link = Object.assign(document.createElement('a'), { href: lastUrl, download: file.name, textContent: 'Save MP4' });
      status.append(link);
      // A share sheet needs a fresh tap: never call it straight after the rendering.
      if (navigator.canShare?.({ files: [file] })) {
        const share = Object.assign(document.createElement('button'), { textContent: 'Share' });
        share.onclick = () => navigator.share({ files: [file] }).catch(() => {});
        status.append(' ', share);
      }
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      exportButton.disabled = false;
    }
  };

  // ---- hooks for bench.mjs ----
  let exported: Blob | null = null;
  const base64 = (blob: Blob) =>
    new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve((r.result as string).split(',')[1]);
      r.readAsDataURL(blob);
    });
  Object.assign(window, {
    __endou: {
      renderer: () => (target.gpu ? rendererName(stage) : 'none (CPU raster)'),
      async export() {
        const { blob, stats } = await exportVideo();
        exported = blob;
        return { ...stats, bytes: blob.size, data: await base64(blob) };
      },
      /** Decodes every frame of an MP4 (the last export, or one given) and returns the PNGs asked for. */
      async verify(seconds: number[], data?: string) {
        const blob = data ? await (await fetch(`data:video/mp4;base64,${data}`)).blob() : exported!;
        const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
        const track = (await input.getPrimaryVideoTrack())!;
        const sink = new VideoSampleSink(track);
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d')!;
        const want = seconds.map((s) => Math.round(s * FPS));
        const shots: string[] = [];
        let frames = 0;
        for await (const sample of sink.samples()) {
          const k = want.indexOf(frames);
          if (k >= 0) {
            sample.draw(ctx, 0, 0, W, H);
            shots[k] = canvas.toDataURL('image/png').split(',')[1];
          }
          frames++;
          sample.close();
        }
        return {
          frames, shots, duration: await input.computeDuration(),
          codec: await track.getCodecParameterString(), width: await track.getDisplayWidth(), height: await track.getDisplayHeight(),
        };
      },
      /** Milliseconds per frame drawing at the preview's size and at full size, with nothing encoding. */
      time() {
        const run = () => {
          const t0 = performance.now();
          for (let f = 0; f < 90; f++) render(f * 5, stage.width / W);
          return (performance.now() - t0) / 90;
        };
        return { previewMs: run(), size: `${stage.width}x${stage.height}` };
      },
    },
  });

  show();
  setPlaying(playing);
  requestAnimationFrame(loop);
  status.textContent = `Skia ready in ${((performance.now() - began) / 1000).toFixed(1)} s · ${target.gpu ? 'WebGL' : 'CPU raster'}`;
  document.body.dataset.ready = '1';
}

boot().catch((e) => {
  console.error(e);
  status.textContent = e instanceof Error ? e.message : String(e);
  document.body.dataset.ready = 'error';
});
