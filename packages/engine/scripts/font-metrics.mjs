// Build step: reads every bundled font file and writes fonts/metrics.json, the advance widths, kerning
// pairs and line metrics the text layout measures with. The layout never asks a browser how wide text is
// (plan §1, "Widths come from the font files"), so every device makes the same line breaks.
//
//   node scripts/font-metrics.mjs        (from packages/engine; rerun after adding or changing a font file)
//
// Ligatures and contextual forms are left out on purpose: the backend paints glyph by glyph at these
// positions, so a browser never gets the chance to substitute them.

import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
const NO_SUBSTITUTION = { liga: false, clig: false, calt: false, dlig: false, rlig: false, kern: true };

const faces = {};
for (const file of readdirSync(dir).filter((f) => f.endsWith('.woff2')).sort()) {
  const m = /^(.*)-latin-(\d+)\.woff2$/.exec(file);
  if (!m) throw new Error(`Unexpected font file name: ${file}`);
  const font = fontkit.openSync(join(dir, file));
  const os2 = font['OS/2'];
  // The line metrics a browser uses: OS/2 typo metrics when the font asks for them, else hhea.
  const typo = !!os2?.fsSelection?.useTypoMetrics;
  const ascent = typo ? os2.typoAscender : font.hhea.ascent;
  const descent = typo ? -os2.typoDescender : -font.hhea.descent;
  const lineGap = typo ? os2.typoLineGap : font.hhea.lineGap;

  // Printable characters only: no controls, no combining marks.
  const cps = font.characterSet.filter((cp) => cp >= 0x20 && cp !== 0x7f && !(cp >= 0x300 && cp <= 0x36f)).sort((a, b) => a - b);
  const chars = cps.map((cp) => String.fromCodePoint(cp));
  const advances = cps.map((cp) => font.glyphForCodePoint(cp).advanceWidth);

  const kern = {};
  let pairs = 0;
  for (let i = 0; i < chars.length; i++) {
    for (let j = 0; j < chars.length; j++) {
      const run = font.layout(chars[i] + chars[j], NO_SUBSTITUTION);
      if (run.glyphs.length !== 2) continue;
      const k = Math.round(run.positions[0].xAdvance - advances[i]);
      if (k !== 0) {
        kern[chars[i] + chars[j]] = k;
        pairs++;
      }
    }
  }

  faces[`${m[1]}-${m[2]}`] = {
    // A static instance keeps the variable font's default name ("Space Grotesk Light"); the weight is ours.
    family: font.familyName.replace(/ (Thin|ExtraLight|Light|Regular|Medium|SemiBold|Bold|ExtraBold|Black)$/, ''),
    weight: Number(m[2]),
    file,
    unitsPerEm: font.unitsPerEm,
    ascent,
    descent,
    lineGap,
    capHeight: font.capHeight,
    chars: chars.join(''),
    advances,
    kern,
  };
  console.log(`${file}: ${chars.length} characters, ${pairs} kerning pairs, ascent ${ascent} descent ${descent} gap ${lineGap} of ${font.unitsPerEm}${typo ? ' (typo metrics)' : ''}`);
}

writeFileSync(join(dir, 'metrics.json'), JSON.stringify(faces) + '\n');
console.log(`Wrote ${Object.keys(faces).length} faces to fonts/metrics.json`);
