// What a lap story's venue (the scene under the header: a runner on the lap line, the 3D track, the cartoon
// pool, the trainer room, ...) is given and what it returns. A venue is built once per story from the
// activity, then asked for its nodes frame by frame; the story fades it in and puts the header, the chips and
// the lap panel over it.

import type { Activity } from '@endou/core/model';
import type { LapFrame, LapTimeline } from '@endou/core/story/lapTimeline';
import type { RideMetric, Series } from '@endou/core/story/ride';
import { circlePath, type Node } from '../../drawlist';
import type { Kit } from '../../shell';

export type VenueInput = {
  kit: Kit;
  activity: Activity;
  tl: LapTimeline;
  /** Metres; the pools only. */
  poolLength: number;
  /** The ride's metric and its series over the session; indoor rides only (else null and empty). */
  metric: RideMetric | null;
  series: Series;
};

export type VenueFrame = {
  frame: number;
  state: LapFrame;
  /** A rest lap is playing. */
  resting: boolean;
  /** The current lap's effort colour (accent for work, dimmed ink for easy laps and rests). */
  color: string;
};

/** A venue's nodes for one frame. */
export type Venue = (v: VenueFrame) => Node[];

/** The box a classic venue fits itself in (LapStory BOX). */
export type SceneBox = { x: number; y: number; w: number; h: number };

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** SVG's rotate(): radians to degrees. */
export const deg = (rad: number) => (rad * 180) / Math.PI;
/** A group rotated `angle` degrees around (cx, cy), like SVG's rotate(angle cx cy). */
export const rotateAround = (angle: number, cx: number, cy: number, children: Node[]): Node => ({
  type: 'group',
  x: cx,
  y: cy,
  rotate: angle,
  children: [{ type: 'group', x: -cx, y: -cy, children }],
});
/**
 * A colour at `a` times its own opacity: SVG's fill-opacity or stroke-opacity on a '#rrggbb' or an 'rgba(...)'
 * colour (the effort colour of an easy lap is already the ink at some strength).
 */
export function withAlpha(color: string, a: number): string {
  const m = /^rgba?\(([^,]+),([^,]+),([^,)]+)(?:,([^)]+))?\)$/.exec(color.replace(/\s+/g, ''));
  if (m) return `rgba(${m[1]},${m[2]},${m[3]},${Math.round((m[4] === undefined ? 1 : +m[4]) * a * 1000) / 1000})`;
  const h = color.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((o) => parseInt(full.slice(o, o + 2), 16));
  return `rgba(${r},${g},${b},${Math.round(a * 1000) / 1000})`;
}

/** The box of an absolute M/L/C/Q/Z path's points: [x0, y0, x1, y1] (SVG objectBoundingBox, control points aside). */
export function pathBox(d: string): [number, number, number, number] {
  const nums = (d.match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    x0 = Math.min(x0, nums[i]);
    x1 = Math.max(x1, nums[i]);
    y0 = Math.min(y0, nums[i + 1]);
    y1 = Math.max(y1, nums[i + 1]);
  }
  return [x0, y0, x1, y1];
}

/** SVG's top-to-bottom linearGradient (x1 0, y1 0, x2 0, y2 1, objectBoundingBox) over a path's box. */
export const verticalGradient = (d: string, top: string, bottom: string) => {
  const [x0, y0, , y1] = pathBox(d);
  return {
    linear: [x0, y0, x0, y1] as [number, number, number, number],
    stops: [
      [0, top],
      [1, bottom],
    ] as [number, string][],
  };
};

/**
 * An ellipse filled with SVG's default radialGradient (centre 50%, radius 50% of its box): a circle with a
 * radial paint, squashed to the ellipse by the group.
 */
export const glowEllipse = (cx: number, cy: number, rx: number, ry: number, inner: string, outer: string): Node => ({
  type: 'group',
  x: cx,
  y: cy,
  scale: 1,
  scaleY: ry / rx,
  children: [
    {
      type: 'path',
      d: circlePath(0, 0, rx),
      fill: {
        radial: [0, 0, rx],
        stops: [
          [0, inner],
          [1, outer],
        ],
      },
    },
  ],
});

/** A leaf at some opacity, as one group the backend folds into the draw (no layer). */
export const faded = (opacity: number, child: Node): Node =>
  opacity >= 1 ? child : { type: 'group', opacity, children: [child] };
