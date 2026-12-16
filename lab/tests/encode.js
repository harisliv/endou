// Encode test: can this device turn 900 canvas frames into a 30 s, 1080×1920 H.264 MP4, how
// fast, and does the file play back? The frames are a cheap Canvas 2D pattern, so the numbers
// are the encoder's, not the drawing's.

import { offerDownload, thumbnail, yieldNow } from '../shared/lab.js';
import { WIDTH, HEIGHT, FPS, FRAMES } from '../shared/scene.js';
import {
  probeEncoders,
  pickH264Config,
  findH264Config,
  createMp4Encoder,
  describeCodec,
  isWebKit,
  EncoderStallError,
} from '../shared/encode.js';

export const meta = {
  id: 'encode',
  title: 'Video encoding',
  blurb: 'Encodes a 30-second 1080×1920 test video to MP4 on this device, times it, and plays it back.',
};

const BITRATE = 10_000_000;
const SEEK_TO = 29 + 0.5 / FPS; // the middle of frame 870
const EXPECTED_FRAME = 870;

// ---------- the test pattern ----------

const COLORS = ['#4de1c1', '#ff6b4a', '#2f7cff', '#ffd24a', '#c06bff', '#f4f7fb'];
const CODE = { x: 16, y: 24, size: 72, step: 88 }; // white, black, then 10 bits of the frame index

/** Moving shapes, a big frame counter and a machine-readable frame code along the top. */
function drawPattern(ctx, i) {
  const t = i / FPS;
  ctx.fillStyle = `hsl(${(i * 0.4) % 360} 40% 14%)`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (let k = 0; k < COLORS.length; k++) {
    const x = WIDTH / 2 + Math.cos(t * (0.7 + k * 0.23) + k) * 360;
    const y = 300 + k * 260 + Math.sin(t * (1.1 + k * 0.17)) * 90;
    ctx.fillStyle = COLORS[k];
    if (k % 2) {
      ctx.beginPath();
      ctx.arc(x, y, 70, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * (k + 1) * 0.5);
      ctx.fillRect(-65, -65, 130, 130);
      ctx.restore();
    }
  }

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 340px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(i).padStart(3, '0'), WIDTH / 2, 1120);
  ctx.font = '500 64px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${t.toFixed(2)} s`, WIDTH / 2, 1230);

  const bits = [1, 0];
  for (let b = 9; b >= 0; b--) bits.push((i >> b) & 1);
  bits.forEach((on, n) => {
    ctx.fillStyle = on ? '#ffffff' : '#000000';
    ctx.fillRect(CODE.x + n * CODE.step, CODE.y, CODE.size, CODE.size);
  });
}

/** Reads the frame code back from a decoded frame drawn at quarter size. null if unreadable. */
function readFrameCode(ctx, scale) {
  const y = Math.round((CODE.y + CODE.size / 2) * scale);
  const luma = [];
  for (let n = 0; n < 12; n++) {
    const x = Math.round((CODE.x + n * CODE.step + CODE.size / 2) * scale);
    const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
    luma.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }
  const [white, black] = luma;
  if (white - black < 100) return null;
  const mid = (white + black) / 2;
  return luma.slice(2).reduce((v, l) => (v << 1) | (l > mid ? 1 : 0), 0);
}

// ---------- side facts ----------

function mediaRecorderInfo() {
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9'];
  const exists = typeof MediaRecorder !== 'undefined';
  const supported = {};
  for (const type of types) {
    try {
      supported[type] =
        exists && typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported(type) : false;
    } catch {
      supported[type] = false;
    }
  }
  const captureStream =
    typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
  return { exists, captureStream, supported };
}

/** Asks a tiny blob: worker whether it has WebCodecs, accepts the picked config, and can snapshot an OffscreenCanvas. */
async function workerInfo(config) {
  const src = `self.onmessage = async (e) => {
    const r = { videoEncoder: typeof VideoEncoder !== 'undefined', videoFrame: typeof VideoFrame !== 'undefined', offscreenCanvas: typeof OffscreenCanvas !== 'undefined' };
    if (r.videoEncoder && e.data) {
      try { r.h264 = !!(await VideoEncoder.isConfigSupported(e.data)).supported; } catch (err) { r.h264 = false; r.h264Error = String(err && err.message || err); }
    }
    if (r.videoFrame && r.offscreenCanvas) {
      try {
        const c = new OffscreenCanvas(64, 64); const g = c.getContext('2d'); g.fillStyle = '#4de1c1'; g.fillRect(0, 0, 64, 64);
        const f = new VideoFrame(c, { timestamp: 0 }); r.frameFromOffscreenCanvas = f.codedWidth === 64; f.close();
      } catch (err) { r.frameFromOffscreenCanvas = false; r.frameError = String(err && err.message || err); }
    }
    self.postMessage(r);
  };`;
  if (typeof Worker === 'undefined') return { error: 'Worker is missing' };
  let url = null;
  let worker = null;
  try {
    url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    worker = new Worker(url);
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ error: 'The worker did not answer in 5 s' }), 5000);
      worker.onmessage = (e) => {
        clearTimeout(timer);
        resolve(e.data);
      };
      worker.onerror = (e) => {
        clearTimeout(timer);
        resolve({ error: e.message || 'The worker failed to start (blocked?)' });
      };
      worker.postMessage(config ? JSON.parse(JSON.stringify(config)) : null);
    });
  } catch (e) {
    return { error: String(e?.message ?? e) };
  } finally {
    worker?.terminate();
    if (url) URL.revokeObjectURL(url);
  }
}

function heap() {
  const m = performance.memory;
  return m ? { usedMB: mb(m.usedJSHeapSize), totalMB: mb(m.totalJSHeapSize), limitMB: mb(m.jsHeapSizeLimit) } : null;
}

async function uaMemory() {
  if (typeof performance.measureUserAgentSpecificMemory !== 'function')
    return { available: false, note: 'measureUserAgentSpecificMemory is missing' };
  if (!self.crossOriginIsolated) return { available: false, note: 'needs a cross-origin isolated page' };
  try {
    let timer;
    const m = await Promise.race([
      performance.measureUserAgentSpecificMemory(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('no answer in 5 s')), 5000);
      }),
    ]).finally(() => clearTimeout(timer));
    return { available: true, bytesMB: mb(m.bytes) };
  } catch (e) {
    return { available: false, note: String(e?.message ?? e) };
  }
}

// ---------- playback ----------

function waitFor(target, event, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`no ${event} in ${ms / 1000} s`));
    }, ms);
    const ok = () => {
      cleanup();
      resolve();
    };
    const bad = () => {
      cleanup();
      const err = target.error;
      reject(
        new Error(err ? `media error ${err.code}${err.message ? `: ${err.message}` : ''}` : `error before ${event}`),
      );
    };
    const cleanup = () => {
      clearTimeout(timer);
      target.removeEventListener(event, ok);
      target.removeEventListener('error', bad);
    };
    target.addEventListener(event, ok);
    target.addEventListener('error', bad);
  });
}

/** Waits until the seeked frame has been painted, where the browser can tell us. */
function framePainted(video) {
  return new Promise((resolve) => {
    const done = () => resolve();
    if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(done);
    setTimeout(done, 400);
  });
}

async function checkPlayback(video, url, mimeType) {
  const r = { ok: false, canPlayType: video.canPlayType(mimeType) || video.canPlayType('video/mp4') || 'no' };
  try {
    video.src = url;
    await waitFor(video, 'loadedmetadata', 10_000);
    r.videoWidth = video.videoWidth;
    r.videoHeight = video.videoHeight;
    r.duration = +video.duration.toFixed(3);
    // A muted inline play() is allowed everywhere and wakes up decoders that wait for one (iOS).
    try {
      await Promise.race([video.play(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    } catch {
      /* seeking alone is enough on most browsers */
    }
    video.pause();
    video.currentTime = SEEK_TO;
    await waitFor(video, 'seeked', 10_000);
    r.seeked = true;
    r.currentTime = +video.currentTime.toFixed(3);
    await framePainted(video);
    const scale = 0.25;
    const c = document.createElement('canvas');
    c.width = WIDTH * scale;
    c.height = HEIGHT * scale;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, c.width, c.height);
    r.frameAtSeek = readFrameCode(ctx, scale);
    r.expectedFrame = EXPECTED_FRAME;
    r.thumbnail = thumbnail(c, 135);
  } catch (e) {
    r.error = String(e?.message ?? e);
  }
  r.sizeOk = r.videoWidth === WIDTH && r.videoHeight === HEIGHT;
  r.durationOk = Math.abs((r.duration ?? 0) - FRAMES / FPS) < 0.1;
  r.frameOk = r.frameAtSeek != null && Math.abs(r.frameAtSeek - EXPECTED_FRAME) <= 1;
  r.ok = !r.error && r.sizeOk && r.durationOk && !!r.seeked && r.frameOk;
  return r;
}

// ---------- stage pieces ----------

function el(tag, style, text) {
  const e = document.createElement(tag);
  if (style) e.style.cssText = style;
  if (text != null) e.textContent = text;
  return e;
}

const MARK = (on) => el('span', `color:var(${on ? '--good' : '--bad'})`, on ? '✓' : '✗');

/** A 3×3 grid (profile × level), each cell "prefer-hardware, no-preference", plus the other codecs. */
function probeGrid(probe) {
  const box = el('div', 'display:flex;flex-direction:column;gap:6px;font:12px/1.4 var(--mono);min-width:0');
  const table = el('table', 'border-collapse:collapse;font:inherit'); // tables don't inherit font size in quirks mode
  const head = el('tr');
  head.append(el('th', 'text-align:left;font-weight:500;color:var(--muted);padding:0 6px 2px 0', 'H.264'));
  const levels = ['4.0', '4.2', '5.1'];
  for (const l of levels) head.append(el('th', 'font-weight:500;color:var(--muted);padding:0 4px 2px', l));
  table.append(head);
  for (const [id, name] of [
    ['high', 'High'],
    ['main', 'Main'],
    ['baseline', 'Base'],
  ]) {
    const tr = el('tr');
    tr.append(el('td', 'color:var(--muted);padding:1px 6px 1px 0', name));
    for (const l of levels) {
      const td = el('td', 'text-align:center;padding:1px 4px;letter-spacing:1px');
      for (const hw of ['prefer-hardware', 'no-preference']) {
        const row = probe.find((p) => p.profile === id && p.level === l && p.hardwareAcceleration === hw);
        const m = MARK(!!row?.supported);
        m.title = `${row?.codec} ${hw}${row?.error ? `: ${row.error}` : ''}`;
        td.append(m);
      }
      tr.append(td);
    }
    table.append(tr);
  }
  box.append(table);
  const others = el('div', 'display:flex;flex-wrap:wrap;gap:2px 10px');
  for (const [family, name] of [
    ['hevc', 'HEVC'],
    ['vp9', 'VP9'],
    ['av1', 'AV1'],
  ]) {
    const span = el('span', 'white-space:nowrap', `${name} `);
    for (const hw of ['prefer-hardware', 'no-preference']) {
      const row = probe.find((p) => p.family === family && p.hardwareAcceleration === hw);
      span.append(MARK(!!row?.supported));
    }
    others.append(span);
  }
  box.append(others);
  box.append(el('div', 'color:var(--muted)', 'Each cell: hardware, then any.'));
  return box;
}

// ---------- the run ----------

const mb = (bytes) => +(bytes / 1048576).toFixed(1);
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const mark = (v) => (v ? '✓' : '✗');

export async function run({ panel }) {
  const results = { supported: false, width: WIDTH, height: HEIGHT, fps: FPS, frames: FRAMES, targetBitrate: BITRATE };
  panel.metric('H.264 encoder', '…');

  const media = el('div', 'display:flex;flex-direction:column;gap:8px;align-items:flex-start');
  const side = el('div', 'flex:1 1 150px;min-width:0');
  panel.stage.append(media, side);

  // 1. What the encoder says it can do.
  panel.status('Asking the encoder what it supports…', 'running');
  results.probe = await probeEncoders({ width: WIDTH, height: HEIGHT, fps: FPS, bitrate: BITRATE });
  side.append(probeGrid(results.probe));
  const h264 = results.probe.filter((p) => p.family === 'h264');
  const h264Ok = h264.filter((p) => p.supported).length;

  const config = await pickH264Config({ width: WIDTH, height: HEIGHT, fps: FPS, bitrate: BITRATE });
  results.mediaRecorder = mediaRecorderInfo();
  // With nothing picked, the worker is asked about plain Baseline 4.0, the most widely supported.
  results.worker = await workerInfo(
    config ?? { codec: 'avc1.424028', width: WIDTH, height: HEIGHT, bitrate: BITRATE, framerate: FPS },
  );
  results.memory = { before: heap() };

  const sideMetrics = () => {
    const w = results.worker;
    const inWorker = !w.error && w.videoEncoder && w.h264 && w.frameFromOffscreenCanvas;
    panel.metric(
      'In a Worker',
      w.error
        ? 'can’t start'
        : inWorker
          ? '✓ encode + canvas'
          : !w.videoEncoder
            ? '✗ no VideoEncoder'
            : !w.h264
              ? '✗ no H.264'
              : '✗ no OffscreenCanvas',
      inWorker ? 'good' : 'warn',
    );
    if (w.error) panel.log(`worker: ${w.error}`);
    const r = results.mediaRecorder;
    const s = r.supported;
    panel.metric(
      'MediaRecorder',
      r.exists
        ? `mp4 ${mark(s['video/mp4;codecs=avc1'] || s['video/mp4'])} · webm ${mark(s['video/webm;codecs=vp9'])}`
        : 'missing',
    );
    panel.metric('H.264 configs', `${h264Ok} / ${h264.length}`, h264Ok ? 'good' : 'bad');
  };

  if (typeof VideoEncoder === 'undefined' || !config) {
    results.reason =
      typeof VideoEncoder === 'undefined'
        ? 'This browser has no WebCodecs VideoEncoder.'
        : `No H.264 config is supported for ${WIDTH}×${HEIGHT} at ${FPS} fps.`;
    panel.metric('H.264 encoder', 'none', 'bad');
    panel.metric('Verdict', 'needs native encoder', 'bad');
    sideMetrics();
    panel.log(`Not supported: ${results.reason}`);
    return results;
  }

  results.supported = true;
  results.picked = config;
  const hw = config.hardwareAcceleration === 'prefer-hardware';
  panel.metric('H.264 encoder', `${describeCodec(config.codec)} · ${hw ? 'hardware' : 'any'}`, hw ? 'good' : 'warn');

  // 2. Encode 900 frames.
  panel.status(`Encoding ${FRAMES / FPS} s of ${WIDTH}×${HEIGHT}…`, 'running');
  panel.metric('Progress', `0 / ${FRAMES}`);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.style.width = '128px';
  const ctx = canvas.getContext('2d', { alpha: false });
  media.append(canvas);

  let enc = null;
  let blob = null;
  let peakHeap = results.memory.before?.usedMB ?? null;
  try {
    enc = await createMp4Encoder({ width: WIDTH, height: HEIGHT, fps: FPS, bitrate: BITRATE, config });
    let drawMs = 0;
    let firstFrameMs = null;
    const t0 = performance.now();
    for (let i = 0; i < FRAMES; i++) {
      const d0 = performance.now();
      drawPattern(ctx, i);
      drawMs += performance.now() - d0;
      await enc.addCanvas(canvas, i);
      if (i === 0) firstFrameMs = performance.now() - t0;
      if (i % 30 === 29) {
        const h = heap();
        if (h) peakHeap = Math.max(peakHeap ?? 0, h.usedMB);
        const elapsed = (performance.now() - t0) / 1000;
        panel.metric('Progress', `${i + 1} / ${FRAMES}, ${((i + 1) / elapsed).toFixed(0)} fps`);
        await yieldNow();
      }
    }
    blob = await enc.finish();
    const encodeMs = performance.now() - t0;
    const st = enc.stats;
    results.config = enc.config;
    results.mimeType = enc.mimeType;
    results.encodeMs = Math.round(encodeMs);
    results.drawCallMs = Math.round(drawMs); // GPU canvases defer the real work to the snapshot, so this is often near 0
    results.firstFrameMs = Math.round(firstFrameMs);
    results.encodeFps = +(FRAMES / (encodeMs / 1000)).toFixed(1);
    results.realtimeFactor = +(FRAMES / FPS / (encodeMs / 1000)).toFixed(2);
    results.bytes = blob.size;
    results.sizeMB = mb(blob.size);
    results.bitrateMbps = +((blob.size * 8) / (FRAMES / FPS) / 1e6).toFixed(2);
    results.packets = st.packets;
    results.keyFrames = st.keyFrames;
    results.maxEncodeQueueSize = st.maxEncodeQueueSize;
    results.maxInFlight = st.maxInFlight;

    panel.metric('Progress', `${FRAMES} / ${FRAMES}`, 'good');
    panel.metric('Encode time', secs(encodeMs));
    panel.metric(
      'Speed',
      `${Math.round(results.encodeFps)} fps · ${results.realtimeFactor.toFixed(1)}×`,
      results.realtimeFactor >= 2 ? 'good' : results.realtimeFactor >= 1 ? 'warn' : 'bad',
    );
    panel.metric('File', `${results.sizeMB} MB · ${results.bitrateMbps} Mbps`);
    const q = st.maxEncodeQueueSize ?? st.maxInFlight;
    panel.metric('Queue · in flight', `${st.maxEncodeQueueSize ?? '?'} · ${st.maxInFlight}`, q <= 8 ? 'good' : 'warn');
    const c = results.config;
    panel.log(`${c.codec} ${c.hardwareAcceleration}, ${c.bitrate / 1e6} Mbps ${c.bitrateMode}, ${c.latencyMode}`);
    panel.log(
      `${results.mimeType}, ${st.packets} packets, ${st.keyFrames} keyframes, first frame ${results.firstFrameMs} ms`,
    );
  } catch (e) {
    results.error = String(e?.message ?? e);
    results.stalled = e instanceof EncoderStallError;
    panel.metric('Progress', `${results.stalled ? 'stalled' : 'failed'} at ${enc?.stats.frames ?? 0}`, 'bad');
    panel.log(String(e?.stack ?? e));
    await enc?.cancel();
  }

  // Memory, where the browser tells.
  results.memory.after = heap();
  results.memory.peakUsedMB = peakHeap;
  results.memory.uaSpecific = await uaMemory();
  if (results.memory.before) {
    // Chrome rounds performance.memory and refreshes it rarely, and the MP4's ArrayBuffer sits
    // mostly outside the JS heap, so this is a rough signal at best.
    results.memory.note =
      'performance.memory is coarse (bucketed, rarely refreshed) and leaves out most ArrayBuffer memory';
    panel.metric('JS heap', `${peakHeap} MB, coarse`);
  } else {
    panel.metric(
      'JS heap',
      results.memory.uaSpecific.available ? `${results.memory.uaSpecific.bytesMB} MB` : 'not exposed',
    );
  }

  // 3. Play it back.
  if (blob) {
    panel.status('Checking that it plays…', 'running');
    const url = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.controls = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.style.width = '128px';
    canvas.replaceWith(video);
    results.playback = await checkPlayback(video, url, enc.mimeType);
    const p = results.playback;
    const wrong = [!p.sizeOk && 'size', !p.durationOk && 'length', !p.seeked && 'seek', !p.frameOk && 'frame'].filter(
      Boolean,
    );
    panel.metric(
      'Playback',
      p.ok ? `✓ ${p.videoWidth}×${p.videoHeight}, ${p.duration} s` : `✗ ${p.error ? 'won’t play' : wrong.join(', ')}`,
      p.ok ? 'good' : 'bad',
    );
    if (p.seeked) {
      panel.metric(
        'Frame at 29 s',
        p.frameAtSeek == null ? 'unreadable' : `${p.frameAtSeek} ${p.frameOk ? '✓' : `≠ ${EXPECTED_FRAME}`}`,
        p.frameOk ? 'good' : 'bad',
      );
    }
    if (!p.ok) panel.log(`playback ${JSON.stringify({ ...p, thumbnail: undefined })}`);

    const save = el('button', '', 'Save MP4');
    save.type = 'button';
    save.className = 'secondary';
    save.addEventListener('click', async () => {
      save.disabled = true;
      let saved = await offerDownload(blob, 'endou-encode-test.mp4');
      if (!saved && window.top === window) {
        // Outside the claude.ai frame a plain download link still works.
        const a = el('a');
        a.href = url;
        a.download = 'endou-encode-test.mp4';
        a.click();
        saved = true;
      }
      save.textContent = saved ? 'Saved' : 'Saving isn’t available here';
      save.disabled = false;
    });
    media.append(save);
  } else {
    canvas.remove();
  }

  // 4. On WebKit the encoder picks Baseline to dodge Safari 27's Main/High stall. Check whether
  // this Safari still has it, so we know when Baseline can go.
  if (blob && isWebKit() && !/^avc1\.64/i.test(config.codec)) {
    panel.status('Checking High profile…', 'running');
    results.highProfile = await highProfileCheck(ctx, canvas);
    const h = results.highProfile;
    panel.metric('High profile', h.ok ? '✓ works' : h.stalled ? '✗ stalls' : '✗ fails', h.ok ? 'good' : 'warn');
    if (!h.ok) panel.log(`High profile: ${h.error}`);
  }

  sideMetrics();
  return results;
}

/** 30 frames in High profile with a short watchdog. */
async function highProfileCheck(ctx, canvas) {
  const config = await findH264Config('high', { width: WIDTH, height: HEIGHT, fps: FPS, bitrate: BITRATE });
  if (!config) return { ok: false, error: 'not supported' };
  let enc = null;
  const t0 = performance.now();
  try {
    enc = await createMp4Encoder({ width: WIDTH, height: HEIGHT, fps: FPS, bitrate: BITRATE, config, stallMs: 5000 });
    for (let i = 0; i < 30; i++) {
      drawPattern(ctx, i);
      await enc.addCanvas(canvas, i);
    }
    const blob = await enc.finish();
    return {
      ok: true,
      codec: config.codec,
      hardwareAcceleration: config.hardwareAcceleration,
      ms: Math.round(performance.now() - t0),
      bytes: blob.size,
    };
  } catch (e) {
    await enc?.cancel();
    return { ok: false, codec: config.codec, stalled: e instanceof EncoderStallError, error: String(e?.message ?? e) };
  }
}
