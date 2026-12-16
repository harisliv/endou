// What a lap story's venue (the scene under the header: a runner on the lap line, the 3D track, the cartoon
// pool, the trainer room, ...) is given and what it returns. A venue is built once per story from the
// activity, then asked for its nodes frame by frame; the story fades it in and puts the header, the chips and
// the lap panel over it.

import type { Activity } from '@endou/core/model';
import type { LapFrame, LapTimeline } from '@endou/core/story/lapTimeline';
import type { RideMetric, Series } from '@endou/core/story/ride';
import type { Node } from '../../drawlist';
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
/** A leaf at some opacity, as one group the backend folds into the draw (no layer). */
export const faded = (opacity: number, child: Node): Node =>
  opacity >= 1 ? child : { type: 'group', opacity, children: [child] };
