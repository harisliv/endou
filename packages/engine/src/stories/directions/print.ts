// Overprint: the run as a print in running-kit inks. Every km is a disc sized by its pace, laid on the route
// where it was run, odd km on the volt plate and even km on the pink one, so two neighbours overlapping make
// a red neither plate holds. The blue plate prints the route as one fat stroke and the climb as a halftone
// screen, and turns green over volt and indigo over pink. A navy key plate prints the type, the keylines of
// every shape and the press marks. Heart rate is a spot-colour band in Garmin's zone colours that the climb
// stands on, cut at every km.
//
// How it plays: the key plate is there from the first frame (type, the climb's ridge, the km scale, a tint
// of the whole loop). Then the run is printed km by km: the route inks in, the screen fills under the ridge,
// and each km's disc grows off register, lands and settles into its keyline with its pace. The last
// impression names the fastest km; the figures under the print count live and end on the app's totals.
//
// How it is built: one multiply group per plate (five layers a frame). Inside a plate everything is flat and
// opaque, since a plate cannot overprint itself. The colour plates sit a few px off the key plate, as on a
// real press. The key only ever gets darker over the others, so type stays readable wherever it is printed.
// The halftone is one path of about 1,300 dots, built once.
//
// WISHES:
// - A blend mode on a leaf node (a path or text with its own `multiply`), to save a layer per plate.
// - A pattern or halftone paint (dots by pitch, angle and size), instead of 1,300 circles in one path.
// - A grain or noise paint, to mottle a solid the way ink sits on uncoated paper.
// - Tabular figures as a text option; here every digit is its own text node in a fixed cell.
// - Dashes on a stroke, and an even-odd fill or a subtracting clip to knock type out of an ink.

import { nameCaps } from '@endou/core/story/mapNames';
import { hrZoneColor, DEFAULT_MAX_HR } from '@endou/core/hrZones';
import { alpha, themeFor, type Theme } from '@endou/core/story/themes';
import { circlePath, linePath, type Node, type Scene, type Text } from '../../drawlist';
import { face, lineOfRuns, measure, textBox } from '../../text';
import { fitRoute, STORY, type RunData } from './_types';

export const meta = {
  slug: 'print',
  name: 'Overprint',
  concept:
    'The run as a print in running-kit inks on grey stock: each km is a disc sized by its pace, laid on the route in alternating volt and pink, and the blue plate overprints the route and the climb, so every overlap is a colour no plate holds.',
};
export const MID_FRAME = 404;
export const FACES = ['archivo-500', 'archivo-700', 'archivo-900'];

// ---------- the one theme: the paper, three colour inks and the key the type is printed in ----------

const T: Theme = {
  ...themeFor('run', undefined),
  id: 'overprint',
  name: 'Overprint',
  bg: '#e9eae6', // the stock: a cool grey, uncoated
  bg2: '#e9eae6',
  ink: '#161f5c', // the key plate: type, keylines, press marks
  accent: '#ff3d7f', // the pink plate
  palette: ['#dcf400', '#ff3d7f', '#1493f0'], // volt, hyper pink, photo blue: running-kit colours as inks
  pattern: 'plain',
  glow: false,
};
const VOLT = T.palette[0];
const PINK = T.palette[1];
const BLUE = T.palette[2];
const KEY = T.ink;

// ---------- layout ----------

const W = STORY.width;
const H = STORY.height;
const LEFT = 72;
const RIGHT = W - LEFT;
/** The run plays from here to there; after it the finished print holds. */
const RUN_FROM = 36;
const RUN_TO = 696;
/** Where the route sits (the discs spill past it). */
const ART = { x: 0, y: 462, w: W, h: 700 };
const ART_INSET = 108;
const STROKE = 34;
/** The climb: full bleed, standing on BASE, where the heart-rate band runs. */
const BASE = 1296;
const FOOT = 26;
const CLIMB = 350;
const BAND = 42;
/** How far each colour plate sits off the key plate when it has settled, and how far off a disc lands first. */
const OFF_V: [number, number] = [-5, 4];
const OFF_P: [number, number] = [5, -4];
const OFF_B: [number, number] = [3, 3];
const LANDING = 3.4;
/** The climb's halftone screen: dot pitch along a row. */
const SCREEN = 20;

const BLACK = 'archivo-900';
const BOLD = 'archivo-700';
const MEDIUM = 'archivo-500';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => {
  const u = clamp01(x);
  return u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/**
 * A number set with every digit in a cell of the widest digit's width, so it never shifts as it counts.
 * It ends at `right` or starts at `left`, and shrinks as a whole if it is wider than `room`.
 */
function figures(
  text: string,
  o: { face: string; size: number; fill: string; y: number; left?: number; right?: number; room: number },
): { nodes: Text[]; left: number; right: number } {
  const f = face(o.face);
  const glyphs = Array.from(text);
  const isDigit = (c: string) => c >= '0' && c <= '9';
  const widths = (size: number) => {
    const digit = Math.max(...Array.from('0123456789', (c) => measure(f, c, size)));
    return glyphs.map((c) => (isDigit(c) ? digit : measure(f, c, size)));
  };
  let size = o.size;
  let cellW = widths(size);
  let total = cellW.reduce((a, w) => a + w, 0);
  if (total > o.room) {
    size *= o.room / total;
    cellW = widths(size);
    total = cellW.reduce((a, w) => a + w, 0);
  }
  const start = o.right !== undefined ? o.right - total : (o.left ?? 0);
  let x = start;
  const nodes: Text[] = glyphs.map((c, i) => {
    const w = measure(f, c, size);
    const node: Text = {
      type: 'text',
      text: c,
      x: x + (cellW[i] - w) / 2,
      y: o.y,
      size,
      face: o.face,
      fill: o.fill,
      box: [x - 2, x + cellW[i] + 2],
    };
    x += cellW[i];
    return node;
  });
  return { nodes, left: start, right: start + total };
}

export function scene(data: RunData): Scene {
  const t = T;
  const route = data.route.points;
  const n = route.length;
  const duration = route[n - 1].t || 1;
  const total = route[n - 1].dist || 1;
  const pts = fitRoute(data.route, ART, ART_INSET);
  // The route as a path: every few points is plenty under a stroke this fat, and keeps each frame's path short.
  const stride = Math.max(1, Math.round(n / 700));
  const steps = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n2(x)} ${n2(y)}`);
  const fullRoute = steps.filter((_, i) => i % stride === 0 || i === n - 1).join('');
  const routeTo = (i: number, x: number, y: number) =>
    steps.filter((_, k) => k <= i && k % stride === 0).join('') + `L${n2(x)} ${n2(y)}`;
  const maxHr = Math.max(DEFAULT_MAX_HR, data.totals.maxHr ?? 0);

  // ----- where the run is at each frame -----
  const at = Array.from({ length: STORY.frames }, (_, frame) => {
    const u = clamp01((frame - RUN_FROM) / (RUN_TO - RUN_FROM));
    const time = u * duration;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (route[mid].t <= time) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const j = Math.min(i + 1, n - 1);
    const frac = route[j].t > route[i].t ? clamp01((time - route[i].t) / (route[j].t - route[i].t)) : 0;
    return {
      i,
      frac,
      dist: lerp(route[i].dist, route[j].dist, frac),
      moving: lerp(route[i].moving, route[j].moving, frac),
      x: lerp(pts[i][0], pts[j][0], frac),
      y: lerp(pts[i][1], pts[j][1], frac),
    };
  });
  const loop = Math.hypot(pts[n - 1][0] - pts[0][0], pts[n - 1][1] - pts[0][1]) < STROKE;
  const frameOf = (time: number) => RUN_FROM + (time / duration) * (RUN_TO - RUN_FROM);

  // ----- the km discs: on the route at the middle of each km, sized by pace (a short last km by its share) -----
  const paces = data.splits.filter((s) => s.distance > 500).map((s) => s.pace);
  const fast = Math.min(...paces);
  const slow = Math.max(...paces);
  const centres = data.splits.map((s) => {
    const d0 = route[s.firstPoint].dist;
    const d1 = route[Math.max(s.firstPoint, s.lastPoint - 1)].dist;
    let i = s.firstPoint;
    while (i < s.lastPoint - 1 && route[i].dist < (d0 + d1) / 2) i++;
    const quick = slow > fast ? clamp01((slow - s.pace) / (slow - fast)) : 0.5;
    return { x: pts[i][0], y: pts[i][1], r: lerp(88, 158, quick) * Math.sqrt(Math.min(1, s.distance / 1000)) };
  });
  // The pace is printed inside its disc, clear of the route and of every disc's edge; a disc with no such
  // room has it beside it, on bare paper.
  const LABEL = 34;
  const sparse = pts.filter((_, i) => i % Math.max(1, Math.floor(n / 500)) === 0);
  const placed: { x: number; y: number }[] = [];
  const discs = data.splits.map((s, k) => {
    const c = centres[k];
    const text = s.paceText.replace(/\/km$/, '');
    const half = measure(face(BLACK), text, LABEL) / 2 + 4;
    const fastest = s.distance > 500 && s.pace === fast && slow > fast;
    const rows = fastest ? [-LABEL * 0.42, 0, LABEL * 0.42, LABEL * 0.42 + 32] : [-LABEL * 0.42, 0, LABEL * 0.42];
    const near = sparse.filter((p) => Math.hypot(p[0] - c.x, p[1] - c.y) < c.r * 1.9 + 70);
    let best = { x: c.x, y: c.y, score: -Infinity, inside: true };
    for (let a = 0; a < 360; a += 10) {
      for (let share = 0.1; share < 1.8; share += 0.08) {
        const x = c.x + Math.cos((a * Math.PI) / 180) * c.r * share;
        const y = c.y + Math.sin((a * Math.PI) / 180) * c.r * share;
        // The label's box, sampled at its corners, its edges' middles and its centre.
        const box: [number, number][] = [];
        for (const dx of [-half, 0, half]) for (const dy of rows) box.push([x + dx, y + dy]);
        let inside = true;
        let outside = true;
        let edge = Infinity;
        const within = centres.map(() => 0);
        for (const [px, py] of box) {
          centres.forEach((o, j) => {
            const depth = o.r - Math.hypot(o.x - px, o.y - py);
            edge = Math.min(edge, Math.abs(depth));
            if (depth > 0) within[j]++;
          });
          if (px < 56 || px > W - 56 || py < ART.y + 14 || py > BASE - FOOT - CLIMB - 10) outside = false;
        }
        // Never across a disc's edge: wholly in or wholly out of each one.
        if (within.some((count) => count > 0 && count < box.length)) continue;
        if (within[k] === 0) inside = false;
        if (within.some((count) => count > 0)) outside = false;
        if (!inside && !outside) continue;
        let line = Infinity;
        for (const [px, py] of box) for (const p of near) line = Math.min(line, Math.hypot(p[0] - px, p[1] - py));
        // Beside the disc: close to it, and not where another label already is.
        let crowd = 0;
        for (const q of placed) crowd = Math.max(crowd, 1 - Math.hypot((q.x - x) / 1.6, q.y - y) / 90);
        const score =
          Math.min(1, (line - STROKE / 2 - 4) / 12, (edge - 3) / 10) * 100 -
          share * (inside ? 3 : 30) -
          (inside ? 0 : 30) -
          crowd * 80;
        if (score > best.score) best = { x, y, score, inside };
      }
    }
    placed.push(best);
    // A label beside its disc is tied to it by a short leader.
    let leader = '';
    if (!best.inside) {
      const far = Math.hypot(best.x - c.x, best.y - c.y) || 1;
      const vx = (best.x - c.x) / far;
      const vy = (best.y - c.y) / far;
      const reach = Math.min((half + 4) / Math.abs(vx || 1e-6), (LABEL * 0.42 + 8) / Math.abs(vy || 1e-6));
      if (far - reach - c.r > 8)
        leader = linePath(best.x - vx * reach, best.y - vy * reach, c.x + vx * c.r, c.y + vy * c.r);
    }
    return {
      ...c,
      leader,
      circle: circlePath(0, 0, c.r),
      ring: circlePath(c.x, c.y, c.r),
      volt: k % 2 === 0,
      from: frameOf(s.start),
      to: frameOf(s.end),
      label: { x: best.x, y: best.y + LABEL * 0.35, text, half, fastest: fastest && best.inside },
    };
  });

  // ----- the climb: a silhouette against distance, standing on the heart-rate band -----
  const xOf = (dist: number) => (dist / total) * W;
  const range = data.elevationRange;
  const step = Math.max(1, Math.floor(n / 260));
  // A halftone screen of the blue plate, not a flat tint: dots on a 45-degree grid, cut by the ridge, heaviest
  // along it and lighter down the slope. The key plate draws the ridge itself as a keyline, from the first frame.
  let climbPath = '';
  let ridgePath = '';
  let ridgeLine = '';
  if (data.elevation && range) {
    const span = range.max - range.min || 1;
    const ridge = new Float64Array(W + 1).fill(BASE - FOOT);
    let i = 0;
    for (let x = 0; x <= W; x++) {
      while (i < n - 1 && xOf(data.elevation[i + 1].dist) < x) i++;
      const a = data.elevation[i];
      const b = data.elevation[Math.min(n - 1, i + 1)];
      const u = b.dist > a.dist ? clamp01((x - xOf(a.dist)) / (xOf(b.dist) - xOf(a.dist))) : 0;
      ridge[x] = BASE - FOOT - ((lerp(a.alt, b.alt, u) - range.min) / span) * CLIMB;
    }
    for (let x = 0; x <= W; x += 4) ridgeLine += `${x ? 'L' : 'M'}${x} ${n2(ridge[x])}`;
    // The plate sits a few px off, so its screen and its edge run past both sides of the sheet.
    ridgePath = `M-20 ${n2(ridge[0])}L${ridgeLine.slice(1)}L${W + 20} ${n2(ridge[W])}L${W + 20} ${BASE}L-20 ${BASE}Z`;
    for (let row = 0; BASE - 7 - (row * SCREEN) / 2 > BASE - FOOT - CLIMB; row++) {
      const y = BASE - 7 - (row * SCREEN) / 2;
      for (let x = (row % 2 ? SCREEN / 2 : 0) - SCREEN; x <= W + SCREEN; x += SCREEN) {
        const depth = y - ridge[Math.round(Math.min(W, Math.max(0, x)))];
        const r = lerp(7.3, 2.9, clamp01(depth / 230));
        if (depth < -r) continue;
        climbPath += circlePath(x, y, r);
      }
    }
  }
  // Metres climbed so far, scaled so the last frame reads the app's own total.
  const climbed = new Float64Array(n);
  if (data.elevation) {
    for (let i = 1; i < n; i++)
      climbed[i] = climbed[i - 1] + Math.max(0, data.elevation[i].alt - data.elevation[i - 1].alt);
    const scale = climbed[n - 1] > 0 ? (data.totals.gain ?? 0) / climbed[n - 1] : 0;
    for (let i = 0; i < n; i++) climbed[i] *= scale;
  }
  // Heart rate smoothed over a minute, then cut into runs of one zone colour (a run under 16 px joins the last).
  const hrAt = (i: number) => {
    let sum = 0;
    let count = 0;
    for (let p = Math.max(0, i - 30); p <= Math.min(n - 1, i + 30); p++) {
      const hr = route[p].hr;
      if (hr) {
        sum += hr;
        count++;
      }
    }
    return count ? sum / count : null;
  };
  const band: { x0: number; x1: number; fill: string }[] = [];
  for (let i = 0; i < n; i += step) {
    const hr = hrAt(i);
    if (hr === null) continue;
    const fill = hrZoneColor(hr, maxHr);
    const x0 = xOf(route[i].dist);
    const x1 = xOf(route[Math.min(n - 1, i + step)].dist);
    const prev = band[band.length - 1];
    if (prev && prev.fill === fill && x0 - prev.x1 < 1) prev.x1 = x1;
    else band.push({ x0, x1, fill });
  }
  for (let k = band.length - 2; k >= 1; k--) {
    if (band[k].x1 - band[k].x0 < 16) {
      band[k - 1].x1 = band[k].x1;
      band.splice(k, 1);
      if (band[k] && band[k].fill === band[k - 1].fill) {
        band[k - 1].x1 = band[k].x1;
        band.splice(k, 1);
      }
    }
  }
  const hasHr = band.length > 0;
  // The ground the climb stands on, with a tick at every km: the scale of the climb and of the band under it.
  let ground = linePath(0, BASE, W, BASE);
  for (const s of data.splits.slice(0, -1)) {
    const x = xOf(route[Math.max(s.firstPoint, s.lastPoint - 1)].dist);
    ground += linePath(x, BASE, x, BASE + BAND);
  }

  // ----- press marks: crop marks at the corners of the sheet, a colour mark and a register target -----
  const cropAt = (x: number, y: number, sx: number, sy: number) =>
    linePath(x, y + sy * 12, x, y + sy * 44) + linePath(x + sx * 12, y, x + sx * 44, y);
  const crops =
    cropAt(36, 214, 1, 1) + cropAt(W - 36, 214, -1, 1) + cropAt(36, 1668, 1, -1) + cropAt(W - 36, 1668, -1, -1);
  // The colour mark: the three inks as overlapping discs, so the sheet shows its own mixing.
  const MARK = { x: 118, y: 1652, r: 15 };
  const mark = (k: number, fill: string): Node => ({
    type: 'path',
    d: circlePath(
      MARK.x + Math.cos((k * 2 * Math.PI) / 3 - Math.PI / 2) * 9,
      MARK.y + Math.sin((k * 2 * Math.PI) / 3 - Math.PI / 2) * 9,
      MARK.r,
    ),
    fill,
  });
  const TARGET = { x: W - 96 - 19, y: MARK.y };
  const target = (ink: string): Node => ({
    type: 'path',
    d:
      circlePath(TARGET.x, TARGET.y, 10) +
      linePath(TARGET.x - 19, TARGET.y, TARGET.x + 19, TARGET.y) +
      linePath(TARGET.x, TARGET.y - 19, TARGET.x, TARGET.y + 19),
    stroke: ink,
    width: 2.5,
  });

  // ----- static type: the title, the device credit under it, the date and the weather -----
  const header: Node[] = [
    textBox(nameCaps(data.title), {
      face: BLACK,
      size: 126,
      tracking: -0.025,
      fill: KEY,
      left: LEFT - 6,
      right: RIGHT,
      y: 340,
    }),
    textBox(
      `${sentence(data.date.weekday)} ${data.date.day} ${sentence(data.date.month)} ${data.date.year}, ${data.date.time}`,
      {
        face: MEDIUM,
        size: 28,
        fill: KEY,
        left: 560,
        right: RIGHT,
        y: 396,
        align: 'right',
      },
    ),
  ];
  if (data.deviceCredit)
    header.push(textBox(data.deviceCredit, { face: BOLD, size: 28, fill: KEY, left: LEFT, right: 540, y: 396 }));
  header.push(
    textBox('One disc per km. Bigger is faster.', {
      face: MEDIUM,
      size: 28,
      fill: KEY,
      left: LEFT,
      right: 600,
      y: 436,
    }),
  );
  if (data.weather) {
    const line = lineOfRuns(
      [
        { text: data.weather.temp, face: BOLD, size: 28, fill: KEY },
        { text: sentence(data.weather.sky), face: MEDIUM, size: 28, fill: KEY, gap: 10 },
      ],
      { left: 560, right: RIGHT, y: 436, align: 'right' },
    );
    header.push(...line.nodes, {
      type: 'group',
      x: line.left - 44,
      y: 436 - 27,
      scale: 34 / 256,
      children: [{ type: 'path', d: data.weather.icon, fill: KEY }],
    });
  }
  const credit = textBox(data.closingCredit, {
    face: MEDIUM,
    size: 26,
    fill: KEY,
    left: LEFT,
    right: RIGHT,
    y: 1612,
    align: 'center',
  });

  /** One km disc on its plate: growing while the km is run, landing off register, then settling. */
  function disc(frame: number, d: (typeof discs)[number], rest: [number, number]): Node | null {
    if (frame < d.from) return null;
    const grown = Math.sqrt(clamp01((frame - d.from) / (d.to - d.from)));
    const settle = easeInOut((frame - d.to) / 14);
    const press = frame >= d.to ? 1 + 0.05 * Math.sin(clamp01((frame - d.to) / 14) * Math.PI) : 1;
    const off = lerp(LANDING, 1, settle);
    if (frame >= d.to + 14) return { type: 'path', d: d.ring, fill: d.volt ? VOLT : PINK };
    return {
      type: 'group',
      x: d.x + rest[0] * (off - 1),
      y: d.y + rest[1] * (off - 1),
      scale: Math.max(0.02, grown) * press,
      children: [{ type: 'path', d: d.circle, fill: d.volt ? VOLT : PINK }],
    };
  }

  return {
    ...STORY,
    faces: FACES,
    sceneAt(frame) {
      const now = at[Math.min(STORY.frames - 1, Math.max(0, frame))];
      const done = frame >= RUN_TO;
      const xNow = xOf(now.dist);
      const arrive = easeOut((frame - 4) / 24);

      // The volt and pink plates: the km discs, and their part of the press marks.
      const volt: Node[] = [mark(0, VOLT), target(VOLT)];
      const pink: Node[] = [mark(1, PINK), target(PINK)];
      for (const d of discs) {
        const node = disc(frame, d, d.volt ? OFF_V : OFF_P);
        if (node) (d.volt ? volt : pink).push(node);
      }

      // The blue plate: the climb's screen under the ridge, the whole loop as a tint, solid as far as the run has got.
      const blue: Node[] = [mark(2, BLUE), target(BLUE)];
      if (climbPath && xNow > 0) {
        const screen: Node = {
          type: 'group',
          clip: { d: ridgePath },
          children: [{ type: 'path', d: climbPath, fill: BLUE }],
        };
        blue.push(
          done ? screen : { type: 'group', clip: { rect: [-40, 0, xNow - OFF_B[0] + 40, H] }, children: [screen] },
        );
      }
      if (!done) {
        blue.push({
          type: 'group',
          opacity: arrive,
          children: [
            { type: 'path', d: fullRoute, stroke: alpha(BLUE, 0.24), width: STROKE, cap: 'round', join: 'round' },
          ],
        });
      }
      if (frame > RUN_FROM) {
        blue.push({
          type: 'path',
          d: done ? fullRoute : routeTo(now.i, now.x, now.y),
          stroke: BLUE,
          width: STROKE,
          cap: 'round',
          join: 'round',
        });
      }

      // The heart-rate band: its own pass, in the zone colours, as far as the run has got.
      const heart: Node[] = [];
      if (hasHr && xNow > 0) {
        heart.push({
          type: 'group',
          blend: 'multiply',
          clip: { rect: [0, BASE, xNow, BAND] },
          children: band.map((b): Node => ({
            type: 'rect',
            x: b.x0,
            y: BASE,
            w: b.x1 - b.x0 + 0.5,
            h: BAND,
            fill: b.fill,
          })),
        });
      }

      // The key plate: keylines and paces of the finished km, the marks and all the type.
      const key: Node[] = [target(KEY), { type: 'path', d: crops, stroke: KEY, width: 2.5 }];
      if (ridgeLine)
        key.push(
          { type: 'path', d: ridgeLine, stroke: KEY, width: 3, join: 'round' },
          { type: 'path', d: ground, stroke: KEY, width: 3 },
        );
      for (const d of discs) {
        if (frame < d.to) continue;
        const a = easeOut((frame - d.to) / 10);
        const printed: Node[] = [
          { type: 'path', d: d.ring + d.leader, stroke: KEY, width: 3 },
          textBox(d.label.text, {
            face: BLACK,
            size: LABEL,
            fill: KEY,
            left: d.label.x - d.label.half - 6,
            right: d.label.x + d.label.half + 6,
            y: d.label.y,
            align: 'center',
          }),
        ];
        if (a >= 1) key.push(...printed);
        else key.push({ type: 'group', opacity: a, children: printed });
      }
      key.push(...header);
      // The last impression: the fastest km is named once the run is over.
      const named = easeOut((frame - RUN_TO - 8) / 14);
      for (const d of discs) {
        if (!d.label.fastest || named <= 0) continue;
        key.push({
          type: 'group',
          opacity: named,
          children: [
            textBox('fastest', {
              face: BOLD,
              size: 26,
              fill: KEY,
              left: d.label.x - 60,
              right: d.label.x + 60,
              y: d.label.y + 30,
              align: 'center',
            }),
          ],
        });
      }

      // The figures: live while the run plays, the app's own totals once it is over.
      const km = done ? data.text.distance.value : (now.dist / 1000).toFixed(2);
      const time = done ? data.text.moving : clock(now.moving);
      const pace = done ? data.text.pace.value : now.dist > 150 ? clock((now.moving / now.dist) * 1000) : '0:00';
      const hr = done ? data.totals.avgHr : hrAt(now.i);
      const gain = done ? (data.totals.gain ?? 0) : Math.round(climbed[now.i]);
      const CAPTION = BASE + BAND + 40;
      if (data.elevation) {
        key.push(
          ...lineOfRuns(
            [
              { text: `${gain} m`, face: BOLD, size: 28, fill: KEY },
              { text: 'climbed', face: MEDIUM, size: 28, fill: KEY, gap: 8 },
            ],
            { left: LEFT, right: 420, y: CAPTION },
          ).nodes,
        );
      }
      if (hasHr && hr) {
        const line = lineOfRuns(
          [
            { text: `${Math.round(hr)} bpm`, face: BOLD, size: 28, fill: KEY },
            { text: done ? 'average heart rate' : 'heart rate', face: MEDIUM, size: 28, fill: KEY, gap: 8 },
          ],
          { left: 480, right: RIGHT, y: CAPTION, align: 'right' },
        );
        key.push(...line.nodes);
        heart.push({ type: 'rect', x: line.left - 32, y: CAPTION - 20, w: 20, h: 20, fill: hrZoneColor(hr, maxHr) });
      }
      const distance = figures(km, { face: BLACK, size: 136, fill: KEY, y: 1536, left: LEFT - 5, room: 400 });
      key.push(
        ...distance.nodes,
        textBox(data.text.distance.unit, {
          face: BOLD,
          size: 46,
          fill: KEY,
          left: distance.right + 10,
          right: 600,
          y: 1536,
        }),
        textBox('moving time', { face: MEDIUM, size: 28, fill: KEY, left: 620, right: 800, y: 1460 }),
        ...figures(time, { face: BLACK, size: 62, fill: KEY, y: 1462, right: RIGHT, room: 200 }).nodes,
        { type: 'rect', x: 620, y: 1478, w: RIGHT - 620, h: 3, fill: KEY },
        textBox('pace per km', { face: MEDIUM, size: 28, fill: KEY, left: 620, right: 800, y: 1534 }),
        ...figures(pace, { face: BLACK, size: 62, fill: KEY, y: 1536, right: RIGHT, room: 200 }).nodes,
        credit,
      );

      const nodes: Node[] = [
        { type: 'rect', x: 0, y: 0, w: W, h: H, fill: t.bg },
        { type: 'group', blend: 'multiply', x: OFF_V[0], y: OFF_V[1], children: volt },
        { type: 'group', blend: 'multiply', x: OFF_P[0], y: OFF_P[1], children: pink },
        { type: 'group', blend: 'multiply', x: OFF_B[0], y: OFF_B[1], children: blue },
        ...heart,
        { type: 'group', blend: 'multiply', children: key },
      ];
      // Where the run is: a hole in the ink, the paper showing through.
      nodes.push({ type: 'path', d: circlePath(pts[0][0], pts[0][1], 7), fill: t.bg });
      if (frame >= RUN_FROM && (!done || !loop))
        nodes.push({ type: 'path', d: circlePath(now.x, now.y, done ? 7 : 11), fill: t.bg });
      return nodes;
    },
  };
}
