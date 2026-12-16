// Every bundled face, once: it has its files, its metrics load, and they cover what stories print. Every theme
// finds its faces. The browser side (does the painted width match ours) is the backend's `checks.faces`, which
// the bench's startup check and the directions harness report.

import { describe, expect, test } from 'vite-plus/test';
import { BODY_FONTS, FONTS, THEMES } from '@endou/core/story/themes';
import readme from '../fonts/README.md?raw';
import { FACE_FAMILY, FACE_FILES, FACE_IDS } from '../src/fontFiles';
import { familySlug, kitFaces, storyKit } from '../src/shell/kit';
import { clean, face, loadMetrics, measure } from '../src/text';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** Punctuation the stories and the layout itself use (the ellipsis is what fitLine cuts with). */
const PUNCTUATION = ` .,:;!?'"-–—/()&%+·•×°…’‘“”#@*`;
/** Families with a Greek subset on Google Fonts; the rest drop Greek before layout. */
const GREEK = new Set(['inter', 'jetbrains-mono', 'press-start-2p', 'syne']);
/**
 * Characters a family really lacks. Layout drops them (a browser would paint them in a fallback face), so a
 * story never prints them in that family: Orbitron has no middle dot, so captions join with the body face.
 */
const GAPS: Record<string, string> = { orbitron: '·' };

describe('bundled fonts', () => {
  test('a face is not usable until its metrics are loaded', () => {
    expect(() => face('anton-400')).toThrow(/not loaded/);
    expect(() => face('comic-sans-400')).toThrow(/No bundled font face/);
  });

  test('every family is listed with its licence in fonts/README.md', () => {
    for (const family of new Set(Object.values(FACE_FAMILY))) expect(readme).toContain(`(\`${family}\`)`);
  });

  test('every theme family is bundled at every weight a theme asks for', () => {
    for (const f of Object.values(FONTS))
      for (const w of [f.heavy, f.bold, f.medium]) expect(FACE_FILES[`${familySlug(f.family)}-${w}`]).toBeTruthy();
    for (const f of Object.values(BODY_FONTS))
      for (const w of [f.regular, f.strong]) expect(FACE_FILES[`${familySlug(f.family)}-${w}`]).toBeTruthy();
  });

  test('every theme resolves its display and body faces', async () => {
    for (const t of Object.values(THEMES).flat()) {
      const kit = storyKit({ theme: t });
      const faces = kitFaces(t);
      for (const id of [kit.display('heavy'), kit.display('bold'), kit.display('medium'), kit.body('regular')])
        expect(faces).toContain(id);
      expect(faces).toContain(kit.body('strong'));
    }
  });

  test.each(FACE_IDS)('%s has metrics for letters, digits and punctuation', async (id) => {
    await loadMetrics([id]);
    const f = face(id);
    // The id, the files it loads and the files its metrics were read from agree, Latin first.
    const slug = FACE_FAMILY[id];
    const subsets = GREEK.has(slug) ? ['latin', 'greek'] : ['latin'];
    const files = subsets.map((s) => id.replace(/-(\d+(-italic)?)$/, `-${s}-$1`) + '.woff2');
    expect(f.files).toEqual(files);
    expect(FACE_FILES[id].map((x) => x.subset)).toEqual(subsets);
    FACE_FILES[id].forEach((x, i) => expect(x.url.endsWith(`/${files[i]}`)).toBe(true));
    const missing = Array.from(ALPHABET + PUNCTUATION).filter((c) => !f.advance.has(c));
    expect(missing.join('')).toBe(GAPS[slug] ?? '');
    for (const c of ALPHABET) expect(f.advance.get(c)).toBeGreaterThan(0);
    expect(f.ascent).toBeGreaterThan(0.5);
    // Press Start 2P's glyphs all sit on the baseline: its descent is 0.
    expect(f.descent).toBeGreaterThanOrEqual(0);
    expect(f.ascent + f.descent).toBeGreaterThan(0.9);
    expect(f.capHeight).toBeGreaterThan(0.3);
    expect(f.style).toBe(id.endsWith('-italic') ? 'italic' : 'normal');
    expect(f.weight).toBe(Number(/-(\d+)(-italic)?$/.exec(id)![1]));
    expect(measure(f, 'Track 0123456789 km AVG', 100)).toBeGreaterThan(500);
    // Greek paints in the face when it has the subset, and is dropped before layout when it does not.
    const greek = 'ΑΘΗΝΑ';
    expect(clean(f, `Run ${greek}`)).toBe(GREEK.has(slug) ? `Run ${greek}` : 'Run');
    // Nothing outside the subsets is measured: an emoji or Cyrillic never reaches layout.
    expect(clean(f, 'Run 🏃 Москва')).toBe('Run');
  });
});
