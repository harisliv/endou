// The cartoon indoor ride as a draw list (packages/story scenes/Room.tsx): a little rider spinning on a trainer in
// a room, pedalling faster when the power goes up, with the ride's graph on the wall TV. The room's own art (sky,
// furniture, skin, the bike's parts) keeps the fixed colours the Remotion scene paints with; the theme's room decor
// picks the walls, floor, window, wall art, props, bike, kit and helmet.
//
// Everything static (walls, boards, window extras, wall art, the bike's fixed parts) is laid out once per story;
// a frame moves the sky, the lights, the plants, the fan, the TV's graph and the rider.

import { joint, METRIC_UNIT, rideMotion, seriesAt } from '@endou/core/story/ride';
import type { RoomDecor } from '@endou/core/story/themes';
import { WIDTH } from '@endou/core/story/timeline';
import { seeded } from '@endou/core/story/venues';
import { circlePath, linePath, roundRectPath, type Node, type Paint, type Text } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { alpha, mix } from '../../shell';
import { dashPath, ellipsePath } from '../../shapes';
import { textBox } from '../../text';
import { deg, glowEllipse, rotateAround, type Venue, type VenueInput } from './venue';

/** The room card on screen. */
const X0 = 72;
const Y0 = 500;
const W = WIDTH - X0 * 2;
const H = 720;
const FLOOR = 520;
const GROUND = 664;
/** The card's rounded corners (Remotion paints the page colour over them). */
const CORNER = 44;

// Bike geometry, in room coordinates.
const WHEEL = 86;
const AXLE_Y = 562;
const REAR = { x: 290, y: AXLE_Y };
const FRONT = { x: 616, y: AXLE_Y };
const BB = { x: 420, y: AXLE_Y + 22 };
const CRANK = 44;
const SEAT = { x: BB.x - 58, y: BB.y - 196 };
const HEAD_TOP = { x: FRONT.x - 62, y: AXLE_Y - 172 };
const HEAD_LOW = { x: FRONT.x - 42, y: AXLE_Y - 100 };
const HANDS = { x: HEAD_TOP.x + 48, y: HEAD_TOP.y - 4 };
const HIP = { x: SEAT.x - 4, y: SEAT.y - 30 };
const THIGH = 138;
const SHIN = 138;

// The scene's own art colours, as the Remotion scene paints them.
const WHITE = '#ffffff';
const BLACK = '#000000';
const DARK = '#1f2937';
const OUTLINE = '#2a1d17';
const SHORTS = '#1f2937';

type Pt = { x: number; y: number };

const line = (...pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
const round = { cap: 'round', join: 'round' } as const;
const rect = (x: number, y: number, w: number, h: number, fill: Paint, r = 0): Node => ({
  type: 'rect',
  x,
  y,
  w,
  h,
  ...(r ? { r } : {}),
  fill,
});
const disc = (cx: number, cy: number, r: number, fill: Paint): Node => ({
  type: 'path',
  d: circlePath(cx, cy, r),
  fill,
});
const ring = (cx: number, cy: number, r: number, stroke: Paint, width: number): Node => ({
  type: 'path',
  d: circlePath(cx, cy, r),
  stroke,
  width,
});
const oval = (cx: number, cy: number, rx: number, ry: number, fill: Paint): Node => ({
  type: 'path',
  d: ellipsePath(cx, cy, rx, ry),
  fill,
});
const translate = (x: number, y: number, children: Node[]): Node => ({ type: 'group', x, y, children });

// ---------- walls and floor ----------

function walls(room: RoomDecor): Node[] {
  const floorLine = mix(room.floor, BLACK, 0.18);
  const vp = { x: W / 2, y: 250 };
  let boards = '';
  for (let xb = -500; xb <= W + 500; xb += 120) {
    const at = (y: number) => vp.x + ((xb - vp.x) * (y - vp.y)) / (H - vp.y);
    boards += `M${at(FLOOR).toFixed(1)} ${FLOOR}L${at(H).toFixed(1)} ${H}`;
  }
  const out: Node[] = [rect(0, 0, W, FLOOR, room.wall)];
  if (room.wainscot !== room.wall)
    out.push(rect(0, 372, W, FLOOR - 372, room.wainscot), rect(0, 366, W, 10, mix(room.wainscot, WHITE, 0.35)));
  out.push(
    rect(0, FLOOR, W, H - FLOOR, room.floor),
    { type: 'path', d: boards, stroke: floorLine, width: 3 },
    rect(0, FLOOR + 70, W, 3, alpha(floorLine, 0.5)),
    rect(0, FLOOR + 160, W, 3, alpha(floorLine, 0.5)),
    rect(0, FLOOR - 14, W, 16, mix(room.wall, BLACK, 0.28)),
  );
  return out;
}

// ---------- the window ----------

const SKY: Record<RoomDecor['window'], [string, string]> = {
  day: ['#7cc8ff', '#d8f1ff'],
  sunset: ['#5b3a8c', '#ffa26b'],
  night: ['#0a1240', '#28407e'],
  rain: ['#5d7088', '#9cb0c6'],
  snow: ['#b9c9da', '#eef3f8'],
  city: ['#0a0f2c', '#2b2252'],
};

function cloud(x: number, y: number, s: number, color = WHITE): Node {
  return {
    type: 'group',
    x,
    y,
    scale: s,
    children: [disc(0, 0, 20, color), disc(26, -12, 26, color), disc(54, 0, 20, color), rect(0, 0, 54, 20, color)],
  };
}

/** A potted plant, its leaves swaying with the frame. */
function plant() {
  const leaves = [-70, -40, -12, 14, 42, 70, -90, 90].map((a, i) => {
    const len = i > 5 ? 70 : 96 - Math.abs(a) * 0.3;
    return {
      a,
      leaf: {
        type: 'path',
        d: pathAbs(
          `M0 0C${len * 0.3} -${len * 0.22} ${len * 0.75} -${len * 0.2} ${len} 0C${len * 0.75} ${len * 0.2} ${len * 0.3} ${len * 0.22} 0 0Z`,
        ),
        fill: i % 2 ? '#2f7a45' : '#3f9b5a',
      } as Node,
      vein: { type: 'path', d: linePath(4, 0, len * 0.9, 0), stroke: '#205c33', width: 2 } as Node,
    };
  });
  const pot: Node[] = [
    { type: 'path', d: pathAbs('M-40 -80H40L30 0H-30Z'), fill: '#c8693f' },
    rect(-46, -90, 92, 16, '#d97a4d', 4),
  ];
  return (x: number, y: number, scale: number, frame: number): Node => ({
    type: 'group',
    x,
    y,
    scale,
    children: [
      ...leaves.map(({ a, leaf, vein }, i): Node => ({
        type: 'group',
        x: 0,
        y: -78,
        rotate: a - 90 + Math.sin(frame * 0.05 + i) * 4,
        children: [leaf, vein],
      })),
      ...pot,
    ],
  });
}

function windowView(room: RoomDecor, drawPlant: ReturnType<typeof plant>) {
  const x = 46;
  const y = 64;
  const w = 250;
  const h = 260;
  const frameColor = mix(room.wall, WHITE, 0.75);
  const [top, bottom] = SKY[room.window];
  const r = seeded(11);
  const stars = Array.from({ length: 26 }, () => [r() * w, r() * h * 0.8, r() * 6.28] as const);
  const drops = Array.from({ length: 34 }, () => [r() * w, r() * h, 0.6 + r() * 0.6] as const);
  const flakes = Array.from({ length: 30 }, () => [r() * w, r() * h, 2 + r() * 3.5, r() * 6.28] as const);
  const buildings: { x: number; w: number; h: number; lit: boolean[] }[] = [];
  for (let bx = -10; bx < w;) {
    const bw = 34 + r() * 40;
    const bh = 70 + r() * 150;
    buildings.push({ x: bx, w: bw, h: bh, lit: Array.from({ length: 40 }, () => r() > 0.55) });
    bx += bw + 4;
  }
  const curtain = mix(room.wall, BLACK, 0.22);
  const hill = (d: string, fill: string): Node => ({ type: 'path', d: pathAbs(d), fill });
  const drop = pathAbs('M0 0l-5 18');

  const sky: Node = {
    type: 'rect',
    x: 0,
    y: 0,
    w,
    h,
    fill: {
      linear: [0, 0, 0, h],
      stops: [
        [0, top],
        [1, bottom],
      ],
    },
  };
  const glare: Node = {
    type: 'path',
    d: pathAbs(`M-20 ${h * 0.75}L${w * 0.55} -20L${w * 0.7} -20L-20 ${h * 0.95}Z`),
    fill: alpha(WHITE, 0.1),
  };
  const sill: Node[] = [
    rect(x + w / 2 - 5, y, 10, h, frameColor),
    rect(x, y + h / 2 - 5, w, 10, frameColor),
    rect(x - 26, y + h + 10, w + 52, 16, mix(frameColor, BLACK, 0.08), 4),
  ];
  if (room.window === 'snow')
    sill.push({ type: 'path', d: pathAbs(`M${x - 20} ${y + h + 12}q40 -14 80 -4t90 -6t100 4v6h-270z`), fill: WHITE });
  const curtains: Node[] = [
    { type: 'path', d: pathAbs(`M${x - 34} ${y - 26}h70c-6 90 -2 200 10 ${h + 40}h-80z`), fill: curtain },
    { type: 'path', d: pathAbs(`M${x + w + 34} ${y - 26}h-70c6 90 2 200 -10 ${h + 40}h80z`), fill: curtain },
    rect(x - 50, y - 34, w + 100, 10, mix(curtain, BLACK, 0.3), 5),
  ];

  return (frame: number): Node[] => {
    const view: Node[] = [sky];
    switch (room.window) {
      case 'day':
        view.push(
          disc(190, 70, 30, '#ffd166'),
          disc(190, 70, 44, alpha('#ffd166', 0.25)),
          cloud(((frame * 0.5) % (w + 160)) - 80, 120, 1),
          cloud(((frame * 0.3 + 150) % (w + 160)) - 80, 190, 0.75),
          hill(`M0 ${h}L0 ${h - 40}Q60 ${h - 80} 120 ${h - 46}T${w} ${h - 52}V${h}Z`, '#7bc47f'),
        );
        break;
      case 'sunset':
        view.push(
          disc(120, h - 50, 56, '#ffd27a'),
          disc(120, h - 50, 80, alpha('#ffd27a', 0.25)),
          hill(`M0 ${h}L0 ${h - 36}Q70 ${h - 70} 140 ${h - 40}T${w} ${h - 46}V${h}Z`, '#4b2a5c'),
          cloud(((frame * 0.25) % (w + 160)) - 80, 70, 0.8, '#ffc2a8'),
        );
        break;
      case 'night':
      case 'city':
        for (const [sx, sy, ph] of stars)
          view.push(disc(sx, sy, 1.8, alpha(WHITE, 0.3 + 0.6 * (0.5 + 0.5 * Math.sin(frame * 0.15 + ph)))));
        if (room.window === 'night')
          view.push(
            disc(170, 80, 34, '#fef3c7'),
            disc(184, 70, 30, top),
            hill(`M0 ${h}L0 ${h - 30}Q80 ${h - 64} 160 ${h - 34}T${w} ${h - 40}V${h}Z`, '#0b1638'),
          );
        else
          buildings.forEach((b, i) => {
            view.push(rect(b.x, h - b.h, b.w, b.h, i % 2 ? '#141a38' : '#1b2148'));
            b.lit.forEach((on, k) => {
              const col = k % 3;
              const row = Math.floor(k / 3);
              const wy = h - b.h + 12 + row * 18;
              if (wy > h - 8) return;
              const blink = on !== (frame + i * 37 + k * 13) % 240 < 6;
              if (blink) view.push(rect(b.x + 7 + col * ((b.w - 14) / 3), wy, 7, 9, alpha('#ffd36e', 0.85)));
            });
          });
        break;
      case 'rain':
        view.push(cloud(20, 40, 1.2, '#7d8ea3'), cloud(150, 60, 1, '#8597ac'));
        for (const [dx, dy, sp] of drops) {
          const yy = ((dy + frame * 14 * sp) % (h + 40)) - 20;
          const xx = (dx - frame * 3 * sp) % w;
          view.push(
            translate((xx + w) % w, yy, [
              { type: 'path', d: drop, stroke: alpha('#e6f0ff', 0.65), width: 2.5, cap: 'round' },
            ]),
          );
        }
        break;
      case 'snow':
        view.push(hill(`M0 ${h}L0 ${h - 34}Q70 ${h - 58} 130 ${h - 36}T${w} ${h - 42}V${h}Z`, WHITE));
        for (const [fx, fy, fr, ph] of flakes)
          view.push(
            disc(
              (fx + Math.sin(frame * 0.05 + ph) * 12 + w) % w,
              ((fy + frame * (0.8 + fr * 0.25)) % (h + 10)) - 5,
              fr,
              WHITE,
            ),
          );
        break;
    }
    view.push(glare);
    const out: Node[] = [
      rect(x - 16, y - 16, w + 32, h + 32, frameColor, 8),
      { type: 'group', x, y, clip: { rect: [0, 0, w, h] }, children: view },
      ...sill,
    ];
    if (room.plants > 2) out.push(drawPlant(x + 42, y + h + 10, 0.42, frame + 40));
    out.push(...curtains);
    return out;
  };
}

// ---------- string lights, wall art, the TV ----------

function stringLights(palette: string[]) {
  const pts: Pt[] = [];
  for (let x = 10; x <= W - 10; x += 8) pts.push({ x, y: 18 + 34 * (1 - ((x - W / 2) / (W / 2)) ** 2) });
  const bulbs = pts.filter((_, i) => i % 6 === 3);
  const wire: Node = { type: 'path', d: line(...pts), stroke: '#2b2b2b', width: 2.5 };
  return (frame: number): Node[] => [
    wire,
    ...bulbs.flatMap((b, i): Node[] => {
      const on = 0.55 + 0.45 * Math.sin(frame * 0.2 + i * 1.7);
      const c = palette[i % palette.length];
      return [disc(b.x, b.y + 10, 16, alpha(c, 0.25 * on)), oval(b.x, b.y + 10, 6, 8, alpha(c, 0.6 + 0.4 * on))];
    }),
  ];
}

/** Directions a stroke is drawn in around filled glyphs (see `neonSign`). */
const AROUND = 20;

/**
 * The neon sign: its text stroked twice in the accent (a wide faint glow, a narrower brighter one) under the
 * text filled near white, flickering now and then. Text in the draw list is only filled, so each stroke of
 * width w is the filled text drawn again at offsets on a circle of radius w / 2, in one group at the stroke's
 * opacity: the same band round each glyph (a round-joined stroke's outer edge), and the fill on top hides
 * what lies inside the glyphs.
 */
function neonSign(input: VenueInput, room: RoomDecor) {
  const { kit } = input;
  const t = kit.t;
  const x = 336;
  const y = 92;
  const text = room.neon ?? 'RIDE';
  const size = kit.fs(text.length > 6 ? 54 : 70);
  const glow = t.accent;
  const cx = x + 90;
  const base = (fill: string) =>
    textBox(text, {
      face: kit.display('bold'),
      size,
      fill,
      left: cx - 260,
      right: cx + 260,
      y: y + 92,
      align: 'center',
    });
  const stroke = (width: number, opacity: number): Node => {
    const t0: Text = base(glow);
    const r = width / 2;
    const copies: Node[] = [t0];
    for (let k = 0; k < AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      const dx = r * Math.cos(a);
      const dy = r * Math.sin(a);
      copies.push({ ...t0, x: t0.x + dx, y: t0.y + dy, box: [t0.box![0] + dx, t0.box![1] + dx] });
    }
    return { type: 'group', opacity, children: copies };
  };
  const sign: Node[] = [stroke(14, 0.18), stroke(6, 0.5), base(mix(glow, WHITE, 0.7))];
  return (frame: number): Node[] => {
    const flicker = frame % 97 < 3 || frame % 211 < 2 ? 0.35 : 1;
    return flicker >= 1 ? sign : [{ type: 'group', opacity: flicker, children: sign }];
  };
}

function wallArt(input: VenueInput, room: RoomDecor) {
  const t = input.kit.t;
  const x = 336;
  const y = 92;
  const w = 150;
  const h = 132;
  if (room.wallArt === 'neon') return neonSign(input, room);
  if (room.wallArt === 'pegboard') {
    let holes = '';
    for (let hy = y + 10; hy < y + h + 40; hy += 18)
      for (let hx = x + 10; hx < x + w + 30; hx += 18) holes += circlePath(hx, hy, 2.6);
    const board: Node[] = [
      rect(x - 10, y - 10, w + 40, h + 50, '#c9a27c', 4),
      { type: 'path', d: holes, fill: '#7a5a3c' },
      ring(x + 50, y + 70, 42, '#222222', 11),
      ring(x + 50, y + 70, 34, '#555555', 2),
      { type: 'path', d: pathAbs(`M${x + 120} ${y + 20}l14 0l0 90l-14 0z`), fill: '#9ca3af' },
      disc(x + 127, y + 18, 14, '#9ca3af'),
      disc(x + 127, y + 14, 6, '#c9a27c'),
      rect(x + 150, y + 30, 18, 84, t.accent, 6),
    ];
    return () => board;
  }
  const frameColor = mix(room.wall, BLACK, 0.55);
  const art: Node[] = [rect(x - 10, y - 10, w + 20, h + 20, frameColor, 4), rect(x, y, w, h, '#fdfbf6')];
  if (room.wallArt === 'peak')
    art.push(
      rect(x, y, w, h, '#cfe8ff'),
      disc(x + 110, y + 36, 14, '#ffb703'),
      {
        type: 'path',
        d: `M${x} ${y + h}L${x + 52} ${y + 46}L${x + 86} ${y + 84}L${x + 108} ${y + 62}L${x + w} ${y + h}Z`,
        fill: '#4a6fa5',
      },
      {
        type: 'path',
        d: `M${x + 52} ${y + 46}L${x + 38} ${y + 61}L${x + 52} ${y + 56}L${x + 63} ${y + 64}L${x + 70} ${y + 64}Z`,
        fill: WHITE,
      },
      {
        type: 'path',
        d: `M${x} ${y + h}L${x + 40} ${y + 100}L${x + 90} ${y + 118}L${x + w} ${y + 96}L${x + w} ${y + h}Z`,
        fill: '#2f855a',
      },
    );
  if (room.wallArt === 'stripes')
    ['#3b82f6', '#ef4444', '#111111', '#facc15', '#22c55e'].forEach((c, i) =>
      art.push(rect(x, y + 30 + i * 16, w, 16, c)),
    );
  if (room.wallArt !== 'sun') return () => art;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const sun: Node[] = [
    ...Array.from({ length: 12 }, (_, i) => rotateAround(i * 30, cx, cy, [rect(cx - 4, y + 10, 8, 30, '#f59e0b', 4)])),
    disc(cx, cy, 30, '#fbbf24'),
  ];
  return (frame: number): Node[] => [...art, rotateAround(frame * 0.4, cx, cy, sun)];
}

/** The wall TV plays the ride's own graph, like a training app would. */
function tv(input: VenueInput) {
  const { kit, series, metric } = input;
  const accent = kit.t.accent;
  const x = 600;
  const y = 66;
  const w = 290;
  const h = 176;
  const pad = 22;
  const sx = x + pad;
  const sy = y + pad + 22;
  const sw = w - pad * 2;
  const sh = h - pad * 2 - 26;
  const t0 = series[0]?.t ?? 0;
  const t1 = series[series.length - 1]?.t ?? 1;
  const top = Math.max(1, ...series.map((s) => s.v)) * 1.1;
  const px = (ts: number) => sx + ((ts - t0) / (t1 - t0 || 1)) * sw;
  const py = (v: number) => sy + sh - (v / top) * sh;
  const all = series.map((s, i) => `${i ? 'L' : 'M'}${px(s.t).toFixed(1)} ${py(s.v).toFixed(1)}`).join('');
  const label = `LIVE ${metric ? `· ${METRIC_UNIT[metric].toUpperCase()}` : ''}`.trimEnd();
  const set: Node[] = [
    rect(x + w / 2 - 30, y + h, 60, 10, '#2b2b2b'),
    rect(x, y, w, h, '#15171c', 14),
    rect(x + 8, y + 8, w - 16, h - 16, '#0b1020', 8),
  ];
  const text = textBox(label, {
    face: kit.body(600),
    size: 18,
    tracking: 0.12,
    fill: '#94a3b8',
    left: x + 40,
    right: x + w - 12,
    y: y + 37,
  });
  const graph: Node[] = all ? [{ type: 'path', d: all, stroke: alpha(WHITE, 0.12), width: 3 }] : [];
  return (frame: number, t: number): Node[] => {
    const done = series.filter((s) => s.t <= t);
    const now = seriesAt(series, t);
    const shown =
      done.map((s, i) => `${i ? 'L' : 'M'}${px(s.t).toFixed(1)} ${py(s.v).toFixed(1)}`).join('') +
      (now !== null && done.length ? `L${px(t).toFixed(1)} ${py(now).toFixed(1)}` : '');
    const out: Node[] = [...set, disc(x + 26, y + 30, 6, frame % 30 < 18 ? '#ef4444' : alpha('#ef4444', 0.25)), text];
    out.push(...graph);
    if (shown)
      out.push(
        {
          type: 'path',
          d: `${shown}L${px(t).toFixed(1)} ${sy + sh}L${px(t0).toFixed(1)} ${sy + sh}Z`,
          fill: alpha(accent, 0.18),
        },
        { type: 'path', d: shown, stroke: accent, width: 4, ...round },
      );
    if (now !== null)
      out.push({ type: 'path', d: circlePath(px(t), py(now), 7), fill: accent, stroke: WHITE, width: 3 });
    return out;
  };
}

// ---------- disco, lamp, rug, fan ----------

function disco(palette: string[]) {
  const cx = 540;
  const cy = 34;
  const r = seeded(3);
  const spots = Array.from({ length: 26 }, (_, i) => ({
    a: r() * 6.28,
    rx: 120 + r() * 360,
    ry: 60 + r() * 200,
    c: i,
  }));
  const ball: Node[] = [
    { type: 'path', d: linePath(cx, 0, cx, cy - 26), stroke: '#d4d4d8', width: 2 },
    disc(cx, cy, 28, '#cbd5e1'),
    ...Array.from({ length: 5 }, (_, i): Node => ({
      type: 'path',
      d: ellipsePath(cx, cy, 28, 6 + i * 6),
      stroke: alpha('#64748b', 0.6),
      width: 1.2,
    })),
  ];
  return (frame: number): Node[] => [
    ...spots.map((s) => {
      const a = s.a + frame * 0.035;
      return disc(
        W / 2 + Math.cos(a) * s.rx,
        300 + Math.sin(a) * s.ry * 0.7,
        9,
        alpha(palette[s.c % palette.length], 0.5),
      );
    }),
    ...ball,
    ...Array.from({ length: 4 }, (_, i) => {
      const a = frame * 0.05 + i * 1.6;
      return disc(cx + Math.cos(a) * 16, cy + Math.sin(a * 1.3) * 14, 4, alpha(WHITE, 0.9));
    }),
  ];
}

function lamp() {
  const x = 860;
  const stand: Node[] = [
    rect(x - 4, 300, 8, GROUND - 300, '#3f3f46'),
    oval(x, GROUND, 34, 8, '#3f3f46'),
    { type: 'path', d: `M${x - 44} 300L${x - 28} 252L${x + 28} 252L${x + 44} 300Z`, fill: '#fde68a' },
  ];
  return (frame: number): Node[] => {
    const flick = 0.92 + 0.08 * Math.sin(frame * 0.3);
    return [glowEllipse(x, 330, 170, 150, alpha('#ffd58a', 0.55 * flick), alpha('#ffd58a', 0)), ...stand];
  };
}

function rug(color: string): Node[] {
  return [
    oval(450, GROUND + 6, 330, 34, color),
    {
      type: 'path',
      d: dashPath(ellipsePath(450, GROUND + 6, 300, 26), [14, 10]),
      stroke: mix(color, WHITE, 0.4),
      width: 4,
    },
  ];
}

function fan() {
  const x = 780;
  const y = 468;
  const gustPath = pathAbs('M0 0q-20 -10 -40 0t-40 0');
  const stand: Node[] = [
    rect(x - 5, y, 10, GROUND - y, '#9ca3af'),
    oval(x, GROUND, 40, 9, '#6b7280'),
    disc(x, y, 62, alpha('#e5e7eb', 0.35)),
  ];
  const blades = [0, 120, 240].map((a) => rotateAround(a, x, y, [oval(x, y - 30, 16, 30, alpha('#93c5fd', 0.9))]));
  const cage: Node[] = [ring(x, y, 62, '#9ca3af', 4), disc(x, y, 10, '#6b7280')];
  return (crankTurns: number, effort: number, frame: number): Node[] => {
    const angle = crankTurns * 520;
    const gusts = [0, 1, 2].map((k): Node => {
      const p = ((frame * (2 + effort * 4) + k * 40) % 120) / 120;
      return translate(x - 70 - p * 150, y - 30 + k * 30, [
        {
          type: 'path',
          d: gustPath,
          stroke: alpha(WHITE, (1 - p) * 0.6 * (0.3 + effort)),
          width: 4,
          cap: 'round',
        },
      ]);
    });
    return [...gusts, ...stand, rotateAround(angle % 360, x, y, blades), ...cage];
  };
}

// ---------- the bike and the rider ----------

function wheel(c: Pt, room: RoomDecor) {
  let spokes = '';
  for (let i = 0; i < 8; i++)
    spokes += linePath(
      c.x,
      c.y,
      c.x + Math.cos((i * Math.PI) / 4) * (WHEEL - 10),
      c.y + Math.sin((i * Math.PI) / 4) * (WHEEL - 10),
    );
  const tyre: Node[] = [
    ring(c.x, c.y, WHEEL, '#1f2937', 13),
    ring(c.x, c.y, WHEEL - 9, mix(room.bike, WHITE, 0.55), 4),
  ];
  const hub = disc(c.x, c.y, 9, '#374151');
  return (angle: number, blur: number): Node[] => {
    const out: Node[] = [
      ...tyre,
      // The spokes meet only under the hub, so one path at the group's opacity looks the same.
      rotateAround(angle % 360, c.x, c.y, [
        { type: 'path', d: spokes, stroke: alpha('#cbd5e1', 1 - blur * 0.6), width: 2 },
      ]),
    ];
    if (blur > 0.05) out.push(ring(c.x, c.y, WHEEL * 0.55, alpha('#cbd5e1', blur * 0.25), WHEEL * 0.8));
    out.push(hub);
    return out;
  };
}

function rider(input: VenueInput, room: RoomDecor) {
  const kit = input.kit;
  const accent = kit.t.accent;
  const shade = (c: string) => mix(c, BLACK, 0.3);
  /** Cartoon outline, so skin and kit never melt into a wall of the same colour. */
  const stroke = (d: string, color: string, width: number): Node[] => [
    { type: 'path', d, stroke: OUTLINE, width: width + 7, ...round },
    { type: 'path', d, stroke: color, width, ...round },
  ];
  const rearWheel = wheel(REAR, room);
  const frontWheel = wheel(FRONT, room);
  const chainring = dashPath(circlePath(BB.x, BB.y, 30), [5, 4]);
  const trainer: Node[] = [
    {
      type: 'path',
      d: line({ x: REAR.x - 60, y: GROUND }, REAR, { x: REAR.x + 60, y: GROUND }),
      stroke: '#4b5563',
      width: 12,
      ...round,
    },
    rect(REAR.x - 76, GROUND - 6, 152, 12, '#374151', 6),
    disc(REAR.x + 12, AXLE_Y + WHEEL + 4, 12, '#6b7280'),
    rect(FRONT.x - 46, AXLE_Y + WHEEL - 2, 92, GROUND - (AXLE_Y + WHEEL - 2) + 6, '#374151', 8),
  ];
  const stays: Node = {
    type: 'path',
    d: `M${BB.x} ${BB.y - 30}L${REAR.x} ${REAR.y - 12}M${BB.x} ${BB.y + 30}L${REAR.x} ${REAR.y + 12}`,
    stroke: '#6b7280',
    width: 3,
  };
  const bikeFrame: Node[] = [
    { type: 'path', d: line(REAR, BB, SEAT, REAR), stroke: room.bike, width: 13, ...round },
    { type: 'path', d: line(SEAT, HEAD_TOP, HEAD_LOW, BB), stroke: room.bike, width: 15, ...round },
    {
      type: 'path',
      d: `M${HEAD_LOW.x} ${HEAD_LOW.y}Q${FRONT.x - 10} ${HEAD_LOW.y + 40} ${FRONT.x} ${FRONT.y}`,
      stroke: room.bike,
      width: 10,
      ...round,
    },
    rotateAround(35, BB.x + 39, BB.y - 48, [rect(BB.x + 30, BB.y - 70, 18, 44, accent, 8)]),
    {
      type: 'path',
      d: pathAbs(`M${HEAD_TOP.x} ${HEAD_TOP.y}L${HANDS.x} ${HANDS.y}q22 2 18 30q-4 18 -22 14`),
      stroke: DARK,
      width: 9,
      ...round,
    },
    {
      type: 'path',
      d: pathAbs(`M${SEAT.x - 44} ${SEAT.y - 12}q40 -12 74 0q-30 12 -74 0z`),
      fill: DARK,
      stroke: DARK,
      width: 8,
      join: 'round',
    },
  ];
  // The head and everything on it, around the head's centre.
  const face: Node[] = [
    { type: 'path', d: circlePath(0, 0, 42), fill: room.skin, stroke: OUTLINE, width: 4 },
    {
      type: 'path',
      d: pathAbs('M-46 -4A46 46 0 0 1 44 -14Q10 -10 -46 -4Z'),
      fill: room.helmet,
      stroke: OUTLINE,
      width: 4,
      join: 'round',
    },
    { type: 'path', d: 'M-30 -36Q4 -50 30 -34', stroke: mix(room.helmet, WHITE, 0.5), width: 6, cap: 'round' },
    { type: 'path', d: linePath(6, -12, 46, -12), stroke: DARK, width: 7, cap: 'round' },
    disc(24, 6, 5.5, DARK),
    disc(14, 22, 9, alpha('#fb7185', 0.45)),
  ];
  const smile: Node = { type: 'path', d: pathAbs('M22 24q8 7 16 0'), stroke: DARK, width: 3.5, cap: 'round' };
  const sweatDrop = pathAbs('M0 -9q7 9 0 14q-7 -5 0 -14z');
  const bubble: Node[] = [
    {
      type: 'path',
      d: pathAbs(
        'M40 -70h120a18 18 0 0 1 18 18v28a18 18 0 0 1 -18 18h-90l-24 18l6 -18h-12a18 18 0 0 1 -18 -18v-28a18 18 0 0 1 18 -18z',
      ),
      fill: WHITE,
      stroke: DARK,
      width: 4,
    },
    textBox('PHEW', {
      face: kit.display('heavy'),
      size: kit.fs(34),
      fill: DARK,
      left: 108 - 100,
      right: 108 + 100,
      y: -30,
      align: 'center',
    }),
  ];

  return (crank: number, turns: number, effort: number, frameNo: number, resting: boolean): Node[] => {
    const pedal = (a: number): Pt => ({ x: BB.x + Math.cos(a) * CRANK, y: BB.y + Math.sin(a) * CRANK });
    const near = pedal(crank);
    const far = pedal(crank + Math.PI);
    const kneeNear = joint(HIP, near, THIGH, SHIN, 1);
    const kneeFar = joint(HIP, far, THIGH, SHIN, 1);
    const rock = Math.sin(crank) * 3 * (0.4 + effort);
    const shoulder = { x: HIP.x + 132, y: HIP.y - 88 + rock * 0.4 };
    const head = { x: shoulder.x + 50, y: shoulder.y - 44 };
    const elbow = joint(shoulder, HANDS, 78, 80, -1);
    const wheelAngle = turns * 2.6 * 360;
    const blur = Math.max(0, effort - 0.45) * 1.6;
    const sweat = effort > 0.6 && !resting;
    const panting = effort > 0.75 && !resting;

    const out: Node[] = [
      ...trainer,
      // Far leg and pedal, behind the bike.
      ...stroke(line(HIP, kneeFar, far), shade(room.skin), 26),
      {
        type: 'path',
        d: line(HIP, { x: (HIP.x + kneeFar.x) / 2, y: (HIP.y + kneeFar.y) / 2 }),
        stroke: shade(SHORTS),
        width: 34,
        ...round,
      },
      rect(far.x - 22, far.y - 8, 40, 16, shade(room.kit), 8),
      { type: 'path', d: linePath(BB.x, BB.y, far.x, far.y), stroke: '#4b5563', width: 8, cap: 'round' },
      ...rearWheel(wheelAngle, blur),
      ...frontWheel(0, 0),
      // Drivetrain and frame.
      stays,
      rotateAround(deg(crank), BB.x, BB.y, [{ type: 'path', d: chainring, stroke: '#9ca3af', width: 5 }]),
      ...bikeFrame,
      // Rider.
      ...stroke(line(HIP, shoulder), room.kit, 58),
      {
        type: 'path',
        d: line({ x: HIP.x + 30, y: HIP.y - 18 }, { x: shoulder.x - 18, y: shoulder.y + 10 }),
        stroke: mix(room.kit, WHITE, 0.35),
        width: 8,
        ...round,
      },
      ...stroke(line(HIP, kneeNear, near), room.skin, 28),
      ...stroke(line(HIP, { x: HIP.x * 0.45 + kneeNear.x * 0.55, y: HIP.y * 0.45 + kneeNear.y * 0.55 }), SHORTS, 36),
      {
        type: 'path',
        d: roundRectPath(near.x - 22, near.y - 9, 42, 18, 9),
        fill: room.kit,
        stroke: DARK,
        width: 3,
      },
      { type: 'path', d: linePath(BB.x, BB.y, near.x, near.y), stroke: '#374151', width: 9, cap: 'round' },
      disc(BB.x, BB.y, 8, '#111827'),
      ...stroke(line(shoulder, elbow, HANDS), room.skin, 20),
      {
        type: 'path',
        d: line(shoulder, { x: (shoulder.x + elbow.x) / 2, y: (shoulder.y + elbow.y) / 2 }),
        stroke: room.kit,
        width: 26,
        ...round,
      },
      disc(HANDS.x, HANDS.y, 12, DARK),
    ];
    const headNodes: Node[] = [...face];
    if (panting) headNodes.push(oval(30, 26, 6, 8 + Math.sin(frameNo * 0.6) * 2, '#7f1d1d'));
    else headNodes.push(smile);
    out.push(translate(head.x, head.y, headNodes));
    if (sweat)
      for (let k = 0; k < 3; k++) {
        const p = ((frameNo + k * 11) % 33) / 33;
        const sx = head.x - 30 - p * 70;
        const sy = head.y - 20 - 34 * p + 140 * p * p;
        out.push(translate(sx, sy, [{ type: 'path', d: sweatDrop, fill: alpha('#60a5fa', 1 - p) }]));
      }
    if (resting) out.push(translate(head.x, head.y, bubble));
    return out;
  };
}

/** Indoor ride, cartoon edition: the rider on a trainer in the theme's room. */
export function trainerRoom(input: VenueInput): Venue {
  const { kit, tl, series } = input;
  const t = kit.t;
  const room = t.room;
  if (!room) throw new Error(`Theme ${t.id}: the cartoon room needs the theme's room decor.`);
  const motion = rideMotion(tl, series);
  const drawPlant = plant();
  const still = walls(room);
  const view = windowView(room, drawPlant);
  const lights = room.lights ? stringLights(t.palette) : null;
  const art = wallArt(input, room);
  const screen = tv(input);
  const ball = room.disco ? disco(t.palette) : null;
  const glow = room.lamp ? lamp() : null;
  const carpet = room.rug ? rug(room.rug) : [];
  const breeze = room.fan ? fan() : null;
  const bike = rider(input, room);

  return ({ frame, state, resting }) => {
    const f = Math.min(motion.effort.length - 1, Math.max(0, frame));
    const effort = motion.effort[f];
    const turns = motion.turns[f];
    const crank = turns * Math.PI * 2;
    const bob = Number((Math.sin(crank * 2) * 2.5 * (0.3 + effort)).toFixed(2));
    const children: Node[] = [...still, ...view(frame)];
    if (lights) children.push(...lights(frame));
    children.push(...art(frame), ...screen(frame, state.t));
    if (ball) children.push(...ball(frame));
    if (glow) children.push(...glow(frame));
    if (room.plants > 0) children.push(drawPlant(92, GROUND - 6, 1.15, frame));
    if (room.plants > 2) children.push(drawPlant(880, GROUND + 10, 0.8, frame + 20));
    children.push(...carpet, translate(0, bob, bike(crank, turns, effort, frame, resting)));
    if (breeze) children.push(...breeze(turns, effort, frame));
    // The card: the room in a rounded box (Remotion paints the page colour over its corners).
    return [{ type: 'group', x: X0, y: Y0, clip: { rect: [0, 0, W, H, CORNER] }, children }];
  };
}
