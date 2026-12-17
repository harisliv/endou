// The Canvas 2D backend: draws a draw list with the browser's own canvas. One code path on every device
// (plan §0): blur is always our CPU blur (never ctx.filter, which Safari lacks), letter spacing and
// alignment always come from our font metrics (never canvas letterSpacing or measureText), rounded
// rectangles are always our own arcs.
//
//   createBackend({ width, height, faces, canvas?, resolution? })
//     → { canvas, prepare(nodes), draw(nodes), readPixels(), checks, checkLines(), layers(), dispose() }
//
// `prepare(nodes)` loads the font files a draw list's texts need beyond the faces' Latin (Greek, Latin Extended,
// the fallback faces: fonts.ts); it returns null when they are all there, else a promise to await before `draw`.
//
// How it draws (carried over from lab/shared/canvas2d.js, where it was measured):
// - Transforms live in our own matrix stack and go to the canvas with setTransform(), and repeated draws
//   skip redundant state sets.
// - A group gets an offscreen layer only when it has to: a blend mode or blur, or opacity < 1 over more
//   than one draw. A group with a single draw passes its opacity straight to that draw. Layers are
//   full-size canvases pooled by nesting depth; each use clears and composites only the group's bounds.
// - Blur: the group is drawn at 1/1 to 1/16 size into a small CPU canvas, box-blurred three times in JS
//   (close to a Gaussian, in premultiplied alpha) and scaled back up.
// - Text: glyph by glyph at the positions text.ts computes from the font files, each glyph in the face that has it
//   (the text's face or its fallback, at the fallback's scale). A glyph whose file is not loaded is not painted.
//   A halo (an outline in round joins, under the fill) is stroked glyph by glyph first.
// - Images: the scene's images (images.ts) are acquired, decoded, before the backend is ready, so frame 0 never
//   waits on one, drawn by id with drawImage, and released on dispose (the last release frees the pixels).
// - Canvases: a canvas the engine reads back whole once is a CPU canvas (READ_BACK): the still's (`cpu: true`) and
//   its layers, the blur scratch and the pixel checks. The export's and the startup check's canvas, read every frame,
//   stays on the GPU like the preview's: drawing paths on the CPU doubled desktop exports.

import type { Clip, Group, Node, Paint, SceneImage, Text } from './drawlist';
import { face, faceRuns, glyphRun, measure } from './text';
import {
  cssFamily,
  fileLoaded,
  fileOf,
  filesFor,
  fontString,
  loadFaces,
  loadFiles,
  type FileKey,
  type Subset,
} from './fonts';

const BLEND = { normal: 'source-over', screen: 'screen', multiply: 'multiply', plus: 'lighter' } as const;

type Ctx = CanvasRenderingContext2D;

/**
 * Context settings for a canvas the engine reads back whole once (toBlob, getImageData): a CPU canvas, on every
 * browser. Safari can read a GPU canvas only when the machine gives it a GPU canvas at all: on GitHub's macOS runners
 * it stopped on 2026-12-16 (same image, same Safari 27.2), and every GPU canvas came back empty ("Canvas has no frame",
 * a null toBlob, getImageData's InvalidStateError) while CPU canvases drew and read back as before. The export stays on
 * the GPU canvas (a CPU one took mac Chrome's wireframe export from 11.5 to 29.5 s), so such a machine fails the
 * startup check and is told it cannot make videos; its still and its map work.
 */
export const READ_BACK: CanvasRenderingContext2DSettings = { willReadFrequently: true };

function makeCanvas(w: number, h: number, opts?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', opts);
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

/**
 * An SVG text baseline `y` in a group scaled by `scale`, moved to where Chrome lays it out: Blink places SVG
 * text in the scaled space (y × scale, the translation still to come) as a LayoutUnit, 1/64 px cut toward
 * zero. Measured in headless Chromium: with translate(0 -300.77) scale(.9644) a device baseline of 100.5112
 * draws as 100, 100.5116 as 101; a canvas rounds both up. The 1e-6 keeps a cut that lands on .5 from
 * slipping under it on the way back through the scale.
 */
export function svgBaseline(y: number, scale: number): number {
  return (Math.trunc(y * scale * 64) / 64 + 1e-6) / scale;
}

function roundRectInto(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  if (!(r > 0)) {
    ctx.rect(x, y, w, h);
    return;
  }
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Bounding box of an absolute M/L/C/Q/Z path: every number pair is a point or a control point. */
function parseBounds(d: string): [number, number, number, number] {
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

function boxRadii(sigma: number) {
  // Three boxes whose combined variance matches sigma (W. Jarosz / I. Kutskir).
  const wIdeal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map((i) => ((i < m ? wl : wu) - 1) / 2);
}

function boxH(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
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

function boxV(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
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
function gaussianBlurRGBA(data: Uint8ClampedArray, w: number, h: number, sigma: number) {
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

// ---------- checks, by pixels: what the startup check reports about this device's canvas ----------

const probe = (w: number, h: number) => makeCanvas(w, h, READ_BACK).ctx;
const alphaAt = (ctx: Ctx, x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];

function checkBlends() {
  const c = probe(3, 1);
  c.fillStyle = '#808080';
  c.fillRect(0, 0, 3, 1);
  (['screen', 'multiply', 'lighter'] as const).forEach((op, i) => {
    c.globalCompositeOperation = op;
    c.fillRect(i, 0, 1, 1);
  });
  const d = c.getImageData(0, 0, 3, 1).data;
  const near = (v: number, want: number) => Math.abs(v - want) <= 3;
  return near(d[0], 192) && near(d[4], 64) && near(d[8], 255);
}

function checkRoundClip() {
  const c = probe(40, 40);
  c.beginPath();
  roundRectInto(c, 0, 0, 40, 40, 16);
  c.clip();
  c.fillStyle = '#000';
  c.fillRect(0, 0, 40, 40);
  return alphaAt(c, 1, 1) < 20 && alphaAt(c, 20, 20) === 255 && alphaAt(c, 20, 0) > 200;
}

function checkColors() {
  const c = probe(2, 1);
  c.fillStyle = '#ff000080';
  c.fillRect(0, 0, 1, 1);
  c.fillStyle = 'rgba(255,0,0,0.5)';
  c.fillRect(1, 0, 1, 1);
  const d = c.getImageData(0, 0, 2, 1).data;
  return d[0] > 240 && Math.abs(d[3] - 128) <= 2 && d[4] > 240 && Math.abs(d[7] - 128) <= 2;
}

/**
 * A sample line per subset, in that subset's characters only (no spaces: a space is in the Latin file, which a
 * fallback face may not have loaded), so the browser can only measure it with the file being checked.
 */
const FONT_SAMPLE: Record<Subset, string> = {
  latin: 'Track 0123456789 km AVG',
  greek: 'ΠρωινότρέξιμοΘΕΣΣΑΛΟΝΙΚΗΆγιοςΔημήτριος',
  'latin-ext': 'ŁĄĘŚŹŻłąęśźżČŘŠŽčřšžŐőŰűŞşĞğ',
};

export type FaceCheck = { loaded: boolean; widthError: number };

/**
 * Per face file: did it load, and how far the browser's own width for a sample line is from ours, as a share of
 * the width. The layout never uses the browser's number; this only proves the metrics file describes the font
 * the browser paints with. Keyed by face id for a face's Latin file, `<id>|<subset>` for its other files.
 */
function checkFaceFiles(keys: FileKey[]) {
  const c = probe(1, 1);
  const out: Record<string, FaceCheck> = {};
  for (const key of keys) {
    const [id, subset] = key.split('|') as [string, Subset];
    const f = face(id);
    const sample = Array.from(FONT_SAMPLE[subset])
      .filter((ch) => f.advance.has(ch))
      .join('');
    if (!sample) continue;
    c.font = fontString(id, 100);
    const painted = c.measureText(sample).width;
    // What the browser paints with when a family is missing: a loaded face must not measure like it,
    // unless it measures exactly like our own numbers (a fallback as wide as the face is not a miss).
    c.font = fontString(id, 100).replace(cssFamily(id), '"endou-no-such-face"');
    const missing = c.measureText(sample).width;
    const ours = measure(f, sample, 100);
    const widthError = Math.abs(painted - ours) / ours;
    out[subset === 'latin' ? id : key] = {
      loaded:
        document.fonts.check(fontString(id, 100), sample) && (Math.abs(painted - missing) > 1 || widthError < 0.005),
      widthError: +widthError.toFixed(4),
    };
  }
  return out;
}

export type LineCheck = { face: string; text: string; runs: number; widthError: number };

/**
 * A line set in `id` as the layout measures it (each run in the face that paints it: text.ts `faceRuns`) against
 * the browser's widths of the same runs, each in its own face and size. Every file the line needs must be loaded.
 */
function checkLine(id: string, text: string): LineCheck {
  const c = probe(1, 1);
  const f = face(id);
  const runs = faceRuns(f, text);
  let painted = 0;
  for (const r of runs) {
    c.font = fontString(r.face, 100 * r.scale);
    painted += c.measureText(r.text).width;
  }
  const ours = measure(f, text, 100);
  return { face: id, text, runs: runs.length, widthError: +(Math.abs(painted - ours) / ours).toFixed(4) };
}

// ---------- the backend ----------

type Target = {
  canvas: HTMLCanvasElement;
  ctx: Ctx;
  w: number;
  h: number;
  depth: number;
  clip: number[];
  clipStack: number[];
  st: State;
};
type State = {
  m: number;
  alpha: number;
  op: string;
  fill: string | null;
  stroke: string | null;
  lw: number;
  cap: string;
  join: string;
  font: string;
};

export type BackendOptions = {
  width: number;
  height: number;
  /** Face ids the scene uses; their font files load before the backend is ready. */
  faces: string[];
  canvas?: HTMLCanvasElement;
  /** Draw the scene scaled, e.g. 0.5 for a 540×960 preview canvas. */
  resolution?: number;
  /** The scene's images (Scene.images): held from creation until dispose. */
  images?: Record<string, SceneImage>;
  /** Draw on CPU canvases (READ_BACK): for a frame read back whole once, the still. */
  cpu?: boolean;
};

export type Backend = Awaited<ReturnType<typeof createBackend>>;

export async function createBackend({
  width,
  height,
  faces: faceIds,
  canvas,
  resolution = 1,
  images: sceneImages = {},
  cpu = false,
}: BackendOptions) {
  await loadFaces(faceIds);

  const W = Math.round(width * resolution);
  const H = Math.round(height * resolution);
  const mainCanvas = canvas ?? document.createElement('canvas');
  mainCanvas.width = W;
  mainCanvas.height = H;
  // A still is read back whole once: a CPU canvas, and so are its layers, so compositing one never crosses between
  // CPU and GPU. The export and the preview draw on the GPU.
  const settings = cpu ? READ_BACK : undefined;
  const mainCtx = mainCanvas.getContext('2d', settings);
  if (!mainCtx) throw new Error('2D canvas unavailable');

  // Every image decoded before frame 0. If one fails, every acquire goes back before the error does.
  const held = Object.entries(sceneImages);
  const settled = await Promise.allSettled(held.map(([, img]) => img.acquire()));
  const images: Record<string, ImageBitmap> = {};
  const failed = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) {
    for (const [, img] of held) img.release();
    if (!canvas) mainCanvas.width = mainCanvas.height = 0;
    throw failed.reason;
  }
  held.forEach(([id], i) => (images[id] = (settled[i] as PromiseFulfilledResult<ImageBitmap>).value));

  const checks = {
    faces: checkFaceFiles(faceIds.map((id) => `${id}|latin` as FileKey)),
    blends: checkBlends(),
    roundClip: checkRoundClip(),
    colors: checkColors(),
  };

  // ----- matrix stack: 6 numbers per slot; ids let setTransform skip repeats -----
  const SLOTS = 256;
  const M = new Float64Array(SLOTS * 6);
  const MID = new Float64Array(SLOTS);
  let nextId = 1;

  function pushGroupMatrix(parent: number, g: Group) {
    const s = parent + 1;
    if (s >= SLOTS - 1) throw new Error('groups nested too deep');
    const po = parent * 6;
    const o = s * 6;
    const x = g.x || 0;
    const y = g.y || 0;
    const sc = g.scale ?? 1;
    const sy = sc * (g.scaleY ?? 1);
    const rot = g.rotate ? (g.rotate * Math.PI) / 180 : 0;
    if (!x && !y && sc === 1 && sy === 1 && !rot) {
      for (let i = 0; i < 6; i++) M[o + i] = M[po + i];
      MID[s] = MID[parent];
      return s;
    }
    let la = sc,
      lb = 0,
      lc = 0,
      ld = sy;
    if (rot) {
      const cs = Math.cos(rot);
      const sn = Math.sin(rot);
      la = sc * cs;
      lb = sc * sn;
      lc = -sy * sn;
      ld = sy * cs;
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

  const matScale = (s: number) => Math.sqrt(Math.abs(M[s * 6] * M[s * 6 + 3] - M[s * 6 + 1] * M[s * 6 + 2]));

  // ----- targets: a canvas plus the state we last set on it -----
  const freshState = (): State => ({
    m: NaN,
    alpha: NaN,
    op: '',
    fill: null,
    stroke: null,
    lw: NaN,
    cap: '',
    join: '',
    font: '',
  });
  function makeTarget(c: HTMLCanvasElement, ctx: Ctx, w: number, h: number, depth: number): Target {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return { canvas: c, ctx, w, h, depth, clip: [0, 0, w, h], clipStack: [], st: freshState() };
  }
  const invalidate = (t: Target) => {
    t.st = freshState();
  };

  function setM(t: Target, s: number) {
    if (t.st.m === MID[s]) return;
    const o = s * 6;
    t.ctx.setTransform(M[o], M[o + 1], M[o + 2], M[o + 3], M[o + 4], M[o + 5]);
    t.st.m = MID[s];
  }
  function setDevice(t: Target) {
    if (t.st.m === -1) return;
    t.ctx.setTransform(1, 0, 0, 1, 0, 0);
    t.st.m = -1;
  }
  function setAlpha(t: Target, a: number) {
    if (t.st.alpha !== a) {
      t.ctx.globalAlpha = a;
      t.st.alpha = a;
    }
  }
  function setOp(t: Target, op: GlobalCompositeOperation) {
    if (t.st.op !== op) {
      t.ctx.globalCompositeOperation = op;
      t.st.op = op;
    }
  }
  function paintOf(ctx: Ctx, p: Exclude<Paint, string>) {
    const g =
      'linear' in p
        ? ctx.createLinearGradient(p.linear[0], p.linear[1], p.linear[2], p.linear[3])
        : ctx.createRadialGradient(p.radial[0], p.radial[1], 0, p.radial[0], p.radial[1], p.radial[2]);
    for (const [offset, color] of p.stops) g.addColorStop(offset, color);
    return g;
  }
  function setFill(t: Target, p: Paint) {
    if (typeof p === 'string') {
      if (t.st.fill === p) return;
      t.ctx.fillStyle = p;
      t.st.fill = p;
    } else {
      t.ctx.fillStyle = paintOf(t.ctx, p);
      t.st.fill = null;
    }
  }
  function setStroke(t: Target, p: Paint, width: number, cap: CanvasLineCap, join: CanvasLineJoin) {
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
  // Path2D by d string, kept while used in the current or previous frame (static paths hit every frame).
  type PathEntry = { p: Path2D; b: [number, number, number, number] | null };
  let pathsNow = new Map<string, PathEntry>();
  let pathsPrev = new Map<string, PathEntry>();
  function pathEntry(d: string): PathEntry {
    let e = pathsNow.get(d);
    if (e) return e;
    e = pathsPrev.get(d) ?? { p: new Path2D(d), b: null };
    pathsNow.set(d, e);
    return e;
  }
  const pathBounds = (e: PathEntry, d: string) => e.b ?? (e.b = parseBounds(d));

  /** A text's glyphs with, per glyph, the font string to paint it with and its file (null: never painted). */
  type Run = ReturnType<typeof glyphRun> & { fonts: string[]; files: (FileKey | null)[] };
  const runs = new Map<string, Run>();
  const fontStrings = new Map<string, string>();
  const fontFor = (id: string, size: number) => {
    const fkey = `${id}\u0001${size}`;
    let font = fontStrings.get(fkey);
    if (!font) {
      font = fontString(id, size);
      fontStrings.set(fkey, font);
    }
    return font;
  };
  function runOf(n: Text): Run {
    const key = `${n.face}\u0001${n.size}\u0001${n.tracking ?? 0}\u0001${n.text}`;
    let run = runs.get(key);
    if (!run) {
      const g = glyphRun(face(n.face), n.text, n.size, n.tracking ?? 0);
      const fonts = g.faces.map((id, i) => (id ? fontFor(id, g.sizes[i]) : ''));
      const files = g.faces.map((id, i) => (id && g.glyphs[i] !== ' ' ? fileOf(face(id), g.glyphs[i]) : null));
      run = { ...g, fonts, files };
      if (runs.size > 4000) runs.clear();
      runs.set(key, run);
    }
    return run;
  }

  /** The files this list's texts paint with that are not loaded yet. */
  function missingFiles(nodes: Node[], out = new Set<FileKey>()): Set<FileKey> {
    for (const n of nodes) {
      if (n.type === 'group') missingFiles(n.children, out);
      else if (n.type === 'text') for (const k of filesFor(n.face, n.text)) if (!fileLoaded(k)) out.add(k);
    }
    return out;
  }
  const textLeft = (n: Text, run: Run) =>
    n.align === 'center' ? n.x - run.width / 2 : n.align === 'right' ? n.x - run.width : n.x;

  // ----- bounds, in the target's device pixels -----
  const boxPool: Float64Array[] = [];
  const box = (depth: number) => boxPool[depth] ?? (boxPool[depth] = new Float64Array(4));
  function boxReset(b: Float64Array) {
    b[0] = b[1] = Infinity;
    b[2] = b[3] = -Infinity;
  }
  function boxAddRect(b: Float64Array, s: number, x0: number, y0: number, x1: number, y1: number) {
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
  function boxIntersect(b: Float64Array, x0: number, y0: number, x1: number, y1: number) {
    if (x0 > b[0]) b[0] = x0;
    if (y0 > b[1]) b[1] = y0;
    if (x1 < b[2]) b[2] = x1;
    if (y1 < b[3]) b[3] = y1;
  }
  function clipBox(b: Float64Array, s: number, clip: Clip) {
    if ('rect' in clip) {
      const [x, y, w, h] = clip.rect;
      boxAddRect(b, s, x, y, x + w, y + h);
    } else {
      const pb = pathBounds(pathEntry(clip.d), clip.d);
      boxAddRect(b, s, pb[0], pb[1], pb[2], pb[3]);
    }
  }
  function addNodeBounds(b: Float64Array, n: Node, s: number, depth: number) {
    switch (n.type) {
      case 'rect':
      case 'image':
        boxAddRect(b, s, n.x, n.y, n.x + n.w, n.y + n.h);
        break;
      case 'path': {
        const pb = pathBounds(pathEntry(n.d), n.d);
        const pad = n.stroke ? (n.width ?? 1) * ((n.join ?? 'miter') === 'miter' ? 5 : 0.75) : 0;
        boxAddRect(b, s, pb[0] - pad, pb[1] - pad, pb[2] + pad, pb[3] + pad);
        break;
      }
      case 'text': {
        const run = runOf(n);
        const x0 = textLeft(n, run);
        const h = (n.halo?.width ?? 0) / 2;
        boxAddRect(
          b,
          s,
          x0 - 0.3 * n.size - h,
          n.y - 1.2 * n.size - h,
          x0 + run.width + 0.3 * n.size + h,
          n.y + 0.45 * n.size + h,
        );
        break;
      }
      case 'group': {
        if (!((n.opacity ?? 1) > 0) || n.scale === 0 || n.scaleY === 0 || !n.children?.length) break;
        const cs = pushGroupMatrix(s, n);
        const inner = box(depth + 1);
        boxReset(inner);
        for (const c of n.children) addNodeBounds(inner, c, cs, depth + 1);
        if (n.blur && n.blur > 0) {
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
  function regionFor(t: Target, kids: Node[], s: number, pad: number) {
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
  const layers: Target[] = [];
  function layerAt(depth: number) {
    let L = layers[depth];
    if (!L) {
      const c = makeCanvas(W, H, settings);
      L = layers[depth] = makeTarget(c.canvas, c.ctx, W, H, depth);
    }
    return L;
  }
  const scratches: Target[] = [];
  function scratchAt(depth: number, w: number, h: number) {
    let S = scratches[depth];
    if (!S || S.canvas.width < w || S.canvas.height < h) {
      const cw = Math.max(w, S?.canvas.width ?? 0, 64);
      const ch = Math.max(h, S?.canvas.height ?? 0, 64);
      if (S) {
        S.canvas.width = 0;
        S.canvas.height = 0;
      }
      const c = makeCanvas(cw, ch, READ_BACK);
      S = scratches[depth] = makeTarget(c.canvas, c.ctx, cw, ch, depth);
    }
    S.w = w;
    S.h = h;
    return S;
  }

  // ----- drawing -----
  /** Leaves one draw can cover, so a group's opacity can go straight onto it. Glyphs of a line don't overlap. */
  const singleDraw = (n: Node) =>
    n.type === 'path' ? !(n.fill && n.stroke) : n.type === 'text' ? !n.halo : n.type !== 'group';

  function drawText(t: Target, n: Text, s: number) {
    const run = runOf(n);
    const c = t.ctx;
    setFill(t, n.fill);
    const x0 = textLeft(n, run);
    const y = n.svg ? svgBaseline(n.y, M[s * 6 + 3]) : n.y;
    // A character no bundled face has, or whose file is not loaded, is never painted: the browser would draw
    // it in a system face. The halo goes under every glyph first.
    const passes = n.halo ? (['halo', 'fill'] as const) : (['fill'] as const);
    for (const pass of passes) {
      if (pass === 'halo') setStroke(t, n.halo!.paint, n.halo!.width, 'round', 'round');
      for (let i = 0; i < run.glyphs.length; i++) {
        const file = run.files[i];
        if (!file || !fileLoaded(file) || run.glyphs[i] === ' ') continue;
        const font = run.fonts[i];
        if (t.st.font !== font) {
          c.font = font;
          t.st.font = font;
        }
        if (pass === 'halo') c.strokeText(run.glyphs[i], x0 + run.xs[i], y);
        else c.fillText(run.glyphs[i], x0 + run.xs[i], y);
      }
    }
  }

  function drawLeaf(t: Target, n: Exclude<Node, Group>, s: number, alpha: number, op: GlobalCompositeOperation) {
    const c = t.ctx;
    setM(t, s);
    setAlpha(t, alpha);
    setOp(t, op);
    switch (n.type) {
      case 'rect':
        setFill(t, n.fill);
        if (n.r && n.r > 0) {
          c.beginPath();
          roundRectInto(c, n.x, n.y, n.w, n.h, n.r);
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
        drawText(t, n, s);
        break;
      case 'image': {
        const img = images[n.id];
        if (img) c.drawImage(img, n.x, n.y, n.w, n.h);
        break;
      }
    }
  }

  function drawList(t: Target, nodes: Node[], s: number, alpha: number) {
    for (const n of nodes) {
      if (n.type === 'group') drawGroup(t, n, s, alpha);
      else drawLeaf(t, n, s, alpha, 'source-over');
    }
  }

  function pushClip(t: Target, s: number, clip: Clip) {
    const c = t.ctx;
    c.save();
    setM(t, s);
    if ('rect' in clip) {
      const [x, y, w, h, r] = clip.rect;
      c.beginPath();
      roundRectInto(c, x, y, w, h, r || 0);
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
  function popClip(t: Target) {
    t.ctx.restore();
    invalidate(t);
    const k = t.clipStack;
    t.clip = [k[k.length - 4], k[k.length - 3], k[k.length - 2], k[k.length - 1]];
    k.length -= 4;
  }

  function layerComposite(t: Target, kids: Node[], s: number, alpha: number, op: GlobalCompositeOperation) {
    if (!regionFor(t, kids, s, 0)) return;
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
    L.ctx.clearRect(rx, ry, rw, rh);
    L.clip = [rx, ry, rx + rw, ry + rh];
    drawList(L, kids, s, 1);
    setDevice(t);
    setAlpha(t, alpha);
    setOp(t, op);
    t.ctx.drawImage(L.canvas, rx, ry, rw, rh, rx, ry, rw, rh);
  }

  function cpuBlur(t: Target, kids: Node[], s: number, alpha: number, op: GlobalCompositeOperation, sigma: number) {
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
    t.ctx.drawImage(S.canvas, 0, 0, sw, sh, x0, y0, sw * f, sh * f);
  }

  function drawGroup(t: Target, g: Group, parent: number, alpha: number) {
    const a = alpha * (g.opacity ?? 1);
    const kids = g.children;
    if (!(a > 0) || g.scale === 0 || g.scaleY === 0 || !kids?.length) return;
    const s = pushGroupMatrix(parent, g);
    const op = BLEND[g.blend ?? 'normal'] ?? 'source-over';
    const sigma = g.blur && g.blur > 0 ? (g.blur / 2) * matScale(s) : 0;
    const one = kids.length === 1 ? kids[0] : null;
    if (g.clip) pushClip(t, s, g.clip);
    if (sigma) {
      cpuBlur(t, kids, s, a, op, sigma);
    } else if (op === 'source-over') {
      const foldable = one && (one.type === 'group' ? (one.blend ?? 'normal') === 'normal' : singleDraw(one));
      if (a >= 1 || foldable) drawList(t, kids, s, a);
      else layerComposite(t, kids, s, a, op);
    } else if (one && one.type !== 'group' && singleDraw(one)) {
      drawLeaf(t, one, s, a, op);
    } else {
      layerComposite(t, kids, s, a, op);
    }
    if (g.clip) popClip(t);
  }

  // Root matrix: the scene is in `width` × `height` units.
  M[0] = resolution;
  M[1] = 0;
  M[2] = 0;
  M[3] = resolution;
  M[4] = 0;
  M[5] = 0;
  MID[0] = ++nextId;

  let readback: ReturnType<typeof makeCanvas> | null = null;
  let disposed = false;

  return {
    canvas: mainCanvas,
    checks,
    /**
     * Loads the font files these nodes' texts need and has not loaded yet (Greek, Latin Extended, fallback faces),
     * and adds their width checks to `checks.faces`. Null when there is nothing to load; else await it before
     * `draw`, or those glyphs are left out.
     */
    prepare(nodes: Node[]): Promise<void> | null {
      const missing = [...missingFiles(nodes)];
      if (!missing.length) return null;
      return loadFiles(missing).then(() => {
        Object.assign(checks.faces, checkFaceFiles(missing));
      });
    },
    /** Width checks of whole lines, fallback runs included (`checkLine`); their files must be loaded. */
    checkLines: (lines: { face: string; text: string }[]) => lines.map((l) => checkLine(l.face, l.text)),
    draw(nodes: Node[]) {
      const t = main;
      setDevice(t);
      setAlpha(t, 1);
      setOp(t, 'source-over');
      t.ctx.clearRect(0, 0, W, H);
      t.clip = [0, 0, W, H];
      drawList(t, nodes, 0, 1);
      const old = pathsPrev;
      pathsPrev = pathsNow;
      pathsNow = old;
      pathsNow.clear();
    },
    readPixels(): Uint8ClampedArray {
      // Read through a CPU copy: getImageData on the drawing canvas itself can make Chrome drop it to
      // software rendering after a couple of reads.
      if (!readback) readback = makeCanvas(W, H, READ_BACK);
      const c = readback.ctx;
      c.globalCompositeOperation = 'copy';
      c.drawImage(mainCanvas, 0, 0);
      return c.getImageData(0, 0, W, H).data;
    },
    /** How many full-size canvases the backend holds beside the main one (for memory reports). */
    layers: () => layers.filter(Boolean).length,
    /** The decoded images it holds: how many, and their bytes (for memory reports). */
    images: () => ({
      count: held.length,
      bytes: Object.values(images).reduce((a, b) => a + b.width * b.height * 4, 0),
    }),
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [, img] of held) img.release();
      for (const id of Object.keys(images)) delete images[id];
      for (const L of [...layers, ...scratches]) {
        if (L) {
          L.canvas.width = 0;
          L.canvas.height = 0;
        }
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
      pathsNow.clear();
      pathsPrev.clear();
      runs.clear();
      blurA = new Float32Array(0);
      blurB = new Float32Array(0);
    },
  };
}
