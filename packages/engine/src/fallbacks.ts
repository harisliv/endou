// The fallback face of every bundled face: where a character the face lacks is painted instead of being dropped.
//
// Most theme families are Latin only, so a Greek activity title or place name would vanish. Each face here names one
// bundled face that has Greek (and Latin Extended, and the Latin a few faces miss, such as Orbitron's middle dot),
// chosen to match its style and visible weight; fonts/README.md has the table and the reasons. The same faces paint
// on every device: no system font is ever asked (plan §0). A character no face in the chain has (an emoji, Cyrillic)
// is still dropped.
//
// A fallback can have its own fallback (Space Mono → JetBrains Mono for Greek → Geologica for Latin Extended).
// Plain data, no DOM: the native app reads the same table.

type Pairing = [fallback: string, weights: Record<number, number>];

/**
 * Theme family → its fallback family and, for each of its weights, the fallback's weight: by how heavy the strokes
 * look, not by the number (Anton is a 400 that looks like a 900).
 */
const BY_FAMILY: Record<string, Pairing> = {
  // Condensed display sans: Sofia Sans Extra Condensed, the narrowest Greek on Google Fonts.
  anton: ['sofia-sans-extra-condensed', { 400: 900 }],
  'bebas-neue': ['sofia-sans-extra-condensed', { 400: 700 }],
  oswald: ['sofia-sans-extra-condensed', { 500: 700, 600: 800, 700: 900 }],
  teko: ['sofia-sans-extra-condensed', { 500: 700, 600: 800, 700: 900 }],
  'barlow-condensed': ['sofia-sans-extra-condensed', { 500: 700, 700: 800, 800: 900 }],
  staatliches: ['sofia-sans-extra-condensed', { 400: 800 }],
  bangers: ['sofia-sans-extra-condensed', { 400: 900 }],
  // Geometric and technical sans, wide or square: Geologica.
  'space-grotesk': ['geologica', { 400: 400, 500: 500, 600: 600, 700: 700 }],
  'archivo-black': ['geologica', { 400: 900 }],
  archivo: ['geologica', { 500: 500, 700: 700, 900: 900 }],
  unbounded: ['geologica', { 500: 500, 700: 700, 800: 800, 900: 900 }],
  orbitron: ['geologica', { 500: 500, 700: 700, 900: 900 }],
  'chakra-petch': ['geologica', { 500: 500, 600: 600, 700: 700 }],
  rajdhani: ['geologica', { 500: 500, 700: 700 }],
  // The Greek-capable families need it only for Latin Extended (and Press Start 2P's minus sign).
  inter: ['geologica', { 400: 400, 600: 600 }],
  syne: ['geologica', { 500: 500, 700: 700, 800: 800 }],
  'press-start-2p': ['geologica', { 400: 700 }],
  'jetbrains-mono': ['geologica', { 400: 400, 500: 500, 600: 600, 700: 700, 800: 800 }],
  // Blocky and heavy wide display: Dela Gothic One.
  bungee: ['dela-gothic-one', { 400: 400 }],
  'rubik-mono-one': ['dela-gothic-one', { 400: 400 }],
  // Rounded: M PLUS Rounded 1c.
  fredoka: ['m-plus-rounded-1c', { 400: 400, 500: 500, 600: 700, 700: 800 }],
  righteous: ['m-plus-rounded-1c', { 400: 700 }],
  'luckiest-guy': ['m-plus-rounded-1c', { 400: 900 }],
  // Serifs: Noto Serif.
  'playfair-display': ['noto-serif', { 600: 600, 700: 700, 800: 800, 900: 900 }],
  'dm-serif-display': ['noto-serif', { 400: 700 }],
  'instrument-serif': ['noto-serif', { 400: 400 }],
  fraunces: ['noto-serif', { 400: 400, 500: 500, 600: 600, 700: 700, 900: 900 }],
  // Handwriting and marker: Mansalva.
  caveat: ['mansalva', { 500: 400, 700: 400 }],
  'permanent-marker': ['mansalva', { 400: 400 }],
  // Monospace: JetBrains Mono, already bundled with its Greek.
  'space-mono': ['jetbrains-mono', { 400: 400, 700: 700 }],
};

const FACE_ID = /^(.*)-(\d+)(-italic)?$/;

/** The face that paints what `id` lacks, or null for the end of a chain (the fallback families themselves). */
export function fallbackOf(id: string): string | null {
  const m = FACE_ID.exec(id);
  if (!m) return null;
  const pairing = BY_FAMILY[m[1]];
  if (!pairing) return null;
  const weight = pairing[1][Number(m[2])];
  if (!weight) throw new Error(`No fallback weight for ${id} (src/fallbacks.ts)`);
  return `${pairing[0]}-${weight}${m[3] ?? ''}`;
}

/** Every face whose fallback a theme family names, for the tests. */
export const FALLBACK_FAMILIES = Object.keys(BY_FAMILY);
