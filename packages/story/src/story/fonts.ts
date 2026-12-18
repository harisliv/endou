// Loads a theme's Google fonts on demand, so the app only downloads the faces in use.

import type { BodyId, FontId, Theme } from '@endou/core/story/themes';

type Loaded = { waitUntilDone: () => Promise<unknown> };
const opts = { subsets: ['latin'] as ['latin'] };

const DISPLAY: Record<FontId, () => Promise<Loaded>> = {
  barlow: () => import('@remotion/google-fonts/BarlowCondensed').then((m) => m.loadFont('normal', { ...opts, weights: ['500', '700', '800'] })),
};

const BODY: Record<BodyId, () => Promise<Loaded>> = {
  inter: () => import('@remotion/google-fonts/Inter').then((m) => m.loadFont('normal', { ...opts, weights: ['400', '600'] })),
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

/** Resolves once the theme's display and body faces can render; export waits on this. */
export function loadThemeFonts(theme: Theme): Promise<void> {
  return Promise.all([once(`d:${theme.font}`, DISPLAY[theme.font]), once(`b:${theme.body}`, BODY[theme.body])]).then(() => undefined);
}
