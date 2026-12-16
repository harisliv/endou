// Motion on the totals card: ui.tsx cardEntrances / useCardEntrances with every `totals` effect from
// @endou/core/story/effects, and the group that puts an entrance pose on a block (ui.tsx poseStyle).

import { easeInOutQuad, easeOutCubic, type Pose, type TotalsEffect } from '@endou/core/story/effects';
import type { Beat } from '@endou/core/story/timeline';
import type { Node } from '../drawlist';

export type { Pose };

/** Frames the 5-second story's closing card takes to fade in (ui.tsx CARD_FADE). */
export const CARD_FADE = 60;
/** Frames the card's background takes to cover what was on screen. */
export const COVER_FRAMES = 10;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));

export type CardEntrances = {
  /** The card's background over what was on screen before it, 0..1. */
  cover: number;
  /** How far a number has counted up, 0..1, for one that starts `delay` frames in. */
  countUp: (delay: number) => number;
  /** The pose of an item that comes in `delay` frames after the card arrives. */
  appear: (delay: number) => Pose;
};

/**
 * Entrances on a totals card, `frame` frames after it arrives, in the story's totals effect: items come in one
 * after another and numbers count up, or on the 5-second card (beat 'card') everything comes in together,
 * slowly, at its final value.
 */
export function cardEntrances(frame: number, beat: Beat, effect: TotalsEffect): CardEntrances {
  if (beat === 'card') {
    const pose = effect.pose(easeInOutQuad(ramp(frame, 0, CARD_FADE)));
    return { cover: 1, countUp: () => 1, appear: () => pose };
  }
  return {
    cover: ramp(frame, 0, COVER_FRAMES),
    countUp: (delay) => (effect.count > 0 ? easeOutCubic(ramp(frame, delay, delay + effect.count)) : 1),
    appear: (delay) => effect.pose(ramp(frame, delay, delay + effect.frames)),
  };
}

/** The box a pose turns and scales around: CSS transform-origin is its left edge, at its middle (or its top, to unfold). */
export type Origin = { left: number; top: number; height: number };

const still = (p: Pose) => p.scale === 1 && p.scaleY === 1 && p.rotate === 0;

/**
 * A block with an entrance pose on it (ui.tsx poseStyle). `strength` scales its opacity (a rest lap's row is
 * 55%). The block's own texts and shapes must not overlap each other: each fades on its own, which looks the
 * same and costs no layer; put overlapping parts (a badge on its pill) in a group of their own.
 */
export function entrance(p: Pose, children: Node[], origin: Origin | null = null, strength = 1): Node {
  const a = p.opacity * strength;
  const faded = a >= 1 ? children : children.map((c): Node => ({ type: 'group', opacity: a, children: [c] }));
  if (still(p) || !origin) return { type: 'group', x: p.x, y: p.y, children: faded };
  const ox = origin.left;
  const oy = p.scaleY !== 1 ? origin.top : origin.top + origin.height / 2;
  return {
    type: 'group',
    x: ox + p.x,
    y: oy + p.y,
    rotate: p.rotate,
    scale: p.scale,
    scaleY: p.scaleY,
    children: [{ type: 'group', x: -ox, y: -oy, children: faded }],
  };
}
