// The bench: runs a story on our engine and reports what happened, with no taps.
//
//   index.html?auto=1&label=mac-safari&story=lapTrack&length=30
//
// Which story, theme, demo activity, length, effects and frames: see story.ts. Per engine, on a fresh page
// load so one engine's memory never counts against the other:
//   startup   the engine's own "can this device export?" check
//   checks    ours only: the story shell's checks on every frame (text in its box, credits on every frame)
//   export    the story to an MP4; then the file is read back (frames, duration, codec, plays?)
//   stills    the check frames as PNGs, through the export's painter (the compare harness diffs these)
//   mp4       two frames grabbed back out of the exported file
//   preview   8 s of the live preview, counting the frames it showed
//   fonts     ours only, after the rest: every face file and fallback run paints at the layout's widths
//             (fonts.ts); specimens=<theme ids> also sends a Greek specimen still per theme
//
// Results go to whoever is listening: the iOS shell's message handler, the Android shell's bridge,
// or POST /report on the server that served the page (ci/server.mjs).

import './diag/before-imports';
import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import './diag/after-mediabunny';
import { capacitorDone, capacitorReport, inCapacitor, loadRunQuery, shell } from './capacitor';
import './diag/after-capacitor';
import { CHECK_FRAMES, describeInput, FRAMES, LENGTH, storyInput, type EngineRunner } from './story';
import './diag/after-story';

// Inside the Capacitor app the query comes from run.json (capacitor.ts); the page reloads with it.
const reloading = await loadRunQuery();

// TEMPORARY Safari diagnostic (fix/safari-export): the canvas read-back probes (index.html), reported in order.
type Probe = Record<string, unknown>;
const probeWin = window as unknown as { __probe: (tag: string) => void; __probes: Probe[] };
const probe = (tag: string) => probeWin.__probe(tag);
let probesSent = 0;
async function sendProbes() {
  const fresh = probeWin.__probes.slice(probesSent);
  probesSent += fresh.length;
  for (const p of fresh) {
    for (const v of Object.values(p))
      if (v && typeof v === 'object' && 'blob' in v) (v as { blob: unknown }).blob = await (v as { blob: unknown }).blob;
    await report('diag', { probe: p });
  }
}
probe('after-runquery');

// Remotion was the other engine until the switch; its frames live on as the golden set (lab/matrix/golden).
// engines= is kept so old queries still run: any name but ours is dropped.
type EngineId = 'ours';
const ENGINE_IDS: readonly string[] = ['ours'];
const params = new URLSearchParams(location.search);
const auto = params.has('auto') || location.hash === '#auto';
const label = params.get('label') ?? 'manual';
const engines = (params.get('engines') ?? 'ours').split(',').filter((e): e is EngineId => ENGINE_IDS.includes(e));
const previewSeconds = Number(params.get('preview') ?? 8);
const exportLimit = Number(params.get('limit') ?? 300);
const only = params.get('tests')?.split(',') ?? null;
const wants = (test: string) => !only || only.includes(test);

const logEl = document.getElementById('log')!;
const stage = document.getElementById('stage')!;
function log(line: string) {
  logEl.textContent += `\n${line}`;
  window.scrollTo(0, document.body.scrollHeight);
}

// ---------- reporting ----------

type Native = {
  webkit?: { messageHandlers?: { report?: { postMessage: (s: string) => void } } };
  AndroidReport?: { post: (s: string) => void };
};
const native = window as unknown as Native;
const http =
  !inCapacitor && (location.protocol === 'http:' || (location.protocol === 'https:' && !native.AndroidReport));
let queue: Promise<unknown> = Promise.resolve();

/**
 * Every message this page load sent, without the PNGs, for a driver that can read the page but cannot
 * receive its POSTs (a cloud device behind a tunnel, via WebDriver's executeScript).
 */
const kept = {
  page: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  log: [] as Record<string, unknown>[],
  done: false,
};
(window as unknown as { __bench: typeof kept }).__bench = kept;

function report(id: string, data: Record<string, unknown> = {}) {
  const message = { id, label, at: Date.now(), ...(inCapacitor ? { shell: shell() } : {}), ...data };
  const body = JSON.stringify(message);
  kept.log.push({ ...message, png: undefined });
  if (id === 'done') kept.done = true;
  const ios = native.webkit?.messageHandlers?.report;
  if (inCapacitor) queue = queue.then(() => capacitorReport(params, body));
  else if (ios) ios.postMessage(body);
  else if (native.AndroidReport) native.AndroidReport.post(body);
  else if (http) {
    // One at a time and in order, so the server's log reads like the run.
    queue = queue.then(() => fetch('report', { method: 'POST', body }).catch(() => {}));
  }
  return queue;
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

const errorText = (e: unknown) => String((e as Error)?.message ?? e);
const heapMB = () => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? +(m.usedJSHeapSize / 1e6).toFixed(1) : null;
};

/**
 * Everything this page load fetched: the engine's real download, since each engine runs on a fresh page.
 * Blob and data URLs are the page's own work, not downloads. A cross-origin file (Google's fonts) reports
 * its size only when its server allows it; 0 means it was fetched but its size is hidden.
 */
function downloads() {
  return (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter((e) => /^(https?|capacitor):/.test(e.name) && !/\/(report|upload)(\?|$)/.test(e.name))
    .map((e) => ({
      name: e.name.replace(location.href.replace(/[^/]*$/, ''), ''),
      bytes: e.decodedBodySize || e.encodedBodySize || 0,
    }));
}

async function deviceInfo() {
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string; mobile?: boolean };
    deviceMemory?: number;
  };
  let webgl2 = false;
  // The GPU the browser was given, as WebGL names it ("Apple Paravirtual device", a software renderer): a machine
  // without a usable one cannot read back a GPU canvas in Safari (canvas2d.ts READ_BACK).
  let gpu: string | null = null;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    webgl2 = !!gl;
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : null;
  } catch {
    /* no WebGL */
  }
  const ctx = document.createElement('canvas').getContext('2d');
  return {
    userAgent: nav.userAgent,
    platform: nav.userAgentData?.platform ?? nav.platform ?? '',
    cores: nav.hardwareConcurrency ?? null,
    memoryGB: nav.deviceMemory ?? null,
    dpr: devicePixelRatio,
    screen: `${screen.width}×${screen.height}`,
    scheme: location.protocol,
    secureContext: window.isSecureContext,
    videoEncoder: typeof VideoEncoder !== 'undefined',
    videoFrame: typeof VideoFrame !== 'undefined',
    webgl2,
    gpu,
    canvasFilter: !!ctx && 'filter' in ctx,
    canvasLetterSpacing: !!ctx && 'letterSpacing' in ctx,
    visibility: document.visibilityState,
  };
}

// ---------- which H.264 encoders really work here ----------

/**
 * Feeds 30 frames to the device's H.264 encoder at three profiles and counts what comes out. A browser can
 * say a profile is supported and then never return a frame, with no error; this shows it. Baseline is
 * what our engine uses, High is what Remotion used to pick.
 */
async function encoderProbe() {
  if (typeof VideoEncoder === 'undefined') return [{ name: 'none', error: 'no VideoEncoder' }];
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  // A CPU canvas, as the engine's export reads (canvas2d.ts READ_BACK).
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const out: Record<string, unknown>[] = [];
  for (const [name, codec, bitrate] of [
    ['baseline', 'avc1.424028', 10_000_000],
    ['main', 'avc1.4d0028', 6_111_000],
    ['high', 'avc1.640028', 6_111_000],
  ] as const) {
    const config: VideoEncoderConfig = {
      codec,
      width: 1080,
      height: 1920,
      framerate: 30,
      bitrate,
      avc: { format: 'avc' },
    };
    const trial: Record<string, unknown> = { name, codec };
    const t0 = performance.now();
    try {
      trial.supported = (await VideoEncoder.isConfigSupported(config)).supported ?? false;
      if (trial.supported) {
        let packets = 0;
        let error: string | null = null;
        const enc = new VideoEncoder({
          output: (chunk, meta) => {
            // The stream's own description of itself (profile, size), as the encoder hands it to a muxer.
            const d = meta?.decoderConfig;
            if (d && !trial.description) {
              const raw = d.description;
              const bytes = raw
                ? new Uint8Array(
                    raw instanceof ArrayBuffer ? raw : (raw as ArrayBufferView).buffer,
                    raw instanceof ArrayBuffer ? 0 : (raw as ArrayBufferView).byteOffset,
                    raw.byteLength,
                  )
                : null;
              trial.description = bytes
                ? Array.from(bytes.slice(0, 96), (b) => b.toString(16).padStart(2, '0')).join('')
                : 'none';
              trial.described = { codec: d.codec, codedWidth: d.codedWidth, codedHeight: d.codedHeight };
            }
            if (!packets) trial.firstPacket = { type: chunk.type, bytes: chunk.byteLength };
            packets++;
          },
          error: (e) => void (error = e.message),
        });
        enc.configure(config);
        for (let i = 0; i < 30 && !error; i++) {
          ctx.fillStyle = `hsl(${i * 12} 80% 50%)`;
          ctx.fillRect(0, 0, 1080, 1920);
          ctx.fillStyle = '#fff';
          ctx.fillRect(i * 20, 400, 300, 300);
          const frame = new VideoFrame(canvas, { timestamp: i * 33_333, duration: 33_333 });
          enc.encode(frame, { keyFrame: i === 0 });
          frame.close();
          await new Promise((r) => setTimeout(r, 10));
        }
        const flushed = await Promise.race([
          enc.flush().then(
            () => true,
            () => false,
          ),
          new Promise<false>((r) => setTimeout(() => r(false), 6000)),
        ]);
        trial.packets = packets;
        trial.flushed = flushed;
        trial.error = error;
        trial.works = flushed && packets === 30 && !error;
        try {
          enc.close();
        } catch {
          /* already closed */
        }
      } else trial.works = false;
    } catch (e) {
      trial.error = errorText(e);
      trial.works = false;
    }
    trial.ms = Math.round(performance.now() - t0);
    out.push(trial);
  }
  return out;
}

// ---------- reading an export back ----------

/** The file as a demuxer sees it: how many frames, how long, which codec. */
async function inspect(blob: Blob) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) return { error: 'no video track' };
  const stats = await track.computePacketStats();
  return {
    frames: stats.packetCount,
    fps: +stats.averagePacketRate.toFixed(3),
    bitrate: Math.round(stats.averageBitrate),
    duration: +(await track.computeDuration()).toFixed(3),
    width: track.displayWidth,
    height: track.displayHeight,
    codec: await track.getCodecParameterString(),
  };
}

function once(target: EventTarget, event: string, ms: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" after ${ms / 1000} s`)), ms);
    target.addEventListener(
      event,
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/** Does the browser's own player decode the file, and what do the frames at these times look like. */
async function playBack(blob: Blob, times: number[]) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(blob);
  const out: {
    ok: boolean;
    width?: number;
    height?: number;
    duration?: number;
    error?: string;
    frames: { time: number; png: Blob }[];
  } = { ok: false, frames: [] };
  try {
    video.src = url;
    const failed = new Promise<never>((_, reject) =>
      video.addEventListener('error', () => reject(new Error(video.error?.message || 'decode error')), { once: true }),
    );
    video.load();
    await Promise.race([once(video, 'loadedmetadata', 15_000), failed]);
    out.ok = true;
    out.width = video.videoWidth;
    out.height = video.videoHeight;
    out.duration = +video.duration.toFixed(3);
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    // Read back as PNGs: a CPU canvas (canvas2d.ts READ_BACK).
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    for (const time of times) {
      const seeked = once(video, 'seeked', 10_000);
      video.currentTime = time;
      await Promise.race([seeked, failed]);
      // Some players report "seeked" a moment before the frame can be drawn.
      await new Promise((r) => setTimeout(r, 150));
      ctx.drawImage(video, 0, 0);
      const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
      if (png) out.frames.push({ time, png });
    }
  } catch (e) {
    out.error = errorText(e);
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
  }
  return out;
}

/**
 * How smoothly the page itself kept painting while a preview played: the screen's refresh rate as the page
 * saw it, the frames that came later than two refreshes, and the longest wait. A preview can report 30
 * story frames a second and still stutter; this shows it, the same way for both engines.
 */
function watchFrames() {
  const gaps: number[] = [];
  let last = performance.now();
  let id = requestAnimationFrame(function tick(now) {
    gaps.push(now - last);
    last = now;
    id = requestAnimationFrame(tick);
  });
  return {
    stop() {
      cancelAnimationFrame(id);
      const sorted = [...gaps].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
      return {
        hz: median ? Math.round(1000 / median) : 0,
        frames: gaps.length,
        late: gaps.filter((g) => g > median * 2.5).length,
        worstMs: Math.round(sorted[sorted.length - 1] ?? 0),
      };
    },
  };
}

// ---------- one engine ----------

async function runEngine(engine: EngineId) {
  const step = async <T>(test: string, fn: () => Promise<T>): Promise<T | null> => {
    if (!wants(test)) return null;
    log(`${engine}: ${test}…`);
    await report('phase', { engine, phase: test, state: 'start', heapMB: heapMB() });
    try {
      const v = await fn();
      await report('phase', { engine, phase: test, state: 'end', heapMB: heapMB() });
      return v;
    } catch (e) {
      log(`${engine}: ${test} FAILED: ${errorText(e)}`);
      await report('result', { engine, test, ok: false, error: errorText(e) });
      await report('phase', { engine, phase: test, state: 'end', heapMB: heapMB() });
      return null;
    }
  };

  const t0 = performance.now();
  let runner: EngineRunner | null = null;
  try {
    const input = await storyInput();
    probe('after-input');
    log(describeInput(input));
    await import('./ours');
    probe('after-import-ours');
    runner = await (await import('./ours')).createRunner(input);
    probe('after-load');
    await sendProbes();
  } catch (e) {
    log(`${engine}: could not load: ${errorText(e)}`);
    await report('result', { engine, test: 'load', ok: false, error: errorText(e) });
    return;
  }
  const loadMs = Math.round(performance.now() - t0);
  await report('result', { engine, test: 'load', ok: true, ms: loadMs, detail: runner.detail });
  log(`${engine}: loaded in ${loadMs} ms${runner.detail ? ` ${JSON.stringify(runner.detail)}` : ''}`);
  const r = runner;

  await step('startup', async () => {
    probe('before-startup');
    const s = await r.startup();
    probe('after-startup');
    await sendProbes();
    log(`${engine}: startup check ${s.ok ? 'passed' : `failed (${s.reason})`} in ${s.ms} ms`);
    await report('result', { engine, test: 'startup', ...s });
  });

  if (r.checks)
    await step('checks', async () => {
      const c = r.checks!();
      log(`${engine}: shell checks ${c.ok ? 'passed' : `FAILED: ${c.problems.join('; ')}`}`);
      await report('result', { engine, test: 'checks', ...c });
    });

  const exported = await step('export', async () => {
    let last = 0;
    let reached = 0;
    // An export that never ends would hide everything after it, so it gets a limit; the report says how far it got.
    const out = await Promise.race([
      r.exportVideo((p) => {
        reached = p;
        if (p - last >= 0.1) {
          last = p;
          log(`${engine}: export ${Math.round(p * 100)}%`);
          void report('progress', { engine, percent: Math.round(p * 100), heapMB: heapMB() });
        }
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(`The export did not finish in ${exportLimit} s; it reached ${Math.round(reached * 100)}%.`),
            ),
          exportLimit * 1000,
        ),
      ),
    ]);
    const file = await inspect(out.blob).catch((e) => ({ error: errorText(e) }));
    const right =
      'frames' in file &&
      file.frames === FRAMES &&
      Math.abs(file.duration - LENGTH) < 0.1 &&
      file.width === 1080 &&
      file.height === 1920;
    log(
      `${engine}: exported ${(out.blob.size / 1e6).toFixed(1)} MB in ${(out.ms / 1000).toFixed(1)} s (${(LENGTH / (out.ms / 1000)).toFixed(2)}× real time)`,
    );
    await report('result', {
      engine,
      test: 'export',
      ok: right,
      ms: Math.round(out.ms),
      realtime: +(LENGTH / (out.ms / 1000)).toFixed(2),
      bytes: out.blob.size,
      file,
      detail: out.detail,
    });
    return out.blob;
  });

  if (exported) {
    await step('playback', async () => {
      const p = await playBack(exported, [LENGTH / 2, LENGTH - 0.5]);
      log(`${engine}: plays back: ${p.ok ? `yes, ${p.duration} s` : `no (${p.error})`}`);
      await report('result', {
        engine,
        test: 'playback',
        ok: p.ok && !p.error,
        width: p.width,
        height: p.height,
        duration: p.duration,
        error: p.error,
      });
      for (const f of p.frames)
        await report('frame', { engine, kind: 'mp4', frame: Math.round(f.time * 30), png: await dataUrl(f.png) });
    });
    if (http && wants('upload'))
      await fetch(`upload?name=${encodeURIComponent(`${label}-${engine}.mp4`)}`, {
        method: 'POST',
        body: exported,
      }).catch(() => {});
  }

  await step('stills', async () => {
    const t = performance.now();
    for (const frame of CHECK_FRAMES) {
      const png = await r.still(frame);
      await report('frame', { engine, kind: 'still', frame, png: await dataUrl(png) });
    }
    await report('result', {
      engine,
      test: 'stills',
      ok: true,
      ms: Math.round(performance.now() - t),
      frames: CHECK_FRAMES.length,
    });
  });

  await step('preview', async () => {
    // On screen, so a recording of the device (a cloud phone's session video) shows the story playing.
    stage.scrollIntoView({ block: 'center' });
    const smooth = watchFrames();
    const p = await r.preview(stage, previewSeconds);
    const screen = smooth.stop();
    log(
      `${engine}: preview ${p.fps} fps, screen ${screen.hz} Hz, ${screen.late} late frames, worst gap ${screen.worstMs} ms`,
    );
    await report('result', { engine, test: 'preview', ok: true, ...p, screen });
  });

  probe('engine-done');
  await sendProbes();
  await report('engine-done', { engine, heapMB: heapMB(), downloads: downloads() });

  // After engine-done, so its font files count in neither the story's download nor its memory.
  if (r.fonts)
    await step('fonts', async () => {
      const f = await r.fonts!(params.get('specimens')?.split(',').filter(Boolean) ?? []);
      const pct = (v?: number) => (v == null ? '–' : `${(v * 100).toFixed(2)}%`);
      log(
        `${engine}: fonts ${f.ok ? 'ok' : `FAILED: ${f.failures.join('; ')}`}: ${f.faceFiles} files, worst ${pct(f.worstFile?.widthError)} (${f.worstFile?.file}); ${f.lines} lines, worst ${pct(f.worstLine?.widthError)} (${f.worstLine?.face} "${f.worstLine?.text}")`,
      );
      for (const s of f.stills)
        await report('frame', { engine, kind: `greek-${s.theme}`, frame: 0, png: await dataUrl(s.png) });
      await report('result', { engine, test: 'fonts', ...f, stills: f.stills.map((s) => s.theme) });
    });
}

async function main() {
  log(`${label} · ${engines.join(' then ')} · frames ${CHECK_FRAMES.join(',')}`);
  if (!params.has('chained')) await report('start', { device: await deviceInfo() });
  probe('after-start');
  await sendProbes();
  const [engine, ...rest] = engines;
  if (engine) await runEngine(engine);
  await queue;
  if (rest.length) {
    // The next engine starts on a fresh page.
    const next = new URLSearchParams(params);
    next.set('engines', rest.join(','));
    next.set('chained', '1');
    next.set('auto', '1');
    location.replace(`${location.pathname}?${next}`);
    return;
  }
  // Last, so a profile that jams the device's encoder cannot touch either engine's run.
  if (wants('encoders')) {
    const encoders = await encoderProbe();
    log(`H.264 encoders: ${encoders.map((e) => `${e.name} ${e.works ? 'works' : 'NO'}`).join(', ')}`);
    await report('result', { engine: 'device', test: 'encoders', encoders });
  }
  await report('done');
  await queue;
  log('done');
  if (inCapacitor) await capacitorDone(params);
}

// Errors nobody caught are part of the result too.
window.addEventListener(
  'error',
  (e) => void report('page-error', { message: e.message, source: `${e.filename}:${e.lineno}` }),
);
window.addEventListener('unhandledrejection', (e) => void report('page-error', { message: errorText(e.reason) }));

if (reloading) {
  /* run.json's query is on its way in */
} else if (auto) void main();
else {
  const button = document.createElement('button');
  button.textContent = 'Run the bench';
  button.style.cssText =
    'margin:16px;padding:12px 20px;font:inherit;border-radius:8px;background:#38bdf8;color:#04121c';
  button.onclick = () => {
    button.remove();
    void main();
  };
  document.body.prepend(button);
}
