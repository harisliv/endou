// Every bundled face, once: it has a file, its metrics load, and they cover what stories print.
// The browser side (does the painted width match ours) is the backend's `checks.faces`, which the bench's
// startup check and the directions harness report.

import { describe, expect, test } from 'vite-plus/test';
import readme from '../fonts/README.md?raw';
import { FACE_FAMILY, FACE_FILES, FACE_IDS } from '../src/fontFiles';
import { face, loadMetrics, measure } from '../src/text';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Punctuation the stories and the layout itself use (the ellipsis is what fitLine cuts with). */
const PUNCTUATION = ` .,:;!?'"-–—/()&%+·•×°…’‘“”#@*`;

describe('bundled fonts', () => {
  test('a face is not usable until its metrics are loaded', () => {
    expect(() => face('anton-400')).toThrow(/not loaded/);
    expect(() => face('comic-sans-400')).toThrow(/No bundled font face/);
  });

  test('every family is listed with its licence in fonts/README.md', () => {
    for (const family of new Set(Object.values(FACE_FAMILY))) expect(readme).toContain(`(\`${family}\`)`);
  });

  test.each(FACE_IDS)('%s has metrics for letters, digits and punctuation', async (id) => {
    await loadMetrics([id]);
    const f = face(id);
    // The id, the file it loads and the file its metrics were read from agree.
    const file = id.replace(/-(\d+(-italic)?)$/, '-latin-$1') + '.woff2';
    expect(f.file).toBe(file);
    expect(FACE_FILES[id].endsWith(`/${file}`)).toBe(true);
    const missing = Array.from(ALPHABET + PUNCTUATION).filter((c) => !f.advance.has(c));
    expect(missing).toEqual([]);
    for (const c of ALPHABET) expect(f.advance.get(c)).toBeGreaterThan(0);
    expect(f.ascent).toBeGreaterThan(0.5);
    expect(f.descent).toBeGreaterThan(0);
    expect(f.capHeight).toBeGreaterThan(0.3);
    expect(f.style).toBe(id.endsWith('-italic') ? 'italic' : 'normal');
    expect(f.weight).toBe(Number(/-(\d+)(-italic)?$/.exec(id)![1]));
    expect(measure(f, 'Track 0123456789 km AVG', 100)).toBeGreaterThan(500);
  });
});
