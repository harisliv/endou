// Build step: reads every bundled font file and writes the advance widths, kerning pairs and line metrics
// the text layout measures with. The layout never asks a browser how wide text is (plan §1, "Widths come
// from the font files"), so every device makes the same line breaks.
//
//   node scripts/font-metrics.mjs        (from packages/engine; rerun after adding or changing a font file)
//
// A font file is fonts/<family>-<subset>-<weight>.woff2, or …-<weight>-italic.woff2, with subset latin, latin-ext
// or greek (scripts/fetch-fonts.mjs downloads them). Its face id is "<family>-<weight>" or "<family>-<weight>-italic"
// (space-grotesk-700, instrument-serif-400-italic); a face's subsets are one face to the layout.
// Writes:
//   fonts/metrics/<family>.json   one file per family, so a scene only downloads the families it uses;
//   src/fontFiles.ts              the face ids, each face's files with their unicode ranges, and each
//                                 family's metrics loader.
//
// Each file covers only its subset's unicode range: the page registers it with that range, so a browser paints
// a character from the file whose range holds it, and the metrics list exactly those characters. Kerning is
// read within each file (no pairs across subsets). Ligatures and contextual forms are left out on purpose: the
// backend paints glyph by glyph at these positions, so a browser never gets the chance to substitute them.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'fonts');
const NO_SUBSTITUTION = { liga: false, clig: false, calt: false, dlig: false, rlig: false, kern: true };
/** Invisible format characters (soft hyphen, zero-width spaces and joiners, BOM): shaping gives them no width. */
const IGNORABLE = (cp) =>
  cp === 0xad ||
  (cp >= 0x200b && cp <= 0x200f) ||
  (cp >= 0x2028 && cp <= 0x202e) ||
  (cp >= 0x2060 && cp <= 0x206f) ||
  cp === 0xfeff;
const WEIGHT_NAMES = / (Thin|ExtraLight|Light|Regular|Medium|SemiBold|Bold|ExtraBold|Black|Italic)$/;

/** Google Fonts' subset ranges, which Fontsource cuts its files by (CSS unicode-range syntax). */
const RANGES = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext':
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
  greek: 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF',
};
const SUBSETS = Object.keys(RANGES);

/** A unicode-range string as [from, to] pairs. */
const parseRange = (s) =>
  s.split(',').map((part) => {
    const [a, b] = part.replace('U+', '').split('-');
    return [parseInt(a, 16), parseInt(b ?? a, 16)];
  });
const inRange = (ranges, cp) => ranges.some(([a, b]) => cp >= a && cp <= b);
const PARSED = Object.fromEntries(SUBSETS.map((s) => [s, parseRange(RANGES[s])]));

/** One subset file: its characters (in its range only), their advances, its kerning and line metrics. */
function readFile(file, subset, kerning = true) {
  const font = fontkit.openSync(join(dir, file));
  // A feature may list a lookup more than once (Inter's DFLT kern feature lists each twice). HarfBuzz, and so
  // every browser, applies a lookup once per feature; fontkit applies it as often as it is listed, which
  // doubled the kerning of digit and punctuation pairs (they take the DFLT script). One of each, as HarfBuzz.
  for (const f of font.GPOS?.featureList ?? []) f.feature.lookupListIndexes = [...new Set(f.feature.lookupListIndexes)];
  const os2 = font['OS/2'];
  // The line metrics a browser uses: OS/2 typo metrics when the font asks for them, else hhea.
  const typo = !!os2?.fsSelection?.useTypoMetrics;
  // Printable characters only: no controls, no combining marks, no invisible format characters.
  const cps = font.characterSet
    .filter((cp) => cp >= 0x20 && cp !== 0x7f && !(cp >= 0x300 && cp <= 0x36f) && !IGNORABLE(cp))
    .filter((cp) => inRange(PARSED[subset], cp))
    .sort((a, b) => a - b);
  const chars = cps.map((cp) => String.fromCodePoint(cp));
  const advances = cps.map((cp) => font.glyphForCodePoint(cp).advanceWidth);
  const kern = {};
  for (let i = 0; kerning && i < chars.length; i++) {
    for (let j = 0; j < chars.length; j++) {
      const run = font.layout(chars[i] + chars[j], NO_SUBSTITUTION);
      if (run.glyphs.length !== 2) continue;
      const k = Math.round(run.positions[0].xAdvance - advances[i]);
      if (k !== 0) kern[chars[i] + chars[j]] = k;
    }
  }
  // A static instance of a variable font keeps the default instance's name ("Archivo SemiBold Medium");
  // the family is what is left without the style words, and the weight and style are ours.
  let family = font.familyName;
  while (WEIGHT_NAMES.test(family)) family = family.replace(WEIGHT_NAMES, '');
  return {
    family,
    unitsPerEm: font.unitsPerEm,
    ascent: typo ? os2.typoAscender : font.hhea.ascent,
    descent: typo ? -os2.typoDescender : -font.hhea.descent,
    lineGap: typo ? os2.typoLineGap : font.hhea.lineGap,
    // Fonts made for CJK first (M PLUS Rounded 1c) leave OS/2 capHeight out: the H's height is the same thing.
    capHeight: font.capHeight || font.glyphForCodePoint(0x48).bbox.maxY,
    typo,
    chars,
    advances,
    kern,
  };
}

/** face id → { slug, weight, italic, files: { subset → file } } */
const faces = new Map();
for (const file of readdirSync(dir)
  .filter((f) => f.endsWith('.woff2'))
  .sort()) {
  const m = /^(.*)-(latin|latin-ext|greek)-(\d+)(-italic)?\.woff2$/.exec(file);
  if (!m) throw new Error(`Unexpected font file name: ${file}`);
  const [, slug, subset, weight, italic = ''] = m;
  const id = `${slug}-${weight}${italic}`;
  if (!faces.has(id)) faces.set(id, { slug, weight: Number(weight), italic: !!italic, files: {} });
  faces.get(id).files[subset] = file;
}

/**
 * metrics file → { face id → metrics }: one file per family, so a scene loads its theme's families whole; but one
 * per face for the fallback families (the ones with a Latin Extended file, which fetch-fonts.mjs fetches only for
 * them), so a theme loads only the fallback weights it maps to (src/fallbacks.ts). A fallback face paints single
 * characters inside the theme's Latin (a middle dot, a Ł) and whole Greek words, so only its Greek is kerned.
 */
const families = {};
const list = [];
for (const [id, f] of [...faces].sort(([a], [b]) => a.localeCompare(b))) {
  if (!f.files.latin) throw new Error(`${id}: every face needs its latin file`);
  const subsets = SUBSETS.filter((s) => f.files[s]);
  const fallback = !!f.files['latin-ext'];
  const read = subsets.map((s) => readFile(f.files[s], s, !fallback || s === 'greek'));
  const base = read[0];
  for (const r of read.slice(1)) {
    if (r.unitsPerEm !== base.unitsPerEm || r.ascent !== base.ascent || r.descent !== base.descent) {
      throw new Error(`${id}: its subsets disagree on line metrics`);
    }
  }
  const chars = [];
  const advances = [];
  const kern = {};
  const seen = new Set();
  for (const r of read) {
    r.chars.forEach((c, i) => {
      if (seen.has(c)) return;
      seen.add(c);
      chars.push(c);
      advances.push(r.advances[i]);
    });
    Object.assign(kern, r.kern);
  }
  const metrics = fallback ? id : f.slug;
  (families[metrics] ??= {})[id] = {
    family: base.family,
    weight: f.weight,
    style: f.italic ? 'italic' : 'normal',
    files: subsets.map((s) => f.files[s]),
    unitsPerEm: base.unitsPerEm,
    ascent: base.ascent,
    descent: base.descent,
    lineGap: base.lineGap,
    capHeight: base.capHeight,
    chars: chars.join(''),
    advances,
    kern,
  };
  list.push({ id, slug: metrics, files: subsets.map((s) => ({ file: f.files[s], subset: s })) });
  console.log(
    `${id}: ${subsets.join('+')}, ${chars.length} characters, ${Object.keys(kern).length} kerning pairs, ascent ${base.ascent} descent ${base.descent} gap ${base.lineGap} of ${base.unitsPerEm}${base.typo ? ' (typo metrics)' : ''}`,
  );
}

const out = join(dir, 'metrics');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
let total = 0;
for (const [slug, fs] of Object.entries(families)) {
  const json = JSON.stringify(fs) + '\n';
  total += Buffer.byteLength(json);
  writeFileSync(join(out, `${slug}.json`), json);
}

// Keys quoted only where they have to be, as the formatter writes them.
const key = (s) => (/^[a-z_$][\w$]*$/i.test(s) ? s : `'${s}'`);
const q = (s) => `'${s}'`;
const ts = `// Generated by scripts/font-metrics.mjs from the files in fonts/. Do not edit; rerun \`pnpm --filter @endou/engine run metrics\`.
//
// \`new URL(…, import.meta.url)\` and \`import(…)\` with literal paths are how the bundler finds and ships each
// file. Nothing is fetched until a scene asks for its faces (fonts.ts).

/** Every bundled face id. */
export const FACE_IDS = [
${list.map((f) => `  ${q(f.id)},`).join('\n')}
] as const;

export type FaceId = (typeof FACE_IDS)[number];

/** Google's unicode range of each subset; a face's file for a subset covers that range and no more. */
export const SUBSET_RANGES = {
${SUBSETS.map((s) => `  ${key(s)}: ${q(RANGES[s])},`).join('\n')}
} as const;

export type FaceFile = { url: string; subset: keyof typeof SUBSET_RANGES };

/** The font files of each face, one per subset, Latin first. */
export const FACE_FILES: Record<string, FaceFile[]> = {
${list
  .map(
    (f) =>
      `  ${key(f.id)}: [${f.files.map((x) => `{ url: new URL('../fonts/${x.file}', import.meta.url).href, subset: '${x.subset}' }`).join(', ')}],`,
  )
  .join('\n')}
};

/** The metrics file each face lives in (fonts/metrics/<family>.json, or <face id>.json for a fallback face). */
export const FACE_FAMILY: Record<string, string> = {
${list.map((f) => `  ${key(f.id)}: ${q(f.slug)},`).join('\n')}
};

/** Loads one family's metrics. */
export const FAMILY_METRICS: Record<string, () => Promise<{ default: unknown }>> = {
${Object.keys(families)
  .map((slug) => `  ${key(slug)}: () => import('../fonts/metrics/${slug}.json', { with: { type: 'json' } }),`)
  .join('\n')}
};
`;
writeFileSync(join(root, 'src', 'fontFiles.ts'), ts);
// In the repository's own format, so `vp check` passes without a fix-up (the metrics JSON is left alone).
execFileSync('pnpm', ['exec', 'vp', 'fmt', 'src/fontFiles.ts'], { cwd: root, stdio: 'ignore' });
console.log(
  `Wrote ${list.length} faces in ${Object.keys(families).length} families to fonts/metrics/ (${(total / 1024).toFixed(0)} kB) and src/fontFiles.ts`,
);
