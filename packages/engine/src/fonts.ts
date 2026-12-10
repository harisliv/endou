// Bundled font files, loaded into the page under private family names so no installed or
// Google-served font of the same name can stand in for them. Fonts ship with the app; nothing is
// fetched from a font service at runtime (plan §1). Only the faces a scene lists load, each once.
//
// The faces, their files and their metrics are listed in fontFiles.ts, which scripts/font-metrics.mjs
// writes from the files in fonts/ (see fonts/README.md for the families and their licences).

import { FACE_FILES } from './fontFiles';
import { face, loadMetrics } from './text';

export { loadMetrics };

/** The CSS family a face is registered under, quoted for a canvas font string. */
export const cssFamily = (id: string) => `"endou-${id}"`;

/** The canvas font string for a face at a size in px. */
export function fontString(id: string, size: number): string {
  const f = face(id);
  return `${f.style === 'italic' ? 'italic ' : ''}${f.weight} ${size}px ${cssFamily(id)}`;
}

const loading = new Map<string, Promise<void>>();

function loadFace(id: string): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      const url = FACE_FILES[id];
      if (!url) throw new Error(`No font file for face "${id}"`);
      const [res] = await Promise.all([fetch(url), loadMetrics([id])]);
      if (!res.ok) throw new Error(`Font ${id}: HTTP ${res.status}`);
      const f = face(id);
      const ff = new FontFace(`endou-${id}`, await res.arrayBuffer(), { weight: String(f.weight), style: f.style });
      await ff.load();
      document.fonts.add(ff);
      await document.fonts.load(fontString(id, 40));
    })();
    p.catch(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

/** Resolves once every face can paint and lay out (its file and its metrics are loaded). */
export const loadFaces = (ids: readonly string[]) => Promise.all(ids.map(loadFace)).then(() => undefined);
