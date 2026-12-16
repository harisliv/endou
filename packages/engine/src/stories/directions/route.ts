// First light: the run as a long exposure taken at blue hour. The route is one trail of light on a night-blue
// ground. Its colour, brightness and weight all carry the pace, point by point, on a dawn ramp (night blue
// when slow, through rose and apricot to daylight cream when fast). It draws itself with a white-hot head,
// each km is ticked on the line with its pace as the head passes, and the same line is unrolled underneath
// as the elevation, a second trace in the same colours. The type stays small and still.
//
// A route object, not a map: no basemap, one fixed scale from the first frame to the last, no camera.
//
// WISHES:
// - A stroke whose colour and width change along the path (per-vertex colour and width, or a gradient that
//   follows the path). Here the route is cut into runs of one pace level, each stroked on its own; the
//   elevation trace can use one linear gradient only because its x never turns back.
// - A blur that is cached while its content does not change (the finished line is blurred again on every
//   frame of the closing card), and a way to state a blurred layer's size (here an unseen rect does it).
// - Tabular figures in the proportional faces (the counters put every digit in its own cell instead).
// - Dashes, for the part of the route still to come.
// - Seen while building: a small blurred group drawn after a bigger one showed faint lines on its right and
//   bottom edge. The blur's scratch canvas is only cleared inside the new, smaller size, and scaling it back
//   up seems to sample the old pixels just outside (canvas2d.ts cpuBlur / scratchAt). This file keeps its two
//   blurred layers at fixed sizes, the second larger than the first, so it does not show here.

import { hrZoneColor } from '@endou/core/hrZones';
import { alpha, dim, mix, ramp, themeFor, type Theme } from '@endou/core/story/themes';
import { circlePath, linePath, type Node, type Paint, type Scene, type Text } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { face, lineOfRuns, textBox } from '../../text';
import { fitRoute, polylinePath, STORY, type RunData } from './_types';

export const meta = {
  slug: 'route',
  name: 'First light',
  concept:
    'The run as a long exposure at blue hour: one trail of light whose colour, glow and weight carry the pace, drawing itself with a white-hot head, each km ticked on the line as it passes, and the same line unrolled below as the elevation.',
};
export const MID_FRAME = 468;

/** The story's own words (the title, the totals) are set in the serif; what annotates the line is in the sans. */
const ITALIC = 'instrument-serif-400-italic';
const SERIF = 'instrument-serif-400';
const SANS = 'barlow-condensed-500';
const BOLD = 'barlow-condensed-700';
export const FACES = [ITALIC, SERIF, SANS, BOLD];

/** The one theme: every colour below is derived from it. The palette runs from slow to fast. */
const T: Theme = {
  ...themeFor('run', undefined),
  id: 'first-light',
  name: 'First light',
  bg: '#04071a',
  bg2: '#0f2147',
  ink: '#fff3e0',
  accent: '#ff9a52',
  palette: ['#2f55ee', '#7d5cf0', '#f0608e', '#ff9a52', '#ffe2a0'],
};
const MAX_HR = 185;

const W = STORY.width;
const H = STORY.height;
const LEFT = 72;
const RIGHT = W - LEFT;

// ----- the 30 seconds -----
/** The faint route traces itself, then the light starts. */
const GHOST_FROM = 4;
const GHOST_TO = 40;
const DRAW_FROM = 45;
const DRAW_TO = 735;
/** The closing card: the totals and the credit. */
const CARD = 780;

// ----- the page -----
const ROUTE_BOX = { x: 60, y: 420, w: W - 120, h: 752 };
const STRIP = { x0: LEFT, x1: RIGHT, top: 1240, bottom: 1326 };
const CAPTION_Y = 1212;
const KM_Y = 1370;
const LABEL_Y = 1438;
const VALUE_Y = 1524;
const CREDIT_Y = 1608;

const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => {
  const c = clamp01(x);
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
};
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A number whose digits each sit in a cell of the widest digit, so it does not shiver as it counts. */
function figures(
  text: string,
  o: { face: string; size: number; fill: Paint; x: number; y: number; left: number; right: number },
): { nodes: Text[]; width: number } {
  const f = face(o.face);
  const cell = Math.max(...Array.from('0123456789', (c) => f.advance.get(c) ?? 0)) * o.size;
  const nodes: Text[] = [];
  let x = o.x;
  for (const ch of text) {
    const w = (f.advance.get(ch) ?? 0) * o.size;
    const digit = ch >= '0' && ch <= '9';
    nodes.push({
      type: 'text',
      text: ch,
      x: digit ? x + (cell - w) / 2 : x,
      y: o.y,
      size: o.size,
      face: o.face,
      fill: o.fill,
      box: [o.left, o.right],
    });
    x += digit ? cell : w;
  }
  return { nodes, width: x - o.x };
}

type Run = { a: number; b: number; level: number; d: string };

export function scene(data: RunData): Scene {
  const route = data.route.points;
  const N = route.length;
  const pts = fitRoute(data.route, ROUTE_BOX, 16);
  const duration = route[N - 1].t;
  const total = route[N - 1].dist;

  // ----- pace along the line: 0 slow … 1 fast, smoothed so the colour flows -----
  const smooth = (v: number[], reach: number) =>
    v.map((_, i) => {
      let sum = 0;
      let n = 0;
      for (let j = Math.max(0, i - reach); j <= Math.min(N - 1, i + reach); j++) {
        sum += v[j];
        n++;
      }
      return sum / n;
    });
  const speed = smooth(
    smooth(
      route.map((p) => p.speed),
      5,
    ),
    5,
  );
  const sorted = [...speed].sort((a, b) => a - b);
  const slow = sorted[Math.floor((N - 1) * 0.01)];
  const fast = Math.max(slow + 0.01, sorted[Math.floor((N - 1) * 0.99)]);
  const heat = speed.map((s) => clamp01((s - slow) / (fast - slow)));

  /** The trail's colours: the halo is the ramp itself, the core is burnt toward the ink, more when fast. */
  const halo = (u: number) => ramp(T, u);
  const core = (u: number) => mix(ramp(T, u), T.ink, 0.08 + 0.26 * u);
  const weight = (u: number) => 9 + 13 * u;

  /** The route cut into runs of one pace level (segment k joins point k and k + 1). */
  function runsOf(levels: number): Run[] {
    const runs: Run[] = [];
    const level = (k: number) => Math.min(levels - 1, Math.floor(((heat[k] + heat[k + 1]) / 2) * levels));
    let a = 0;
    for (let k = 1; k <= N - 1; k++) {
      if (k === N - 1 || level(k) !== level(a)) {
        runs.push({ a, b: k, level: level(a), d: polylinePath(pts, a, k + 1) });
        a = k;
      }
    }
    return runs;
  }
  const FINE = 44;
  const COARSE = 9;
  const fine = runsOf(FINE);
  const coarse = runsOf(COARSE);

  /** The lit part of the line up to the head, one stroke per run. */
  function lit(
    runs: Run[],
    levels: number,
    i: number,
    frac: number,
    style: (u: number) => { stroke: string; width: number },
  ): Node[] {
    const nodes: Node[] = [];
    for (const r of runs) {
      if (r.a > i) break;
      const d = r.b <= i ? r.d : polylinePath(pts, r.a, i + 1, frac);
      if (!d.includes('L')) continue;
      const s = style((r.level + 0.5) / levels);
      nodes.push({ type: 'path', d, stroke: s.stroke, width: s.width, cap: 'round', join: 'round' });
    }
    return nodes;
  }

  /** Where the runner is at a run time: the point before, how far to the next, and the frame position. */
  function atTime(time: number) {
    let lo = 0;
    let hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (route[mid].t <= time) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const j = Math.min(i + 1, N - 1);
    const frac = route[j].t > route[i].t ? clamp01((time - route[i].t) / (route[j].t - route[i].t)) : 0;
    const lerp = (a: number, b: number) => a + (b - a) * frac;
    return {
      i,
      frac,
      x: lerp(pts[i][0], pts[j][0]),
      y: lerp(pts[i][1], pts[j][1]),
      dist: lerp(route[i].dist, route[j].dist),
      moving: lerp(route[i].moving, route[j].moving),
      heat: lerp(heat[i], heat[j]),
      speed: lerp(speed[i], speed[j]),
      hr: route[i].hr,
    };
  }
  const timeAtDist = (d: number) => {
    let i = 0;
    while (i < N - 2 && route[i + 1].dist < d) i++;
    const span = route[i + 1].dist - route[i].dist;
    return route[i].t + (route[i + 1].t - route[i].t) * (span > 0 ? clamp01((d - route[i].dist) / span) : 0);
  };
  const frameAtTime = (time: number) => DRAW_FROM + (time / duration) * (DRAW_TO - DRAW_FROM);
  const headAt = (frame: number) => atTime(clamp01((frame - DRAW_FROM) / (DRAW_TO - DRAW_FROM)) * duration);

  // ----- km marks: a tick across the line and the split's pace beside it, on the side with room -----
  const cx0 = pts.reduce((s, p) => s + p[0], 0) / N;
  const cy0 = pts.reduce((s, p) => s + p[1], 0) / N;
  /** Half the label's box: "km 8.4" over "4:57". */
  const HW = 46;
  const HH = 31;
  const placed: [number, number][] = [];
  let covered = 0;
  const marks = data.splits.map((s, k) => {
    covered = Math.min(total, covered + s.distance);
    const last = k === data.splits.length - 1;
    const time = last ? duration : timeAtDist(covered);
    const p = atTime(time);
    const a = pts[Math.max(0, p.i - 4)];
    const b = pts[Math.min(N - 1, p.i + 5)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const inward = (cx0 - p.x) * nx + (cy0 - p.y) * ny >= 0 ? 1 : -1;
    const reach = weight(p.heat) / 2 + 24;
    // The label goes where it is clear of the line, the page's edges and the labels before it: inside the
    // loop and straight off the tick when it can, turned or on the other side when it cannot.
    let best = { score: -Infinity, x: p.x, y: p.y, dx: nx, dy: ny, side: inward };
    [inward, -inward].forEach((side, si) => {
      [0, 32, -32, 64, -64].forEach((turn, ti) => {
        const r = (turn * Math.PI) / 180;
        const dx = (nx * Math.cos(r) - ny * Math.sin(r)) * side;
        const dy = (nx * Math.sin(r) + ny * Math.cos(r)) * side;
        const out = Math.min(
          Math.abs(dx) > 1e-6 ? HW / Math.abs(dx) : Infinity,
          Math.abs(dy) > 1e-6 ? HH / Math.abs(dy) : Infinity,
        );
        const x = p.x + dx * (reach + out);
        const y = p.y + dy * (reach + out);
        let gap = Infinity;
        for (const q of pts) gap = Math.min(gap, Math.max(Math.abs(q[0] - x) - HW, Math.abs(q[1] - y) - HH));
        for (const o of placed)
          gap = Math.min(gap, Math.max(Math.abs(o[0] - x) - 2 * HW, Math.abs(o[1] - y) - 2 * HH) + 6);
        const edge = Math.min(
          x - HW - 28,
          W - 28 - x - HW,
          y - HH - (ROUTE_BOX.y - 20),
          ROUTE_BOX.y + ROUTE_BOX.h + 6 - y - HH,
        );
        const score = Math.min(gap, edge, 22) - si * 5 - Math.ceil(ti / 2) * 3;
        if (score > best.score) best = { score, x, y, dx, dy, side };
      });
    });
    placed.push([best.x, best.y]);
    return {
      x: p.x,
      y: p.y,
      nx: nx * best.side,
      ny: ny * best.side,
      lx: best.x,
      ly: best.y,
      dx: best.dx,
      dy: best.dy,
      heat: p.heat,
      frame: frameAtTime(time),
      name: s.label.toLowerCase(),
      pace: s.paceText.replace(/\/km$/, ''),
      km: covered / 1000,
      last,
    };
  });

  // ----- the same line unrolled: elevation against distance -----
  const elev = data.elevation;
  const range = data.elevationRange;
  const sx = (d: number) => STRIP.x0 + (d / total) * (STRIP.x1 - STRIP.x0);
  const sy = (alt: number) =>
    range
      ? STRIP.bottom - ((alt - range.min) / Math.max(1, range.max - range.min)) * (STRIP.bottom - STRIP.top)
      : STRIP.bottom;
  const profile: [number, number][] = elev ? elev.map((e) => [sx(e.dist), sy(e.alt)]) : [];
  const profileLine = polylinePath(profile);
  const profileArea = profile.length
    ? `${profileLine}L${STRIP.x1} ${STRIP.bottom + 14}L${STRIP.x0} ${STRIP.bottom + 14}Z`
    : '';
  const STOPS = 48;
  const stopsOf = (color: (u: number) => string, a: number): [number, string][] =>
    Array.from({ length: STOPS + 1 }, (_, k) => {
      const d = (k / STOPS) * total;
      let i = 0;
      while (i < N - 1 && route[i].dist < d) i++;
      return [k / STOPS, alpha(color(heat[i]), a)];
    });
  const alongStrip = (color: (u: number) => string, a: number): Paint => ({
    linear: [STRIP.x0, 0, STRIP.x1, 0],
    stops: stopsOf(color, a),
  });
  const stripCore = alongStrip(core, 1);
  const stripHalo = alongStrip(halo, 1);
  /** The ground's own colour at a height, to fade things into it. */
  const groundAt = (y: number) => mix(T.bg, T.bg2, clamp01(y / H));

  // ----- static text -----
  const soft = dim(T, 0.62);
  const dateLine = `${titleCase(data.date.weekday)} ${data.date.day} ${titleCase(data.date.month)} ${data.date.year}, ${data.date.time}`;
  const header: Node[] = [
    textBox(dateLine, { face: SANS, size: 28, tracking: 0.03, fill: soft, left: LEFT, right: RIGHT, y: 208 }),
    textBox(data.title, { face: ITALIC, size: 98, fill: T.ink, left: LEFT, right: RIGHT, y: 300 }),
  ];
  const UNDER = 354;
  // The device credit: static, under the title on every frame.
  if (data.deviceCredit)
    header.push(
      textBox(data.deviceCredit, {
        face: SANS,
        size: 28,
        tracking: 0.03,
        fill: dim(T, 0.72),
        left: LEFT,
        right: 560,
        y: UNDER,
      }),
    );
  if (data.weather) {
    const wind = data.weather.wind.replace(/^WIND/, 'wind').replace('KM/H', 'km/h');
    const line = lineOfRuns(
      [
        { text: data.weather.temp, face: SANS, size: 28, tracking: 0.03, fill: dim(T, 0.72) },
        { text: wind, face: SANS, size: 28, tracking: 0.03, fill: soft, gap: 16 },
      ],
      { left: 600, right: RIGHT, y: UNDER, align: 'right' },
    );
    header.push(...line.nodes, {
      type: 'group',
      x: line.left - 42,
      y: UNDER - 27,
      scale: 32 / 256,
      children: [{ type: 'path', d: data.weather.icon, fill: dim(T, 0.72) }],
    });
  }

  // The pace key: the ramp with the pace at each end.
  const paceOf = (s: number) => clock(Math.round(1000 / s));
  const KEY_W = 150;
  const keyRight = lineOfRuns(
    [
      { text: paceOf(fast), face: SANS, size: 28, tracking: 0.02, fill: soft },
      { text: '/km', face: SANS, size: 28, tracking: 0.02, fill: soft, gap: 5 },
    ],
    { left: RIGHT - 160, right: RIGHT, y: CAPTION_Y, align: 'right' },
  );
  const keyX1 = keyRight.left - 14;
  const keyX0 = keyX1 - KEY_W;
  const key: Node[] = [
    ...keyRight.nodes,
    {
      type: 'rect',
      x: keyX0,
      y: CAPTION_Y - 15,
      w: KEY_W,
      h: 8,
      r: 4,
      fill: {
        linear: [keyX0, 0, keyX1, 0],
        stops: Array.from({ length: 9 }, (_, k) => [k / 8, core(k / 8)] as [number, string]),
      },
    },
    textBox(paceOf(slow), {
      face: SANS,
      size: 28,
      tracking: 0.02,
      fill: soft,
      left: keyX0 - 110,
      right: keyX0 - 14,
      y: CAPTION_Y,
      align: 'right',
    }),
  ];

  // Km numbers under the unrolled line.
  const stripAxis: Node[] = [];
  for (const m of marks) {
    if (m.last) continue;
    const x = sx(m.km * 1000);
    stripAxis.push(
      { type: 'path', d: linePath(x, STRIP.bottom + 14, x, STRIP.bottom + 22), stroke: dim(T, 0.35), width: 2 },
      textBox(String(Math.round(m.km)), {
        face: SANS,
        size: 26,
        fill: dim(T, 0.5),
        left: x - 30,
        right: x + 30,
        y: KM_Y + 4,
        align: 'center',
      }),
    );
  }

  // ----- the columns of numbers under everything -----
  const COLS = 4;
  const colLeft = (k: number) => LEFT + (k * (RIGHT - LEFT)) / COLS;
  const colRight = (k: number) => colLeft(k + 1) - 12;
  function column(k: number, label: string, value: string, unit: string, fill: string, icon?: string): Node[] {
    const left = colLeft(k);
    const right = colRight(k);
    const nodes: Node[] = [];
    let labelLeft = left;
    if (icon) {
      nodes.push({
        type: 'group',
        x: left,
        y: LABEL_Y - 21,
        scale: 25 / 24,
        children: [{ type: 'path', d: HEART, fill: icon }],
      });
      labelLeft += 33;
    }
    nodes.push(
      textBox(label, { face: SANS, size: 28, tracking: 0.03, fill: soft, left: labelLeft, right, y: LABEL_Y }),
    );
    // The numbers count, so every digit has its own cell, and they keep those cells when they settle.
    const v = figures(value, { face: SERIF, size: 92, fill, x: left, y: VALUE_Y, left, right });
    nodes.push(...v.nodes);
    if (unit)
      nodes.push(
        textBox(unit, { face: SANS, size: 30, fill: soft, left: left + v.width + 9, right: right + 12, y: VALUE_Y }),
      );
    return nodes;
  }

  const movingScale = route[N - 1].moving > 0 ? data.totals.moving / route[N - 1].moving : 1;

  function readout(frame: number, h: ReturnType<typeof headAt>): Node[] {
    const card = frame >= CARD;
    const done = frame >= DRAW_TO;
    const nodes: Node[] = [];
    nodes.push(
      ...column(
        0,
        'distance',
        done ? data.text.distance.value : (h.dist / 1000).toFixed(2),
        data.text.distance.unit,
        T.ink,
      ),
      ...column(1, 'time', done ? data.text.moving : clock(h.moving * movingScale), '', T.ink),
    );
    // While it runs, the pace takes the colour the line has at the head.
    if (card) nodes.push(...column(2, 'avg pace', data.text.pace.value, data.text.pace.unit, T.ink));
    else nodes.push(...column(2, 'pace', paceOf(h.speed), '/km', mix(core(h.heat), T.ink, 0.3)));
    const hr = card ? data.totals.avgHr : h.hr;
    if (hr)
      nodes.push(
        ...column(3, card ? 'avg heart rate' : 'heart rate', String(hr), 'bpm', T.ink, hrZoneColor(hr, MAX_HR)),
      );
    return nodes;
  }

  // ----- the ground -----
  function ground(frame: number): Node[] {
    const day = clamp01(frame / CARD);
    const a = 0.16 + 0.26 * day;
    return [
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: W,
        h: H,
        fill: {
          linear: [0, 0, 0, H],
          stops: [
            [0, T.bg],
            [1, T.bg2],
          ],
        },
      },
      // First light under the horizon, a little stronger as the run goes on.
      {
        type: 'rect',
        x: 0,
        y: 1240,
        w: W,
        h: H - 1240,
        fill: {
          radial: [W / 2, H + 240, 860],
          stops: [
            [0, alpha(T.palette[3], a)],
            [0.5, alpha(T.palette[2], a * 0.45)],
            [1, alpha(T.palette[1], 0)],
          ],
        },
      },
    ];
  }

  const ghostFull = polylinePath(pts);
  /** An unseen rectangle that fixes the size of a blurred layer, whatever is lit inside it. */
  const still = (x: number, y: number, w: number, h: number): Node => ({
    type: 'rect',
    x,
    y,
    w,
    h,
    fill: alpha(T.bg, 0),
  });

  function line(frame: number, h: ReturnType<typeof headAt>): Node[] {
    const nodes: Node[] = [];
    // The whole route, faint, from the start: it traces itself before the light sets off.
    const g = easeInOut((frame - GHOST_FROM) / (GHOST_TO - GHOST_FROM));
    if (g > 0) {
      const at = g * (N - 1);
      const gi = Math.min(N - 1, Math.floor(at));
      nodes.push({
        type: 'path',
        d: g >= 1 ? ghostFull : polylinePath(pts, 0, gi + 1, at - gi),
        stroke: dim(T, 0.17),
        width: 2.5,
        cap: 'round',
        join: 'round',
      });
    }
    if (frame < DRAW_FROM) return nodes;

    const { i, frac } = h;
    const done = frame >= DRAW_TO;
    // The exposure closes with a bloom, then settles a little brighter than while drawing.
    const flash = done ? 1 - easeOut((frame - DRAW_TO) / 40) : 0;
    const settle = done ? easeOut((frame - DRAW_TO) / 40) : 0;

    // Just behind the head the trail is still hot: a few overlapping lengths, brightest at the head. They
    // share the halo's blur.
    const tail: Node[] = done
      ? []
      : [52, 34, 19, 8].map((back) => ({
          type: 'path',
          d: polylinePath(pts, Math.max(0, i - back), i + 1, frac),
          stroke: alpha(T.ink, 0.22),
          width: weight(h.heat) + 10,
          cap: 'round',
          join: 'round',
        }));

    nodes.push(
      // Wide bloom: the light the trail throws on the night around it. `still` keeps the blurred layer the
      // same size on every frame, with its edges off the page.
      {
        type: 'group',
        blend: 'plus',
        blur: 120,
        opacity: 0.5 + 0.35 * flash + 0.1 * settle,
        children: [
          still(0, 0, W, H),
          ...lit(coarse, COARSE, i, frac, (u) => ({ stroke: halo(u), width: 44 + 22 * u })),
        ],
      },
      // Tight halo: the coloured fringe of the trail.
      {
        type: 'group',
        blend: 'plus',
        blur: 26,
        opacity: 0.8 + 0.2 * flash,
        children: [
          still(ROUTE_BOX.x - 30, ROUTE_BOX.y - 30, ROUTE_BOX.w + 60, STRIP.bottom + 40 - (ROUTE_BOX.y - 30)),
          ...lit(coarse, COARSE, i, frac, (u) => ({ stroke: halo(u), width: weight(u) + 12 })),
          ...tail,
          // The second trace glows in the same layer.
          ...(profile.length
            ? [
                {
                  type: 'path',
                  d: polylinePath(profile, 0, i + 1, frac),
                  stroke: stripHalo,
                  width: 9,
                  cap: 'round',
                  join: 'round',
                } as Node,
              ]
            : []),
        ],
      },
      // The trail itself.
      ...lit(fine, FINE, i, frac, (u) => ({ stroke: core(u), width: weight(u) })),
      // Its middle burns out where it is brightest: nothing on the slow stretches, almost white on the fast.
      ...lit(fine, FINE, i, frac, (u) => ({
        stroke: mix(core(u), T.ink, Math.min(1, 0.04 + 0.72 * u * u + 0.2 * flash)),
        width: 1.5 + 5 * u,
      })),
    );
    return nodes;
  }

  function head(frame: number, h: ReturnType<typeof headAt>): Node[] {
    if (frame < DRAW_FROM) return [];
    const leave = frame >= DRAW_TO ? 1 - easeOut((frame - DRAW_TO) / 24) : 1;
    const arrive = easeOut((frame - DRAW_FROM) / 12);
    const k = leave * arrive;
    if (k <= 0) return [];
    const c = halo(h.heat);
    const R = 104 * (0.6 + 0.4 * k);
    return [
      {
        type: 'group',
        blend: 'plus',
        children: [
          {
            type: 'path',
            d: circlePath(h.x, h.y, R),
            fill: {
              radial: [h.x, h.y, R],
              stops: [
                [0, alpha(T.ink, 0.8 * k)],
                [0.17, alpha(mix(c, T.ink, 0.4), 0.42 * k)],
                [0.5, alpha(c, 0.12 * k)],
                [1, alpha(c, 0)],
              ],
            },
          },
        ],
      },
      { type: 'path', d: circlePath(h.x, h.y, (weight(h.heat) / 2 + 5) * k), fill: T.ink },
    ];
  }

  function kmMarks(frame: number): Node[] {
    const nodes: Node[] = [];
    for (const m of marks) {
      const age = frame - m.frame;
      const w = weight(m.heat);
      if (age < 0) {
        // Still ahead: a faint notch on the faint route.
        if (frame >= GHOST_TO && !m.last) {
          nodes.push({
            type: 'path',
            d: linePath(m.x - m.nx * 9, m.y - m.ny * 9, m.x + m.nx * 9, m.y + m.ny * 9),
            stroke: dim(T, 0.28),
            width: 2,
          });
        }
        continue;
      }
      const land = easeOut(age / 10);
      const hot = 1 - easeOut(age / 40);
      const reach = w / 2 + 6 + 10 * land;
      if (!m.last)
        nodes.push({
          type: 'path',
          d: linePath(m.x - m.nx * (w / 2 + 5), m.y - m.ny * (w / 2 + 5), m.x + m.nx * reach, m.y + m.ny * reach),
          stroke: alpha(T.ink, 0.92),
          width: 2.5,
          cap: 'round',
        });
      if (age < 34 && !m.last) {
        // The moment the head passes: a ring of light opens around the mark.
        const r = 14 + 32 * easeOut(age / 24);
        const a = clamp01(1 - age / 34) ** 1.5;
        nodes.push({
          type: 'group',
          blend: 'plus',
          children: [
            { type: 'path', d: circlePath(m.x, m.y, r), stroke: alpha(core(m.heat), 0.8 * a), width: 2 + 3 * a },
          ],
        });
      }
      const slide = (1 - land) * 16;
      nodes.push({
        type: 'group',
        x: m.lx - m.dx * slide,
        y: m.ly - m.dy * slide,
        scale: 1 + 0.14 * hot,
        children: [
          textBox(m.name, {
            face: SANS,
            size: 26,
            tracking: 0.03,
            fill: alpha(T.ink, 0.62 * land),
            left: -HW - 18,
            right: HW + 18,
            y: -8,
            align: 'center',
          }),
          textBox(m.pace, {
            face: BOLD,
            size: 37,
            fill: alpha(mix(core(m.heat), T.ink, 0.4 + 0.6 * hot), land),
            left: -HW - 18,
            right: HW + 18,
            y: 26,
            align: 'center',
          }),
        ],
      });
    }
    return nodes;
  }

  /** Start and finish share one mark: a ring where the light sets off, filled when it comes home. */
  const endX = (pts[0][0] + pts[N - 1][0]) / 2;
  const endY = (pts[0][1] + pts[N - 1][1]) / 2;
  function ends(frame: number): Node[] {
    if (frame < GHOST_FROM) return [];
    const a = easeOut((frame - GHOST_FROM) / 12);
    const home = easeOut((frame - DRAW_TO) / 20);
    const nodes: Node[] = [
      { type: 'path', d: circlePath(endX, endY, 13), fill: groundAt(endY), stroke: alpha(T.ink, 0.92 * a), width: 3 },
    ];
    if (home > 0) nodes.push({ type: 'path', d: circlePath(endX, endY, 6.5 * home), fill: T.ink });
    return nodes;
  }

  function strip(frame: number, h: ReturnType<typeof headAt>): Node[] {
    if (!elev || !range) return [];
    const nodes: Node[] = [];
    const started = frame >= DRAW_FROM;
    const card = frame >= CARD;
    const hx = sx(h.dist);
    const j = Math.min(h.i + 1, N - 1);
    const alt = elev[h.i].alt + (elev[j].alt - elev[h.i].alt) * h.frac;
    const hy = sy(alt);
    const litClip = {
      rect: [STRIP.x0 - 8, STRIP.top - 40, hx - STRIP.x0 + 8, STRIP.bottom - STRIP.top + 80] as [
        number,
        number,
        number,
        number,
      ],
    };
    const wash = (a: number): Paint => ({
      linear: [0, STRIP.top, 0, STRIP.bottom + 14],
      stops: [
        [0, alpha(T.ink, a)],
        [1, alpha(T.ink, 0)],
      ],
    });

    // What is still to come: a faint profile.
    nodes.push(
      {
        type: 'group',
        clip: { d: profileArea },
        children: [
          {
            type: 'rect',
            x: STRIP.x0,
            y: STRIP.top - 10,
            w: STRIP.x1 - STRIP.x0,
            h: STRIP.bottom - STRIP.top + 30,
            fill: wash(0.06),
          },
        ],
      },
      { type: 'path', d: profileLine, stroke: dim(T, 0.2), width: 2.5, join: 'round', cap: 'round' },
    );
    if (started) {
      nodes.push({
        type: 'group',
        clip: litClip,
        children: [
          // Under the lit part the wash is stronger.
          {
            type: 'group',
            clip: { d: profileArea },
            children: [
              {
                type: 'rect',
                x: STRIP.x0,
                y: STRIP.top - 10,
                w: STRIP.x1 - STRIP.x0,
                h: STRIP.bottom - STRIP.top + 30,
                fill: wash(0.1),
              },
            ],
          },
          { type: 'path', d: profileLine, stroke: stripCore, width: 5, join: 'round', cap: 'round' },
        ],
      });
      if (frame < DRAW_TO + 24) {
        const k = frame >= DRAW_TO ? 1 - easeOut((frame - DRAW_TO) / 24) : 1;
        nodes.push(
          {
            type: 'group',
            blend: 'plus',
            children: [
              {
                type: 'path',
                d: circlePath(hx, hy, 44),
                fill: {
                  radial: [hx, hy, 44],
                  stops: [
                    [0, alpha(T.ink, 0.6 * k)],
                    [0.3, alpha(halo(h.heat), 0.3 * k)],
                    [1, alpha(halo(h.heat), 0)],
                  ],
                },
              },
            ],
          },
          { type: 'path', d: circlePath(hx, hy, 7 * k), fill: T.ink },
        );
      }
    }

    // The caption: what the second trace is, and the pace key across from it.
    const value = card || frame >= DRAW_TO ? (data.text.gain ?? '') : `${Math.round(started ? alt : elev[0].alt)} m`;
    const label = card || frame >= DRAW_TO ? 'elevation gain' : 'elevation';
    nodes.push(
      ...lineOfRuns(
        [
          { text: label, face: SANS, size: 28, tracking: 0.02, fill: soft },
          { text: value, face: SANS, size: 28, tracking: 0.02, fill: dim(T, 0.92), gap: 10 },
        ],
        { left: LEFT, right: 520, y: CAPTION_Y },
      ).nodes,
      ...key,
      ...stripAxis,
    );
    return nodes;
  }

  return {
    ...STORY,
    faces: FACES,
    sceneAt(frame) {
      const h = headAt(frame);
      const nodes: Node[] = [
        ...ground(frame),
        ...line(frame, h),
        ...kmMarks(frame),
        ...ends(frame),
        ...head(frame, h),
        ...strip(frame, h),
        ...readout(frame, h),
        ...header,
      ];
      // The closing credit: static, full strength, part of the closing card.
      if (frame >= CARD)
        nodes.push(
          textBox(data.closingCredit, {
            face: SANS,
            size: 28,
            tracking: 0.02,
            fill: dim(T, 0.78),
            left: LEFT,
            right: RIGHT,
            y: CREDIT_Y,
            align: 'center',
          }),
        );
      return nodes;
    },
  };
}
