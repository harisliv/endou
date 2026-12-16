// Text layout from font metrics: fixed boxes, no flexbox, no browser measuring.
//
// Widths come from fonts/metrics/<family>.json (advance widths and kerning read out of the font files by
// scripts/font-metrics.mjs), so the layout is the same in every browser and in Node. Rules (plan §1):
// - every text has a box with a fixed position and width; it never pushes anything else around;
// - text that doesn't fit shrinks in steps down to the box's minimum size, then ends in an ellipsis;
// - a line can mix runs of different faces and sizes and is still one box;
// - a stack is a list of fixed-height rows; a row that would fall outside is left out;
// - a character a face doesn't have is painted by the face's bundled fallback (fallbacks.ts: Greek in a Latin-only
//   theme face, Orbitron's middle dot), scaled to the face's cap height, so a line runs in more than one face and
//   is measured run by run, each with its own advances and kerning; it is still one text in one box;
// - characters no bundled face has (emoji, Cyrillic) are dropped before layout, so nothing paints in a system font.
//
// Metrics load per family, on demand: `await loadMetrics(ids)` (fonts.ts) before laying out a scene, which also
// loads the metrics of the faces' fallbacks; from then on everything here is synchronous.

import type { Paint, Text } from './drawlist';
import { fallbackOf } from './fallbacks';
import { FACE_FAMILY, FAMILY_METRICS, FACE_IDS } from './fontFiles';

export type Face = {
  id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  /** The face's font files, one per subset (Latin, then Greek when the family has it). */
  files: string[];
  /** Per em. */
  ascent: number;
  descent: number;
  lineGap: number;
  capHeight: number;
  /** Advance per character, per em. */
  advance: Map<string, number>;
  /** Kerning per pair of characters, per em. */
  kern: Map<string, number>;
  /** The face that paints what this one lacks (fallbacks.ts), or null. */
  fallback: string | null;
};

type RawFace = {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  files: string[];
  unitsPerEm: number;
  ascent: number;
  descent: number;
  lineGap: number;
  capHeight: number;
  chars: string;
  advances: number[];
  kern: Record<string, number>;
};

const FACES = new Map<string, Face>();

function addFace(id: string, raw: RawFace) {
  const u = raw.unitsPerEm;
  const advance = new Map<string, number>();
  Array.from(raw.chars).forEach((c, i) => advance.set(c, raw.advances[i] / u));
  const kern = new Map<string, number>();
  for (const [pair, v] of Object.entries(raw.kern)) kern.set(pair, v / u);
  FACES.set(id, {
    id,
    family: raw.family,
    weight: raw.weight,
    style: raw.style,
    files: raw.files,
    ascent: raw.ascent / u,
    descent: raw.descent / u,
    lineGap: raw.lineGap / u,
    capHeight: raw.capHeight / u,
    advance,
    kern,
    fallback: fallbackOf(id),
  });
}

const families = new Map<string, Promise<void>>();

/** A face and the faces it falls back on, in order. */
function chainIds(id: string): string[] {
  const out: string[] = [];
  for (let at: string | null = id; at && !out.includes(at); at = fallbackOf(at)) out.push(at);
  return out;
}

/**
 * Loads the metrics of these faces' families, and of their fallbacks (each file once). Works in a browser and
 * in Node.
 */
export function loadMetrics(ids: readonly string[]): Promise<void> {
  const wanted = new Set<string>();
  for (const id of ids) {
    for (const at of chainIds(id)) {
      const family = FACE_FAMILY[at];
      if (!family)
        throw new Error(at === id ? `No bundled font face "${id}"` : `${id}: its fallback ${at} is not bundled`);
      wanted.add(family);
    }
  }
  return Promise.all(
    [...wanted].map((family) => {
      let p = families.get(family);
      if (!p) {
        p = FAMILY_METRICS[family]().then((m) => {
          for (const [id, raw] of Object.entries(m.default as Record<string, RawFace>)) addFace(id, raw);
        });
        p.catch(() => families.delete(family));
        families.set(family, p);
      }
      return p;
    }),
  ).then(() => undefined);
}

export function face(id: string): Face {
  const f = FACES.get(id);
  if (f) return f;
  if (FACE_FAMILY[id])
    throw new Error(
      `Font face "${id}" is bundled but its metrics are not loaded: await loadMetrics([...]) with it first`,
    );
  throw new Error(`No bundled font face "${id}"`);
}

/** Every bundled face, loaded or not. */
export const faceIds = (): readonly string[] => FACE_IDS;

/** The share of a box kept free, to absorb small differences in how browsers paint glyphs. */
export const BOX_MARGIN = 0.03;
/** Text shrinks by this much per step when it doesn't fit. */
const SHRINK_STEP = 0.04;
const ELLIPSIS = '…';

/** A fallback is scaled so its capitals stand as tall as the face's own, within these bounds. */
const FALLBACK_SCALE: [min: number, max: number] = [0.75, 1.4];

/** The faces that paint for `f`: itself, then its fallbacks (fallbacks.ts), with each one's scale against `f`. */
const chains = new Map<string, { face: Face; scale: number }[]>();
function chainOf(f: Face): { face: Face; scale: number }[] {
  let c = chains.get(f.id);
  if (!c) {
    c = chainIds(f.id).map((id, i) => {
      const g = i ? face(id) : f;
      const scale = i
        ? Math.round(Math.min(FALLBACK_SCALE[1], Math.max(FALLBACK_SCALE[0], f.capHeight / g.capHeight)) * 1000) / 1000
        : 1;
      return { face: g, scale };
    });
    chains.set(f.id, c);
  }
  return c;
}

/**
 * The face that paints `c` in text set in `f`, and its size as a share of the text's: `f` itself when it has the
 * character, else the first fallback that does; null when no bundled face has it (it is dropped).
 */
export function glyphFace(f: Face, c: string): { face: Face; scale: number } | null {
  const chain = chainOf(f);
  if (f.advance.has(c)) return chain[0];
  for (let i = 1; i < chain.length; i++) if (chain[i].face.advance.has(c)) return chain[i];
  return null;
}

/** The text without the characters no face in `f`'s chain can draw (emoji, other scripts), spaces tidied. */
export function clean(f: Face, text: string): string {
  let out = '';
  for (const c of text) if (glyphFace(f, c)) out += c;
  return out === text ? text : out.replace(/ {2,}/g, ' ').trim();
}

/**
 * Width in px. `tracking` (em) is added after every glyph, the last one too, like CSS letter-spacing. Glyphs a
 * fallback paints take its advances at its scale; kerning applies between glyphs of the same face only.
 */
export function measure(f: Face, text: string, size: number, tracking = 0): number {
  let w = 0;
  let prev = '';
  let prevFace: Face | null = null;
  let n = 0;
  for (const c of text) {
    n++;
    if (f.advance.has(c)) {
      w += f.advance.get(c)!;
      if (prevFace === f) w += f.kern.get(prev + c) ?? 0;
      prevFace = f;
    } else {
      const g = glyphFace(f, c);
      if (g) {
        w += g.face.advance.get(c)! * g.scale;
        if (prevFace === g.face) w += (g.face.kern.get(prev + c) ?? 0) * g.scale;
      }
      prevFace = g?.face ?? null;
    }
    prev = c;
  }
  return (w + n * tracking) * size;
}

/**
 * Where each glyph starts, from the line's left edge, which face paints it at what size (null and 0 for one no
 * face has), whether some face has it, and the line's width.
 */
export function glyphRun(
  f: Face,
  text: string,
  size: number,
  tracking = 0,
): {
  glyphs: string[];
  xs: Float64Array;
  known: boolean[];
  faces: (string | null)[];
  sizes: Float64Array;
  width: number;
} {
  const glyphs = Array.from(text);
  const xs = new Float64Array(glyphs.length);
  const sizes = new Float64Array(glyphs.length);
  const faces: (string | null)[] = [];
  let x = 0;
  let prevFace: Face | null = null;
  for (let i = 0; i < glyphs.length; i++) {
    const c = glyphs[i];
    const g = glyphFace(f, c);
    if (g && prevFace === g.face) x += (g.face.kern.get(glyphs[i - 1] + c) ?? 0) * g.scale;
    xs[i] = x * size;
    sizes[i] = g ? size * g.scale : 0;
    faces.push(g?.face.id ?? null);
    x += (g ? g.face.advance.get(c)! * g.scale : 0) + tracking;
    prevFace = g?.face ?? null;
  }
  return { glyphs, xs, known: faces.map((id) => id !== null), faces, sizes, width: x * size };
}

/**
 * The line cut into runs by the face that paints them: what the backend paints with each face, and what the
 * width checks measure each run against.
 */
export function faceRuns(f: Face, text: string): { face: string; scale: number; text: string }[] {
  const runs: { face: string; scale: number; text: string }[] = [];
  for (const c of text) {
    const g = glyphFace(f, c);
    if (!g) continue;
    const last = runs.at(-1);
    if (last && last.face === g.face.id) last.text += c;
    else runs.push({ face: g.face.id, scale: g.scale, text: c });
  }
  return runs;
}

/**
 * From the top of a line box to its baseline, the way CSS places it: the font's ascent plus half of
 * what the line height adds to (or takes from) the font's own height. No line height means the font's own.
 */
export function baseline(f: Face, size: number, lineHeight?: number): number {
  const content = (f.ascent + f.descent) * size;
  const line = lineHeight ?? content + f.lineGap * size;
  return (line - content) / 2 + f.ascent * size;
}

/** The height of a line box with no line height set. */
export const lineBox = (f: Face, size: number) => (f.ascent + f.descent + f.lineGap) * size;

export type Fitted = { text: string; size: number; width: number };

/**
 * One line in a box `width` wide: the text as it is when it fits; else smaller, step by step, down to
 * `minSize`; else cut at the end with an ellipsis. Never wider than the box less its margin.
 */
export function fitLine(
  f: Face,
  text: string,
  size: number,
  width: number,
  { minSize = size * 0.6, tracking = 0 }: { minSize?: number; tracking?: number } = {},
): Fitted {
  const room = width * (1 - BOX_MARGIN);
  const t = clean(f, text);
  let s = size;
  let w = measure(f, t, s, tracking);
  while (w > room && s > minSize) {
    s = Math.max(minSize, s * (1 - SHRINK_STEP));
    w = measure(f, t, s, tracking);
  }
  if (w <= room) return { text: t, size: s, width: w };
  const glyphs = Array.from(t);
  while (glyphs.length) {
    glyphs.pop();
    const cut = glyphs.join('').trimEnd() + ELLIPSIS;
    w = measure(f, cut, s, tracking);
    if (w <= room) return { text: cut, size: s, width: w };
  }
  return { text: '', size: s, width: 0 };
}

export type FittedBlock = { lines: Fitted[]; size: number };

/** Words broken greedily into lines no wider than `room`; null when a single word is wider. */
function wrap(f: Face, words: string[], size: number, room: number, tracking: number): string[] | null {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(f, next, size, tracking) <= room) line = next;
    else {
      if (!line || measure(f, word, size, tracking) > room) return null;
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Text in a fixed box: `width` wide, at most `maxLines` lines (two at most, for titles), each line
 * `leading` × its size apart, all inside `height` when it is given. At each size from `size` down to
 * `minSize` in steps: one line when it fits, else broken at spaces into as few lines as fit. At `minSize`
 * the last line that fits ends in an ellipsis. Every line has the same size; none is wider than the box
 * less its margin, and the block never grows past `height`.
 */
export function fitBlock(
  f: Face,
  text: string,
  size: number,
  width: number,
  {
    minSize = size * 0.6,
    tracking = 0,
    maxLines = 2,
    leading = 1.2,
    height = Infinity,
  }: { minSize?: number; tracking?: number; maxLines?: 1 | 2; leading?: number; height?: number } = {},
): FittedBlock {
  const room = width * (1 - BOX_MARGIN);
  const t = clean(f, text);
  const words = t.split(' ').filter(Boolean);
  const linesAt = (s: number) => Math.max(1, Math.min(maxLines, Math.floor((height + 0.001) / (s * leading))));
  const fitted = (lines: string[], s: number): FittedBlock => ({
    size: s,
    lines: lines.map((l) => ({ text: l, size: s, width: measure(f, l, s, tracking) })),
  });
  let s = size;
  for (;;) {
    if (measure(f, t, s, tracking) <= room) return fitted([t], s);
    const lines = linesAt(s) > 1 ? wrap(f, words, s, room, tracking) : null;
    if (lines && lines.length <= linesAt(s)) return fitted(lines, s);
    if (s <= minSize) break;
    s = Math.max(minSize, s * (1 - SHRINK_STEP));
  }
  // Still too long at the smallest size: fill the lines there, and cut the last one with an ellipsis.
  const n = linesAt(s);
  const out: string[] = [];
  let rest = words;
  while (out.length < n - 1 && rest.length) {
    let k = 0;
    let line = '';
    while (k < rest.length && measure(f, line ? `${line} ${rest[k]}` : rest[k], s, tracking) <= room) {
      line = line ? `${line} ${rest[k]}` : rest[k];
      k++;
    }
    if (!k) break;
    out.push(line);
    rest = rest.slice(k);
  }
  const last = fitLine(f, rest.join(' '), s, width, { minSize: s, tracking });
  return { size: s, lines: [...out.map((l) => ({ text: l, size: s, width: measure(f, l, s, tracking) })), last] };
}

export type Run = { text: string; face: string; size: number; fill: Paint; tracking?: number; gap?: number };

/**
 * A line of runs sharing one baseline in a box from `left` to `right`: "42.20" large, "km" small.
 * `gap` is the space before a run. A line that is too wide shrinks as a whole, then its last run is cut.
 */
export function lineOfRuns(
  runs: Run[],
  {
    left,
    right,
    y,
    align = 'left',
    minScale = 0.6,
  }: { left: number; right: number; y: number; align?: 'left' | 'right' | 'center'; minScale?: number },
): { nodes: Text[]; width: number; left: number } {
  const room = (right - left) * (1 - BOX_MARGIN);
  const texts = runs.map((r) => clean(face(r.face), r.text));
  const total = (scale: number) =>
    runs.reduce(
      (w, r, i) => w + (i ? (r.gap ?? 0) * scale : 0) + measure(face(r.face), texts[i], r.size * scale, r.tracking),
      0,
    );
  let scale = 1;
  let width = total(scale);
  while (width > room && scale > minScale) {
    scale = Math.max(minScale, scale * (1 - SHRINK_STEP));
    width = total(scale);
  }
  if (width > room && runs.length) {
    const last = runs.length - 1;
    const others = width - measure(face(runs[last].face), texts[last], runs[last].size * scale, runs[last].tracking);
    texts[last] = fitLine(
      face(runs[last].face),
      texts[last],
      runs[last].size * scale,
      (room - others) / (1 - BOX_MARGIN),
      {
        minSize: runs[last].size * scale,
        tracking: runs[last].tracking,
      },
    ).text;
    width = total(scale);
  }
  let x = align === 'right' ? right - width : align === 'center' ? (left + right - width) / 2 : left;
  const start = x;
  const nodes: Text[] = [];
  runs.forEach((r, i) => {
    if (i) x += (r.gap ?? 0) * scale;
    const size = r.size * scale;
    if (texts[i])
      nodes.push({
        type: 'text',
        text: texts[i],
        x,
        y,
        size,
        face: r.face,
        fill: r.fill,
        tracking: r.tracking,
        box: [left, right],
      });
    x += measure(face(r.face), texts[i], size, r.tracking);
  });
  return { nodes, width, left: start };
}

/** One fitted line as a text node, aligned inside its box. */
export function textBox(
  text: string,
  o: {
    face: string;
    size: number;
    fill: Paint;
    left: number;
    right: number;
    y: number;
    align?: 'left' | 'right' | 'center';
    tracking?: number;
    minSize?: number;
  },
): Text & { width: number } {
  const fit = fitLine(face(o.face), text, o.size, o.right - o.left, { tracking: o.tracking, minSize: o.minSize });
  const x =
    o.align === 'right' ? o.right - fit.width : o.align === 'center' ? (o.left + o.right - fit.width) / 2 : o.left;
  return {
    type: 'text',
    text: fit.text,
    x,
    y: o.y,
    size: fit.size,
    face: o.face,
    fill: o.fill,
    tracking: o.tracking,
    box: [o.left, o.right],
    width: fit.width,
  };
}

/** Tops of `count` rows of `rowHeight` with `gap` between them, from `top`; rows past `bottom` are left out. */
export function stack(top: number, bottom: number, rowHeight: number, gap: number, count: number): number[] {
  const ys: number[] = [];
  for (let i = 0; i < count; i++) {
    const y = top + i * (rowHeight + gap);
    if (y + rowHeight > bottom + 0.001) break;
    ys.push(y);
  }
  return ys;
}

/** Left and right edge of a text node as the metrics lay it out. */
export function textExtent(n: Text): [number, number] {
  const w = measure(face(n.face), n.text, n.size, n.tracking);
  const x0 = n.align === 'center' ? n.x - w / 2 : n.align === 'right' ? n.x - w : n.x;
  return [x0, x0 + w];
}
