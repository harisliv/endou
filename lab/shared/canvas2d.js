// Canvas 2D backend for the engine lab: draws a sceneAt() draw list with the browser's own canvas.
//
//   createBackend({ width, height, base, canvas? }) → { name, canvas, draw(nodes), readPixels(), features, dispose() }
//
// Same interface as the CanvasKit backend. Two extra options, for comparisons only:
//   blur: 'auto' | 'filter' | 'cpu'   force a blur path ('auto' picks the canvas filter when it really works)
//   resolution: number                draw the 1080×1920 scene scaled, e.g. 0.5 for a 540×960 preview canvas
//
// How it draws:
// - Transforms live in our own matrix stack and go to the canvas with setTransform(), so layers and the blur
//   scratch canvas reuse them without getTransform() allocations, and repeated draws skip redundant state sets.
// - A group gets an offscreen layer only when it has to: a blend mode or blur, or opacity < 1 over more than
//   one draw. A group with a single draw passes its opacity, blend and blur straight to that draw. Layers are
//   full-size canvases pooled by nesting depth; each use clears and composites only the group's bounds.
// - Clip: ctx.clip() on the target in the group's space, so it cuts the group's output (after blur).
// - Blur (sigma = blur / 2, scaled by the group's transform): ctx.filter when a pixel test shows it really blurs
//   (Safari has no canvas filter). Otherwise the group is drawn at 1/4–1/16 size into a small CPU canvas,
//   box-blurred three times in JS (close to a Gaussian, in premultiplied alpha) and scaled back up.
// - Text: the lab TTFs under a private family name (the hub page loads Google's Barlow Condensed under the real
//   name), left-aligned by our own measurement so tracking and alignment match everywhere. Tracking uses
//   ctx.letterSpacing when it works, otherwise glyph by glyph at measured prefix widths (keeps kerning).

import { FONT, IMAGE, makeTestImage } from './scene.js';

const FAMILY = 'endou-lab-barlow';
const BLEND = { normal: 'source-over', screen: 'screen', multiply: 'multiply', plus: 'lighter' };

// ---------- fonts (once per page) ----------

let fontsPromise = null;
function loadFonts(base) {
  if (!fontsPromise) {
    fontsPromise = Promise.all(
      Object.entries(FONT.files).map(async ([weight, file]) => {
        const res = await fetch(new URL(file, base));
        if (!res.ok) throw new Error(`font ${file}: HTTP ${res.status}`);
        const face = new FontFace(FAMILY, await res.arrayBuffer(), { weight: String(weight), style: 'normal' });
        await face.load();
        document.fonts.add(face);
      }),
    ).catch((e) => {
      fontsPromise = null;
      throw e;
    });
  }
  return fontsPromise;
}

const fontStrings = new Map();
function fontString(weight, size) {
  const key = weight * 100000 + size;
  let s = fontStrings.get(key);
  if (!s) {
    s = `${weight} ${size}px "${FAMILY}"`;
    fontStrings.set(key, s);
  }
  return s;
}

// ---------- small helpers ----------

function makeCanvas(w, h, opts) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', opts);
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

function roundRectInto(ctx, x, y, w, h, r, native) {
  if (!(r > 0)) {
    ctx.rect(x, y, w, h);
    return;
  }
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  if (native) {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Bounding box of an absolute M/L/C/Q/Z path: every number pair is a point or a control point. */
function parseBounds(d) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  let isX = true;
  let px = 0;
  const n = d.length;
  let i = 0;
  while (i < n) {
    let c = d.charCodeAt(i);
    if ((c >= 48 && c <= 57) || c === 45 || c === 46 || c === 43) {
      const start = i++;
      while (i < n) {
        c = d.charCodeAt(i);
        if ((c >= 48 && c <= 57) || c === 46 || c === 101 || c === 69) i++;
        else if ((c === 45 || c === 43) && (d.charCodeAt(i - 1) | 32) === 101) i++;
        else break;
      }
      const v = +d.slice(start, i);
      if (v === v) {
        if (isX) px = v;
        else {
          if (px < x0) x0 = px;
          if (px > x1) x1 = px;
          if (v < y0) y0 = v;
          if (v > y1) y1 = v;
        }
        isX = !isX;
      }
    } else i++;
  }
  return [x0, y0, x1, y1];
}

// ---------- 3-pass box blur ≈ Gaussian, on premultiplied RGBA ----------

let blurA = new Float32Array(0);
let blurB = new Float32Array(0);

function boxRadii(sigma) {
  // Three boxes whose combined variance matches sigma (W. Jarosz / I. Kutskir).
  const wIdeal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map((i) => ((i < m ? wl : wu) - 1) / 2);
}

function boxH(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let s0 = 0,
      s1 = 0,
      s2 = 0,
      s3 = 0;
    for (let x = 0, e = Math.min(r, w); x < e; x++) {
      const i = row + x * 4;
      s0 += src[i];
      s1 += src[i + 1];
      s2 += src[i + 2];
      s3 += src[i + 3];
    }
    for (let x = 0; x < w; x++) {
      const xr = x + r;
      if (xr < w) {
        const i = row + xr * 4;
        s0 += src[i];
        s1 += src[i + 1];
        s2 += src[i + 2];
        s3 += src[i + 3];
      }
      const o = row + x * 4;
      dst[o] = s0 * inv;
      dst[o + 1] = s1 * inv;
      dst[o + 2] = s2 * inv;
      dst[o + 3] = s3 * inv;
      const xl = x - r;
      if (xl >= 0) {
        const i = row + xl * 4;
        s0 -= src[i];
        s1 -= src[i + 1];
        s2 -= src[i + 2];
        s3 -= src[i + 3];
      }
    }
  }
}

function boxV(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  const stride = w * 4;
  for (let x = 0; x < w; x++) {
    const col = x * 4;
    let s0 = 0,
      s1 = 0,
      s2 = 0,
      s3 = 0;
    for (let y = 0, e = Math.min(r, h); y < e; y++) {
      const i = col + y * stride;
      s0 += src[i];
      s1 += src[i + 1];
      s2 += src[i + 2];
      s3 += src[i + 3];
    }
    for (let y = 0; y < h; y++) {
      const yr = y + r;
      if (yr < h) {
        const i = col + yr * stride;
        s0 += src[i];
        s1 += src[i + 1];
        s2 += src[i + 2];
        s3 += src[i + 3];
      }
      const o = col + y * stride;
      dst[o] = s0 * inv;
      dst[o + 1] = s1 * inv;
      dst[o + 2] = s2 * inv;
      dst[o + 3] = s3 * inv;
      const yl = y - r;
      if (yl >= 0) {
        const i = col + yl * stride;
        s0 -= src[i];
        s1 -= src[i + 1];
        s2 -= src[i + 2];
        s3 -= src[i + 3];
      }
    }
  }
}

/** Blurs RGBA bytes in place with a Gaussian of `sigma` px (zero outside the edges). */
function gaussianBlurRGBA(data, w, h, sigma) {
  const n = w * h * 4;
  if (blurA.length < n) {
    blurA = new Float32Array(n);
    blurB = new Float32Array(n);
  }
  const A = blurA;
  const B = blurB;
  for (let i = 0; i < n; i += 4) {
    const a = data[i + 3];
    const k = a / 255;
    A[i] = data[i] * k;
    A[i + 1] = data[i + 1] * k;
    A[i + 2] = data[i + 2] * k;
    A[i + 3] = a;
  }
  for (const r of boxRadii(sigma)) {
    if (r < 1) continue;
    boxH(A, B, w, h, r);
    boxV(B, A, w, h, r);
  }
  for (let i = 0; i < n; i += 4) {
    const a = A[i + 3];
    if (a < 0.5) {
      data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0;
    } else {
      const k = 255 / a;
      data[i] = A[i] * k;
      data[i + 1] = A[i + 1] * k;
      data[i + 2] = A[i + 2] * k;
      data[i + 3] = a;
    }
  }
}

// ---------- feature checks, by pixels ----------

function probe(w, h) {
  return makeCanvas(w, h, { willReadFrequently: true }).ctx;
}
const alphaAt = (ctx, x, y) => ctx.getImageData(x, y, 1, 1).data[3];

function checkFilterBlur() {
  const c = probe(40, 40);
  if (!('filter' in c)) return { works: false, followsTransform: false };
  c.filter = 'blur(4px)';
  c.fillStyle = '#000';
  c.fillRect(10, 10, 20, 20);
  const works = alphaAt(c, 5, 20) > 12 && alphaAt(c, 20, 20) > 200;
  if (!works) return { works, followsTransform: false };
  // Does the blur radius follow the transform? scale(2) + blur(2px): 4 px outside the edge reads ~40 if it
  // does (sigma 4), ~6 if it doesn't (sigma 2).
  const s = probe(40, 40);
  s.scale(2, 2);
  s.filter = 'blur(2px)';
  s.fillStyle = '#000';
  s.fillRect(5, 5, 10, 10);
  return { works, followsTransform: alphaAt(s, 6, 20) > 24 };
}

function rightmostInk(c, w, h) {
  const d = c.getImageData(0, 0, w, h).data;
  for (let x = w - 1; x >= 0; x--) for (let y = 0; y < h; y++) if (d[(y * w + x) * 4 + 3] > 40) return x;
  return -1;
}

function checkLetterSpacing() {
  const w = 160,
    h = 40;
  const c = probe(w, h);
  if (!('letterSpacing' in c)) return false;
  c.font = fontString(400, 24);
  c.fillStyle = '#000';
  c.fillText('II', 4, 30);
  const plain = rightmostInk(c, w, h);
  c.clearRect(0, 0, w, h);
  c.letterSpacing = '40px';
  c.fillText('II', 4, 30);
  const spaced = rightmostInk(c, w, h);
  return plain > 0 && spaced - plain > 30;
}

function checkBlends() {
  const c = probe(3, 1);
  c.fillStyle = '#808080';
  c.fillRect(0, 0, 3, 1);
  ['screen', 'multiply', 'lighter'].forEach((op, i) => {
    c.globalCompositeOperation = op;
    c.fillRect(i, 0, 1, 1);
  });
  const d = c.getImageData(0, 0, 3, 1).data;
  const near = (v, want) => Math.abs(v - want) <= 3;
  return { screen: near(d[0], 192), multiply: near(d[4], 64), plus: near(d[8], 255) };
}

function checkRoundClip(native) {
  const c = probe(40, 40);
  c.beginPath();
  roundRectInto(c, 0, 0, 40, 40, 16, native);
  c.clip();
  c.fillStyle = '#000';
  c.fillRect(0, 0, 40, 40);
  return alphaAt(c, 1, 1) < 20 && alphaAt(c, 20, 20) === 255 && alphaAt(c, 20, 0) > 200;
}

function checkHexAlpha() {
  const c = probe(1, 1);
  c.fillStyle = '#ff000080';
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return d[0] > 240 && Math.abs(d[3] - 128) <= 2;
}

function checkFont() {
  const c = probe(1, 1);
  c.font = fontString(700, 100);
  const ours = c.measureText('SUNDAY LONG RUN').width;
  c.font = '700 100px monospace';
  const mono = c.measureText('SUNDAY LONG RUN').width;
  return document.fonts.check(fontString(700, 100)) && Math.abs(ours - mono) > 20;
}

// ---------- the backend ----------

export async function createBackend({ width, height, base, canvas, blur = 'auto', resolution = 1 }) {
  await loadFonts(base);
  await document.fonts.load(fontString(400, 40));
  await document.fonts.load(fontString(700, 40));

  const W = Math.round(width * resolution);
  const H = Math.round(height * resolution);
  const mainCanvas = canvas ?? document.createElement('canvas');
  mainCanvas.width = W;
  mainCanvas.height = H;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) throw new Error('2D canvas unavailable');

  // Feature checks.
  const filter = checkFilterBlur();
  const nativeLS = checkLetterSpacing();
  const blends = checkBlends();
  const nativeRoundRect = typeof Path2D.prototype.roundRect === 'function' && typeof mainCtx.roundRect === 'function';
  const blurMode = blur === 'cpu' ? 'cpu' : blur === 'filter' ? 'filter' : filter.works ? 'filter' : 'cpu';
  if (blurMode === 'filter' && !filter.works) throw new Error('canvas filter blur does not work here');
  const hasFilterProp = 'filter' in mainCtx;
  const fontOk = checkFont();

  let image;
  let imageKind = 'ImageBitmap';
  const imageData = new ImageData(makeTestImage(), IMAGE.width, IMAGE.height);
  try {
    image = await createImageBitmap(imageData);
  } catch {
    const c = makeCanvas(IMAGE.width, IMAGE.height);
    c.ctx.putImageData(imageData, 0, 0);
    image = c.canvas;
    imageKind = 'canvas';
  }

  const features = {
    fonts: fontOk,
    letterSpacing: nativeLS ? 'native' : 'per-glyph',
    blur: blurMode === 'filter' ? 'filter' : 'cpu-box',
    blurFilterWorks: filter.works,
    blurFilterFollowsTransform: filter.works ? filter.followsTransform : 'n/a',
    blendScreen: blends.screen,
    blendMultiply: blends.multiply,
    blendPlus: blends.plus,
    roundRect: nativeRoundRect ? 'native' : 'arcTo',
    roundRectClip: checkRoundClip(nativeRoundRect),
    hexAlpha: checkHexAlpha(),
    image: imageKind,
    readPixels: 'copy-canvas',
  };

  // ----- matrix stack: 6 numbers per slot; ids let setTransform skip repeats -----
  const SLOTS = 256;
  const M = new Float64Array(SLOTS * 6);
  const MID = new Float64Array(SLOTS);
  let nextId = 1;

  function pushGroupMatrix(parent, g) {
    const s = parent + 1;
    if (s >= SLOTS) throw new Error('groups nested too deep');
    const po = parent * 6;
    const o = s * 6;
    const x = g.x || 0;
    const y = g.y || 0;
    const sc = g.scale ?? 1;
    const rot = g.rotate ? (g.rotate * Math.PI) / 180 : 0;
    if (!x && !y && sc === 1 && !rot) {
      for (let i = 0; i < 6; i++) M[o + i] = M[po + i];
      MID[s] = MID[parent];
      return s;
    }
    let la = sc,
      lb = 0,
      lc = 0,
      ld = sc;
    if (rot) {
      const cs = Math.cos(rot);
      const sn = Math.sin(rot);
      la = sc * cs;
      lb = sc * sn;
      lc = -sc * sn;
      ld = sc * cs;
    }
    const pa = M[po],
      pb = M[po + 1],
      pc = M[po + 2],
      pd = M[po + 3];
    M[o] = pa * la + pc * lb;
    M[o + 1] = pb * la + pd * lb;
    M[o + 2] = pa * lc + pc * ld;
    M[o + 3] = pb * lc + pd * ld;
    M[o + 4] = pa * x + pc * y + M[po + 4];
    M[o + 5] = pb * x + pd * y + M[po + 5];
    MID[s] = ++nextId;
    return s;
  }

  const matScale = (s) => Math.sqrt(Math.abs(M[s * 6] * M[s * 6 + 3] - M[s * 6 + 1] * M[s * 6 + 2]));

  // ----- targets: a canvas plus the state we last set on it -----
  function makeTarget(c, ctx, w, h, depth) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return { canvas: c, ctx, w, h, depth, clip: [0, 0, w, h], clipStack: [], st: freshState() };
  }
  function freshState() {
    return {
      m: NaN,
      alpha: NaN,
      op: '',
      filter: '',
      fill: null,
      stroke: null,
      lw: NaN,
      cap: '',
      join: '',
      font: '',
      ls: '',
    };
  }
  const invalidate = (t) => {
    t.st = freshState();
  };

  function setM(t, s) {
    if (t.st.m === MID[s]) return;
    const o = s * 6;
    t.ctx.setTransform(M[o], M[o + 1], M[o + 2], M[o + 3], M[o + 4], M[o + 5]);
    t.st.m = MID[s];
  }
  function setDevice(t) {
    if (t.st.m === -1) return;
    t.ctx.setTransform(1, 0, 0, 1, 0, 0);
    t.st.m = -1;
  }
  function setAlpha(t, a) {
    if (t.st.alpha !== a) {
      t.ctx.globalAlpha = a;
      t.st.alpha = a;
    }
  }
  function setOp(t, op) {
    if (t.st.op !== op) {
      t.ctx.globalCompositeOperation = op;
      t.st.op = op;
    }
  }
  function setFilter(t, f) {
    if (!hasFilterProp || t.st.filter === f) return;
    t.ctx.filter = f;
    t.st.filter = f;
  }
  function paintOf(ctx, p) {
    if (typeof p === 'string') return p;
    let g;
    if (p.linear) g = ctx.createLinearGradient(p.linear[0], p.linear[1], p.linear[2], p.linear[3]);
    else g = ctx.createRadialGradient(p.radial[0], p.radial[1], 0, p.radial[0], p.radial[1], p.radial[2]);
    for (const [offset, color] of p.stops) g.addColorStop(offset, color);
    return g;
  }
  function setFill(t, p) {
    if (typeof p === 'string') {
      if (t.st.fill === p) return;
      t.ctx.fillStyle = p;
      t.st.fill = p;
    } else {
      t.ctx.fillStyle = paintOf(t.ctx, p);
      t.st.fill = null;
    }
  }
  function setStroke(t, p, width, cap, join) {
    if (typeof p === 'string') {
      if (t.st.stroke !== p) {
        t.ctx.strokeStyle = p;
        t.st.stroke = p;
      }
    } else {
      t.ctx.strokeStyle = paintOf(t.ctx, p);
      t.st.stroke = null;
    }
    if (t.st.lw !== width) {
      t.ctx.lineWidth = width;
      t.st.lw = width;
    }
    if (t.st.cap !== cap) {
      t.ctx.lineCap = cap;
      t.st.cap = cap;
    }
    if (t.st.join !== join) {
      t.ctx.lineJoin = join;
      t.st.join = join;
    }
  }

  const main = makeTarget(mainCanvas, mainCtx, W, H, 0);

  // ----- caches -----
  // Path2D by d string, kept while used in the current or previous frame (static streets hit every frame).
  let pathsNow = new Map();
  let pathsPrev = new Map();
  function pathEntry(d) {
    let e = pathsNow.get(d);
    if (e) return e;
    e = pathsPrev.get(d) ?? { p: new Path2D(d), b: null };
    pathsNow.set(d, e);
    return e;
  }
  const pathBounds = (e, d) => e.b ?? (e.b = parseBounds(d));

  const measureCtx = makeCanvas(1, 1).ctx;
  let measureFont = '';
  const widths = new Map();
  function measure(font, text) {
    const key = font + '\u0001' + text;
    let w = widths.get(key);
    if (w === undefined) {
      if (measureFont !== font) {
        measureCtx.font = font;
        measureFont = font;
      }
      w = measureCtx.measureText(text).width;
      if (widths.size > 2000) widths.clear();
      widths.set(key, w);
    }
    return w;
  }
  const glyphRuns = new Map();
  function glyphRun(font, text, trackPx) {
    const key = font + '\u0001' + trackPx + '\u0001' + text;
    let run = glyphRuns.get(key);
    if (!run) {
      const glyphs = Array.from(text);
      const xs = new Float64Array(glyphs.length);
      let prefix = '';
      for (let i = 0; i < glyphs.length; i++) {
        xs[i] = (i ? measure(font, prefix) : 0) + i * trackPx;
        prefix += glyphs[i];
      }
      run = { glyphs, xs };
      if (glyphRuns.size > 500) glyphRuns.clear();
      glyphRuns.set(key, run);
    }
    return run;
  }
  function countChars(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 0xdc00 || c > 0xdfff) n++; // don't count the low half of a surrogate pair
    }
    return n;
  }
  // Text layout, written into one reused object.
  const TL = { font: '', x0: 0, total: 0, trackPx: 0 };
  function layoutText(n) {
    const weight = n.weight >= 600 ? 700 : 400;
    TL.font = fontString(weight, n.size);
    TL.trackPx = (n.tracking || 0) * n.size;
    TL.total = measure(TL.font, n.text) + (TL.trackPx ? countChars(n.text) * TL.trackPx : 0);
    TL.x0 = n.align === 'center' ? n.x - TL.total / 2 : n.align === 'right' ? n.x - TL.total : n.x;
    return TL;
  }

  // ----- bounds, in the target's device pixels -----
  const boxPool = [];
  const box = (depth) => boxPool[depth] ?? (boxPool[depth] = new Float64Array(4));
  function boxReset(b) {
    b[0] = b[1] = Infinity;
    b[2] = b[3] = -Infinity;
  }
  function boxAddRect(b, s, x0, y0, x1, y1) {
    const o = s * 6;
    const a = M[o],
      bb = M[o + 1],
      c = M[o + 2],
      d = M[o + 3],
      e = M[o + 4],
      f = M[o + 5];
    for (let k = 0; k < 4; k++) {
      const x = k & 1 ? x1 : x0;
      const y = k & 2 ? y1 : y0;
      const X = a * x + c * y + e;
      const Y = bb * x + d * y + f;
      if (X < b[0]) b[0] = X;
      if (Y < b[1]) b[1] = Y;
      if (X > b[2]) b[2] = X;
      if (Y > b[3]) b[3] = Y;
    }
  }
  function boxIntersect(b, x0, y0, x1, y1) {
    if (x0 > b[0]) b[0] = x0;
    if (y0 > b[1]) b[1] = y0;
    if (x1 < b[2]) b[2] = x1;
    if (y1 < b[3]) b[3] = y1;
  }
  function clipBox(b, s, clip) {
    if (clip.rect) {
      const [x, y, w, h] = clip.rect;
      boxAddRect(b, s, x, y, x + w, y + h);
    } else {
      const e = pathEntry(clip.d);
      const pb = pathBounds(e, clip.d);
      boxAddRect(b, s, pb[0], pb[1], pb[2], pb[3]);
    }
  }
  function addNodeBounds(b, n, s, depth) {
    switch (n.type) {
      case 'rect':
        boxAddRect(b, s, n.x, n.y, n.x + n.w, n.y + n.h);
        break;
      case 'image':
        boxAddRect(b, s, n.x, n.y, n.x + n.w, n.y + n.h);
        break;
      case 'path': {
        const e = pathEntry(n.d);
        const pb = pathBounds(e, n.d);
        const join = n.join ?? 'miter';
        const pad = n.stroke ? (n.width ?? 1) * (join === 'miter' ? 5 : 0.75) : 0;
        boxAddRect(b, s, pb[0] - pad, pb[1] - pad, pb[2] + pad, pb[3] + pad);
        break;
      }
      case 'text': {
        const L = layoutText(n);
        boxAddRect(b, s, L.x0 - 0.3 * n.size, n.y - 1.2 * n.size, L.x0 + L.total + 0.3 * n.size, n.y + 0.45 * n.size);
        break;
      }
      case 'group': {
        if (!((n.opacity ?? 1) > 0) || n.scale === 0 || !n.children?.length) break;
        const cs = pushGroupMatrix(s, n);
        const inner = box(depth + 1);
        boxReset(inner);
        for (const c of n.children) addNodeBounds(inner, c, cs, depth + 1);
        if (n.blur > 0) {
          const pad = 1.5 * n.blur * matScale(cs); // 3 sigma
          inner[0] -= pad;
          inner[1] -= pad;
          inner[2] += pad;
          inner[3] += pad;
        }
        if (n.clip) {
          const cb = box(depth + 2);
          boxReset(cb);
          clipBox(cb, cs, n.clip);
          boxIntersect(inner, cb[0], cb[1], cb[2], cb[3]);
        }
        if (inner[2] > inner[0] && inner[3] > inner[1]) {
          if (inner[0] < b[0]) b[0] = inner[0];
          if (inner[1] < b[1]) b[1] = inner[1];
          if (inner[2] > b[2]) b[2] = inner[2];
          if (inner[3] > b[3]) b[3] = inner[3];
        }
        break;
      }
    }
  }
  /** Device-space region for drawing `kids` into a layer: their bounds + pad, inside the target's clip + pad. */
  const REGION = new Int32Array(4);
  function regionFor(t, kids, s, pad) {
    const b = box(0);
    boxReset(b);
    for (const k of kids) addNodeBounds(b, k, s, 0);
    const AA = 2; // antialiasing fringe
    b[0] -= pad + AA;
    b[1] -= pad + AA;
    b[2] += pad + AA;
    b[3] += pad + AA;
    boxIntersect(b, t.clip[0] - pad, t.clip[1] - pad, t.clip[2] + pad, t.clip[3] + pad);
    REGION[0] = Math.floor(b[0]);
    REGION[1] = Math.floor(b[1]);
    REGION[2] = Math.ceil(b[2]);
    REGION[3] = Math.ceil(b[3]);
    return REGION[2] > REGION[0] && REGION[3] > REGION[1];
  }

  // ----- layers and the CPU blur scratch canvas, pooled by depth -----
  const layers = [];
  function layerAt(depth) {
    let L = layers[depth];
    if (!L) {
      const c = makeCanvas(W, H);
      L = layers[depth] = makeTarget(c.canvas, c.ctx, W, H, depth);
    }
    return L;
  }
  const scratches = [];
  function scratchAt(depth, w, h) {
    let S = scratches[depth];
    if (!S || S.canvas.width < w || S.canvas.height < h) {
      const cw = Math.max(w, S?.canvas.width ?? 0, 64);
      const ch = Math.max(h, S?.canvas.height ?? 0, 64);
      if (S) {
        S.canvas.width = 0;
        S.canvas.height = 0;
      }
      const c = makeCanvas(cw, ch, { willReadFrequently: true });
      S = scratches[depth] = makeTarget(c.canvas, c.ctx, cw, ch, depth);
    }
    S.w = w;
    S.h = h;
    return S;
  }

  // ----- drawing -----
  function singleDraw(n) {
    if (n.type === 'path') return !(n.fill && n.stroke);
    if (n.type === 'text') return nativeLS || !n.tracking;
    return n.type === 'rect' || n.type === 'image';
  }

  function drawText(t, n) {
    const L = layoutText(n);
    const c = t.ctx;
    setFill(t, n.fill);
    if (t.st.font !== L.font) {
      c.font = L.font;
      t.st.font = L.font;
    }
    if (L.trackPx && !nativeLS) {
      const run = glyphRun(L.font, n.text, L.trackPx);
      for (let i = 0; i < run.glyphs.length; i++) c.fillText(run.glyphs[i], L.x0 + run.xs[i], n.y);
      return;
    }
    if (nativeLS) {
      const ls = L.trackPx ? `${L.trackPx}px` : '0px';
      if (t.st.ls !== ls) {
        c.letterSpacing = ls;
        t.st.ls = ls;
      }
    }
    c.fillText(n.text, L.x0, n.y);
  }

  function drawLeaf(t, n, s, alpha, op, filterStr) {
    const c = t.ctx;
    setM(t, s);
    setAlpha(t, alpha);
    setOp(t, op);
    setFilter(t, filterStr);
    switch (n.type) {
      case 'rect':
        setFill(t, n.fill);
        if (n.r > 0) {
          c.beginPath();
          roundRectInto(c, n.x, n.y, n.w, n.h, n.r, nativeRoundRect);
          c.fill();
        } else c.fillRect(n.x, n.y, n.w, n.h);
        break;
      case 'path': {
        const e = pathEntry(n.d);
        if (n.fill) {
          setFill(t, n.fill);
          c.fill(e.p);
        }
        if (n.stroke) {
          setStroke(t, n.stroke, n.width ?? 1, n.cap ?? 'butt', n.join ?? 'miter');
          c.stroke(e.p);
        }
        break;
      }
      case 'text':
        drawText(t, n);
        break;
      case 'image':
        if (n.id === IMAGE.id) c.drawImage(image, n.x, n.y, n.w, n.h);
        break;
    }
  }

  function drawList(t, nodes, s, alpha) {
    for (const n of nodes) {
      if (n.type === 'group') drawGroup(t, n, s, alpha);
      else drawLeaf(t, n, s, alpha, 'source-over', 'none');
    }
  }

  function blurFilter(sigmaDevice, s) {
    const v = filter.followsTransform ? sigmaDevice / matScale(s) : sigmaDevice;
    return `blur(${Math.round(v * 100) / 100}px)`;
  }

  function pushClip(t, s, clip) {
    const c = t.ctx;
    c.save();
    setM(t, s);
    if (clip.rect) {
      const [x, y, w, h, r] = clip.rect;
      c.beginPath();
      roundRectInto(c, x, y, w, h, r || 0, nativeRoundRect);
      c.clip();
    } else {
      c.clip(pathEntry(clip.d).p);
    }
    t.clipStack.push(t.clip[0], t.clip[1], t.clip[2], t.clip[3]);
    const b = box(0);
    boxReset(b);
    clipBox(b, s, clip);
    const cl = t.clip;
    t.clip = [Math.max(cl[0], b[0]), Math.max(cl[1], b[1]), Math.min(cl[2], b[2]), Math.min(cl[3], b[3])];
  }
  function popClip(t) {
    t.ctx.restore();
    invalidate(t);
    const k = t.clipStack;
    t.clip = [k[k.length - 4], k[k.length - 3], k[k.length - 2], k[k.length - 1]];
    k.length -= 4;
  }

  function layerComposite(t, kids, s, alpha, op, sigma) {
    const pad = sigma * 3;
    if (!regionFor(t, kids, s, pad)) return;
    const [x0, y0, x1, y1] = REGION;
    const rx = Math.max(0, x0),
      ry = Math.max(0, y0);
    const rw = Math.min(t.w, x1) - rx,
      rh = Math.min(t.h, y1) - ry;
    if (rw <= 0 || rh <= 0) return;
    const L = layerAt(t.depth + 1);
    setDevice(L);
    setAlpha(L, 1);
    setOp(L, 'source-over');
    setFilter(L, 'none');
    L.ctx.clearRect(rx, ry, rw, rh);
    L.clip = [rx, ry, rx + rw, ry + rh];
    drawList(L, kids, s, 1);
    setDevice(t);
    setAlpha(t, alpha);
    setOp(t, op);
    setFilter(t, sigma ? blurFilter(sigma, s) : 'none');
    t.ctx.drawImage(L.canvas, rx, ry, rw, rh, rx, ry, rw, rh);
  }

  function cpuBlur(t, kids, s, alpha, op, sigma) {
    if (!regionFor(t, kids, s, sigma * 3)) return;
    const [x0, y0, x1, y1] = REGION;
    let f = 1;
    while (f < 16 && sigma / (f * 2) >= 2.5) f *= 2;
    const sw = Math.ceil((x1 - x0) / f);
    const sh = Math.ceil((y1 - y0) / f);
    if (sw <= 0 || sh <= 0) return;
    const S = scratchAt(t.depth + 1, sw, sh);
    setDevice(S);
    setAlpha(S, 1);
    setOp(S, 'source-over');
    S.ctx.clearRect(0, 0, sw, sh);
    S.clip = [0, 0, sw, sh];
    // Children draw in scratch space: device → (device − region origin) / f.
    const ss = s + 1;
    const o = s * 6;
    const q = ss * 6;
    M[q] = M[o] / f;
    M[q + 1] = M[o + 1] / f;
    M[q + 2] = M[o + 2] / f;
    M[q + 3] = M[o + 3] / f;
    M[q + 4] = (M[o + 4] - x0) / f;
    M[q + 5] = (M[o + 5] - y0) / f;
    MID[ss] = ++nextId;
    drawList(S, kids, ss, 1);
    const img = S.ctx.getImageData(0, 0, sw, sh);
    gaussianBlurRGBA(img.data, sw, sh, sigma / f);
    S.ctx.putImageData(img, 0, 0);
    setDevice(t);
    setAlpha(t, alpha);
    setOp(t, op);
    setFilter(t, 'none');
    t.ctx.drawImage(S.canvas, 0, 0, sw, sh, x0, y0, sw * f, sh * f);
  }

  function drawGroup(t, g, parent, alpha) {
    const a = alpha * (g.opacity ?? 1);
    const kids = g.children;
    if (!(a > 0) || g.scale === 0 || !kids?.length) return;
    const s = pushGroupMatrix(parent, g);
    const op = BLEND[g.blend ?? 'normal'] ?? 'source-over';
    const sigma = g.blur > 0 ? (g.blur / 2) * matScale(s) : 0;
    const one = kids.length === 1 ? kids[0] : null;
    if (g.clip) pushClip(t, s, g.clip);
    if (op === 'source-over' && !sigma) {
      const foldable = one && (one.type === 'group' ? (one.blend ?? 'normal') === 'normal' : singleDraw(one));
      if (a >= 1 || foldable) drawList(t, kids, s, a);
      else layerComposite(t, kids, s, a, op, 0);
    } else if (one && one.type !== 'group' && singleDraw(one) && (!sigma || blurMode === 'filter')) {
      drawLeaf(t, one, s, a, op, sigma ? blurFilter(sigma, s) : 'none');
    } else if (sigma && blurMode === 'cpu') {
      cpuBlur(t, kids, s, a, op, sigma);
    } else {
      layerComposite(t, kids, s, a, op, sigma);
    }
    if (g.clip) popClip(t);
  }

  // Root matrix: the scene is in 1080×1920 units.
  M[0] = resolution;
  M[1] = 0;
  M[2] = 0;
  M[3] = resolution;
  M[4] = 0;
  M[5] = 0;
  MID[0] = ++nextId;

  let readback = null;

  return {
    name: 'canvas2d',
    canvas: mainCanvas,
    features,
    draw(nodes) {
      const t = main;
      setDevice(t);
      setAlpha(t, 1);
      setOp(t, 'source-over');
      setFilter(t, 'none');
      t.ctx.clearRect(0, 0, W, H);
      t.clip = [0, 0, W, H];
      drawList(t, nodes, 0, 1);
      const old = pathsPrev;
      pathsPrev = pathsNow;
      pathsNow = old;
      pathsNow.clear();
    },
    readPixels() {
      // Read through a CPU copy: getImageData on the drawing canvas itself can make Chrome drop it to
      // software rendering after a couple of reads.
      if (!readback) readback = makeCanvas(W, H, { willReadFrequently: true });
      const c = readback.ctx;
      c.globalCompositeOperation = 'copy';
      c.drawImage(mainCanvas, 0, 0);
      return c.getImageData(0, 0, W, H).data;
    },
    dispose() {
      for (const L of [...layers, ...scratches])
        if (L) {
          L.canvas.width = 0;
          L.canvas.height = 0;
        }
      layers.length = 0;
      scratches.length = 0;
      if (readback) {
        readback.canvas.width = 0;
        readback.canvas.height = 0;
        readback = null;
      }
      if (!canvas) {
        mainCanvas.width = 0;
        mainCanvas.height = 0;
      }
      image.close?.();
      pathsNow.clear();
      pathsPrev.clear();
      widths.clear();
      glyphRuns.clear();
      blurA = new Float32Array(0);
      blurB = new Float32Array(0);
    },
  };
}
