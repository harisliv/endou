// The minimal lap views as draw lists (packages/story scenes/Minimal.tsx): flat line figures in one ink and one
// accent over a single lap line that fills as the session plays. The runner on the track and on the treadmill
// belt, the swimmer doing freestyle towards a pool wall, and the indoor rider on a direct-drive trainer are the
// sport icons themselves (core sportIcons.ts), moved by the shared per-frame tables (core story/lapMotion.ts).

import {
  ICON_STROKE,
  INDOOR_RIDE_BOX,
  RIDER_BARS,
  RIDER_CHAINSTAY,
  RIDER_FORK,
  RIDER_FRONT_WHEEL,
  RIDER_HEAD,
  TRAINER_FLYWHEEL,
  TRAINER_HOUSING,
  riderLine,
  runnerPose,
  swimmerPose,
} from '@endou/core/sportIcons';
import {
  lapMotion,
  lineDrift,
  minimalRideMotion,
  motionFrame,
  rideLines,
  speedOf,
  type LapMotion,
} from '@endou/core/story/lapMotion';
import { sessionFrame, type LapTimeline } from '@endou/core/story/lapTimeline';
import { luminance, type Theme } from '@endou/core/story/themes';
import { WIDTH } from '@endou/core/story/timeline';
import { circlePath, linePath, type Node } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { alpha, mix, SIDE } from '../../shell';
import { arcPath, dashPath } from '../../shapes';
import { deg, rotateAround, type Venue, type VenueInput } from './venue';

/** The lap line under every scene. */
const LINE_Y = 1150;
const LINE_X0 = SIDE + 8;
const LINE_X1 = WIDTH - SIDE - 8;
/** How much bigger than the icon grid the indoor ride is drawn; every scene's strokes match its weight. */
const RIDE_SCALE = 2.3;
const STROKE_PX = ICON_STROKE * RIDE_SCALE;
const round = { cap: 'round', join: 'round' } as const;

const weight = (t: Theme) => t.line?.weight ?? 9;

/**
 * A horizontal line from `a` to `b`, dashed the way SVG's stroke-dasharray would dash it from `a` (`dash` is
 * [on, off]; round caps make 0.1-long dashes into dots). The draw list has no dashes, so they become segments.
 */
function dashedLine(a: number, b: number, y: number, dash: [number, number] | null): string {
  if (!dash) return linePath(a, y, b, y);
  let d = '';
  for (let s = a; s < b; s += dash[0] + dash[1]) d += linePath(s, y, Math.min(b, s + dash[0]), y);
  return d;
}

/** The session as one line: finished laps in the accent, the rest faint, rests thinner. */
function lapLine(t: Theme, tl: LapTimeline) {
  const w = Math.max(4, weight(t) * 0.8);
  const ground = t.line?.ground ?? 'solid';
  const dash: [number, number] | null =
    ground === 'dashed' ? [w * 2.2, w * 1.8] : ground === 'dots' ? [0.1, w * 2.2] : null;
  const lineX = (frame: number) => {
    const f0 = tl.frames[0];
    const f1 = tl.frames[tl.frames.length - 1];
    return LINE_X0 + Math.min(1, Math.max(0, (frame - f0) / (f1 - f0 || 1))) * (LINE_X1 - LINE_X0);
  };
  return (frame: number): Node[] => {
    const now = lineX(sessionFrame(frame, tl));
    const out: Node[] = [];
    tl.laps.forEach((lap, i) => {
      const a = lineX(tl.frames[i]) + (i ? 5 : 0);
      const b = lineX(tl.frames[i + 1]) - 5;
      if (b <= a) return;
      const width = lap.role === 'rest' ? w * 0.45 : w;
      out.push({ type: 'path', d: dashedLine(a, b, LINE_Y, dash), stroke: alpha(t.ink, 0.2), width, ...round });
      const done = Math.min(b, Math.max(a, now));
      if (done > a)
        out.push({
          type: 'path',
          d: dashedLine(a, done, LINE_Y, dash),
          stroke: lap.role === 'main' ? t.accent : t.ink,
          width,
          ...round,
        });
    });
    return out;
  };
}

/**
 * Streaks trailing behind a figure that faces right, starting at `x` and drifting back from it: quicker,
 * longer and stronger the higher `strength` (0 to 1), and gone at 0. `travel` adds up the drift.
 */
function speedLines(t: Theme, x: number, rows: number[], travel: number, strength: number): Node[] {
  if (strength <= 0.01) return [];
  const len = 40 + 50 * strength;
  return rows.map((y, k) => {
    const u = lineDrift(travel, k, rows.length);
    const x0 = x - u * 160;
    return {
      type: 'path',
      d: linePath(x0, y, x0 - len, y),
      stroke: alpha(t.ink, (1 - u) * 0.45 * strength),
      width: weight(t) * 0.7,
      ...round,
    };
  });
}

/** Where the runner's hip goes so the figure (about 36 to 216 across the grid) is centred on screen. */
const runnerX = (scale: number) => WIDTH / 2 - 14 * scale;

/** The run icon's runner with its speed lines, centred, `scale` times the grid, the lower foot on `ground`. */
function runnerInPlace(t: Theme, motion: LapMotion, frame: number, ground: number, scale: number): Node[] {
  const f = motionFrame(frame);
  const x = runnerX(scale);
  // Rows at the torso and hip, on the grid's 96, 136 and 176.
  const rows = [96, 136, 176].map((y) => ground - (240 - y) * scale);
  // On the grid the feet stand on 240; the hip sits at 112 across.
  const pose = runnerPose(motion.turns[f] * Math.PI * 2, motion.pace[f], 240 - ICON_STROKE / 2);
  const stroke = { stroke: t.ink, width: STROKE_PX / scale, ...round };
  return [
    ...speedLines(t, x - 96 * scale, rows, motion.travel[f], speedOf(motion.pace[f])),
    {
      type: 'group',
      x: x - 112 * scale,
      y: ground - 240 * scale,
      scale,
      children: [
        ...pose.lines.map((d): Node => ({ type: 'path', d, ...stroke })),
        { type: 'path', d: circlePath(pose.head.x, pose.head.y, pose.head.r), ...stroke },
      ],
    },
  ];
}

/** Track laps: the runner stays in the middle on the lap line, running harder on faster laps and walking the rests. */
export function minimalRun({ kit, tl }: VenueInput): Venue {
  const t = kit.t;
  const motion = lapMotion(tl);
  const line = lapLine(t, tl);
  return ({ frame }) => [...runnerInPlace(t, motion, frame, 1150 - weight(t) / 2 - 6, 1.9), ...line(frame)];
}

// The treadmill on the runner's grid: a belt loop under the feet and the upright with its handlebar in front.
const BELT = pathAbs('M28 264H220A16 16 0 0 1 220 296H28A16 16 0 0 1 28 264Z');
const UPRIGHT = pathAbs('M234 276L254 138M238 130H270');
const MILL_SCALE = 2.1;
const MILL_X = runnerX(MILL_SCALE) - 112 * MILL_SCALE;
const MILL_Y = 1080 - 304 * MILL_SCALE;

/** Indoor run: the run icon's runner in the middle, on a belt that runs back under the feet at the runner's pace. */
export function minimalTreadmill({ kit, tl }: VenueInput): Venue {
  const t = kit.t;
  const motion = lapMotion(tl);
  const line = lapLine(t, tl);
  const width = STROKE_PX / MILL_SCALE;
  const pattern = [14, 22 + (width - ICON_STROKE)];
  return ({ frame }) => [
    {
      type: 'group',
      x: MILL_X,
      y: MILL_Y,
      scale: MILL_SCALE,
      children: [
        { type: 'path', d: UPRIGHT, stroke: t.ink, width, ...round },
        // The belt: pills that slide back along the top.
        {
          type: 'path',
          d: dashPath(BELT, pattern, motion.belt[motionFrame(frame)]),
          stroke: t.accent,
          width,
          ...round,
        },
      ],
    },
    ...runnerInPlace(t, motion, frame, MILL_Y + (264 - width / 2) * MILL_SCALE, MILL_SCALE),
    ...line(frame),
  ];
}

// The indoor ride is the indoor-ride icon at story size: same drawing, strokes and all.
const [BOX_X0, , BOX_X1, BOX_Y1] = INDOOR_RIDE_BOX;
const RIDE_X = WIDTH / 2 - ((BOX_X0 + BOX_X1) / 2) * RIDE_SCALE;
const RIDE_Y = 1080 - BOX_Y1 * RIDE_SCALE;
const FLY = TRAINER_FLYWHEEL;
const HOUSING = pathAbs(TRAINER_HOUSING);
const BARS = pathAbs(RIDER_BARS);
const FORK = pathAbs(RIDER_FORK);
const HEAD = pathAbs(RIDER_HEAD);
const FRONT_WHEEL = pathAbs(RIDER_FRONT_WHEEL);
const CHAINSTAY = pathAbs(RIDER_CHAINSTAY);
/** The flywheel's dash: 72% of the circle from its rightmost point, clockwise (stroke-dasharray on a circle). */
const FLYWHEEL_ARC = arcPath(FLY.x, FLY.y, FLY.r, 0, 0.72 * 2 * Math.PI);

/**
 * Indoor ride: the icon's rider on a direct-drive trainer, the front wheel on the floor, pedalling faster
 * when the power climbs; the flywheel in the trainer spins with the cranks, geared up.
 */
export function minimalRide({ kit, tl, series }: VenueInput): Venue {
  const t = kit.t;
  const motion = minimalRideMotion(tl, series);
  const line = lapLine(t, tl);
  const stroke = { stroke: t.ink, width: ICON_STROKE, ...round };
  return ({ frame, resting }) => {
    const f = motionFrame(frame);
    // The icon's pose has the foot at the bottom of the crank.
    const crank = Math.PI / 2 + motion.turns[f] * Math.PI * 2;
    return [
      ...speedLines(t, RIDE_X - 20, [760, 830, 900], motion.travel[f], rideLines(motion.effort[f], resting)),
      {
        type: 'group',
        x: RIDE_X,
        y: RIDE_Y,
        scale: RIDE_SCALE,
        children: [
          { type: 'path', d: HOUSING, fill: t.ink, ...stroke },
          { type: 'path', d: CHAINSTAY, ...stroke },
          rotateAround(deg(crank * 2.5), FLY.x, FLY.y, [
            { type: 'path', d: FLYWHEEL_ARC, stroke: t.accent, width: ICON_STROKE },
          ]),
          { type: 'path', d: riderLine(crank), ...stroke },
          { type: 'path', d: BARS, ...stroke },
          { type: 'path', d: FORK, ...stroke },
          { type: 'path', d: HEAD, ...stroke },
          { type: 'path', d: FRONT_WHEEL, ...stroke, stroke: t.accent },
        ],
      },
      ...line(frame),
    ];
  };
}

// The swim: water from the left edge to a pool wall on the right, one rolling blue surface line, the water
// a tint under it that fades out with depth, and the swimmer in the middle, never reaching the wall.
const SURFACE = 930;
const SWIM_SCALE = 1.6;
/** The swimmer's and the wall's lines; the surface line is drawn a little thinner. */
const SWIM_STROKE = ICON_STROKE * SWIM_SCALE;
const SURFACE_STROKE = SWIM_STROKE * 0.7;
/** On the swimmer's grid: where the water is, and the figure's middle across (toes to the reaching hand). */
const SWIM_SURFACE = 200;
const SWIM_MID = 106;
/** The water's tint: bands under the surface, each fainter, so it fades out instead of ending on an edge. */
const DEPTH_BANDS = 9;
const BAND = 20;
/**
 * The pool wall: its centreline as far in from the right edge as the lap line, the deck this far above the
 * water and running off the right edge; under the water it fades out with the tint, in this many steps.
 */
const WALL_X = WIDTH - SIDE;
const DECK = 64;
const WALL_STEPS = 36;
/** Where the water stops, at the wall's inner face. */
const WATER_X1 = WALL_X - SWIM_STROKE / 2;

/**
 * Pool swim: the swim icon's swimmer doing freestyle in the middle of the pool, heading for the wall ahead
 * as the water drifts back past it; faster strokes and speed lines on faster laps, an easy stroke on rests.
 */
export function minimalSwim({ kit, tl }: VenueInput): Venue {
  const t = kit.t;
  const motion = lapMotion(tl);
  const line = lapLine(t, tl);
  const water = t.line?.water ?? (luminance(t.bg) > 0.4 ? '#1f7fd1' : '#4fb3ff');
  // Whatever is under the water shows through it, paler.
  const submerged = mix(t.ink, t.bg, 0.55);
  const tint = (k: number) => 0.12 * (1 - k / DEPTH_BANDS);
  const bands: Node[] = Array.from({ length: DEPTH_BANDS - 1 }, (_, k) => ({
    type: 'rect',
    x: 0,
    y: SURFACE + BAND * (k + 1),
    w: WATER_X1,
    h: BAND,
    fill: alpha(water, tint(k + 1)),
  }));
  // The wall under the water, in opaque steps from the submerged ink to the page, so the steps can overlap.
  const step = (BAND * DEPTH_BANDS) / WALL_STEPS;
  const wall: Node[] = Array.from({ length: WALL_STEPS }, (_, k) => ({
    type: 'path',
    d: `M${WALL_X} ${SURFACE + step * k}L${WALL_X} ${SURFACE + step * k + step + 1}`,
    stroke: mix(submerged, t.bg, k / WALL_STEPS),
    width: SWIM_STROKE,
  }));
  // The deck, from off the right edge to the top of the wall, and the wall down to the water.
  const deck: Node = {
    type: 'path',
    d: `M${WIDTH + SWIM_STROKE} ${SURFACE - DECK}L${WALL_X} ${SURFACE - DECK}L${WALL_X} ${SURFACE}`,
    stroke: t.ink,
    width: SWIM_STROKE,
    ...round,
  };
  const limb = { stroke: t.ink, width: ICON_STROKE, ...round };
  const cx = WIDTH / 2;
  // The toes reach about 39 behind the grid's 0.
  const tail = cx - (SWIM_MID + 39) * SWIM_SCALE - 16;

  return ({ frame }) => {
    const f = motionFrame(frame);
    // One surface line, rolling back past the swimmer as it goes, from the left edge to the wall.
    const drift = motion.water[f];
    const wave = (x: number) => 5 * Math.sin(x / 34 + drift);
    let surface = '';
    for (let x = 0; x < WATER_X1; x += 8) surface += `${surface ? 'L' : 'M'}${x} ${(SURFACE + wave(x)).toFixed(1)}`;
    surface += `L${WATER_X1} ${(SURFACE + wave(WATER_X1)).toFixed(1)}`;
    const pose = swimmerPose(motion.stroke[f], SWIM_SURFACE);
    const place = (children: Node[]): Node => ({
      type: 'group',
      x: cx,
      y: SURFACE + wave(cx) * 0.6,
      scale: SWIM_SCALE,
      children: [{ type: 'group', x: -SWIM_MID, y: -SWIM_SURFACE, children }],
    });
    return [
      { type: 'path', d: `${surface}L${WATER_X1} ${SURFACE + BAND}L0 ${SURFACE + BAND}Z`, fill: alpha(water, tint(0)) },
      ...bands,
      ...wall,
      ...speedLines(t, tail, [SURFACE - 46, SURFACE + 34, SURFACE + 70], motion.travel[f], speedOf(motion.pace[f])),
      place(pose.under.map((d): Node => ({ type: 'path', d, ...limb, stroke: submerged }))),
      { type: 'path', d: surface, stroke: water, width: SURFACE_STROKE, ...round },
      deck,
      place([
        { type: 'path', d: pose.body, ...limb },
        ...pose.over.map((d): Node => ({ type: 'path', d, ...limb })),
        { type: 'path', d: circlePath(pose.head.x, pose.head.y, pose.head.r), fill: t.bg, ...limb },
      ]),
      ...line(frame),
    ];
  };
}
