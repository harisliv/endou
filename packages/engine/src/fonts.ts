// Bundled font files, loaded into the page under private family names so no installed or
// Google-served font of the same name can stand in for them. Fonts ship with the app; nothing is
// fetched from a font service at runtime (plan §1). Only the faces a scene lists load, each once.
//
// The faces, their files and their metrics are listed in fontFiles.ts, which scripts/font-metrics.mjs
// writes from the files in fonts/ (see fonts/README.md for the families and their licences).
//
// A face is one family name with a file per subset (Latin, Latin Extended, Greek), each registered with its
// subset's unicode range. A face's Latin file loads with the face; every other file, the fallback faces'
// included (fallbacks.ts), loads only once a text on screen needs it: `filesFor()` says which, `loadFiles()`
// loads them, and the backends call both before they draw (canvas2d.ts `prepare`).

import { FACE_FILES, SUBSET_RANGES, type FaceFile } from './fontFiles';
import { face, glyphFace, loadMetrics, type Face } from './text';

export { loadMetrics };

export type Subset = FaceFile['subset'];

/** The CSS family a face is registered under, quoted for a canvas font string. */
export const cssFamily = (id: string) => `"endou-${id}"`;

/**
 * CSS for app UI that shows a face in HTML (the theme gallery's cards): its registered family, weight and style.
 * Load the face first (`loadFaces`); nothing is synthesized, so the card shows the face the story paints with.
 */
export function faceCss(id: string) {
  const m = /-(\d{3})(-italic)?$/.exec(id);
  return {
    fontFamily: `${cssFamily(id)}, sans-serif`,
    fontWeight: m ? Number(m[1]) : 400,
    fontStyle: m?.[2] ? ('italic' as const) : ('normal' as const),
    fontSynthesis: 'none',
  };
}

/** The canvas font string for a face at a size in px. */
export function fontString(id: string, size: number): string {
  const f = face(id);
  return `${f.style === 'italic' ? 'italic ' : ''}${f.weight} ${size}px ${cssFamily(id)}`;
}

const RANGES = (Object.entries(SUBSET_RANGES) as [Subset, string][]).map(
  ([subset, range]) =>
    [
      subset,
      range.split(',').map((part) => {
        const [a, b] = part.replace('U+', '').split('-');
        return [parseInt(a, 16), parseInt(b ?? a, 16)] as const;
      }),
    ] as const,
);

/** The subset whose file holds a character, Latin first (the ranges share a few combining marks). */
export function subsetOf(c: string): Subset | null {
  const cp = c.codePointAt(0)!;
  for (const [subset, ranges] of RANGES) if (ranges.some(([a, b]) => cp >= a && cp <= b)) return subset;
  return null;
}

/** A face's file for one subset, as `filesFor` names it. */
export type FileKey = `${string}|${Subset}`;
const fileKey = (id: string, subset: Subset): FileKey => `${id}|${subset}`;

const fileLoads = new Map<FileKey, Promise<void>>();
const loadedFiles = new Set<FileKey>();

/** Whether a face's file for a subset is registered and ready to paint with. */
export const fileLoaded = (key: FileKey) => loadedFiles.has(key);

/** The file that paints `c` when `f` paints it (the face's file for the character's subset). */
export function fileOf(f: Face, c: string): FileKey | null {
  const subset = subsetOf(c);
  return subset ? fileKey(f.id, subset) : null;
}

const needs = new Map<string, FileKey[]>();

/** Every file a text in face `id` paints with, fallbacks included; not the spaces, which are never painted. */
export function filesFor(id: string, text: string): FileKey[] {
  const cacheKey = `${id}\u0001${text}`;
  let out = needs.get(cacheKey);
  if (!out) {
    const f = face(id);
    const set = new Set<FileKey>();
    for (const c of text) {
      if (c === ' ') continue;
      const g = glyphFace(f, c);
      const key = g && fileOf(g.face, c);
      if (key) set.add(key);
    }
    out = [...set];
    if (needs.size > 4000) needs.clear();
    needs.set(cacheKey, out);
  }
  return out;
}

async function fetchFile(id: string, url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font ${id}: HTTP ${res.status}`);
  return res.arrayBuffer();
}

/**
 * Loads and registers one face's file for one subset. Every file a frame paints with is loaded before the frame
 * is drawn: a canvas never waits for a font, so one still loading would paint in a system face.
 */
function loadFile(key: FileKey): Promise<void> {
  let p = fileLoads.get(key);
  if (!p) {
    const [id, subset] = key.split('|') as [string, Subset];
    p = (async () => {
      const file = FACE_FILES[id]?.find((x) => x.subset === subset);
      if (!file) throw new Error(`No ${subset} font file for face "${id}"`);
      const [buffer] = await Promise.all([fetchFile(id, file.url), loadMetrics([id])]);
      const f = face(id);
      const ff = new FontFace(`endou-${id}`, buffer, {
        weight: String(f.weight),
        style: f.style,
        unicodeRange: SUBSET_RANGES[subset],
      });
      await ff.load();
      document.fonts.add(ff);
      loadedFiles.add(key);
    })();
    p.catch(() => fileLoads.delete(key));
    fileLoads.set(key, p);
  }
  return p;
}

/** Loads these files (from `filesFor`); resolves once each can paint. */
export const loadFiles = (keys: readonly FileKey[]) => Promise.all(keys.map(loadFile)).then(() => undefined);

const faceLoads = new Map<string, Promise<void>>();

/** One face: its metrics (and its fallbacks'), and its Latin file. */
function loadFace(id: string): Promise<void> {
  let p = faceLoads.get(id);
  if (!p) {
    p = (async () => {
      if (!FACE_FILES[id]?.length) throw new Error(`No font file for face "${id}"`);
      await loadMetrics([id]);
      await loadFile(fileKey(id, 'latin'));
      await document.fonts.load(fontString(id, 40));
    })();
    p.catch(() => faceLoads.delete(id));
    faceLoads.set(id, p);
  }
  return p;
}

/**
 * Resolves once every face can lay out and paint Latin (its metrics and its Latin file are loaded). Greek, Latin
 * Extended and the fallback faces load when a text needs them (`filesFor`, `loadFiles`).
 */
export const loadFaces = (ids: readonly string[]) => Promise.all(ids.map(loadFace)).then(() => undefined);
