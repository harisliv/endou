// Loads a theme's Google fonts on demand, so the app only downloads the faces in use.

import type { BodyId, FontId, Theme } from '@endou/core/story/themes';

type Loaded = { waitUntilDone: () => Promise<unknown> };
const opts = { subsets: ['latin'] as ['latin'] };

const DISPLAY: Record<FontId, () => Promise<Loaded>> = {
  barlow: () => import('@remotion/google-fonts/BarlowCondensed').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '800'] })),
  anton: () => import('@remotion/google-fonts/Anton').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  bebas: () => import('@remotion/google-fonts/BebasNeue').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  oswald: () => import('@remotion/google-fonts/Oswald').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '600', '700'] })),
  archivo: () => import('@remotion/google-fonts/ArchivoBlack').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  grotesk: () => import('@remotion/google-fonts/SpaceGrotesk').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700'] })),
  playfair: () => import('@remotion/google-fonts/PlayfairDisplay').then((m) => m.loadFont('normal', { ...opts, weights: ['600', '800', '900'] })),
  dmserif: () => import('@remotion/google-fonts/DMSerifDisplay').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  rubikmono: () => import('@remotion/google-fonts/RubikMonoOne').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  bungee: () => import('@remotion/google-fonts/Bungee').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  pixel: () => import('@remotion/google-fonts/PressStart2P').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  marker: () => import('@remotion/google-fonts/PermanentMarker').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  jetbrains: () => import('@remotion/google-fonts/JetBrainsMono').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '800'] })),
  fraunces: () => import('@remotion/google-fonts/Fraunces').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '900'] })),
  syne: () => import('@remotion/google-fonts/Syne').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '800'] })),
  righteous: () => import('@remotion/google-fonts/Righteous').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  bangers: () => import('@remotion/google-fonts/Bangers').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  chakra: () => import('@remotion/google-fonts/ChakraPetch').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '600', '700'] })),
  orbitron: () => import('@remotion/google-fonts/Orbitron').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '900'] })),
  fredoka: () => import('@remotion/google-fonts/Fredoka').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '600', '700'] })),
  unbounded: () => import('@remotion/google-fonts/Unbounded').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '900'] })),
  spacemono: () => import('@remotion/google-fonts/SpaceMono').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '700'] })),
  teko: () => import('@remotion/google-fonts/Teko').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '600', '700'] })),
  staatliches: () => import('@remotion/google-fonts/Staatliches').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  instrument: () => import('@remotion/google-fonts/InstrumentSerif').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  rajdhani: () => import('@remotion/google-fonts/Rajdhani').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700'] })),
  luckiest: () => import('@remotion/google-fonts/LuckiestGuy').then((m) => m.loadFont('normal', { ...opts, weights: ['400'] })),
  caveat: () => import('@remotion/google-fonts/Caveat').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700'] })),
};

const BODY: Record<BodyId, () => Promise<Loaded>> = {
  inter: () => import('@remotion/google-fonts/Inter').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
  grotesk: () => import('@remotion/google-fonts/SpaceGrotesk').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
  mono: () => import('@remotion/google-fonts/JetBrainsMono').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
  serif: () => import('@remotion/google-fonts/Fraunces').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
  rounded: () => import('@remotion/google-fonts/Fredoka').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
};

const pending = new Map<string, Promise<void>>();

function once(key: string, load: () => Promise<Loaded>): Promise<void> {
  let p = pending.get(key);
  if (!p) {
    p = load()
      .then((f) => f.waitUntilDone())
      .then(() => undefined);
    p.catch(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

/** Resolves once a display face can render, for an image without a theme. */
export const loadDisplayFont = (id: FontId): Promise<void> => once(`d:${id}`, DISPLAY[id]);

/** Resolves once the theme's display and body faces can render; export waits on this. */
export function loadThemeFonts(theme: Theme): Promise<void> {
  return Promise.all([loadDisplayFont(theme.font), once(`b:${theme.body}`, BODY[theme.body])]).then(() => undefined);
}
