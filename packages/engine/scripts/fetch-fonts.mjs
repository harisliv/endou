// Downloads the bundled font files from Fontsource into fonts/, one static file per family, weight, style and
// subset. Run it after changing the list below, then `pnpm --filter @endou/engine run metrics`.
//
//   node scripts/fetch-fonts.mjs            (from packages/engine; files already there are kept)
//   node scripts/fetch-fonts.mjs --force    (downloads every file again)
//
// The list is every family the story themes use (packages/core/src/story/themes.ts FONTS and BODY_FONTS) at the
// weights a theme can ask for, plus the faces the design directions draw with. Each family comes in its Latin
// subset, and in its Greek subset when it has one, so Greek activity titles and place names paint in the theme's
// own face. A file is fonts/<slug>-<subset>-<weight>[-italic].woff2.
//
// Then the fallback families (src/fallbacks.ts): one per style, in Latin, Latin Extended and Greek, which paint
// the characters a theme's face lacks (Greek in a Latin-only face, Orbitron's middle dot, Polish or Czech letters).
// Their files load only when a text needs them (fonts.ts).
//
// Fontsource 5.3.1 repackages the same Google Fonts releases @remotion/google-fonts loaded for the Remotion stories
// (whose frames are the golden set the engine is compared against), so widths match between the two.

import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
const VERSION = '5.3.1';
const force = process.argv.includes('--force');

/**
 * slug → weights (normal style), italic weights, whether Fontsource has a Greek subset for it, and whether it is
 * a fallback family (Latin, Latin Extended and Greek).
 */
export const FAMILIES = {
  anton: { weights: [400] },
  archivo: { weights: [500, 700, 900] },
  'archivo-black': { weights: [400] },
  bangers: { weights: [400] },
  'barlow-condensed': { weights: [500, 700, 800] },
  'bebas-neue': { weights: [400] },
  bungee: { weights: [400] },
  caveat: { weights: [500, 700] },
  'chakra-petch': { weights: [500, 600, 700] },
  'dm-serif-display': { weights: [400] },
  fraunces: { weights: [400, 500, 600, 700, 900] },
  fredoka: { weights: [400, 500, 600, 700] },
  inter: { weights: [400, 600], greek: true },
  'instrument-serif': { weights: [400], italic: [400] },
  'jetbrains-mono': { weights: [400, 500, 600, 700, 800], greek: true },
  'luckiest-guy': { weights: [400] },
  orbitron: { weights: [500, 700, 900] },
  oswald: { weights: [500, 600, 700] },
  'permanent-marker': { weights: [400] },
  'playfair-display': { weights: [600, 700, 800, 900] },
  'press-start-2p': { weights: [400], greek: true },
  rajdhani: { weights: [500, 700] },
  righteous: { weights: [400] },
  'rubik-mono-one': { weights: [400] },
  'space-grotesk': { weights: [400, 500, 600, 700] },
  'space-mono': { weights: [400, 700] },
  staatliches: { weights: [400] },
  syne: { weights: [500, 700, 800], greek: true },
  teko: { weights: [500, 600, 700] },
  unbounded: { weights: [500, 700, 800, 900] },
  // Fallbacks (src/fallbacks.ts says which theme face each serves, fonts/README.md why).
  'sofia-sans-extra-condensed': { weights: [700, 800, 900], fallback: true },
  geologica: { weights: [400, 500, 600, 700, 800, 900], fallback: true },
  'dela-gothic-one': { weights: [400], fallback: true },
  'm-plus-rounded-1c': { weights: [400, 500, 700, 800, 900], fallback: true },
  'noto-serif': { weights: [400, 500, 600, 700, 800, 900], italic: [400], fallback: true },
  mansalva: { weights: [400], fallback: true },
};

const jobs = [];
for (const [slug, f] of Object.entries(FAMILIES)) {
  const subsets = f.fallback ? ['latin', 'latin-ext', 'greek'] : f.greek ? ['latin', 'greek'] : ['latin'];
  const styles = [...f.weights.map((w) => [w, 'normal']), ...(f.italic ?? []).map((w) => [w, 'italic'])];
  for (const subset of subsets) {
    for (const [weight, style] of styles) {
      const file = `${slug}-${subset}-${weight}${style === 'italic' ? '-italic' : ''}.woff2`;
      const url = `https://cdn.jsdelivr.net/fontsource/fonts/${slug}@${VERSION}/${subset}-${weight}-${style}.woff2`;
      jobs.push({ file, url });
    }
  }
}

let fetched = 0;
for (const { file, url } of jobs) {
  const path = join(dir, file);
  if (!force && existsSync(path)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error(`${url}: not a WOFF2 file`);
  writeFileSync(path, buf);
  fetched++;
  console.log(`${file} (${(buf.length / 1024).toFixed(1)} kB)`);
}
console.log(`${jobs.length} files listed, ${fetched} downloaded.`);
