// The cartoon pool as a draw list (packages/story scenes/CartoonPool.tsx): the pool from above, a little swimmer
// doing freestyle up and down the middle lane and flip-turning at each wall, and the theme's props around it
// (umbrella, lounger, rubber ducks, flamingo, palm, leaves, snow, underwater lights, a ladder).
//
// The card is the SVG's nested viewport with its corners painted in the page colour: here a group clipped to
// the same rounded rect (the cartoon themes have a plain background, so it is the same picture). The scene's
// own art keeps the colours the Remotion scene paints with; the theme supplies the deck, water, ropes, cap and
// accent (themes.ts PoolDecor). Static pieces are built once per story; a frame only adds what moves.

import { mix, type PoolDecor } from '@endou/core/story/themes';
import { WIDTH } from '@endou/core/story/timeline';
import { CARTOON_POOL, cartoonSwimmer, seeded } from '@endou/core/story/venues';
import { circlePath, linePath, roundRectPath, type Node, type Paint } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { alpha } from '../../shell';
import { arcPath, ellipsePath } from '../../shapes';
import { textBox } from '../../text';
import { glowEllipse, type Venue, type VenueInput } from './venue';

/** The card on screen. */
const X0 = 72;
const Y0 = 490;
const W = WIDTH - X0 * 2;
const H = 760;
const CORNER = 44;
/** Pool water inside the coping. */
const { x0: PX0, x1: PX1, y0: PY0, y1: PY1 } = CARTOON_POOL;
const COPING = 22;
const LANES = 5;
const LANE_W = (PX1 - PX0) / LANES;
const SWIM_LANE = 2;
const STROKE_FRAMES = 22;

// The scene's own art colours, as the Remotion scene paints them.
const WHITE = '#ffffff';
const BLACK = '#000000';
const DARK = '#1f2937';
const RED = '#ef4444';
const SKIN = '#f1c7a5';
const UNDERWATER = '#1aa3d9';
const DEEP = '#001a33';

const round = { cap: 'round', join: 'round' } as const;
const fill = (d: string, f: Paint): Node => ({ type: 'path', d, fill: f });
const circle = (cx: number, cy: number, r: number, f: Paint): Node => fill(circlePath(cx, cy, r), f);
const ellipse = (cx: number, cy: number, rx: number, ry: number, f: Paint): Node =>
  fill(ellipsePath(cx, cy, rx, ry), f);
const group = (x: number, y: number, rotate: number, children: Node[], scale = 1): Node => ({
  type: 'group',
  x,
  y,
  rotate,
  scale,
  children,
});

// ---------- the deck, the coping and the water: static per theme ----------

function deck(pool: PoolDecor): Node[] {
  const out: Node[] = [{ type: 'rect', x: 0, y: 0, w: W, h: H, fill: pool.deck }];
  if (pool.deckKind === 'grass')
    for (let i = 0; i < Math.ceil(W / 60); i++)
      out.push({ type: 'rect', x: i * 60, y: 0, w: 30, h: H, fill: alpha(WHITE, 0.06) });
  if (pool.deckKind === 'sand' || pool.deckKind === 'concrete') {
    const r = seeded(5);
    const mark = alpha(mix(pool.deck, BLACK, 0.18), 0.5);
    for (let i = 0; i < 160; i++) {
      const [x, y, rad] = [r() * W, r() * H, 1 + r() * 2];
      out.push(circle(x, y, rad, mark));
    }
  }
  let d = '';
  if (pool.deckKind === 'tile') {
    for (let x = 0; x <= W; x += 38) d += `M${x} 0L${x} ${H}`;
    for (let y = 0; y <= H; y += 38) d += `M0 ${y}L${W} ${y}`;
  } else if (pool.deckKind === 'wood') {
    for (let y = 0; y <= H; y += 30) d += `M0 ${y}L${W} ${y}`;
    for (let y = 0, k = 0; y <= H; y += 30, k++)
      for (let x = (k * 97) % 180; x < W; x += 180) d += `M${x} ${y}L${x} ${y + 30}`;
  } else if (pool.deckKind === 'concrete') {
    for (let x = 0; x <= W; x += 160) d += `M${x} 0L${x} ${H}`;
    for (let y = 0; y <= H; y += 160) d += `M0 ${y}L${W} ${y}`;
  }
  if (d) out.push({ type: 'path', d, stroke: mix(pool.deck, BLACK, 0.08), width: 2 });
  return out;
}

function coping(pool: PoolDecor): Node[] {
  const size = COPING;
  const x0 = PX0 - size;
  const y0 = PY0 - size;
  const out: Node[] = [
    {
      type: 'rect',
      x: x0 + 8,
      y: y0 + 10,
      w: PX1 - PX0 + size * 2,
      h: PY1 - PY0 + size * 2,
      r: 6,
      fill: alpha(BLACK, 0.12),
    },
  ];
  let k = 0;
  const tile = (x: number, y: number, h: number) =>
    out.push({ type: 'rect', x, y, w: size, h, fill: pool.edge[k++ % 2] });
  for (let x = x0; x < PX1 + size; x += size) {
    tile(x, y0, size);
    tile(x, PY1, size);
  }
  for (let y = PY0; y < PY1; y += size) {
    tile(x0, y, Math.min(size, PY1 - y));
    tile(PX1, y, Math.min(size, PY1 - y));
  }
  return out;
}

/** The water and the lane markings on its floor (one path, so where a T meets its stripe it is not darker). */
function waterFloor(pool: PoolDecor): Node[] {
  let lanes = '';
  for (let i = 0; i < LANES; i++) {
    const cx = PX0 + LANE_W * (i + 0.5);
    lanes +=
      roundRectPath(cx - 6, PY0 + 50, 12, PY1 - PY0 - 100, 6) +
      roundRectPath(cx - 26, PY0 + 44, 52, 10, 5) +
      roundRectPath(cx - 26, PY1 - 54, 52, 10, 5);
  }
  return [
    {
      type: 'rect',
      x: PX0,
      y: PY0,
      w: PX1 - PX0,
      h: PY1 - PY0,
      fill: {
        linear: [0, PY0, 0, PY1],
        stops: [
          [0, pool.water[0]],
          [1, pool.water[1]],
        ],
      },
    },
    fill(lanes, alpha(mix(pool.water[1], DEEP, 0.35), 0.45)),
  ];
}

const SPARKLES = (() => {
  const r = seeded(9);
  return Array.from(
    { length: 16 },
    () => [PX0 + r() * (PX1 - PX0), PY0 + r() * (PY1 - PY0), r() * 6.28, 6 + r() * 8] as const,
  );
})();

/** What moves in the water: the caustics, the lane ropes' floats bobbing, the sparkles. */
function waterTop(pool: PoolDecor, frame: number, length: number): Node[] {
  const out: Node[] = [];
  const caustic = alpha(WHITE, pool.night ? 0.06 : 0.14);
  for (let j = 0; j < 16; j++) {
    const y0 = PY0 + (j + 0.5) * ((PY1 - PY0) / 16);
    let d = '';
    for (let x = PX0; x <= PX1; x += 20)
      d += `${x === PX0 ? 'M' : 'L'}${x} ${(y0 + 7 * Math.sin(x * 0.035 + frame * 0.09 + j * 1.9)).toFixed(1)}`;
    out.push({ type: 'path', d, stroke: caustic, width: 3 });
  }
  // The floats never touch, so each colour is one path.
  const ends = (PY1 - PY0) * (5 / Math.max(10, length));
  const floats = new Map<string, string>();
  for (let k = 0; k < LANES - 1; k++) {
    const x = PX0 + LANE_W * (k + 1);
    for (let y = PY0 + 8, i = 0; y < PY1 - 4; y += 15, i++) {
      const nearWall = y - PY0 < ends || PY1 - y < ends;
      const color = nearWall ? (i % 2 ? RED : WHITE) : pool.ropes[i % 2];
      floats.set(color, (floats.get(color) ?? '') + circlePath(x + Math.sin(y * 0.05 + frame * 0.08 + k) * 2, y, 7));
    }
  }
  for (const [color, d] of floats) out.push(fill(d, color));
  if (!pool.night) {
    for (const [x, y, ph, size] of SPARKLES) {
      const v = Math.max(0, Math.sin(frame * 0.12 + ph));
      if (v < 0.1) continue;
      const r = size * v;
      out.push(
        fill(
          `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`,
          alpha(WHITE, 0.85),
        ),
      );
    }
  }
  return out;
}

function poolLights(): Node[] {
  const out: Node[] = [];
  for (let y = PY0 + 110; y < PY1; y += 170)
    for (const x of [PX0 + 6, PX1 - 6])
      out.push(glowEllipse(x, y, 120, 90, alpha('#e0fbff', 0.75), alpha('#7dd3fc', 0)), circle(x, y, 9, '#f0fdff'));
  return out;
}

// ---------- the props ----------

function lounger(x: number, y: number, accent: string): Node[] {
  const out: Node[] = [
    { type: 'rect', x: x - 34, y: y - 70, w: 72, h: 160, r: 14, fill: alpha(BLACK, 0.12) },
    { type: 'rect', x: x - 38, y: y - 76, w: 72, h: 160, r: 14, fill: WHITE },
  ];
  let slats = '';
  for (let i = 0; i < 9; i++) slats += linePath(x - 30, y - 60 + i * 16, x + 26, y - 60 + i * 16);
  out.push({ type: 'path', d: slats, stroke: '#d1d5db', width: 3 });
  out.push({ type: 'rect', x: x - 30, y: y - 20, w: 56, h: 84, r: 6, fill: accent });
  for (let i = 0; i < 3; i++)
    out.push({ type: 'rect', x: x - 30, y: y - 8 + i * 26, w: 56, h: 8, fill: alpha(WHITE, 0.7) });
  return out;
}

const UMBRELLA_R = 64;
const WEDGES = Array.from({ length: 8 }, (_, i) => {
  const a0 = (i / 8) * Math.PI * 2;
  const a1 = ((i + 1) / 8) * Math.PI * 2;
  const r = UMBRELLA_R;
  return `M0 0L${r * Math.cos(a0)} ${r * Math.sin(a0)}${arcPath(0, 0, r, a0, a1, false)}Z`;
});

function umbrella(x: number, y: number, frame: number, accent: string): Node[] {
  const r = UMBRELLA_R;
  return [
    circle(x + 16, y + 18, r, alpha(BLACK, 0.14)),
    group(x, y, Math.sin(frame * 0.03) * 4, [
      ...WEDGES.map((d, i) => fill(d, i % 2 ? WHITE : accent)),
      { type: 'path', d: circlePath(0, 0, r), stroke: mix(accent, BLACK, 0.2), width: 3 },
      { type: 'path', d: circlePath(0, 0, 7), fill: WHITE, stroke: DARK, width: 2 },
    ]),
  ];
}

const RING_R = 34;
/** stroke-dasharray c/8 c/8 on the circle: four arcs of an eighth of a turn, from its rightmost point. */
const RING_DASHES = [0, 1, 2, 3]
  .map((i) => arcPath(0, 0, RING_R, (i * Math.PI) / 2, (i * Math.PI) / 2 + Math.PI / 4))
  .join('');
const RING_SHINE = pathAbs(`M${-RING_R + 6} -8a12 8 -30 0 1 16 -14`);

function ring(x: number, y: number, frame: number, accent: string): Node {
  return group(x, y + Math.sin(frame * 0.04) * 18, frame * 0.6, [
    { type: 'path', d: circlePath(6, 8, RING_R + 4), stroke: alpha(BLACK, 0.12), width: 22 },
    { type: 'path', d: circlePath(0, 0, RING_R), stroke: WHITE, width: 22 },
    { type: 'path', d: RING_DASHES, stroke: accent, width: 22 },
    { type: 'path', d: RING_SHINE, stroke: alpha(WHITE, 0.7), width: 5, ...round },
  ]);
}

const DUCK: Node[] = [
  ellipse(4, 6, 28, 22, alpha(BLACK, 0.12)),
  ellipse(0, 6, 22, 28, '#fde047'),
  { type: 'path', d: pathAbs('M-14 8q-8 10 0 18M14 8q8 10 0 18'), stroke: '#eab308', width: 4, ...round },
  circle(0, -20, 15, '#facc15'),
  ellipse(0, -36, 8, 6, '#f97316'),
  circle(-6, -24, 3, DARK),
  circle(6, -24, 3, DARK),
];

function duck(x: number, y: number, rot: number, scale: number, frame: number): Node {
  const wobble = Math.sin(frame * 0.2 + x) * 3;
  return group(x, y, rot + wobble, DUCK, scale);
}

/** A mother duck and four ducklings paddling up the outer lane. */
function duckParade(frame: number): Node[] {
  const x = PX0 + LANE_W * 4.5;
  const span = PY1 - PY0 + 260;
  return [0, 1, 2, 3, 4].map((k) => {
    const y = PY1 + 60 - ((frame * 1.3 + span - k * 48) % span) + (k ? 0 : -14);
    const sway = Math.sin(frame * 0.08 + k * 0.9) * 10;
    return duck(x + sway, y + k * 0, sway * 0.6, k ? 0.62 : 1, frame);
  });
}

const FLAMINGO: Node[] = [
  ellipse(8, 12, 40, 52, alpha(BLACK, 0.12)),
  ellipse(0, 10, 36, 48, '#ff8fab'),
  ellipse(0, 18, 22, 30, '#ffb3c6'),
  { type: 'path', d: 'M0 -30C-30 -50 26 -70 6 -92', stroke: '#ff8fab', width: 16, ...round },
  circle(6, -96, 13, '#ff8fab'),
  fill(pathAbs('M12 -104l14 -6l-4 12z'), DARK),
  circle(2, -100, 2.5, DARK),
];

function flamingo(x: number, y: number, frame: number): Node {
  return group(x, y + Math.sin(frame * 0.025) * 70, Math.sin(frame * 0.04) * 10, FLAMINGO);
}

const LADDER: Node[] = (() => {
  const x = PX1 - 4;
  const rail = { stroke: '#e5e7eb', ...round };
  return [
    ...[150, 206].map((y): Node => ({
      type: 'path',
      d: pathAbs(`M${x + 52} ${y}H${x + 18}Q${x} ${y} ${x} ${y + 18}V${y + 40}`),
      ...rail,
      width: 9,
    })),
    {
      type: 'path',
      d: `M${x - 2} 176L${x - 26} 176M${x - 2} 196L${x - 26} 196`,
      ...rail,
      stroke: alpha('#e5e7eb', 0.6),
      width: 5,
    },
  ];
})();

const frond = (len: number) =>
  `M0 0C${len * 0.3} ${-len * 0.18} ${len * 0.7} ${-len * 0.16} ${len} 0C${len * 0.7} ${len * 0.12} ${len * 0.3} ${len * 0.14} 0 0Z`;
const FRONDS = Array.from({ length: 9 }, (_, i) => (i / 9) * 360);
const FROND = frond(130);
const FROND_RIB = 'M6 0L118 0';

/** The fronds turned about the origin, as one path: the shadow is one shape, not nine overlapping ones. */
const PALM_SHADOW = FRONDS.map((a) => {
  const rad = (a * Math.PI) / 180;
  const [c, s] = [Math.cos(rad), Math.sin(rad)];
  return FROND.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => {
    const [px, py] = [+x, +y];
    return `${px * c - py * s} ${px * s + py * c}`;
  });
}).join('');

function palm(x: number, y: number, frame: number): Node[] {
  return [
    group(x + 30, y + 34, 0, [fill(PALM_SHADOW, alpha(BLACK, 0.14))]),
    group(x, y, Math.sin(frame * 0.03) * 5, [
      ...FRONDS.map((a, i) =>
        group(0, 0, a + Math.sin(frame * 0.06 + i) * 3, [
          fill(FROND, i % 2 ? '#2f9e44' : '#3fb950'),
          { type: 'path', d: FROND_RIB, stroke: '#1f6f30', width: 2.5 },
        ]),
      ),
      circle(-8, -6, 10, '#7c4a1e'),
      circle(8, -4, 10, '#8b5a2b'),
      circle(0, 8, 10, '#6b3f17'),
    ]),
  ];
}

const leaf = (len: number) =>
  `M0 0C${len * 0.2} ${-len * 0.45} ${len * 0.8} ${-len * 0.45} ${len} 0C${len * 0.8} ${len * 0.45} ${len * 0.2} ${len * 0.45} 0 0Z`;
const LEAF_CLUSTER: Node[] = [
  fill(leaf(170), '#2d6a4f'),
  group(0, 0, 28, [fill(leaf(130), '#40916c')]),
  group(0, 0, -30, [fill(leaf(120), '#1b4332')]),
  { type: 'path', d: 'M6 0L160 0', stroke: alpha('#95d5b2', 0.6), width: 3 },
];
const LEAF_SPOTS: [number, number, number][] = [
  [0, 0, 30],
  [W, 0, 150],
  [0, H, -40],
  [W, H, 200],
  [0, H * 0.45, 0],
];

function leaves(frame: number): Node[] {
  return LEAF_SPOTS.map(([x, y, a], i) => group(x, y, a + Math.sin(frame * 0.05 + i) * 4, LEAF_CLUSTER));
}

const FLAKES = (() => {
  const r = seeded(21);
  return Array.from({ length: 60 }, () => [r() * W, r() * H, 2.5 + r() * 4, r() * 6.28] as const);
})();

function snow(frame: number): Node[] {
  const out: Node[] = [];
  for (let k = 0; k < 3; k++) {
    const p = ((frame * 0.6 + k * 60) % 180) / 180;
    const y = PY1 - 40 - p * (PY1 - PY0);
    const x = PX0 + 80 + k * 180;
    // q20 -30 0 -60 t0 -60: the smooth curve's control point is the first one reflected.
    out.push({
      type: 'path',
      d: `M${x} ${y}Q${x + 20} ${y - 30} ${x} ${y - 60}Q${x - 20} ${y - 90} ${x} ${y - 120}`,
      stroke: alpha(WHITE, 0.25 * Math.sin(p * Math.PI)),
      width: 14,
      ...round,
    });
  }
  for (const [x, y, r, ph] of FLAKES)
    out.push(
      circle((x + Math.sin(frame * 0.05 + ph) * 14 + W) % W, (y + frame * (0.9 + r * 0.2)) % H, r, alpha(WHITE, 0.9)),
    );
  return out;
}

// ---------- the swimmer ----------

const REST_BUBBLE = pathAbs(
  'M40 -120h110a18 18 0 0 1 18 18v26a18 18 0 0 1 -18 18h-80l-22 16l5 -16h-13a18 18 0 0 1 -18 -18v-26a18 18 0 0 1 18 -18z',
);
const UNDER_ARM = mix(SKIN, UNDERWATER, 0.4);

/**
 * The swimmer at (x, y) facing `rot` degrees (0 is up the screen), squashed along the body mid-tumble, with
 * the REST bubble beside them on rests (which turns back with them, so it is only moved).
 */
function swimmer(
  kit: VenueInput['kit'],
  {
    x,
    y,
    rot,
    turning,
    frame,
    resting,
    cap,
  }: { x: number; y: number; rot: number; turning: number; frame: number; resting: boolean; cap: string },
): Node[] {
  const phase = resting ? 0.25 : (frame % STROKE_FRAMES) / STROKE_FRAMES;
  const curl = 1 - 0.45 * turning;
  const bob = resting ? Math.sin(frame * 0.1) * 4 : 0;

  /** Hand position for one arm at stroke phase p; side -1 left, 1 right. */
  const hand = (p: number, side: number) => {
    if (resting) return { x: side * 34, y: 20, above: false };
    if (p < 0.5) {
      const u = p / 0.5;
      return { x: side * (16 + 12 * Math.sin(u * Math.PI)), y: -96 + u * 128, above: false };
    }
    const u = (p - 0.5) / 0.5;
    return { x: side * (30 + 26 * Math.sin(u * Math.PI)), y: 32 - u * 128, above: true };
  };
  const arms = [
    { side: -1, h: hand(phase, -1) },
    { side: 1, h: hand((phase + 0.5) % 1, 1) },
  ];
  const kick = resting ? 0 : Math.sin(frame * 0.7) * 6;
  const body: Node[] = [];
  if (!resting) {
    // The wake and the bubbles, at half strength as one layer (the bubbles can overlap).
    const wake: Node[] = [
      { type: 'path', d: 'M-26 -10L-90 150M26 -10L90 150', stroke: alpha(WHITE, 0.35), width: 5, ...round },
    ];
    for (let k = 0; k < 5; k++) {
      const p = ((frame * 0.9 + k * 9) % 45) / 45;
      wake.push(circle(Math.sin(k * 2.3 + frame * 0.1) * 14, 96 + p * 90, 8 - p * 5, alpha(WHITE, 0.8 * (1 - p))));
    }
    body.push({ type: 'group', opacity: 0.5, children: wake });
  }
  for (const a of arms)
    if (!a.h.above)
      body.push({ type: 'path', d: linePath(a.side * 24, -10, a.h.x, a.h.y), stroke: UNDER_ARM, width: 14, ...round });
  body.push({
    type: 'path',
    d: `M-9 42L${-12 - kick} 96M9 42L${12 + kick} 96`,
    stroke: SKIN,
    width: 15,
    ...round,
  });
  if (!resting)
    body.push(
      circle(-12 - kick, 104, 9 + Math.max(0, kick), alpha(WHITE, 0.6)),
      circle(12 + kick, 104, 9 + Math.max(0, -kick), alpha(WHITE, 0.6)),
    );
  body.push(
    ellipse(0, 10, 27, 40, SKIN),
    fill('M-22 22Q0 30 22 22L18 50Q0 60 -18 50Z', kit.t.accent),
    ellipse(0, -34, 20, 22, cap),
    { type: 'path', d: 'M-16 -46Q0 -56 16 -46', stroke: mix(cap, WHITE, 0.5), width: 4, ...round },
    { type: 'path', d: 'M-20 -40L20 -40', stroke: DARK, width: 4 },
    ellipse(-8, -44, 6, 4, DARK),
    ellipse(8, -44, 6, 4, DARK),
  );
  for (const a of arms)
    if (a.h.above)
      body.push(
        { type: 'path', d: linePath(a.side * 24, -10, a.h.x, a.h.y), stroke: SKIN, width: 16, ...round },
        circle(a.h.x, a.h.y + 18, 4, alpha(WHITE, 0.8)),
      );
  const out: Node[] = [{ type: 'group', x, y: y + bob, rotate: rot, scale: 1, scaleY: curl, children: body }];
  if (resting) {
    out.push({
      type: 'group',
      x,
      y: y + bob,
      children: [
        { type: 'path', d: REST_BUBBLE, fill: WHITE, stroke: DARK, width: 4 },
        textBox('REST', {
          face: kit.display('heavy'),
          size: kit.fs(32),
          fill: DARK,
          left: 104 - 80,
          right: 104 + 80,
          y: -80,
          align: 'center',
        }),
      ],
    });
  }
  return out;
}

// ---------- the scene ----------

/** Pool swim, cartoon edition: the pool from above, the swimmer up and down the middle lane. */
export function cartoonPool({ kit, poolLength }: VenueInput): Venue {
  const t = kit.t;
  const pool = t.pool!;
  const has = (p: PoolDecor['props'][number]) => pool.props.includes(p);
  const under: Node[] = [...deck(pool), ...(has('lounger') ? lounger(74, 500, t.accent) : [])];
  const edge = [...coping(pool), ...waterFloor(pool)];
  const lights = has('lights') ? poolLights() : [];
  const sx = PX0 + LANE_W * (SWIM_LANE + 0.5);

  return ({ frame, state, resting }) => {
    const s = cartoonSwimmer(state.dist, poolLength);
    const children: Node[] = [...under];
    if (has('umbrella')) children.push(...umbrella(76, 170, frame, t.accent));
    children.push(...edge, ...waterTop(pool, frame, poolLength), ...lights);
    if (has('ring')) children.push(ring(PX0 + LANE_W * 0.5, 250, frame, t.accent));
    if (has('duck'))
      children.push(
        duck(PX0 + LANE_W * 4.5, 420 + Math.sin(frame * 0.03) * 60, Math.sin(frame * 0.05) * 14 - 10, 1, frame),
      );
    if (has('ducks')) children.push(...duckParade(frame));
    if (has('flamingo')) children.push(flamingo(PX0 + LANE_W * 4.4, 300, frame));
    children.push(...swimmer(kit, { x: sx, y: s.y, rot: s.rot, turning: s.turning, frame, resting, cap: pool.cap }));
    if (has('ladder')) children.push(...LADDER);
    if (has('palm')) children.push(...palm(866, 610, frame));
    if (has('leaves')) children.push(...leaves(frame));
    if (has('snow')) children.push(...snow(frame));
    // The card: the SVG's viewport with its corners painted in the page colour, as a rounded clip.
    return [
      { type: 'group', clip: { rect: [X0, Y0, W, H, CORNER] }, children: [{ type: 'group', x: X0, y: Y0, children }] },
    ];
  };
}
