// Split by split: today's Afterglow pieces story, given the whole 30 s.
//
// Today the route assembles in 3 s, holds, and from 10 s on the totals card stands still for 20 s. This keeps
// everything the app already looks like (Afterglow's navy, dots and spectrum palette, one colour per km, the
// km badges and paces in two callout columns, the header with the clock, the totals card) and spends the
// middle on the run itself:
//
//   0–3.5 s   the pieces slide in from alternate edges and land with a flash, as today; their callouts draw
//             out; under the route, each km's bar rises with its piece (width = distance, height = pace).
//   3.5–24 s  the pieces fall back to ghosts and a runner runs the loop, one km every ~2 s: behind it the
//             route inks in again in that km's colour, its callout lights up, its bar fills, and the readout
//             under the route shows the km's pace, heart rate (Garmin zone colour) and climb while the
//             header clock and the distance count up.
//   24–30 s   the finished route shrinks up as today, the totals build under it, the split bars move onto the
//             card with the fastest km named; the closing credit sits static at the bottom.
//
// The route is fitted with the app's own callout layout (`layoutPieces` in @endou/core), so the badges sit
// where the app puts them. No street map: the engine has no images or tiles, so the route floats on the
// theme's dots.
//
// WISHES:
// - Barlow Condensed 800 (Afterglow's heavy weight); 700 stands in.
// - Inter 400/600, the app's body face; Space Grotesk 600 stands in for the small caps.
// - Images in renderStill/export, for the faded street map today's pieces sit on.

import { DEFAULT_MAX_HR, hrZoneColor } from '@endou/core/hrZones';
import type { StoryMap } from '@endou/core/map/types';
import type { Split as CoreSplit } from '@endou/core/splits';
import { easeOutCubic } from '@endou/core/story/effects';
import { formatClock, formatPace } from '@endou/core/story/format';
import { layoutPieces, LEFT_BADGE_X, RIGHT_BADGE_X, type Piece } from '@endou/core/story/piecesLayout';
import { alpha, casing, dim, mix, onColor, themeFor } from '@endou/core/story/themes';
import { circlePath, roundRectPath, type Node, type Scene } from '../../drawlist';
import { pathAbs } from '../../pathAbs';
import { lineOfRuns, textBox } from '../../text';
import { fitRoute, polylinePath, STORY, type RunData } from './_types';

export const meta = {
  slug: 'afterglow-splits',
  name: 'Split by split',
  concept:
    "Today's Afterglow pieces story, given the whole 30 s: the km pieces assemble as they do today, then a runner runs the loop and each km inks back in its colour with its callout, its bar and its pace, heart rate and climb, before today's totals card.",
};
export const MID_FRAME = 450;

/** Afterglow's display face is Barlow Condensed; its body face (Inter) is not bundled, Space Grotesk stands in. */
const D_HEAVY = 'barlow-condensed-700';
const D_BOLD = 'barlow-condensed-700';
const D_MED = 'barlow-condensed-500';
const CAPS = 'space-grotesk-600';
const BODY = 'space-grotesk-500';
export const FACES = [D_BOLD, D_MED, CAPS, BODY];

const W = STORY.width;
const H = STORY.height;
const SIDE = 72;
const LEFT = SIDE;
const RIGHT = W - SIDE;

// ---- timing (frames) ----
const ASSEMBLE_FROM = 8;
const STAGGER = 5;
const LAND = 22;
const LEADER = 10;
/** The pieces fall back to ghosts, then the runner sets off. */
const GHOST_FROM = 96;
const GHOST_TO = 114;
const RUN_FROM = 116;
const RUN_TO = 716;
/** The closing card: the art shrinks up, the totals build, the credit is there from CREDIT_AT on. */
const CARD_FROM = 722;
const CARD_MOVE = 22;
const CREDIT_AT = CARD_FROM + CARD_MOVE;

// ---- layout ----
const ROUTE_BOX = { x: 250, y: 480, w: 580, h: 700 };
const ART_CENTER: [number, number] = [W / 2, ROUTE_BOX.y + ROUTE_BOX.h / 2];
const CARD_SCALE = 0.6;
const CARD_CENTER_Y = 700;
/** The readout and bars under the route while it runs, and where the bars sit on the closing card. */
const PANEL = { label: 1262, big: 1356, sub: 1404, barTop: 1436, barBase: 1568, barLabel: 1606 };
const CARD = {
  label: 990,
  clock: 1150,
  statLabel: 1218,
  stat: 1296,
  barTop: 1352,
  barBase: 1462,
  barLabel: 1498,
  fastest: 1552,
};
const BAR_GAP = 8;
const BAR_MIN = 0.3;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const fade = (opacity: number, children: Node[]): Node => ({ type: 'group', opacity: clamp01(opacity), children });

const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);

export function scene(data: RunData): Scene {
  const t = themeFor('run', 'run-afterglow');
  const kind = 'run' as const;
  const maxHr = Math.max(DEFAULT_MAX_HR, data.totals.maxHr ?? 0);
  const route = data.route.points;
  const n = route.length;
  const splits = data.splits;
  const total = data.totals.distance;
  const hours = data.totals.moving >= 3600;

  // ---- the route, fitted and laid out with the app's own callout columns ----
  const pts = fitRoute(data.route, ROUTE_BOX, 12);
  const map = { xs: pts.map((p) => p[0]), ys: pts.map((p) => p[1]) } as unknown as StoryMap;
  const layout = layoutPieces(map, splits.map((s) => ({ ...s, rest: false })) as unknown as CoreSplit[]);
  const colors = splits.map((_, k) => t.palette[k % t.palette.length]);
  /** What is still to run: one quiet ink, like today's ghost loop, so the kms already run carry all the colour. */
  const GHOST = mix(t.bg, t.ink, 0.14);
  const piecePath = splits.map((s) => polylinePath(pts, s.firstPoint, Math.min(n, s.lastPoint + 1)));
  const starts = layout.pieces.map((_, k) => ASSEMBLE_FROM + k * STAGGER);
  const paces = splits.map((s) => formatPace(kind, s.distance / s.time));
  const kmText = splits.map((s) => s.label.replace(/^KM /, ''));
  const fastest = splits.reduce((b, s, k) => (s.distance >= 500 && s.pace < splits[b].pace ? k : b), 0);

  // ---- where the runner is: constant speed through the distance, so every km gets the same time ----
  const distAt = (frame: number) => total * ramp(frame, RUN_FROM, RUN_TO);
  function pointAtDist(d: number) {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (route[mid].dist <= d) lo = mid;
      else hi = mid - 1;
    }
    const i = Math.min(lo, n - 2);
    const a = route[i];
    const b = route[i + 1];
    const u = b.dist > a.dist ? clamp01((d - a.dist) / (b.dist - a.dist)) : 0;
    return {
      i,
      u,
      x: lerp(pts[i][0], pts[i + 1][0], u),
      y: lerp(pts[i][1], pts[i + 1][1], u),
      moving: lerp(a.moving, b.moving, u),
    };
  }
  const splitStart = splits.map((s) => route[s.firstPoint].dist);
  const splitEnd = splits.map((_, k) => (k + 1 < splits.length ? splitStart[k + 1] : total));
  const currentSplit = (d: number) => {
    let k = 0;
    while (k < splits.length - 1 && d >= splitEnd[k]) k++;
    return k;
  };

  // ---- backdrop: Afterglow's dots, one path ----
  let dots = '';
  for (let y = 30; y < H; y += 60) for (let x = 30; x < W; x += 60) dots += circlePath(x, y, 2);
  const backdrop: Node[] = [
    { type: 'rect', x: 0, y: 0, w: W, h: H, fill: t.bg },
    { type: 'path', d: dots, fill: alpha(t.ink, 0.07) },
  ];

  // ---- header: static except the clock; the device credit never moves ----
  const header: Node[] = [
    textBox(data.title.toUpperCase(), {
      face: CAPS,
      size: 26,
      tracking: 0.18,
      fill: dim(t, 0.6),
      left: LEFT,
      right: 640,
      y: 240,
    }),
    textBox(data.date.label, {
      face: CAPS,
      size: 26,
      tracking: 0.18,
      fill: dim(t, 0.6),
      left: 640,
      right: RIGHT,
      y: 240,
      align: 'right',
    }),
    textBox(data.sport, { face: D_HEAVY, size: 112, fill: t.ink, left: LEFT, right: 560, y: 372 }),
  ];
  if (data.deviceCredit) {
    header.push(
      textBox(data.deviceCredit.toUpperCase(), {
        face: CAPS,
        size: 22,
        tracking: 0.12,
        fill: dim(t, 0.65),
        left: LEFT,
        right: 560,
        y: 422,
      }),
    );
  }
  if (data.weather) {
    const w = lineOfRuns(
      [
        { text: data.weather.temp, face: CAPS, size: 22, tracking: 0.12, fill: t.ink },
        { text: `· ${data.weather.wind}`, face: CAPS, size: 22, tracking: 0.12, fill: dim(t, 0.65), gap: 10 },
      ],
      { left: 600, right: RIGHT, y: 422, align: 'right' },
    );
    header.push(...w.nodes, {
      type: 'group',
      x: w.left - 12 - 36,
      y: 422 - 30,
      scale: 36 / 256,
      children: [{ type: 'path', d: data.weather.icon, fill: t.ink }],
    });
  }
  const clock = (sec: number): Node =>
    textBox(formatClock(sec, hours), {
      face: D_BOLD,
      size: 132,
      fill: t.ink,
      left: 560,
      right: RIGHT,
      y: 372,
      align: 'right',
    });

  // ---- one km's callout, as the app draws it (CalloutMark + PaceTag) ----
  function callout(piece: Piece, k: number, since: number, strength: number, lit: number): Node[] {
    const c = piece.callout;
    if (!c || since < 0) return [];
    const left = c.side === 'left';
    const size = layout.labelSize;
    const r = size * 0.5;
    const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
    const elbow = left ? bx + r + 28 : bx - r - 28;
    const edge = left ? bx + r : bx - r;
    // The leader line draws out from the piece.
    const u = easeOutCubic(since / LEADER);
    const legA = Math.abs(elbow - c.anchor[0]) + Math.abs(c.y - c.anchor[1]);
    const legB = Math.abs(edge - elbow);
    let along = u * (legA + legB);
    let line = `M${c.anchor[0]} ${c.anchor[1]}`;
    const a = Math.min(1, along / Math.max(1, legA));
    line += `L${lerp(c.anchor[0], elbow, a)} ${lerp(c.anchor[1], c.y, a)}`;
    along -= legA;
    if (along > 0) line += `L${lerp(elbow, edge, Math.min(1, along / Math.max(1, legB)))} ${c.y}`;
    const labelIn = ramp(since, LEADER * 0.6, LEADER + 6);
    const color = colors[k];
    const badgeR = r * (1 + 0.22 * lit);
    const km = kmText[k];
    const paceRuns = lineOfRuns(
      [
        { text: paces[k].value, face: D_BOLD, size, fill: t.ink },
        { text: paces[k].unit, face: D_MED, size: size * 0.5, fill: dim(t, 0.6), gap: size * 0.12 },
      ],
      left
        ? { left: 12, right: bx - r - 10, y: c.y + size * 0.36, align: 'right' }
        : { left: bx + r + 10, right: W - 12, y: c.y + size * 0.36, align: 'left' },
    );
    const nodes: Node[] = [
      { type: 'path', d: circlePath(c.anchor[0], c.anchor[1], 5), fill: color },
      { type: 'path', d: line, stroke: alpha(color, 0.9), width: 3, cap: 'round', join: 'round' },
    ];
    const tag: Node[] = [];
    if (lit > 0)
      tag.push({ type: 'path', d: circlePath(bx, c.y, badgeR + 9), stroke: alpha(color, 0.55 * lit), width: 3 });
    tag.push(
      { type: 'path', d: circlePath(bx, c.y, badgeR), fill: color },
      textBox(km, {
        face: D_HEAVY,
        size: (km.length > 2 ? r * 0.8 : r * 1.05) * (1 + 0.22 * lit),
        fill: onColor(color),
        left: bx - badgeR,
        right: bx + badgeR,
        y: c.y + badgeR * (km.length > 2 ? 0.28 : 0.36),
        align: 'center',
      }),
      ...paceRuns.nodes,
    );
    nodes.push({ type: 'group', x: (1 - labelIn) * (left ? 16 : -16), opacity: labelIn, children: tag });
    return [fade(strength, nodes)];
  }

  // ---- the split bars: width is the distance, height the pace (faster is taller) ----
  const speeds = splits.map((s) => s.distance / s.time);
  const vMin = Math.min(...speeds);
  const vMax = Math.max(...speeds);
  const barShare = speeds.map((v) => BAR_MIN + (1 - BAR_MIN) * (vMax > vMin ? (v - vMin) / (vMax - vMin) : 1));
  const barRoom = RIGHT - LEFT - BAR_GAP * (splits.length - 1);
  const barX: number[] = [];
  const barW = splits.map((s) => (barRoom * s.distance) / total);
  for (let k = 0; k < splits.length; k++) barX.push(k ? barX[k - 1] + barW[k - 1] + BAR_GAP : LEFT);
  /** fill: 0…1 of each bar's height in colour; `lit` marks the km being run; the rest is the bar's ghost. */
  function bars(top: number, base: number, labelY: number, fill: number[], lit: number, ghost: number): Node[] {
    const out: Node[] = [];
    const full = base - top;
    splits.forEach((_, k) => {
      const h = full * barShare[k];
      out.push({ type: 'rect', x: barX[k], y: base - h, w: barW[k], h, r: 6, fill: alpha(GHOST, ghost) });
      const f = fill[k];
      if (f > 0) out.push({ type: 'rect', x: barX[k], y: base - h * f, w: barW[k], h: h * f, r: 6, fill: colors[k] });
      if (k === lit) {
        out.push({
          type: 'path',
          d: roundRectPath(barX[k] - 4, base - h - 4, barW[k] + 8, h + 8, 9),
          stroke: t.ink,
          width: 3,
        });
      }
      out.push(
        textBox(kmText[k], {
          face: BODY,
          size: 22,
          fill: k === lit ? t.ink : dim(t, 0.6),
          left: barX[k] - BAR_GAP / 2,
          right: barX[k] + barW[k] + BAR_GAP / 2,
          y: labelY,
          align: 'center',
          minSize: 14,
        }),
      );
    });
    return out;
  }

  // ---- the readout under the route while it runs ----
  function readout(k: number, d: number, sinceKm: number): Node[] {
    const s = splits[k];
    const color = colors[k];
    const inKm = easeOutCubic(sinceKm / 8);
    const nodes: Node[] = [
      textBox('THIS KM', {
        face: CAPS,
        size: 24,
        tracking: 0.2,
        fill: dim(t, 0.6),
        left: LEFT,
        right: 540,
        y: PANEL.label,
      }),
      textBox('DISTANCE', {
        face: CAPS,
        size: 24,
        tracking: 0.2,
        fill: dim(t, 0.6),
        left: 600,
        right: RIGHT,
        y: PANEL.label,
        align: 'right',
      }),
      ...lineOfRuns(
        [
          { text: (d / 1000).toFixed(2), face: D_BOLD, size: 104, fill: t.ink },
          { text: 'km', face: D_MED, size: 40, fill: dim(t, 0.6), gap: 10 },
        ],
        { left: 640, right: RIGHT, y: PANEL.big, align: 'right' },
      ).nodes,
    ];
    const kmNodes: Node[] = [
      { type: 'path', d: circlePath(LEFT + 38, PANEL.big - 36, 38), fill: color },
      textBox(kmText[k], {
        face: D_HEAVY,
        size: kmText[k].length > 2 ? 34 : 46,
        fill: onColor(color),
        left: LEFT,
        right: LEFT + 76,
        y: PANEL.big - 36 + (kmText[k].length > 2 ? 12 : 16),
        align: 'center',
      }),
      ...lineOfRuns(
        [
          { text: paces[k].value, face: D_BOLD, size: 104, fill: t.ink },
          { text: paces[k].unit, face: D_MED, size: 40, fill: dim(t, 0.6), gap: 10 },
        ],
        { left: LEFT + 96, right: 600, y: PANEL.big },
      ).nodes,
    ];
    const sub: Node[] = [];
    if (s.avgHr !== null) {
      const hr = hrZoneColor(s.avgHr, maxHr);
      sub.push(
        { type: 'group', x: LEFT, y: PANEL.sub - 22, scale: 26 / 24, children: [{ type: 'path', d: HEART, fill: hr }] },
        ...lineOfRuns(
          [
            { text: String(Math.round(s.avgHr)), face: CAPS, size: 26, fill: hr },
            { text: 'BPM', face: CAPS, size: 20, tracking: 0.12, fill: dim(t, 0.6), gap: 8 },
          ],
          { left: LEFT + 36, right: 300, y: PANEL.sub },
        ).nodes,
      );
    }
    if (s.gain !== null) {
      sub.push(
        ...lineOfRuns(
          [
            { text: `+${Math.round(s.gain)}`, face: CAPS, size: 26, fill: t.ink },
            { text: 'M CLIMB', face: CAPS, size: 20, tracking: 0.12, fill: dim(t, 0.6), gap: 8 },
          ],
          { left: 300, right: 600, y: PANEL.sub },
        ).nodes,
      );
    }
    nodes.push({ type: 'group', y: (1 - inKm) * 14, opacity: inKm, children: [...kmNodes, ...sub] });
    const avg = formatPace(kind, d / Math.max(1, pointAtDist(d).moving));
    nodes.push(
      ...lineOfRuns(
        [
          { text: 'AVG', face: CAPS, size: 20, tracking: 0.2, fill: dim(t, 0.6) },
          { text: d > 50 ? avg.value : '–', face: CAPS, size: 26, fill: t.ink, gap: 10 },
          { text: avg.unit.toUpperCase(), face: CAPS, size: 20, tracking: 0.12, fill: dim(t, 0.6), gap: 6 },
        ],
        { left: 640, right: RIGHT, y: PANEL.sub, align: 'right' },
      ).nodes,
    );
    return nodes;
  }

  // ---- the totals card, as today's (MOVING TIME, then distance, pace, heart rate), with the fastest km ----
  function totals(since: number): Node[] {
    const appear = (delay: number, children: Node[]): Node => {
      const u = easeOutCubic((since - delay) / 18);
      return { type: 'group', y: (1 - u) * 30, opacity: u, children };
    };
    const count = (delay: number) => easeOutCubic((since - delay) / 30);
    const col = (RIGHT - LEFT) / 3;
    const stat = (i: number, label: string, value: string, unit: string, fill: string): Node[] => [
      textBox(label, {
        face: CAPS,
        size: 22,
        tracking: 0.2,
        fill: dim(t, 0.6),
        left: LEFT + i * col,
        right: LEFT + (i + 1) * col - 16,
        y: CARD.statLabel,
      }),
      ...lineOfRuns(
        [
          { text: value, face: D_BOLD, size: 76, fill },
          { text: unit, face: D_MED, size: 32, fill: dim(t, 0.6), gap: 8 },
        ],
        { left: LEFT + i * col, right: LEFT + (i + 1) * col - 16, y: CARD.stat },
      ).nodes,
    ];
    const hr = data.totals.avgHr;
    const nodes: Node[] = [
      appear(4, [
        textBox('MOVING TIME', {
          face: CAPS,
          size: 26,
          tracking: 0.2,
          fill: dim(t, 0.6),
          left: LEFT,
          right: RIGHT,
          y: CARD.label,
        }),
        textBox(formatClock(data.totals.moving * count(4), hours), {
          face: D_HEAVY,
          size: 168,
          fill: t.ink,
          left: LEFT,
          right: RIGHT,
          y: CARD.clock,
        }),
      ]),
      appear(10, stat(0, 'DISTANCE', ((total / 1000) * count(10)).toFixed(2), 'km', t.ink)),
      appear(12, stat(1, 'AVG PACE', data.text.pace.value, data.text.pace.unit, t.ink)),
    ];
    if (hr !== null)
      nodes.push(appear(14, stat(2, 'AVG HR', String(Math.round(hr * count(14))), 'bpm', hrZoneColor(hr, maxHr))));
    nodes.push(
      appear(24, [
        ...lineOfRuns(
          [
            { text: 'FASTEST', face: CAPS, size: 24, tracking: 0.2, fill: dim(t, 0.6) },
            { text: splits[fastest].label, face: CAPS, size: 24, tracking: 0.2, fill: colors[fastest], gap: 14 },
            {
              text: `· ${paces[fastest].value} ${paces[fastest].unit}`,
              face: CAPS,
              size: 24,
              tracking: 0.2,
              fill: dim(t, 0.6),
              gap: 14,
            },
          ],
          { left: LEFT, right: RIGHT, y: CARD.fastest },
        ).nodes,
      ]),
    );
    return nodes;
  }

  return {
    ...STORY,
    faces: FACES,
    sceneAt(frame) {
      const nodes: Node[] = [...backdrop];
      const ghost = ramp(frame, GHOST_FROM, GHOST_TO);
      const running = frame >= RUN_FROM;
      const d = distAt(frame);
      const cur = running && frame < RUN_TO ? currentSplit(d) : -1;
      const done = (k: number) => frame >= RUN_TO || (running && d >= splitEnd[k]);
      const card = easeOutCubic(ramp(frame, CARD_FROM, CARD_FROM + CARD_MOVE));
      const runner = pointAtDist(d);

      // ---- the art: ghost loop, pieces, callouts, runner ----
      const art: Node[] = [];
      const casingCol = casing(t);
      layout.pieces.forEach((piece, k) => {
        if (!piece.visible || frame < starts[k]) return;
        const p = ramp(frame, starts[k], starts[k] + LAND);
        const dx = piece.from * (1 - easeOutCubic(p));
        const op = clamp01(p / 0.45);
        // How lit the whole piece is: full when landed, ghost while waiting for the runner, full once run.
        const lit = done(k) ? 1 : 1 - ghost;
        const color = mix(GHOST, colors[k], lit);
        const parts: Node[] = [];
        if (lit > 0)
          parts.push({
            type: 'path',
            d: piecePath[k],
            stroke: alpha(casingCol, 0.85 * lit),
            width: 20,
            cap: 'round',
            join: 'round',
          });
        parts.push({ type: 'path', d: piecePath[k], stroke: color, width: 10, cap: 'round', join: 'round' });
        const flash = clamp01(1 - (frame - (starts[k] + LAND - 2)) / 10) * (frame >= starts[k] + LAND - 2 ? 0.8 : 0);
        if (flash > 0)
          parts.push({
            type: 'path',
            d: piecePath[k],
            stroke: alpha('#ffffff', flash),
            width: 10,
            cap: 'round',
            join: 'round',
          });
        if (k === cur) {
          // The km being run inks back in behind the runner, with a soft halo.
          const inked = polylinePath(pts, piece.firstPoint, runner.i + 1, runner.u);
          parts.push(
            { type: 'path', d: inked, stroke: alpha(colors[k], 0.22), width: 36, cap: 'round', join: 'round' },
            { type: 'path', d: inked, stroke: casingCol, width: 20, cap: 'round', join: 'round' },
            { type: 'path', d: inked, stroke: colors[k], width: 12, cap: 'round', join: 'round' },
          );
        }
        art.push(
          dx || op < 1 ? { type: 'group', x: dx, opacity: op, children: parts } : { type: 'group', children: parts },
        );
      });
      layout.pieces.forEach((piece, k) => {
        const since = frame - (starts[k] + LAND);
        const strength = done(k) || k === cur ? 1 : 1 - 0.72 * ghost;
        art.push(...callout(piece, k, since, strength, k === cur ? 1 : 0));
      });
      if (cur >= 0) {
        const c = colors[cur];
        art.push(
          { type: 'path', d: circlePath(runner.x, runner.y, 26), fill: alpha(c, 0.3) },
          { type: 'path', d: circlePath(runner.x, runner.y, 14), fill: t.ink },
          { type: 'path', d: circlePath(runner.x, runner.y, 14), stroke: c, width: 5 },
        );
      }
      const scale = lerp(1, CARD_SCALE, card);
      const cy = lerp(ART_CENTER[1], CARD_CENTER_Y, card);
      nodes.push({
        type: 'group',
        x: ART_CENTER[0],
        y: cy,
        scale,
        opacity: ramp(frame, 0, 10),
        children: [{ type: 'group', x: -ART_CENTER[0], y: -ART_CENTER[1], children: art }],
      });

      // ---- the bars: rise with their pieces, ghost, fill as each km is run, then move onto the card ----
      const fill = splits.map((_, k) => {
        if (done(k)) return 1;
        if (k === cur) return clamp01((d - splitStart[k]) / (splitEnd[k] - splitStart[k]));
        return easeOutCubic(ramp(frame, starts[k], starts[k] + LAND)) * (1 - ghost);
      });
      const rise = easeOutCubic(ramp(frame, ASSEMBLE_FROM, ASSEMBLE_FROM + LAND));
      nodes.push(
        fade(
          rise,
          bars(
            lerp(PANEL.barTop, CARD.barTop, card),
            lerp(PANEL.barBase, CARD.barBase, card),
            lerp(PANEL.barLabel, CARD.barLabel, card),
            fill,
            card > 0.5 ? fastest : cur,
            1,
          ),
        ),
      );

      // ---- the readout, while it runs ----
      const panel = ramp(frame, GHOST_FROM, GHOST_TO + 4) * (1 - ramp(frame, CARD_FROM, CARD_FROM + 10));
      if (panel > 0) {
        const k = cur >= 0 ? cur : running ? splits.length - 1 : 0;
        const sinceKm = cur >= 0 ? ((d - splitStart[k]) / total) * (RUN_TO - RUN_FROM) : 99;
        nodes.push(fade(panel, readout(k, d, sinceKm)));
      }

      // ---- header, clock, totals and the closing credit ----
      nodes.push(...header);
      const clockOn = 1 - ramp(frame, CARD_FROM, CARD_FROM + 10);
      if (clockOn > 0) nodes.push(fade(clockOn, [clock(running ? runner.moving : 0)]));
      if (frame >= CARD_FROM) nodes.push(...totals(frame - CARD_FROM));
      if (frame >= CREDIT_AT) {
        nodes.push(
          textBox(data.closingCredit, {
            face: BODY,
            size: 24,
            fill: dim(t, 0.6),
            left: LEFT,
            right: RIGHT,
            y: H - 300,
            align: 'center',
          }),
        );
      }
      return nodes;
    },
  };
}
