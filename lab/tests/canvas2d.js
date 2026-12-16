// Canvas 2D test: draws the whole 30 s test story with the browser's own canvas as fast as it can, then plays
// it live, and records checksums so CanvasKit and other devices can be compared frame by frame.
//
// Timing is honest about deferred rendering: Chrome and Safari record canvas commands and rasterize them later
// on the GPU, so draw() alone can look free. After each frame we take a VideoFrame of the canvas (what the
// exporter does anyway), which forces the frame to be rendered, and the total ends with a 1-pixel read that
// waits for everything still queued. So `drawMs` is draw() + that capture: the time until the frame is really
// drawn. `drawCallMs` (draw() alone) and `captureMs` are kept apart too.

import { sceneAt, FRAMES, FPS, WIDTH, HEIGHT, CHECK_FRAMES } from '../shared/scene.js';
import { stats, checksum, thumbnail, yieldNow } from '../shared/lab.js';
import { createBackend } from '../shared/canvas2d.js';

export const meta = {
  id: 'canvas2d',
  title: 'Drawing with Canvas 2D',
  blurb:
    'Draws all 900 frames of a 30-second story with the browser’s built-in canvas, then plays it live, to see if this phone can draw a story faster than it plays.',
};

const STRESS_FROM = 300; // frames 300–449: route drawing, badges, glow; the busiest stretch
const STRESS_COUNT = 150;
const PREVIEW_FROM = 300;

const r1 = (n) => Math.round(n * 10) / 10;
const pair = (s) => `${s.p50} / ${s.p95} ms`;
const drawTone = (p95) => (p95 < 33 ? 'good' : p95 < 80 ? 'warn' : 'bad');
const rtTone = (x) => (x >= 1 ? 'good' : x >= 0.5 ? 'warn' : 'bad');
const fpsTone = (fps) => (fps >= 29 ? 'good' : fps >= 24 ? 'warn' : 'bad');

/** Forces the canvas's queued drawing to be rendered, the way the exporter's VideoFrame does. */
function makeCapture(canvas) {
  if (typeof VideoFrame !== 'undefined') {
    try {
      new VideoFrame(canvas, { timestamp: 0 }).close();
      return {
        method: 'VideoFrame',
        capture: (frame) => new VideoFrame(canvas, { timestamp: Math.round((frame * 1e6) / FPS) }).close(),
      };
    } catch {
      // fall through
    }
  }
  return { method: '1px read', capture: makeSync(canvas) };
}

/** Waits until everything drawn so far is really on the canvas: a 1-pixel copy into a CPU canvas, read back. */
function makeSync(canvas) {
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return () => {
    ctx.drawImage(canvas, 0, 0, 1, 1, 0, 0, 1, 1);
    ctx.getImageData(0, 0, 1, 1);
  };
}

/** Draws `count` frames from `from` as fast as possible. */
async function renderRun(backend, { from, count, stress = 1, onProgress }) {
  const { method, capture } = makeCapture(backend.canvas);
  const sync = makeSync(backend.canvas);
  const sceneMs = [];
  const drawCallMs = [];
  const captureMs = [];
  const drawMs = [];
  const frameMs = [];
  let yieldMs = 0;
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    const frame = from + i;
    const a = performance.now();
    const nodes = sceneAt(frame, { stress });
    const b = performance.now();
    backend.draw(nodes);
    const c = performance.now();
    capture(frame);
    const d = performance.now();
    sceneMs.push(b - a);
    drawCallMs.push(c - b);
    captureMs.push(d - c);
    drawMs.push(d - b);
    frameMs.push(d - a);
    if (i % 15 === 14) {
      const y = performance.now();
      onProgress?.(i + 1);
      await yieldNow();
      yieldMs += performance.now() - y;
    }
  }
  const s = performance.now();
  sync();
  const syncMs = performance.now() - s;
  const totalMs = performance.now() - start;
  return { sceneMs, drawCallMs, captureMs, drawMs, frameMs, totalMs, syncMs, yieldMs, captureMethod: method };
}

/** Plays frames in real time with requestAnimationFrame for `seconds`, drawing each 30 fps frame once. */
function playLive(backend, seconds, from) {
  return new Promise((resolve) => {
    const want = Math.round(seconds * FPS);
    const drawCallMs = [];
    const gaps = [];
    let t0 = null;
    let prev = null;
    let last = -1;
    let shown = 0;
    const tick = (now) => {
      if (t0 === null) t0 = now;
      if (prev !== null) gaps.push(now - prev);
      prev = now;
      const i = Math.floor(((now - t0) * FPS) / 1000);
      if (i >= want) {
        const secs = (now - t0) / 1000;
        resolve({
          fps: r1(shown / secs),
          dropped: want - shown,
          seconds: r1(secs),
          drawCallMs: stats(drawCallMs), // no capture here: the page's own compositing renders it
          rafGapMs: stats(gaps),
        });
        return;
      }
      if (i !== last) {
        const a = performance.now();
        backend.draw(sceneAt(from + i));
        drawCallMs.push(performance.now() - a);
        last = i;
        shown++;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function showCanvas(panel, canvas) {
  canvas.style.width = '100%';
  canvas.style.maxWidth = '360px';
  canvas.style.height = 'auto';
  panel.stage.replaceChildren(canvas);
  canvas.scrollIntoView?.({ block: 'nearest' });
}

export async function run({ panel, base, all }) {
  const results = { backend: 'canvas2d' };

  // 1. Start-up: fonts, image, pixel checks.
  panel.status('Loading fonts and checking what this canvas can do…');
  let t = performance.now();
  let backend = await createBackend({ width: WIDTH, height: HEIGHT, base });
  results.initMs = Math.round(performance.now() - t);
  const f = backend.features;
  results.features = f;
  panel.metric('Start-up (fonts, checks)', `${results.initMs} ms`);
  panel.metric(
    'Blur',
    f.blur === 'filter' ? 'canvas filter' : 'box blur fallback',
    f.blur === 'filter' ? 'good' : 'warn',
  );
  panel.metric(
    'Letter spacing',
    f.letterSpacing === 'native' ? 'native' : 'glyph by glyph',
    f.letterSpacing === 'native' ? 'good' : 'warn',
  );
  panel.log('features', f);
  // blurFilterFollowsTransform is a quirk the backend corrects for, not a missing feature.
  const broken = Object.entries(f)
    .filter(([k, v]) => v === false && k !== 'blurFilterFollowsTransform')
    .map(([k]) => k);
  if (broken.length) panel.log('not working here:', broken.join(', '));

  try {
    // 2. Offline: all 900 frames, as fast as possible.
    panel.status('Drawing all 900 frames as fast as it can…');
    const main = await renderRun(backend, {
      from: 0,
      count: FRAMES,
      onProgress: (n) => panel.metric('Frames drawn', `${n} / ${FRAMES}`),
    });
    panel.metric('Frames drawn', `${FRAMES} / ${FRAMES}`);
    results.sceneMs = stats(main.sceneMs);
    results.drawMs = stats(main.drawMs);
    results.drawMsIncludes = `draw() + ${main.captureMethod} capture (forces the frame to render)`;
    results.drawCallMs = stats(main.drawCallMs);
    results.captureMs = stats(main.captureMs);
    results.frameMs = stats(main.frameMs);
    results.firstDrawMs = r1(main.drawMs[0]);
    results.totalMs = Math.round(main.totalMs);
    results.syncMs = r1(main.syncMs);
    results.yieldMs = Math.round(main.yieldMs);
    results.captureMethod = main.captureMethod;
    results.realtimeFactor = +(((FRAMES / FPS) * 1000) / main.totalMs).toFixed(2);
    panel.metric('Draw per frame, p50 / p95', pair(results.drawMs), drawTone(results.drawMs.p95));
    panel.metric('Scene + draw, p50 / p95', pair(results.frameMs), drawTone(results.frameMs.p95));
    panel.metric(
      '30 s story drawn in (× real time)',
      `${(results.totalMs / 1000).toFixed(1)} s · ${results.realtimeFactor}×`,
      rtTone(results.realtimeFactor),
    );
    panel.log(
      `draw = draw() ${pair(results.drawCallMs)} + ${main.captureMethod} capture ${pair(results.captureMs)}; scene ${pair(results.sceneMs)}; first frame ${results.firstDrawMs} ms; final sync ${results.syncMs} ms; yields ${results.yieldMs} ms`,
    );

    // 3. Three times the streets, same stretch of frames.
    panel.status('Drawing a busier map (3× the streets)…');
    sceneAt(STRESS_FROM, { stress: 3 }); // builds the static street data outside the timing
    const s3 = await renderRun(backend, { from: STRESS_FROM, count: STRESS_COUNT, stress: 3 });
    results.stress3Frames = [STRESS_FROM, STRESS_FROM + STRESS_COUNT];
    results.stress3SceneMs = stats(s3.sceneMs);
    results.stress3DrawMs = stats(s3.drawMs);
    results.stress3FrameMs = stats(s3.frameMs);
    results.stress1SameFramesDrawMs = stats(main.drawMs.slice(STRESS_FROM, STRESS_FROM + STRESS_COUNT));
    results.stress1SameFramesFrameMs = stats(main.frameMs.slice(STRESS_FROM, STRESS_FROM + STRESS_COUNT));
    panel.metric(
      '3× streets, draw p95 (1× in brackets)',
      `${results.stress3DrawMs.p95} ms (${results.stress1SameFramesDrawMs.p95})`,
      drawTone(results.stress3DrawMs.p95),
    );

    // 4. Live preview at full size, then at half size.
    panel.status('Playing it live for 5 seconds…');
    showCanvas(panel, backend.canvas);
    const live = await playLive(backend, 5, PREVIEW_FROM);
    results.preview = live;
    results.previewFps = live.fps;
    panel.metric('Live preview, 1080×1920', `${live.fps} fps · ${live.dropped} drop`, fpsTone(live.fps));

    panel.status('Playing it live at half size for 3 seconds…');
    const half = await createBackend({ width: WIDTH, height: HEIGHT, base, resolution: 0.5 });
    try {
      showCanvas(panel, half.canvas);
      const h = await playLive(half, 3, PREVIEW_FROM);
      results.previewHalf = h;
      panel.metric('Live preview, 540×960', `${h.fps} fps · ${h.dropped} drop`, fpsTone(h.fps));
    } finally {
      half.dispose();
    }

    // 5. Checksums and thumbnails, last: reading pixels back can slow later drawing on some browsers.
    panel.status('Recording checksums…');
    results.checksums = {};
    for (const frame of CHECK_FRAMES) {
      backend.draw(sceneAt(frame));
      results.checksums[frame] = checksum(backend.readPixels());
    }
    results.thumbs = {};
    for (const frame of [450, 700]) {
      backend.draw(sceneAt(frame));
      results.thumbs[frame] = thumbnail(backend.canvas);
    }
    panel.log('checksums', results.checksums);
    const other = all?.canvaskit?.checksums;
    if (other) {
      const same = CHECK_FRAMES.filter((fr) => other[fr] === results.checksums[fr]).length;
      panel.log(`same as CanvasKit on ${same} of ${CHECK_FRAMES.length} frames (antialiasing differs, so 0 is normal)`);
    }

    // 6. On browsers with a working canvas filter, also time the fallback blur Safari uses.
    if (f.blur === 'filter') {
      backend.dispose();
      backend = null;
      panel.status('Timing the fallback blur (what Safari uses)…');
      const cpu = await createBackend({ width: WIDTH, height: HEIGHT, base, blur: 'cpu' });
      try {
        const run2 = await renderRun(cpu, { from: STRESS_FROM, count: STRESS_COUNT });
        cpu.draw(sceneAt(450));
        results.blurFallback = {
          frames: [STRESS_FROM, STRESS_FROM + STRESS_COUNT],
          drawMs: stats(run2.drawMs),
          frameMs: stats(run2.frameMs),
          checksum450: checksum(cpu.readPixels()),
        };
        panel.metric(
          'Fallback blur, draw p95 (filter in brackets)',
          `${results.blurFallback.drawMs.p95} ms (${results.stress1SameFramesDrawMs.p95})`,
          drawTone(results.blurFallback.drawMs.p95),
        );
      } finally {
        cpu.dispose();
      }
    }

    // Leave the two thumbnails on the stage.
    panel.stage.replaceChildren(
      ...[450, 700].map((frame) => {
        const img = document.createElement('img');
        img.src = results.thumbs[frame];
        img.alt = `Frame ${frame}`;
        img.width = 270;
        img.height = 480;
        img.style.width = 'calc(50% - 6px)';
        img.style.maxWidth = '180px';
        return img;
      }),
    );
    panel.status('Done.', 'done');
    return results;
  } finally {
    backend?.dispose();
  }
}
