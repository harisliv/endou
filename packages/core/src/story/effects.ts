// Animation effects the athlete picks per story section: how the laps (route pieces) arrive on the map,
// and how the totals card builds. Plain data and math so a native app can share it; the stories turn a
// pose into SVG or CSS transforms.
//
// Every effect has its own duration in frames. Like story lengths, effects never speed up to fit:
// a shorter story drops beats, and an effect that plays always plays at its own speed.

import { FPS } from './timeline';

export type EffectSection = 'laps' | 'totals';

/** Where one item stands `v` (0..1) of the way through its entrance. */
export type Pose = {
  opacity: number;
  /** Pixels. */
  x: number;
  y: number;
  scale: number;
  /** Vertical scale on top of `scale`, from the item's top edge (unfold). */
  scaleY: number;
  /** Degrees. */
  rotate: number;
};

const REST: Pose = { opacity: 1, x: 0, y: 0, scale: 1, scaleY: 1, rotate: 0 };

/** A lap's pose also says how far along the sideways slide it is, and how much of its line is drawn. */
export type LapPose = Pose & {
  /** Fraction of the piece's own `from` offset still to travel (1 = at the edge, 0 = in place). */
  slide: number;
  /** Fraction of the piece's line drawn, from its start. */
  draw: number;
};

export type LapEffect = {
  id: string;
  section: 'laps';
  label: string;
  /** Frames one piece takes to land. */
  frames: number;
  /** Pieces land one after another, end to end, in the order they were run, instead of almost together. */
  chain: boolean;
  pose: (v: number) => LapPose;
};

export type TotalsEffect = {
  id: string;
  section: 'totals';
  label: string;
  /** Frames one item on the card takes to come in. */
  frames: number;
  /** Frames the numbers count up; 0 lands them at their final value. */
  count: number;
  pose: (v: number) => Pose;
};

export type Effect = LapEffect | TotalsEffect;

// ---- easing ----

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const easeOutCubic = (v: number) => 1 - (1 - clamp01(v)) ** 3;
export const easeInCubic = (v: number) => clamp01(v) ** 3;
export const easeInOutQuad = (v: number) => {
  const x = clamp01(v);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
};
/** Overshoots past 1 and settles back. */
export const easeOutBack = (v: number) => {
  const x = clamp01(v);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};
/** Lands, bounces twice and settles. */
export const easeOutBounce = (v: number) => {
  let x = clamp01(v);
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};

/** Fades in over the first `share` of the entrance. */
const fadeIn = (v: number, share: number) => clamp01(v / share);

// ---- laps: how each route piece arrives ----

const lap = (e: Omit<LapEffect, 'section'>): LapEffect => ({ ...e, section: 'laps' });
const lapPose = (p: Partial<LapPose>): LapPose => ({ ...REST, slide: 0, draw: 1, ...p });

export const LAP_EFFECTS: LapEffect[] = [
  lap({
    id: 'slide',
    label: 'Slide in',
    frames: 22,
    chain: false,
    pose: (v) => lapPose({ opacity: fadeIn(v, 0.45), slide: 1 - easeOutCubic(v) }),
  }),
  lap({
    id: 'drop',
    label: 'Drop',
    frames: 24,
    chain: false,
    pose: (v) => lapPose({ opacity: fadeIn(v, 0.25), y: -220 * (1 - easeOutBounce(v)) }),
  }),
  lap({
    id: 'pop',
    label: 'Pop',
    frames: 16,
    chain: false,
    pose: (v) => lapPose({ opacity: fadeIn(v, 0.3), scale: Math.max(0, easeOutBack(v)) }),
  }),
  lap({
    id: 'zoom',
    label: 'Zoom',
    frames: 18,
    chain: false,
    pose: (v) => lapPose({ opacity: fadeIn(v, 0.6), scale: 1 + 1.2 * (1 - easeOutCubic(v)) }),
  }),
  lap({
    id: 'trace',
    label: 'Trace',
    frames: 24,
    chain: false,
    pose: (v) => lapPose({ draw: easeInOutQuad(v) }),
  }),
  lap({
    id: 'relay',
    label: 'Relay',
    frames: 18,
    chain: true,
    pose: (v) => lapPose({ draw: v }),
  }),
  lap({
    id: 'fade',
    label: 'Fade',
    frames: 16,
    chain: false,
    pose: (v) => lapPose({ opacity: easeInOutQuad(v) }),
  }),
];

// ---- totals: how each item on the totals card comes in ----

const totals = (e: Omit<TotalsEffect, 'section'>): TotalsEffect => ({ ...e, section: 'totals' });
const pose = (p: Partial<Pose>): Pose => ({ ...REST, ...p });

export const TOTALS_EFFECTS: TotalsEffect[] = [
  totals({
    id: 'rise',
    label: 'Rise',
    frames: 8,
    count: 24,
    pose: (v) => pose({ opacity: clamp01(v), y: 24 * (1 - clamp01(v)) }),
  }),
  totals({
    id: 'pop',
    label: 'Pop',
    frames: 12,
    count: 18,
    pose: (v) => pose({ opacity: fadeIn(v, 0.4), scale: 1 - 0.6 * (1 - easeOutBack(v)) }),
  }),
  totals({
    id: 'stamp',
    label: 'Stamp',
    frames: 9,
    count: 0,
    pose: (v) => {
      const k = easeInCubic(v);
      return pose({ opacity: fadeIn(v, 0.3), scale: 1 + 0.9 * (1 - k), rotate: -8 * (1 - k) });
    },
  }),
  totals({
    id: 'slide',
    label: 'Slide',
    frames: 12,
    count: 24,
    pose: (v) => pose({ opacity: fadeIn(v, 0.6), x: -90 * (1 - easeOutCubic(v)) }),
  }),
  totals({
    id: 'unfold',
    label: 'Unfold',
    frames: 12,
    count: 24,
    pose: (v) => pose({ opacity: fadeIn(v, 0.3), scaleY: easeOutBack(v) }),
  }),
  totals({
    id: 'fade',
    label: 'Fade',
    frames: 18,
    count: 30,
    pose: (v) => pose({ opacity: easeInOutQuad(v) }),
  }),
];

/** The effect picked for each section. */
export type StoryEffects = { laps: string; totals: string };

/** Slide in and rise: how the stories looked before effects could be picked. */
export const DEFAULT_EFFECTS: StoryEffects = { laps: 'slide', totals: 'rise' };

export const lapEffect = (id: string | undefined): LapEffect => LAP_EFFECTS.find((e) => e.id === id) ?? LAP_EFFECTS[0];

export const totalsEffect = (id: string | undefined): TotalsEffect =>
  TOTALS_EFFECTS.find((e) => e.id === id) ?? TOTALS_EFFECTS[0];

/** Known effect ids only; anything else (an old or unreadable value) falls back to the default. */
export function validEffects(raw: unknown): StoryEffects {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof StoryEffects, unknown>>;
  return {
    laps: typeof r.laps === 'string' ? lapEffect(r.laps).id : DEFAULT_EFFECTS.laps,
    totals: typeof r.totals === 'string' ? totalsEffect(r.totals).id : DEFAULT_EFFECTS.totals,
  };
}

/** "0.7 s", for the picker. */
export const effectSeconds = (e: Effect) => `${(e.frames / FPS).toFixed(1)} s`;

/**
 * Item pose → CSS style: opacity, and a transform about the item's left edge, where the card's text starts
 * (a full-width row scaled about its centre would throw left-aligned text off screen). Unfold opens from the top.
 */
export function poseStyle(p: Pose): { opacity: number; transform?: string; transformOrigin?: string } {
  if (p.x === 0 && p.y === 0 && p.scale === 1 && p.scaleY === 1 && p.rotate === 0) return { opacity: p.opacity };
  return {
    opacity: p.opacity,
    transform: `translate(${p.x}px, ${p.y}px) rotate(${p.rotate}deg) scale(${p.scale}, ${p.scale * p.scaleY})`,
    transformOrigin: p.scaleY !== 1 ? 'left top' : 'left center',
  };
}

/**
 * Frame each piece sets off, given the frame the first one does, which pieces are on the map, and the gap
 * the story would use. A chained effect lands them end to end within `chainSpread` frames instead.
 * Hidden pieces keep the previous visible piece's slot.
 */
export function lapStarts(
  start: number,
  visible: boolean[],
  effect: LapEffect,
  gap: number,
  chainSpread: number,
): { starts: number[]; frames: number } {
  const shown = visible.filter(Boolean).length;
  const frames = effect.chain ? Math.max(4, Math.min(effect.frames, chainSpread / Math.max(1, shown))) : effect.frames;
  const step = effect.chain ? frames : gap;
  let j = 0;
  const starts = visible.map((v) => start + (v ? j++ : Math.max(0, j - 1)) * step);
  return { starts, frames };
}
