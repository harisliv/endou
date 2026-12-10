// Bundled font files, loaded into the page under private family names so no installed or
// Google-served font of the same name can stand in for them. Fonts ship with the app; nothing is
// fetched from a font service at runtime (plan §1).

import { face } from './text';

// One URL per bundled file. `new URL(…, import.meta.url)` is how the bundler finds and ships them.
const FILES: Record<string, string> = {
  'space-grotesk-400': new URL('../fonts/space-grotesk-latin-400.woff2', import.meta.url).href,
  'space-grotesk-500': new URL('../fonts/space-grotesk-latin-500.woff2', import.meta.url).href,
  'space-grotesk-600': new URL('../fonts/space-grotesk-latin-600.woff2', import.meta.url).href,
  'space-grotesk-700': new URL('../fonts/space-grotesk-latin-700.woff2', import.meta.url).href,
};

/** The CSS family a face is registered under, quoted for a canvas font string. */
export const cssFamily = (id: string) => `"endou-${id}"`;

const loading = new Map<string, Promise<void>>();

function loadFace(id: string): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    p = (async () => {
      const url = FILES[id];
      if (!url) throw new Error(`No font file for face "${id}"`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Font ${id}: HTTP ${res.status}`);
      const f = face(id);
      const ff = new FontFace(`endou-${id}`, await res.arrayBuffer(), { weight: String(f.weight), style: 'normal' });
      await ff.load();
      document.fonts.add(ff);
      await document.fonts.load(`${f.weight} 40px ${cssFamily(id)}`);
    })();
    p.catch(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

/** Resolves once every face can paint. */
export const loadFaces = (ids: string[]) => Promise.all(ids.map(loadFace)).then(() => undefined);
