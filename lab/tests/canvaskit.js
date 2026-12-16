// CanvasKit test: loads Skia (WebAssembly), draws the 30 s test story frame by frame on a WebGL
// surface, and measures load, init, per-frame cost (with and without waiting for the GPU),
// memory, a live preview, and whether frames come out identical across browsers.
//
// Only lightweight modules are imported here; the 7 MB library loads inside run().

import { stats, checksum, thumbnail, yieldNow } from '../shared/lab.js';
import { sceneAt, FRAMES, FPS, CHECK_FRAMES } from '../shared/scene.js';
import { createBackend, loadCanvasKit, WASM_RAW_BYTES } from '../shared/canvaskit.js';

export const meta = {
  id: 'canvaskit',
  title: 'Drawing with CanvasKit (Skia)',
  blurb:
    'Draws all 900 frames of the test story with Skia, the engine behind Chrome and Android, downloaded as a 3 MB WebAssembly file, to see if it is fast and looks the same on every phone.',
};

const STORY_MS = (FRAMES / FPS) * 1000;
const PREVIEW_MS = 5000;
const STRESS3 = { from: 300, count: 150 }; // the busiest stretch: long route, badges, clock
const CPU_TIMED = { from: 420, count: 15 };
// MSAA trial: Skia's MSAA path renderers are 1.5-3x faster in Chrome and Firefox but about 2x
// slower in WebKit (measured on a Mac) and 6x slower on software WebGL (SwiftShader), so the test
// tries both on busy frames and keeps the faster.
const MSAA_TRIAL = { from: 300, warmup: 5, count: 30 };
const THUMB_FRAMES = [450, 700];

const mb = (bytes) => (bytes == null ? '–' : `${(bytes / 1048576).toFixed(1)} MB`);
const ms = (v) => `${Math.round(v)} ms`;
const tone95 = (p95) => (p95 < 33 ? 'good' : p95 < 80 ? 'warn' : 'bad');
const pair = (s) => (s ? `p50 ${s.p50} · p95 ${s.p95} ms` : '–');

export async function run({ panel, base, all }) {
  // ---- 1. Library ----
  panel.status('Downloading CanvasKit (about 3 MB)…');
  let lib;
  try {
    lib = await loadCanvasKit(base);
  } catch (e) {
    const reason = String(e?.message ?? e);
    const cspBlocked = e?.loadInfo?.csp?.length > 0 || /Content Security|blocked by CSP|wasm-unsafe-eval/i.test(reason);
    panel.metric('CanvasKit runs here', 'No', 'bad');
    panel.metric(
      'Why',
      cspBlocked
        ? "The page's Content-Security-Policy blocks WebAssembly (script-src needs 'wasm-unsafe-eval')"
        : reason.length > 140
          ? reason.slice(0, 140) + '…'
          : reason,
      'bad',
    );
    panel.log('CanvasKit failed to load:', reason);
    if (e?.loadInfo) panel.log(e.loadInfo);
    return { backend: 'canvaskit', supported: false, reason, cspBlocked, load: e?.loadInfo ?? null };
  }
  const load = lib.info;
  const loadMs = load.loadMs;
  panel.metric('Library load', `${ms(loadMs)}${load.wasmFetchMs != null ? ` · download ${ms(load.wasmFetchMs)}` : ''}`);
  panel.log(`Loaded canvaskit-wasm ${load.version} via ${load.path} in ${loadMs} ms`);

  // ---- 2. Backend: the first one is timed cold (fonts, WebGL, shaders); then the MSAA trial ----
  panel.status('Starting Skia (fonts, GPU surface)…');
  const tInit = performance.now();
  let backend;
  let msaaTrial = null;
  try {
    backend = await createBackend({ base, msaa: true });
  } catch (e) {
    const reason = String(e?.message ?? e);
    panel.metric('CanvasKit runs here', 'No', 'bad');
    panel.metric('Why', reason, 'bad');
    return { backend: 'canvaskit', supported: false, reason, loadMs, load };
  }
  const initMs = Math.round(performance.now() - tInit);
  panel.metric('Init (fonts, surface)', ms(initMs));
  if (backend.features.surface === 'gpu' && backend.features.sampleCount > 1) {
    panel.status('Trying MSAA on and off…');
    try {
      ({ backend, trial: msaaTrial } = await pickMsaa(backend, base));
    } catch (e) {
      // pickMsaa has disposed whatever it made; start over with the default settings.
      msaaTrial = { error: String(e?.message ?? e) };
      backend = await createBackend({ base });
    }
    if (msaaTrial.on && msaaTrial.off) {
      panel.metric('MSAA on / off (p50)', `${msaaTrial.on.p50} / ${msaaTrial.off.p50} ms → ${msaaTrial.picked}`);
    }
  }
  const features = backend.features;
  features.msaaTrial = msaaTrial;
  const gpu = features.surface === 'gpu';
  const aa = gpu ? (features.sampleCount > 1 ? ` · MSAA ${features.sampleCount}×` : ' · no MSAA') : '';
  panel.metric('Surface', gpu ? `GPU · ${features.webgl}${aa}` : 'CPU (no WebGL)', gpu ? 'good' : 'warn');
  if (features.renderer) panel.log('Renderer:', features.renderer);
  if (features.gpuError) panel.log('GPU surface failed:', features.gpuError);

  const heap = { afterLoad: load.heapBytesAfterLoad, before: backend.stats().heapBytes };
  const results = {
    backend: 'canvaskit',
    supported: true,
    wasmBytes: { raw: WASM_RAW_BYTES, transferred: load.wasmTransferBytes ?? null, gzip9: 2934941 },
    loadMs,
    initMs,
    load,
    features,
  };

  try {
    // ---- 3. Offline render, no waiting for the GPU ----
    const sceneMs = [];
    const drawMs = [];
    let t = performance.now();
    for (let f = 0; f < FRAMES; f++) {
      const a = performance.now();
      const nodes = sceneAt(f);
      const b = performance.now();
      backend.draw(nodes);
      const c = performance.now();
      sceneMs.push(b - a);
      drawMs.push(c - b);
      if (f % 15 === 14) {
        panel.status(`Drawing ${f + 1} / ${FRAMES} (not waiting for the GPU)…`);
        await yieldNow();
      }
    }
    backend.finish();
    const totalMs = performance.now() - t;
    results.sceneMs = stats(sceneMs);
    results.drawMs = stats(drawMs);
    // The cold first frame (shader compiles, glyphs) is the trial's first one when a trial ran.
    results.firstFrameMs = msaaTrial?.on ? msaaTrial.on.firstMs : +drawMs[0].toFixed(1);
    results.firstFrameMsMainRun = +drawMs[0].toFixed(1);
    results.totalMs = Math.round(totalMs);
    results.realtimeFactor = +(STORY_MS / totalMs).toFixed(2);
    heap.afterAsync = backend.stats().heapBytes;
    panel.metric('Draw, no GPU wait', pair(results.drawMs), tone95(results.drawMs.p95));

    // ---- 4. Offline render, waiting for every frame's pixels (what an export needs) ----
    const syncedMs = [];
    t = performance.now();
    for (let f = 0; f < FRAMES; f++) {
      const nodes = sceneAt(f);
      const b = performance.now();
      backend.draw(nodes);
      backend.finish();
      syncedMs.push(performance.now() - b);
      if (f % 15 === 14) {
        panel.status(`Drawing ${f + 1} / ${FRAMES} (waiting for each frame)…`);
        await yieldNow();
      }
    }
    const totalMsSynced = performance.now() - t;
    results.drawMsSynced = stats(syncedMs);
    results.totalMsSynced = Math.round(totalMsSynced);
    results.realtimeFactorSynced = +(STORY_MS / totalMsSynced).toFixed(2);
    heap.after = backend.stats().heapBytes;
    panel.metric('Draw + GPU wait', pair(results.drawMsSynced), tone95(results.drawMsSynced.p95));
    panel.metric(
      '30 s story drawn in',
      `${(totalMsSynced / 1000).toFixed(1)} s · ${results.realtimeFactorSynced}× realtime`,
      results.realtimeFactorSynced >= 1 ? 'good' : results.realtimeFactorSynced >= 0.4 ? 'warn' : 'bad',
    );
    panel.metric('Scene build', pair(results.sceneMs));

    // ---- 5. Stress 3: three times the streets, 150 busy frames, waiting for each ----
    const s3 = [];
    for (let i = 0; i < STRESS3.count; i++) {
      const nodes = sceneAt(STRESS3.from + i, { stress: 3 });
      const b = performance.now();
      backend.draw(nodes);
      backend.finish();
      s3.push(performance.now() - b);
      if (i % 15 === 14) {
        panel.status(`Stress ×3: ${i + 1} / ${STRESS3.count}…`);
        await yieldNow();
      }
    }
    results.stress3DrawMs = stats(s3);
    heap.afterStress3 = backend.stats().heapBytes;
    panel.metric('Stress ×3 + GPU wait', pair(results.stress3DrawMs), tone95(results.stress3DrawMs.p95));

    // ---- 6. Checksums, thumbnails, VideoFrame from the canvas ----
    panel.status('Checking pixels…');
    const checksums = {};
    const thumbs = {};
    for (const f of [...new Set([...CHECK_FRAMES, ...THUMB_FRAMES])].sort((a, b) => a - b)) {
      backend.draw(sceneAt(f));
      if (f === 450) features.videoFrameFromCanvas = videoFrameCheck(backend);
      const px = backend.readPixels();
      if (CHECK_FRAMES.includes(f)) checksums[f] = checksum(px);
      if (THUMB_FRAMES.includes(f))
        thumbs[f] = thumbnail({ data: px, width: backend.canvas.width, height: backend.canvas.height });
      await yieldNow();
    }
    results.checksums = checksums;
    results.thumbs = thumbs;
    showThumbs(panel.stage, thumbs);
    const vf = features.videoFrameFromCanvas;
    panel.metric(
      'VideoFrame from canvas',
      vf === true ? 'Has the frame' : String(vf),
      vf === true ? 'good' : vf === 'VideoFrame not supported' ? 'warn' : 'bad',
    );

    // ---- 7. Live preview: requestAnimationFrame, drawing the frame for the elapsed time ----
    panel.status('Live preview for 5 s…');
    results.preview = await preview(backend, panel.stage);
    results.previewFps = results.preview.fps;
    features.videoFrameAfterPresent = results.preview.videoFrameAfterPresent;
    panel.metric(
      'Live preview',
      `${results.preview.fps} fps · ${results.preview.dropped} dropped`,
      results.preview.fps >= 28 ? 'good' : results.preview.fps >= 20 ? 'warn' : 'bad',
    );
    const vfp = results.preview.videoFrameAfterPresent;
    if (vfp !== undefined) {
      panel.metric(
        'VideoFrame after shown',
        vfp === true ? 'Has the frame' : String(vfp),
        vfp === true ? 'good' : 'bad',
      );
    }

    results.gpu = backend.stats();
    heap.end = results.gpu.heapBytes;
    if (results.gpu.gpuCacheBytes != null) {
      panel.metric('GPU cache used / cap', `${mb(results.gpu.gpuCacheBytes)} / ${mb(features.gpuCacheLimitBytes)}`);
    }
  } finally {
    backend.dispose();
  }

  // ---- 8. Skia's CPU rasterizer: speed as a fallback, and whether its pixels match across browsers ----
  panel.status('Software (CPU) rendering check…');
  try {
    const cpu = await createBackend({ base, surface: 'cpu' });
    try {
      const timed = [];
      for (let i = 0; i < CPU_TIMED.count; i++) {
        const nodes = sceneAt(CPU_TIMED.from + i);
        const b = performance.now();
        cpu.draw(nodes);
        timed.push(performance.now() - b);
        if (i % 5 === 4) await yieldNow();
      }
      const cpuChecksums = {};
      for (const f of CHECK_FRAMES) {
        cpu.draw(sceneAt(f));
        cpuChecksums[f] = checksum(cpu.readPixels());
        await yieldNow();
      }
      results.cpu = { drawMs: stats(timed), checksums: cpuChecksums, heapBytes: cpu.stats().heapBytes };
      heap.afterCpu = results.cpu.heapBytes;
      panel.metric('CPU fallback draw', pair(results.cpu.drawMs), tone95(results.cpu.drawMs.p95));
    } finally {
      cpu.dispose();
    }
  } catch (e) {
    results.cpu = { error: String(e?.message ?? e) };
    panel.log('CPU surface failed:', results.cpu.error);
  }

  // ---- 9. Comparisons ----
  const compare = {};
  if (results.cpu?.checksums) {
    compare.gpuVsCpu = countMatches(results.checksums, results.cpu.checksums);
  }
  const c2d = normalizeChecksums(all?.canvas2d?.checksums);
  if (c2d) {
    compare.canvas2d = countMatches(results.checksums, c2d);
    if (results.cpu?.checksums) compare.cpuVsCanvas2d = countMatches(results.cpu.checksums, c2d);
    panel.metric('Same pixels as Canvas 2D', `${compare.canvas2d.matched} of ${compare.canvas2d.of} frames`);
  }
  results.compare = compare;

  results.heap = heap;
  panel.metric(
    'Wasm memory, 900 frames',
    `${mb(heap.before)} → ${mb(heap.after)}`,
    heap.after > heap.before * 1.5 ? 'warn' : undefined,
  );
  panel.log('Heap (bytes):', heap);
  panel.log('Checksums GPU:', results.checksums, results.cpu?.checksums ? 'CPU:' : '', results.cpu?.checksums ?? '');
  if (results.gpu)
    panel.log('Objects created/deleted:', results.gpu.created, results.gpu.deleted, 'cached:', results.gpu.cached);
  results.objects = results.gpu ?? null;
  delete results.gpu;
  return results;
}

// ---------- helpers ----------

/** Times one backend on busy frames, after a few warm-up frames that compile its shaders. */
async function trialFrames(backend) {
  const { from, warmup, count } = MSAA_TRIAL;
  const t0 = performance.now();
  backend.draw(sceneAt(from));
  backend.finish();
  const firstMs = +(performance.now() - t0).toFixed(1);
  for (let i = 1; i < warmup; i++) {
    backend.draw(sceneAt(from + i));
    backend.finish();
  }
  await yieldNow();
  const t = [];
  for (let i = 0; i < count; i++) {
    const nodes = sceneAt(from + warmup + i);
    const a = performance.now();
    backend.draw(nodes);
    backend.finish();
    t.push(performance.now() - a);
    if (i % 15 === 14) await yieldNow();
  }
  const s = stats(t);
  return { p50: s.p50, p95: s.p95, firstMs };
}

/**
 * Runs the trial with MSAA on (the backend passed in), then off, one WebGL context at a time,
 * and returns a backend with the faster setting.
 */
async function pickMsaa(msaaBackend, base) {
  let on;
  try {
    on = await trialFrames(msaaBackend);
  } finally {
    msaaBackend.dispose();
  }
  const plain = await createBackend({ base, msaa: false });
  let off;
  try {
    off = await trialFrames(plain);
  } catch (e) {
    plain.dispose();
    throw e;
  }
  if (plain.features.surface !== 'gpu' || off.p50 <= on.p50) {
    return { backend: plain, trial: { on, off, picked: 'off' } };
  }
  plain.dispose();
  return { backend: await createBackend({ base, msaa: true }), trial: { on, off, picked: 'on' } };
}

/** Builds a VideoFrame from the canvas right now and checks it holds the frame readPixels sees. */
function videoFrameCheck(backend) {
  if (typeof VideoFrame === 'undefined') return 'VideoFrame not supported';
  const W = 54;
  const H = 96;
  try {
    const frame = new VideoFrame(backend.canvas, { timestamp: 0 });
    const a = document.createElement('canvas');
    a.width = W;
    a.height = H;
    const actx = a.getContext('2d', { willReadFrequently: true });
    actx.drawImage(frame, 0, 0, W, H);
    frame.close();
    const got = actx.getImageData(0, 0, W, H).data;

    const px = backend.readPixels();
    const full = document.createElement('canvas');
    full.width = backend.canvas.width;
    full.height = backend.canvas.height;
    full.getContext('2d').putImageData(new ImageData(px, full.width, full.height), 0, 0);
    const b = document.createElement('canvas');
    b.width = W;
    b.height = H;
    const bctx = b.getContext('2d', { willReadFrequently: true });
    bctx.drawImage(full, 0, 0, W, H);
    const want = bctx.getImageData(0, 0, W, H).data;

    let lit = 0;
    let diff = 0;
    for (let i = 0; i < got.length; i += 4) {
      if (got[i + 3] > 0 && got[i] + got[i + 1] + got[i + 2] > 0) lit++;
      diff += Math.abs(got[i] - want[i]) + Math.abs(got[i + 1] - want[i + 1]) + Math.abs(got[i + 2] - want[i + 2]);
    }
    const meanDiff = diff / ((got.length / 4) * 3);
    if (lit < (got.length / 4) * 0.5) return 'blank';
    if (meanDiff > 12) return `different frame (mean diff ${meanDiff.toFixed(1)})`;
    return true;
  } catch (e) {
    return `error: ${e?.message ?? e}`;
  }
}

function showThumbs(stage, thumbs) {
  for (const [f, url] of Object.entries(thumbs)) {
    const fig = document.createElement('figure');
    fig.style.cssText = 'margin:0;display:flex;flex-direction:column;gap:4px;flex:1 1 0;min-width:0;max-width:180px';
    const img = document.createElement('img');
    img.src = url;
    img.alt = `CanvasKit, frame ${f}`;
    img.style.width = '100%';
    const cap = document.createElement('figcaption');
    cap.textContent = `Frame ${f}`;
    cap.style.cssText = 'font-size:12px;color:var(--muted)';
    fig.append(img, cap);
    stage.append(fig);
  }
}

/** Plays the story on screen with requestAnimationFrame for 5 s. */
function preview(backend, stage) {
  const canvas = backend.canvas;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1 1 100%;display:flex;justify-content:center';
  canvas.style.cssText = 'width:100%;max-width:360px;height:auto';
  wrap.append(canvas);
  stage.prepend(wrap);
  return new Promise((resolve) => {
    let start = null;
    let last = -1;
    let drawn = 0;
    let dropped = 0;
    let rafs = 0;
    const drawTimes = [];
    const tick = (now) => {
      if (start == null) start = now;
      rafs++;
      const elapsed = now - start;
      if (elapsed >= PREVIEW_MS) {
        const secs = elapsed / 1000;
        const result = {
          fps: +(drawn / secs).toFixed(1),
          dropped,
          rafFps: +(rafs / secs).toFixed(1),
          drawMs: stats(drawTimes),
        };
        // Draw frame 450 and let the page present it, then check a VideoFrame still gets it
        // (a WebGL canvas without preserveDrawingBuffer is cleared after it is shown).
        backend.draw(sceneAt(450));
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            result.videoFrameAfterPresent = videoFrameCheck(backend);
            wrap.remove();
            canvas.style.cssText = '';
            resolve(result);
          }),
        );
        return;
      }
      const f = Math.floor((elapsed / 1000) * FPS) % FRAMES;
      if (f !== last) {
        if (last >= 0 && f > last + 1) dropped += f - last - 1;
        const t = performance.now();
        backend.draw(sceneAt(f));
        drawTimes.push(performance.now() - t);
        drawn++;
        last = f;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Accepts {frame: hex}, [hex, ...] aligned with CHECK_FRAMES, or [{frame, checksum}, ...]. */
function normalizeChecksums(c) {
  if (!c) return null;
  if (Array.isArray(c)) {
    const out = {};
    c.forEach((v, i) => {
      if (typeof v === 'string') out[CHECK_FRAMES[i]] = v;
      else if (v && v.frame != null) out[v.frame] = v.checksum ?? v.hash ?? v.value;
    });
    return out;
  }
  return typeof c === 'object' ? c : null;
}

function countMatches(a, b) {
  const frames = CHECK_FRAMES.filter((f) => a?.[f] != null && b?.[f] != null);
  return { matched: frames.filter((f) => a[f] === b[f]).length, of: frames.length };
}
