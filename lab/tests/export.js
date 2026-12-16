// End to end: the 30 s test story drawn by each backend and encoded to an H.264 MP4,
// exactly the path the app's Export button will take.
import { WIDTH, HEIGHT, FPS, FRAMES, sceneAt } from '../shared/scene.js';
import { stats, offerDownload, yieldNow } from '../shared/lab.js';

export const meta = {
  id: 'export',
  title: 'Export the 30 s story',
  blurb: "Draws the whole story with each engine and saves it as an MP4, the way the app's Export button will.",
};

async function exportWith(name, makeBackend, panel, { via2d = false } = {}) {
  const { createMp4Encoder } = await import('../shared/encode.js');
  const t0 = performance.now();
  const backend = await makeBackend();
  const enc = await createMp4Encoder({ width: WIDTH, height: HEIGHT, fps: FPS, bitrate: 10_000_000 });
  const setupMs = performance.now() - t0;
  // WebKit crashes when it encodes straight from a WebGL canvas (seen in WebKit 27 on macOS), so
  // there the frame is first copied into a 2D canvas.
  let copy = null;
  if (via2d) {
    const c = document.createElement('canvas');
    c.width = WIDTH;
    c.height = HEIGHT;
    copy = { canvas: c, ctx: c.getContext('2d') };
  }
  const drawMs = [];
  const addMs = [];
  const start = performance.now();
  try {
    for (let i = 0; i < FRAMES; i++) {
      const a = performance.now();
      backend.draw(sceneAt(i));
      const b = performance.now();
      if (copy) {
        copy.ctx.drawImage(backend.canvas, 0, 0);
        await enc.addCanvas(copy.canvas, i);
      } else {
        await enc.addCanvas(backend.canvas, i);
      }
      addMs.push(performance.now() - b);
      drawMs.push(b - a);
      if (i % 15 === 14) {
        panel.metric(`${name}: progress`, `${Math.round(((i + 1) / FRAMES) * 100)}%`);
        await yieldNow();
      }
    }
    const blob = await enc.finish();
    const totalMs = performance.now() - start;
    const realtime = 30_000 / totalMs;
    panel.metric(`${name}: progress`, 'done', 'good');
    panel.metric(
      `${name}: export time`,
      `${(totalMs / 1000).toFixed(1)} s`,
      realtime >= 1 ? 'good' : realtime >= 0.5 ? 'warn' : 'bad',
    );
    panel.metric(
      `${name}: speed`,
      `${realtime.toFixed(2)}× realtime`,
      realtime >= 1 ? 'good' : realtime >= 0.5 ? 'warn' : 'bad',
    );
    panel.metric(`${name}: file`, `${(blob.size / 1e6).toFixed(1)} MB`);

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;max-width:220px';
    const label = document.createElement('strong');
    label.textContent = name;
    const video = document.createElement('video');
    video.src = URL.createObjectURL(blob);
    video.muted = true;
    video.playsInline = true;
    video.controls = true;
    video.loop = true;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'secondary';
    save.textContent = 'Save MP4';
    save.addEventListener('click', async () => {
      save.textContent = (await offerDownload(blob, `endou-${name}.mp4`)) ? 'Saved' : 'Saving is not available here';
    });
    wrap.append(label, video, save);
    panel.stage.append(wrap);

    const played = await new Promise((resolve) => {
      const done = (ok) => resolve(ok);
      video.addEventListener(
        'loadedmetadata',
        () => done({ ok: true, w: video.videoWidth, h: video.videoHeight, duration: +video.duration.toFixed(2) }),
        { once: true },
      );
      video.addEventListener('error', () => done({ ok: false, error: video.error?.message ?? 'decode error' }), {
        once: true,
      });
      setTimeout(() => done({ ok: false, error: 'no metadata after 10 s' }), 10_000);
    });
    panel.metric(
      `${name}: plays back`,
      played.ok ? `yes, ${played.duration} s` : `no (${played.error})`,
      played.ok ? 'good' : 'bad',
    );

    return {
      ok: true,
      via2d,
      setupMs: Math.round(setupMs),
      totalMs: Math.round(totalMs),
      realtimeFactor: +realtime.toFixed(2),
      bytes: blob.size,
      drawMs: stats(drawMs),
      encodeAddMs: stats(addMs),
      config: enc.config ?? null,
      features: backend.features ?? null,
      playback: played,
    };
  } finally {
    try {
      backend.dispose();
    } catch {
      /* ignore */
    }
  }
}

export async function run({ panel, device, base, all }) {
  if (typeof VideoEncoder === 'undefined') {
    panel.metric('Verdict', 'no WebCodecs: needs the native encoder', 'bad');
    return { supported: false, reason: 'No WebCodecs VideoEncoder in this browser.' };
  }
  const results = {};

  panel.log('Canvas 2D: drawing and encoding 900 frames…');
  try {
    const { createBackend } = await import('../shared/canvas2d.js');
    results.canvas2d = await exportWith('canvas2d', () => createBackend({ width: WIDTH, height: HEIGHT, base }), panel);
  } catch (e) {
    results.canvas2d = { ok: false, error: String(e?.message ?? e) };
    panel.metric('canvas2d', `failed: ${e?.message ?? e}`, 'bad');
  }

  if (device?.features?.wasm === false) {
    results.canvaskit = { ok: false, error: 'WebAssembly is blocked on this page.' };
    panel.metric('canvaskit', 'skipped: WebAssembly blocked', 'warn');
  } else {
    panel.log('CanvasKit: drawing and encoding 900 frames…');
    try {
      const { createBackend } = await import('../shared/canvaskit.js');
      // Use the antialiasing the CanvasKit test found faster here; WebKit is faster without it.
      const picked = all?.canvaskit?.features?.msaaTrial?.picked;
      const msaa = picked
        ? picked === 'on'
        : !/AppleWebKit/.test(navigator.userAgent) || /Chrome|CriOS|Firefox|FxiOS/.test(navigator.userAgent);
      const webkit =
        /AppleWebKit/.test(navigator.userAgent) && !/Chrome|CriOS|Firefox|FxiOS|Android/.test(navigator.userAgent);
      const isIOS = /iPhone|iPad/.test(navigator.userAgent);
      results.canvaskit = await exportWith(
        'canvaskit',
        () => createBackend({ width: WIDTH, height: HEIGHT, base, msaa }),
        panel,
        { via2d: webkit || isIOS },
      );
      results.canvaskit.msaa = msaa;
    } catch (e) {
      results.canvaskit = { ok: false, error: String(e?.message ?? e) };
      panel.metric('canvaskit', `failed: ${e?.message ?? e}`, 'bad');
    }
  }
  return results;
}
