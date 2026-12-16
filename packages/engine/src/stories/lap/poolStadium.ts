// The classic pool view (packages/story scenes/Pool.tsx): an eight-lane pool seen from the side, turning
// slowly, with the swimmer as a dot in lane 4 turning at each wall, its wake, the lane ropes, backstroke flags
// and a turn light that fills as the length nears the wall. Projected to flat paths (core scenes/perspective.ts).

import { fitView, pathOf, project, rectPath, type View } from '@endou/core/story/scenes/perspective';
import { mix } from '@endou/core/story/themes';
import { MAX_FRAMES } from '@endou/core/story/timeline';
import { poolSwimmerX } from '@endou/core/story/venues';
import { circlePath, type Node } from '../../drawlist';
import { alpha } from '../../shell';
import { glowEllipse, verticalGradient, withAlpha, type SceneBox, type Venue, type VenueInput } from './venue';

const LANES = 8;
const LANE = 2.5;
const WIDTH_M = LANES * LANE;
const DECK = 3;
const SWIM_LANE = 3;
const FLAG_HEIGHT = 1.8;
/** Ropes are red this close to each wall. */
const ROPE_END = 5;
const YAW = 0.12;
/** A long pool is turned diagonally so it fills the frame instead of a thin strip. */
const LONG_POOL_YAW = 0.5;
// The pool's own colours (the Remotion scene's): water, deck, coping, markings, ropes, flags.
const WATER: [string, string] = ['#0a5480', '#1ba6dc'];
const DECK_FILL: [string, string] = ['#1c2433', '#2c3647'];
const COPING = '#dfe6ee';
const MARKING = '#06324d';
const BLOCK = '#eef2f6';
const WHITE = '#ffffff';
const ROPE = { end: ['#f8fafc', '#ef4444'], mid: ['#facc15', '#2563eb'] };
const POST = '#cbd5e1';
const FLAG_LINE = '#e2e8f0';
const FLAGS = ['#ef4444', '#f8fafc'];

/** Dark stripe along the lane floor with a T at each end, as one path (the three overlap in one opacity). */
function laneMarking(view: View, y: number, length: number): string {
  const half = length / 2;
  const w = 0.13;
  return (
    rectPath(view, -half + 2, y - w, half - 2, y + w) +
    rectPath(view, -half + 2 - w, y - 0.5, -half + 2 + w, y + 0.5) +
    rectPath(view, half - 2 - w, y - 0.5, half - 2 + w, y + 0.5)
  );
}

function ropes(view: View, length: number): Node[] {
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const out: Node[] = [];
  const seg = length > 30 ? 1 : 0.5;
  for (let k = 1; k < LANES; k++) {
    const y = -hw + k * LANE;
    const [ax, ay] = project(view, 0, y);
    const [bx, by] = project(view, 0, y + 0.2);
    const width = Math.max(3, Math.hypot(ax - bx, ay - by) * 1.1);
    for (let x = -half, i = 0; x < half - 1e-6; x += seg, i++) {
      const end = x < -half + ROPE_END || x >= half - ROPE_END;
      out.push({
        type: 'path',
        d: pathOf(view, [
          [x, y],
          [x + seg * 0.82, y],
        ]),
        stroke: (end ? ROPE.end : ROPE.mid)[i % 2],
        width,
        cap: 'round',
      });
    }
  }
  return out;
}

/** Light ripples on the pool floor, drifting slowly. */
function caustics(view: View, length: number, frame: number): string[] {
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const out: string[] = [];
  for (let j = 0; j < 14; j++) {
    const y0 = -hw + (j + 0.5) * (WIDTH_M / 14);
    const pts: [number, number][] = [];
    for (let x = -half; x <= half; x += length / 60)
      pts.push([x, y0 + 0.28 * Math.sin(x * 0.9 + frame * 0.07 + j * 1.7)]);
    out.push(pathOf(view, pts));
  }
  return out;
}

function backstrokeFlags(view: View, x: number, hw: number): Node[] {
  const y0 = -hw - 1;
  const y1 = hw + 1;
  const flags: Node[] = [];
  for (let y = y0, i = 0; y < y1 - 0.3; y += 0.6, i++) {
    const a = project(view, x, y, FLAG_HEIGHT);
    const b = project(view, x, y + 0.45, FLAG_HEIGHT);
    const c = project(view, x, y + 0.22, FLAG_HEIGHT - 0.4);
    flags.push({
      type: 'path',
      d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}Z`,
      fill: alpha(FLAGS[i % 2], 0.9),
    });
  }
  const post = (y: number) => {
    const [ax, ay] = project(view, x, y, 0);
    const [bx, by] = project(view, x, y, FLAG_HEIGHT);
    return `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`;
  };
  const [lx, ly] = project(view, x, y0, FLAG_HEIGHT);
  const [rx, ry] = project(view, x, y1, FLAG_HEIGHT);
  return [
    { type: 'path', d: `${post(y0)}${post(y1)}`, stroke: POST, width: 3 },
    { type: 'path', d: `M${lx} ${ly}L${rx} ${ry}`, stroke: alpha(FLAG_LINE, 0.8), width: 1.5 },
    ...flags,
  ];
}

export function poolStadium({ kit, poolLength: length }: VenueInput, box: SceneBox): Venue {
  const t = kit.t;
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const base = length > 30 ? LONG_POOL_YAW : 0;
  const outline: [number, number][] = [
    [-half - DECK, -hw - DECK],
    [half + DECK, -hw - DECK],
    [half + DECK, hw + DECK],
    [-half - DECK, hw + DECK],
  ];
  const viewAt = fitView(outline, box, { pitch: 0.82, dist: Math.max(40, length * 1.9) }, [
    base - YAW,
    base,
    base + YAW,
  ]);
  const glow = glowEllipse(
    box.x + box.w / 2,
    box.y + box.h / 2,
    box.w * 0.65,
    box.h * 0.6,
    alpha(mix(t.bg, t.accent, 0.25), 0.9),
    alpha(t.bg, 0),
  );
  const laneY = -hw + LANE / 2 + SWIM_LANE * LANE;

  return ({ frame, state, resting, color }) => {
    const view = viewAt(base + YAW - (2 * YAW * frame) / MAX_FRAMES);
    const dist = state.dist;
    const { x, dir } = poolSwimmerX(dist, length);
    const sx = Math.min(half - 0.4, Math.max(-half + 0.4, x));
    const [px, py] = project(view, sx, laneY);
    const [qx, qy] = project(view, sx, laneY + 0.5);
    const scale = Math.hypot(px - qx, py - qy) * 2;
    const dotR = Math.max(14, scale * 0.6);
    const wallX = dir === 1 ? -half : half;
    const lengthDone = (((dist % length) + length) % length) / length;
    const pulse = resting ? (frame % 30) / 30 : 0;
    const deck = rectPath(view, -half - DECK, -hw - DECK, half + DECK, hw + DECK);
    const water = rectPath(view, -half, -hw, half, hw);

    const nodes: Node[] = [
      glow,
      { type: 'path', d: deck, fill: verticalGradient(deck, ...DECK_FILL) },
      { type: 'path', d: rectPath(view, -half - 0.35, -hw - 0.35, half + 0.35, hw + 0.35), fill: alpha(COPING, 0.85) },
      { type: 'path', d: water, fill: verticalGradient(water, ...WATER) },
      {
        type: 'group',
        clip: { d: water },
        children: [
          ...Array.from({ length: LANES }, (_, i): Node => ({
            type: 'path',
            d: laneMarking(view, -hw + LANE / 2 + i * LANE, length),
            fill: alpha(MARKING, 0.75),
          })),
          ...caustics(view, length, frame).map((d): Node => ({
            type: 'path',
            d,
            stroke: alpha(WHITE, 0.09),
            width: 2.5,
          })),
        ],
      },
      // Starting blocks at the near-left end.
      ...Array.from({ length: LANES }, (_, i): Node => {
        const y = -hw + LANE / 2 + i * LANE;
        return {
          type: 'path',
          d: rectPath(view, -half - 0.9, y - 0.3, -half - 0.25, y + 0.3),
          fill: alpha(BLOCK, 0.9),
        };
      }),
      ...ropes(view, length),
    ];

    // This length so far, and the swimmer's wake.
    if (!resting) {
      nodes.push({
        type: 'path',
        d: pathOf(view, [
          [wallX, laneY],
          [sx, laneY],
        ]),
        stroke: withAlpha(color, 0.55),
        width: dotR * 0.9,
        cap: 'round',
      });
      for (const k of [1, 2, 3, 4, 5]) {
        const [wx, wy] = project(view, sx - dir * k * 0.55, laneY + (k % 2 ? 0.18 : -0.18));
        nodes.push({
          type: 'path',
          d: circlePath(wx, wy, dotR * (0.75 - k * 0.09)),
          fill: alpha(WHITE, 0.42 - k * 0.07),
        });
      }
    } else
      nodes.push({
        type: 'path',
        d: circlePath(px, py, dotR + pulse * dotR * 3),
        stroke: withAlpha(color, 1 - pulse),
        width: 4,
      });
    nodes.push(
      { type: 'path', d: circlePath(px, py, dotR * 2.4), fill: withAlpha(color, 0.2) },
      { type: 'path', d: circlePath(px, py, dotR), fill: color, stroke: WHITE, width: 4 },
      ...backstrokeFlags(view, -half + 5, hw),
      ...backstrokeFlags(view, half - 5, hw),
    );
    // Turn marker: a light that fills as the length nears the wall.
    const [tx, ty] = project(view, dir === 1 ? half : -half, laneY);
    const light = resting ? 0 : 0.15 + 0.6 * lengthDone ** 4;
    if (light > 0) nodes.push({ type: 'path', d: circlePath(tx, ty, dotR * 0.8), fill: withAlpha(color, light) });
    return nodes;
  };
}
