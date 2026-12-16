// The story kit: everything a story reads from its theme and options, in one plain object (the engine's
// counterpart of ui.tsx's React contexts: ThemeProvider, MaxHrProvider, the effects and the weather).
//
//   const faces = kitFaces(theme);           // before layout: await loadMetrics(faces) (fonts.ts loads the files)
//   const kit = storyKit({ theme, maxHr, effects, weather });
//   kit.display('heavy') → 'barlow-condensed-800'   kit.fs(112) → display size for this theme's face
//   kit.body('strong') → 'inter-600'                 kit.hrColor(152) → Garmin zone colour
//
// Faces resolve the way a browser resolves `font-weight` against what Remotion loads for the theme (the
// display family's heavy, bold and medium weights and the body family's regular and strong ones), so a weight
// a story asks for lands on the same file today's story paints with.

import { DEFAULT_MAX_HR, hrZoneColor } from '@endou/core/hrZones';
import {
  DEFAULT_EFFECTS,
  lapEffect,
  totalsEffect,
  type LapEffect,
  type StoryEffects,
  type TotalsEffect,
} from '@endou/core/story/effects';
import { alpha, BODY_FONTS, casing, dim, FONTS, isLight, mix, onColor, type Theme } from '@endou/core/story/themes';
import type { Weather } from '@endou/core/weather';
import { FACE_FAMILY } from '../fontFiles';

export { alpha, casing, dim, isLight, mix, onColor };

export type Weight = 'heavy' | 'bold' | 'medium';
export type BodyWeight = 'regular' | 'strong';

export type StoryOptions = {
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr?: number;
  /** Animation effects per section; the defaults when left out. */
  effects?: StoryEffects;
  /** The weather during the activity; outdoor stories only, null otherwise. */
  weather?: Weather | null;
};

/** The bundled family slug for a theme family name ("Barlow Condensed" → barlow-condensed). */
export function familySlug(name: string): string {
  if (name === 'Press Start TwoP') return 'press-start-2p'; // what @remotion/google-fonts calls Press Start 2P
  return name.toLowerCase().replace(/\s+/g, '-');
}

/** Family name → the weights the theme loads of it (display and body may share a family). */
function loadedWeights(t: Theme): Map<string, number[]> {
  const out = new Map<string, Set<number>>();
  const add = (name: string, ws: number[]) => {
    const slug = familySlug(name);
    if (!out.has(slug)) out.set(slug, new Set());
    for (const w of ws) out.get(slug)!.add(w);
  };
  const d = FONTS[t.font];
  add(d.family, [d.heavy, d.bold, d.medium]);
  const b = BODY_FONTS[t.body];
  add(b.family, [b.regular, b.strong]);
  return new Map([...out].map(([k, v]) => [k, [...v].sort((a, z) => a - z)]));
}

/**
 * CSS font matching for weight (CSS Fonts 4 §5.2): the face a browser picks for `want` among `have`.
 * 400–500: up to 500, then lighter, then heavier. Below 400: lighter, then heavier. Above 500: heavier, then lighter.
 */
export function matchWeight(have: readonly number[], want: number): number {
  if (have.includes(want)) return want;
  const up = have.filter((w) => w > want).sort((a, b) => a - b);
  const down = have.filter((w) => w < want).sort((a, b) => b - a);
  if (want >= 400 && want <= 500) {
    const toFive = up.filter((w) => w <= 500);
    return toFive[0] ?? down[0] ?? up[0];
  }
  if (want < 400) return down[0] ?? up[0];
  return up[0] ?? down[0];
}

/** Face id for a family name at a weight, matched against what the theme loads. */
function resolve(t: Theme, loaded: Map<string, number[]>, name: string, weight: number): string {
  const slug = familySlug(name);
  const have = loaded.get(slug);
  if (!have) throw new Error(`Theme ${t.id}: the family ${name} is not one of its faces`);
  const id = `${slug}-${matchWeight(have, weight)}`;
  if (!FACE_FAMILY[id])
    throw new Error(`Theme ${t.id}: ${id} is not bundled (packages/engine/scripts/fetch-fonts.mjs)`);
  return id;
}

/** Every face a theme can draw with: load their metrics before laying a story out, and list them on its Scene. */
export function kitFaces(t: Theme): string[] {
  const loaded = loadedWeights(t);
  return [...loaded].flatMap(([slug, ws]) => ws.map((w) => `${slug}-${w}`));
}

export type Kit = ReturnType<typeof storyKit>;

export function storyKit({
  theme: t,
  maxHr = DEFAULT_MAX_HR,
  effects = DEFAULT_EFFECTS,
  weather = null,
}: StoryOptions) {
  const loaded = loadedWeights(t);
  const displayName = FONTS[t.font].family;
  const bodyName = BODY_FONTS[t.body].family;
  return {
    t,
    maxHr,
    weather,
    effects: { laps: lapEffect(effects.laps), totals: totalsEffect(effects.totals) } as {
      laps: LapEffect;
      totals: TotalsEffect;
    },
    /** Every face this kit resolves to; a story's Scene.faces. */
    faces: kitFaces(t),
    /** The display face at one of the theme's three weights, or at a CSS weight. */
    display: (w: Weight | number) => resolve(t, loaded, displayName, typeof w === 'number' ? w : FONTS[t.font][w]),
    /** The body face (the story root's font) at its regular or strong weight, or at a CSS weight. */
    body: (w: BodyWeight | number) => resolve(t, loaded, bodyName, typeof w === 'number' ? w : BODY_FONTS[t.body][w]),
    /** Display size for this theme's face: wide faces come out smaller so numbers keep their width (ui.tsx fs). */
    fs: (px: number) => Math.round(px * FONTS[t.font].scale),
    /** Ink at some strength, for secondary text and hairlines. */
    dim: (a: number) => dim(t, a),
    /** Secondary text: units, labels (ui.tsx dim(t, 0.6)). */
    soft: dim(t, 0.6),
    /** A heart rate's Garmin zone colour, or the theme's when there is no reading. */
    hrColor: (hr: number | null | undefined) => (hr ? hrZoneColor(hr, maxHr) : t.hr),
  };
}
