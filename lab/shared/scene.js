// The engine lab's test scene: a story-shaped frame, described as a plain draw list.
//
// This is the core idea of the engine: `sceneAt(frame)` is a pure function from a
// frame number to a list of nodes, with no DOM, canvas or framework. Every backend
// (Canvas 2D, CanvasKit, later Skia on a server) draws the same list, so the same
// frame should come out the same everywhere.
//
// Node =
//   | { type: 'group', x?, y?, scale?, rotate? (degrees), opacity? (0..1),
//       blend?: 'normal' | 'screen' | 'multiply' | 'plus',
//       blur?: number (px, Gaussian sigma = blur / 2),
//       clip?: { rect: [x, y, w, h, r] } | { d: string },
//       children: Node[] }
//     Transform order: translate(x, y), then rotate, then scale, around the origin.
//     opacity, blend and blur apply to the group as one composited layer.
//   | { type: 'rect', x, y, w, h, r?: number, fill: Paint }
//   | { type: 'path', d: string (SVG path data, absolute M/L/C/Q/Z only),
//       fill?: Paint, stroke?: Paint, width?: number,
//       cap?: 'butt' | 'round' | 'square', join?: 'miter' | 'round' | 'bevel' }
//   | { type: 'text', text, x, y, size (px), weight: 400 | 700, fill: Paint,
//       align?: 'left' | 'center' | 'right', tracking?: number (em, added after each glyph) }
//     y is the alphabetic baseline. The family is always the lab font (Barlow Condensed).
//   | { type: 'image', id: 'photo', x, y, w, h }
//     Pixels come from makeTestImage(), so every backend uploads the same bitmap.
//
// Paint = '#rrggbb' | '#rrggbbaa'
//       | { linear: [x0, y0, x1, y1], stops: [[offset, color], ...] }
//       | { radial: [cx, cy, r], stops: [[offset, color], ...] }

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const FRAMES = 900; // 30 s

export const FONT = {
  family: 'Barlow Condensed',
  files: { 400: 'assets/BarlowCondensed-Regular.ttf', 700: 'assets/BarlowCondensed-Bold.ttf' },
};

export const IMAGE = { id: 'photo', width: 480, height: 320 };

const INK = '#f4f7fb';
const DIM = '#f4f7fb99';
const ACCENT = '#4de1c1';
const HOT = '#ff6b4a';

// ---------- helpers ----------

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** 0 → 1 over [start, start + len) frames, eased. */
const enter = (frame, start, len, ease = easeOut) => ease((frame - start) / len);

const f1 = (n) => (Math.round(n * 10) / 10).toString();

function polyline(points, close = false) {
  if (points.length === 0) return '';
  let d = `M${f1(points[0][0])} ${f1(points[0][1])}`;
  for (let i = 1; i < points.length; i++) d += `L${f1(points[i][0])} ${f1(points[i][1])}`;
  return close ? d + 'Z' : d;
}

function circle(cx, cy, r) {
  // Four cubic arcs, so backends only need M/C/Z.
  const k = 0.5522847498 * r;
  return (
    `M${f1(cx + r)} ${f1(cy)}` +
    `C${f1(cx + r)} ${f1(cy + k)} ${f1(cx + k)} ${f1(cy + r)} ${f1(cx)} ${f1(cy + r)}` +
    `C${f1(cx - k)} ${f1(cy + r)} ${f1(cx - r)} ${f1(cy + k)} ${f1(cx - r)} ${f1(cy)}` +
    `C${f1(cx - r)} ${f1(cy - k)} ${f1(cx - k)} ${f1(cy - r)} ${f1(cx)} ${f1(cy - r)}` +
    `C${f1(cx + k)} ${f1(cy - r)} ${f1(cx + r)} ${f1(cy - k)} ${f1(cx + r)} ${f1(cy)}Z`
  );
}

// ---------- static data, built once ----------

const MAP = { x: 60, y: 360, w: 960, h: 1040, r: 48 };

/** A smooth loop of `n` points inside the map box, like a 42 km route. */
function buildRoute(n) {
  const pts = [];
  const cx = MAP.x + MAP.w / 2;
  const cy = MAP.y + MAP.h / 2;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = t * Math.PI * 2;
    const r = 1 + 0.18 * Math.sin(a * 3 + 0.6) + 0.08 * Math.sin(a * 7 + 1.3) + 0.03 * Math.sin(a * 23);
    pts.push([cx + Math.cos(a - Math.PI / 2) * 360 * r, cy + Math.sin(a - Math.PI / 2) * 420 * r]);
  }
  return pts;
}

/** Street-like polylines across the map box (deterministic). */
function buildStreets(count) {
  const rand = mulberry32(42);
  const streets = [];
  for (let i = 0; i < count; i++) {
    const horizontal = rand() < 0.5;
    const pts = [];
    let x = horizontal ? MAP.x - 40 : MAP.x + rand() * MAP.w;
    let y = horizontal ? MAP.y + rand() * MAP.h : MAP.y - 40;
    const steps = 18 + Math.floor(rand() * 12);
    for (let s = 0; s < steps; s++) {
      pts.push([x, y]);
      if (horizontal) {
        x += MAP.w / steps + 12;
        y += (rand() - 0.5) * 36;
      } else {
        y += MAP.h / steps + 12;
        x += (rand() - 0.5) * 36;
      }
    }
    streets.push({ d: polyline(pts), major: rand() < 0.15 });
  }
  return streets;
}

function buildWater() {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    pts.push([MAP.x + MAP.w * (0.55 + 0.5 * t), MAP.y + MAP.h * (0.7 + 0.25 * Math.sin(t * Math.PI * 1.3))]);
  }
  pts.push([MAP.x + MAP.w + 60, MAP.y + MAP.h + 60]);
  pts.push([MAP.x + MAP.w * 0.5, MAP.y + MAP.h + 60]);
  return polyline(pts, true);
}

const cache = new Map();
function staticData(stress) {
  if (!cache.has(stress)) {
    const route = buildRoute(1500);
    // Cumulative length, so the route can be cut at a fraction of its distance.
    const cum = [0];
    for (let i = 1; i < route.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
    }
    cache.set(stress, { route, cum, streets: buildStreets(Math.round(90 * stress)), water: buildWater() });
  }
  return cache.get(stress);
}

/** The route up to `fraction` of its length, plus the point where it ends. */
function routeUpTo(data, fraction) {
  const { route, cum } = data;
  const target = cum[cum.length - 1] * clamp01(fraction);
  const pts = [route[0]];
  let i = 1;
  while (i < route.length && cum[i] <= target) pts.push(route[i++]);
  if (i < route.length) {
    const seg = cum[i] - cum[i - 1];
    const t = seg > 0 ? (target - cum[i - 1]) / seg : 0;
    pts.push([lerp(route[i - 1][0], route[i][0], t), lerp(route[i - 1][1], route[i][1], t)]);
  }
  return { d: polyline(pts), head: pts[pts.length - 1] };
}

function pointAt(data, fraction) {
  return routeUpTo(data, fraction).head;
}

/** RGBA pixels for the test photo: a gradient sky, hills and a sun. Same on every backend. */
export function makeTestImage(w = IMAGE.width, h = IMAGE.height) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const sky = y / h;
      let r = lerp(255, 80, sky);
      let g = lerp(170, 60, sky);
      let b = lerp(90, 140, sky);
      const sun = Math.hypot(x - w * 0.7, y - h * 0.38);
      if (sun < h * 0.14) [r, g, b] = [255, 236, 180];
      const hill = h * (0.62 + 0.08 * Math.sin(x / 37) + 0.05 * Math.sin(x / 13 + 1));
      if (y > hill) [r, g, b] = [30 + (x % 7), 70 + ((x * y) % 11), 60];
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = 255;
    }
  }
  return px;
}

// ---------- the frame ----------

const SPLITS = 10;
const PACES = ['4:31', '4:28', '4:35', '4:29', '4:40', '4:33', '4:26', '4:38', '4:30', '4:22'];
const DRAW_START = 30;
const DRAW_END = 450;
const CARD_START = 600;

function clock(frame) {
  // Counts up to 3:12:45 by the end of the route drawing.
  const total = 3 * 3600 + 12 * 60 + 45;
  const s = Math.round(total * clamp01((frame - DRAW_START) / (DRAW_END - DRAW_START)));
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * The draw list for one frame. `stress` multiplies the street count (1 = about a city run).
 * @returns {object[]} nodes
 */
export function sceneAt(frame, { stress = 1 } = {}) {
  const data = staticData(stress);
  const nodes = [];
  const progress = easeInOut((frame - DRAW_START) / (DRAW_END - DRAW_START));

  // Background gradient that slowly drifts.
  const drift = Math.sin((frame / FRAMES) * Math.PI * 2) * 200;
  nodes.push({
    type: 'rect',
    x: 0,
    y: 0,
    w: WIDTH,
    h: HEIGHT,
    fill: {
      linear: [0, drift, WIDTH, HEIGHT - drift],
      stops: [
        [0, '#0b1426'],
        [0.55, '#10263a'],
        [1, '#062a2a'],
      ],
    },
  });

  // Soft moving blob: blur + opacity on a layer.
  const bx = WIDTH / 2 + Math.cos(frame / 60) * 260;
  const by = 900 + Math.sin(frame / 45) * 300;
  nodes.push({
    type: 'group',
    blur: 120,
    opacity: 0.55,
    children: [
      {
        type: 'path',
        d: circle(bx, by, 320),
        fill: {
          radial: [bx, by, 320],
          stops: [
            [0, '#2f7cff'],
            [1, '#2f7cff00'],
          ],
        },
      },
    ],
  });

  // Title, rising in with tracking.
  const tIn = enter(frame, 0, 20);
  nodes.push({
    type: 'group',
    y: lerp(40, 0, tIn),
    opacity: tIn,
    children: [
      { type: 'text', text: 'SUNDAY LONG RUN', x: 80, y: 190, size: 104, weight: 700, fill: INK, tracking: 0.04 },
      { type: 'text', text: 'Thessaloniki waterfront · 30 Nov 2026', x: 80, y: 252, size: 40, weight: 400, fill: DIM },
      { type: 'text', text: 'Garmin Forerunner 965', x: 80, y: 306, size: 30, weight: 400, fill: DIM, tracking: 0.08 },
    ],
  });

  // Map: clipped, a framing zoom from 1.0 to 1.12 (fixed area, no follow-cam).
  const zoom = lerp(1, 1.12, easeInOut(frame / FRAMES));
  const mapIn = enter(frame, 6, 24);
  const cx = MAP.x + MAP.w / 2;
  const cy = MAP.y + MAP.h / 2;
  const mapChildren = [
    { type: 'rect', x: MAP.x, y: MAP.y, w: MAP.w, h: MAP.h, fill: '#0d1d2e' },
    { type: 'path', d: data.water, fill: '#123a55' },
    ...data.streets.map((s) => ({
      type: 'path',
      d: s.d,
      stroke: s.major ? '#ffffff38' : '#ffffff1c',
      width: s.major ? 6 : 3,
      cap: 'round',
      join: 'round',
    })),
  ];
  // Route glow: a blurred, screen-blended copy under the crisp line.
  const drawn = routeUpTo(data, progress);
  if (progress > 0) {
    mapChildren.push({
      type: 'group',
      blur: 28,
      blend: 'screen',
      children: [{ type: 'path', d: drawn.d, stroke: ACCENT, width: 22, cap: 'round', join: 'round' }],
    });
    mapChildren.push({
      type: 'path',
      d: drawn.d,
      width: 9,
      cap: 'round',
      join: 'round',
      stroke: {
        linear: [MAP.x, MAP.y, MAP.x + MAP.w, MAP.y + MAP.h],
        stops: [
          [0, ACCENT],
          [1, HOT],
        ],
      },
    });
    mapChildren.push({ type: 'path', d: circle(drawn.head[0], drawn.head[1], 16), fill: INK });
  }
  nodes.push({
    type: 'group',
    opacity: mapIn,
    clip: { rect: [MAP.x, MAP.y, MAP.w, MAP.h, MAP.r] },
    children: [
      {
        type: 'group',
        x: cx,
        y: cy,
        scale: zoom,
        children: [{ type: 'group', x: -cx, y: -cy, children: mapChildren }],
      },
    ],
  });

  // Split badges: each slides in from alternating sides once the line passes its km.
  for (let k = 0; k < SPLITS; k++) {
    const at = (k + 1) / SPLITS;
    const reachedFrame = DRAW_START + (DRAW_END - DRAW_START) * at;
    const t = enter(frame, reachedFrame, 14);
    if (t <= 0) continue;
    const exit = frame >= CARD_START - 30 ? enter(frame, CARD_START - 30 + k * 2, 12) : 0;
    const [px, py] = pointAt(data, at);
    const side = k % 2 === 0 ? 1 : -1;
    const bxk = px + side * 70 - (side < 0 ? 200 : 0);
    nodes.push({
      type: 'group',
      x: lerp(side * 160, 0, t) + side * exit * 300,
      opacity: t * (1 - exit),
      children: [
        { type: 'rect', x: bxk, y: py - 44, w: 200, h: 84, r: 20, fill: '#0b1426d9' },
        {
          type: 'text',
          text: `KM ${(k + 1) * 4}`,
          x: bxk + 20,
          y: py - 8,
          size: 34,
          weight: 700,
          fill: ACCENT,
          tracking: 0.05,
        },
        { type: 'text', text: `${PACES[k]} /km`, x: bxk + 20, y: py + 28, size: 28, weight: 400, fill: INK },
      ],
    });
  }

  // Live clock under the map: new text every frame.
  nodes.push({
    type: 'text',
    text: clock(frame),
    x: WIDTH / 2,
    y: 1500,
    size: 120,
    weight: 700,
    fill: INK,
    align: 'center',
    tracking: 0.02,
  });

  // Photo with a rounded clip, fading out when the card arrives.
  const photoOut = enter(frame, CARD_START - 20, 20);
  nodes.push({
    type: 'group',
    opacity: enter(frame, 60, 20) * (1 - photoOut),
    rotate: -3,
    clip: { rect: [80, 1560, 360, 240, 28] },
    children: [{ type: 'image', id: IMAGE.id, x: 80, y: 1560, w: 360, h: 240 }],
  });

  // Totals card: pops in with scale.
  const cIn = enter(frame, CARD_START, 18);
  if (cIn > 0) {
    const s = lerp(0.85, 1, cIn) + Math.sin(cIn * Math.PI) * 0.04;
    nodes.push({
      type: 'group',
      x: WIDTH / 2,
      y: 1220,
      scale: s,
      opacity: cIn,
      children: [
        { type: 'rect', x: -440, y: -330, w: 880, h: 640, r: 44, fill: '#0b1426e6' },
        { type: 'text', text: '42.20', x: 0, y: -60, size: 240, weight: 700, fill: INK, align: 'center' },
        {
          type: 'text',
          text: 'KILOMETRES',
          x: 0,
          y: 10,
          size: 40,
          weight: 400,
          fill: DIM,
          align: 'center',
          tracking: 0.3,
        },
        { type: 'text', text: '3:12:45', x: -200, y: 170, size: 96, weight: 700, fill: ACCENT, align: 'center' },
        { type: 'text', text: '4:33 /km', x: 200, y: 170, size: 96, weight: 700, fill: HOT, align: 'center' },
        {
          type: 'text',
          text: 'TIME',
          x: -200,
          y: 225,
          size: 30,
          weight: 400,
          fill: DIM,
          align: 'center',
          tracking: 0.3,
        },
        {
          type: 'text',
          text: 'PACE',
          x: 200,
          y: 225,
          size: 30,
          weight: 400,
          fill: DIM,
          align: 'center',
          tracking: 0.3,
        },
      ],
    });
  }

  // Credits: static, every frame.
  nodes.push({
    type: 'text',
    text: 'Made with endou · Powered by Strava',
    x: WIDTH / 2,
    y: 1860,
    size: 30,
    weight: 400,
    fill: DIM,
    align: 'center',
  });

  return nodes;
}

/** Frames the lab checksums and compares across devices. */
export const CHECK_FRAMES = [0, 225, 450, 675, 899];
