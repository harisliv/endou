// The track lap story on our engine: the port of packages/story's LapStory with the Minimal run scene
// (a track session on the first lap-view theme), drawn as a draw list instead of HTML.
//
// It is the same story, so the timing and the domain logic are shared with the Remotion version
// (@endou/core: lap timeline, pacing, formats, runner pose, theme maths). Only the layout is new: every
// position that flexbox and line boxes worked out in the browser is written down here as a number.
// Where a comment says "CSS:", it names the rule the number comes from, so the two can be compared.

import { hrZoneColor } from '@endou/core/hrZones';
import { garminCredit, movingAt, type Activity, type Lap } from '@endou/core/model';
import { ICON_STROKE, runnerPose } from '@endou/core/sportIcons';
import { DEFAULT_EFFECTS, easeInOutQuad, easeOutCubic, totalsEffect, type Pose } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import {
  buildLapTimeline,
  lapFrameState,
  sessionFrame,
  type LapFrame,
  type LapTimeline,
} from '@endou/core/story/lapTimeline';
import { alpha, BODY_FONTS, dim, FONTS, onColor, type Theme } from '@endou/core/story/themes';
import {
  FPS,
  HEIGHT,
  MAX_FRAMES,
  pacing,
  pointAt,
  WIDTH,
  type Beat,
  type StoryLength,
} from '@endou/core/story/timeline';
import { circlePath, linePath, roundRectPath, type Node, type Scene, type Text } from '../drawlist';
import { pathAbs } from '../pathAbs';
import { BOX_MARGIN, face, lineOfRuns, measure, textBox, type Run } from '../text';

/** The faces the story draws with: load their metrics (text.ts `loadMetrics`) before building it. */
export const LAP_TRACK_FACES = ['space-grotesk-400', 'space-grotesk-500', 'space-grotesk-600', 'space-grotesk-700'];

export type LapTrackProps = {
  activity: Activity;
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  showHr: boolean;
  length: StoryLength;
};

/** Left and right margin of every panel. */
const SIDE = 72;
const LEFT = SIDE;
const RIGHT = WIDTH - SIDE;
/** CSS: the app's body sets line-height 1.5, which every text without its own line height inherits. */
const LINE = 1.5;
const TITLE = 'TRACK SESSION';
const SCENE_FADE = FPS;
/** The lap line under the runner. */
const LINE_Y = 1150;
const LINE_X0 = SIDE + 8;
const LINE_X1 = WIDTH - SIDE - 8;
const RUN_SCALE = 1.9;
/** Every figure's strokes are as thick as the indoor ride's, which is drawn 2.3 times the icon grid. */
const STROKE_PX = ICON_STROKE * 2.3;
const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEPT', 'OCT', 'NOV', 'DEC'];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));

/** Per-frame motion of the runner (the same sums as the Remotion scene, in the same 32-bit floats). */
function lapMotion(tl: LapTimeline) {
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));
  const n = MAX_FRAMES + 1;
  const pace = new Float32Array(n);
  const turns = new Float32Array(n);
  const travel = new Float32Array(n);
  for (let f = 0; f < MAX_FRAMES; f++) {
    const st = lapFrameState(f, tl);
    const lap = tl.laps[st.lap];
    const rest = lap.role === 'rest' || st.phase === 'intro' || st.phase === 'totals';
    const p = pace[f];
    pace[f + 1] = p + ((rest ? 0 : 0.45 + 0.55 * (lap.avgSpeed / top)) - p) * 0.12;
    turns[f + 1] = turns[f] + (0.85 + p) / FPS;
    travel[f + 1] = travel[f] + 0.02 + 0.05 * clamp01((p - 0.3) / 0.7);
  }
  return { pace, turns, travel };
}

/** A group that puts a totals-card entrance on its children. Its texts never overlap, so each fades alone. */
function entrance(p: Pose, children: Node[], strength = 1): Node {
  const a = p.opacity * strength;
  return {
    type: 'group',
    x: p.x,
    y: p.y,
    children: a >= 1 ? children : children.map((c) => ({ type: 'group', opacity: a, children: [c] })),
  };
}

export function lapTrackScene({ activity, theme: t, maxHr, showHr, length }: LapTrackProps): Scene {
  if (t.font !== 'grotesk' || t.body !== 'grotesk')
    throw new Error(`Theme ${t.id}: only Space Grotesk is bundled so far.`);
  if (t.pattern !== 'plain' || t.glow || t.bg2 !== t.bg)
    throw new Error(`Theme ${t.id}: backdrops are not ported yet.`);

  const pc = pacing(length);
  const tl = buildLapTimeline(activity, pc);
  const motion = lapMotion(tl);
  const effect = totalsEffect(DEFAULT_EFFECTS.totals);
  const journey = pc.beat !== 'totals' && pc.beat !== 'card';

  // Faces: the theme's display weights and the body's.
  const display = (w: 'heavy' | 'bold' | 'medium') => `space-grotesk-${FONTS[t.font][w]}`;
  const body = (w: 'regular' | 'strong') => `space-grotesk-${BODY_FONTS[t.body][w]}`;
  const BODY_BOLD = 'space-grotesk-700';
  /** Display size for this theme's face. */
  const fs = (px: number) => Math.round(px * FONTS[t.font].scale);
  /**
   * CSS: from the top of a line box to its baseline; without a line height the body's 1.5 applies.
   * The numbers follow Chrome, where today's look was designed: it rounds a font's ascent and descent to
   * whole pixels and rounds the space above them down. Other browsers round differently, which is one
   * of the ways an HTML story moves by a pixel between them; here the result is the same everywhere.
   */
  const base = (faceId: string, size: number, lineHeight = size * LINE) => {
    const f = face(faceId);
    const ascent = Math.round(f.ascent * size);
    return Math.floor((lineHeight - ascent - Math.round(f.descent * size)) / 2) + ascent;
  };
  /**
   * CSS: a line box holding a big value and a smaller unit that inherits the same line height. The smaller
   * text hangs lower in its share of the line, so the line grows past the line height. Returns the
   * baseline from the top, and the line's real height.
   */
  const valueLine = (valueFace: string, valueSize: number, unitFace: string, unitSize: number, lineHeight: number) => {
    const above = base(valueFace, valueSize, lineHeight);
    const unitAbove = base(unitFace, unitSize, lineHeight);
    return {
      baseline: Math.max(above, unitAbove),
      height: Math.max(above, unitAbove) + Math.max(lineHeight - above, lineHeight - unitAbove),
    };
  };

  const ink = t.ink;
  const soft = dim(t, 0.6);
  const hrColor = (hr: number | null | undefined) => (hr ? hrZoneColor(hr, maxHr) : t.hr);
  const effortColor = (lap: Lap) =>
    lap.role === 'main' ? t.accent : lap.role === 'rest' ? dim(t, 0.42) : dim(t, 0.75);
  const lapName = (i: number) => (tl.numbers[i] === null ? 'REST' : `LAP ${tl.numbers[i]}`);

  /** Small caps in the body face: labels over numbers. */
  const smallCaps = (
    text: string,
    o: {
      left: number;
      right: number;
      y: number;
      size?: number;
      tracking?: number;
      fill?: string;
      align?: 'left' | 'right';
    },
  ): Text =>
    textBox(text, {
      face: body('strong'),
      size: o.size ?? 24,
      tracking: o.tracking ?? 0.2,
      fill: o.fill ?? soft,
      left: o.left,
      right: o.right,
      y: o.y,
      align: o.align,
    });

  // ----- static text -----
  const work = tl.laps.filter((l) => l.role === 'main');
  const summary = (() => {
    if (work.length < 2) return null;
    const d = work[0].distance;
    const same = d > 0 && work.every((l) => Math.abs(l.distance - d) <= Math.max(5, d * 0.03));
    if (!same) return `${work.length} LAPS`;
    const dist = formatDistance(Math.round(d / 25) * 25);
    return `${work.length} × ${dist.value} ${dist.unit.toUpperCase()}`;
  })();
  const start = new Date(activity.startTime);
  const date = `${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()}`;
  const credit = garminCredit(activity.source)?.toUpperCase() ?? null;
  const hours = activity.moving >= 3600;

  // ----- the runner on the lap line -----
  const lineWeight = t.line?.weight ?? 9;
  const lapLineW = Math.max(4, lineWeight * 0.8);
  const lineX = (frame: number) => {
    const f0 = tl.frames[0];
    const f1 = tl.frames[tl.frames.length - 1];
    return LINE_X0 + clamp01((frame - f0) / (f1 - f0 || 1)) * (LINE_X1 - LINE_X0);
  };
  const round = { cap: 'round', join: 'round' } as const;

  function venue(frame: number): Node {
    const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
    const ground = LINE_Y - lineWeight / 2 - 6;
    const x = WIDTH / 2 - 14 * RUN_SCALE;
    const children: Node[] = [];

    // Speed lines behind the runner: quicker, longer and stronger on faster laps, gone on rests.
    const strength = clamp01((motion.pace[f] - 0.3) / 0.7);
    if (strength > 0.01) {
      const len = 40 + 50 * strength;
      const rows = [96, 136, 176].map((y) => ground - (240 - y) * RUN_SCALE);
      rows.forEach((y, k) => {
        const u = (((motion.travel[f] + k / rows.length) % 1) + 1) % 1;
        const x0 = x - 96 * RUN_SCALE - u * 160;
        children.push({
          type: 'group',
          opacity: (1 - u) * 0.45 * strength,
          children: [{ type: 'path', d: linePath(x0, y, x0 - len, y), stroke: ink, width: lineWeight * 0.7, ...round }],
        });
      });
    }

    // The run icon's runner: far leg and arm, body, near leg and arm, then the head.
    const pose = runnerPose(motion.turns[f] * Math.PI * 2, motion.pace[f], 240 - ICON_STROKE / 2);
    const stroke = { stroke: ink, width: STROKE_PX / RUN_SCALE, ...round };
    children.push({
      type: 'group',
      x: x - 112 * RUN_SCALE,
      y: ground - 240 * RUN_SCALE,
      scale: RUN_SCALE,
      children: [
        ...pose.lines.map((d): Node => ({ type: 'path', d, ...stroke })),
        { type: 'path', d: circlePath(pose.head.x, pose.head.y, pose.head.r), ...stroke },
      ],
    });

    // The session as one line: finished laps in the accent, the rest faint, rests thinner.
    const now = lineX(sessionFrame(frame, tl));
    tl.laps.forEach((lap, i) => {
      const a = lineX(tl.frames[i]) + (i ? 5 : 0);
      const b = lineX(tl.frames[i + 1]) - 5;
      if (b <= a) return;
      const width = lap.role === 'rest' ? lapLineW * 0.45 : lapLineW;
      children.push({ type: 'path', d: linePath(a, LINE_Y, b, LINE_Y), stroke: alpha(ink, 0.2), width, ...round });
      const done = Math.min(b, Math.max(a, now));
      if (done > a)
        children.push({
          type: 'path',
          d: linePath(a, LINE_Y, done, LINE_Y),
          stroke: lap.role === 'main' ? t.accent : ink,
          width,
          ...round,
        });
    });

    const sceneIn = easeOutCubic(frame / SCENE_FADE);
    return { type: 'group', y: (1 - sceneIn) * 40, opacity: sceneIn, children };
  }

  // ----- header: session line, lap name and clock, device credit -----
  const HEADER_ROW = 262;
  const labelSize = fs(112);
  const clockSize = fs(132);
  // CSS: two spans of line height 120 px aligned on their baselines; the deeper baseline wins.
  const headerBase =
    HEADER_ROW + Math.max(base(display('heavy'), labelSize, 120), base(display('bold'), clockSize, 120));

  function header(frame: number, state: LapFrame): Node[] {
    const intro = state.phase === 'intro' || pc.beat === 'reveal';
    const labelIn = easeOutCubic(ramp(frame - (intro ? 0 : tl.frames[state.lap]), 0, 8));
    const nodes: Node[] = [
      // CSS: linear-gradient(180deg, bg, bg at 92% by 55%, clear by 100%) over the top 560 px.
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: WIDTH,
        h: 560,
        fill: {
          linear: [0, 0, 0, 560],
          stops: [
            [0, t.bg],
            [0.55, alpha(t.bg, 0.92)],
            [1, alpha(t.bg, 0)],
          ],
        },
      },
      smallCaps([TITLE, summary].filter(Boolean).join(' · '), {
        left: LEFT,
        right: 760,
        y: 210 + base(body('strong'), 28),
        size: 28,
        tracking: 0.18,
      }),
      smallCaps(date, {
        left: 780,
        right: RIGHT,
        y: 210 + base(body('strong'), 28),
        size: 28,
        tracking: 0.18,
        align: 'right',
      }),
      {
        type: 'group',
        y: (1 - labelIn) * 18,
        opacity: labelIn,
        children: [
          textBox(intro ? TITLE.split(' ')[0] : lapName(state.lap), {
            face: display('heavy'),
            size: labelSize,
            fill: intro ? ink : effortColor(tl.laps[state.lap]),
            left: LEFT,
            right: 560,
            y: headerBase,
          }),
        ],
      },
      textBox(formatClock(movingAt(activity, state.t), hours), {
        face: display('bold'),
        size: clockSize,
        fill: ink,
        left: 580,
        right: RIGHT,
        y: headerBase,
        align: 'right',
      }),
    ];
    if (credit)
      nodes.push(
        smallCaps(credit, {
          left: LEFT,
          right: RIGHT,
          y: 392 + base(body('strong'), 24),
          tracking: 0.12,
          fill: dim(t, 0.65),
        }),
      );
    return nodes;
  }

  // ----- chips: the last three finished work laps, newest on the right -----
  const chipNo = fs(30);
  const chipClock = fs(40);
  // CSS: two spans aligned on their baselines inside 10 px padding and a 2 px border.
  const chipBase = Math.max(base(display('bold'), chipNo), base(display('bold'), chipClock));
  const chipH = Math.max(chipBase - base(display('bold'), chipNo) + chipNo * LINE, chipClock * LINE) + 24;

  function chips(frame: number): Node[] {
    const done = tl.laps
      .map((lap, i) => ({ lap, i }))
      .filter(({ lap, i }) => frame >= tl.frames[i + 1] && lap.role === 'main');
    const shown = done.slice(-3);
    const out: Node[] = [];
    let right = RIGHT;
    for (let k = shown.length - 1; k >= 0; k--) {
      const { lap, i } = shown[k];
      const v = easeOutCubic(ramp(frame, tl.frames[i + 1], tl.frames[i + 1] + 8));
      const runs: Run[] = [
        { text: `L${tl.numbers[i]}`, face: display('bold'), size: chipNo, fill: effortColor(lap) },
        { text: formatClock(lap.end - lap.start), face: display('bold'), size: chipClock, fill: ink, gap: 12 },
      ];
      const inner = runs.reduce((w, r) => w + (r.gap ?? 0) + measure(face(r.face), r.text, r.size), 0);
      const w = inner + 44;
      const x = right - w;
      const top = 420;
      out.push({
        type: 'group',
        y: (1 - v) * 16,
        opacity: v,
        children: [
          { type: 'rect', x, y: top, w, h: chipH, r: chipH / 2, fill: alpha(t.bg, 0.72) },
          {
            type: 'path',
            d: roundRectPath(x + 1, top + 1, w - 2, chipH - 2, chipH / 2 - 1),
            stroke: dim(t, 0.12),
            width: 2,
          },
          ...lineOfRuns(runs, { left: x + 22, right: x + 22 + inner / (1 - BOX_MARGIN) + 1, y: top + 12 + chipBase })
            .nodes,
        ],
      });
      right = x - 14;
    }
    return out.reverse();
  }

  // ----- the panel under the runner: lap time, lap pace, distance, heart rate, the lap strip -----
  const PANEL = 1230;
  const bigSize = fs(112);
  const bigUnit = fs(40);
  const midSize = fs(64);
  const midUnit = fs(32);
  const capsBase = base(body('strong'), 24);
  const capsH = 24 * LINE;
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));

  function panel(frame: number, state: LapFrame): Node[] {
    const lap = tl.laps[state.lap];
    const rest = lap.role === 'rest';
    const nodes: Node[] = [
      // CSS: linear-gradient(0deg, bg, bg at 92% by 60%, clear by 100%) from the bottom edge up to 1230.
      {
        type: 'rect',
        x: 0,
        y: PANEL,
        w: WIDTH,
        h: HEIGHT - PANEL,
        fill: {
          linear: [0, HEIGHT, 0, PANEL],
          stops: [
            [0, t.bg],
            [0.6, alpha(t.bg, 0.92)],
            [1, alpha(t.bg, 0)],
          ],
        },
      },
    ];

    // Row A. CSS: two blocks with their bottoms aligned. The right one's value line holds a unit, which
    // makes it taller than the left one's 112 px, so the left block starts lower.
    const rowA = PANEL + 110;
    const right = valueLine(display('bold'), bigSize, display('medium'), bigUnit, 112);
    const leftH = capsH + 112;
    const rightH = capsH + right.height;
    const leftTop = rowA + Math.max(0, rightH - leftH);
    const rightTop = rowA + Math.max(0, leftH - rightH);
    const pace = formatPace('run', lap.avgSpeed);
    nodes.push(
      smallCaps(rest ? 'RESTING' : 'LAP TIME', { left: LEFT, right: 520, y: leftTop + capsBase }),
      textBox(formatClock(state.t - lap.start), {
        face: display('bold'),
        size: bigSize,
        fill: ink,
        left: LEFT,
        right: 520,
        y: leftTop + capsH + base(display('bold'), bigSize, 112),
      }),
      smallCaps('LAP PACE', { left: 540, right: RIGHT, y: rightTop + capsBase, align: 'right' }),
      ...lineOfRuns(
        [
          { text: rest ? '—' : pace.value, face: display('bold'), size: bigSize, fill: ink },
          { text: rest ? '' : pace.unit, face: display('medium'), size: bigUnit, fill: soft, gap: 10 },
        ],
        { left: 540, right: RIGHT, y: rightTop + capsH + right.baseline, align: 'right' },
      ).nodes,
    );

    // Row B: distance on the left, heart rate on the right, on one baseline.
    const rowB = PANEL + 296;
    const mid = valueLine(display('bold'), midSize, display('medium'), midUnit, 72);
    const lapDist = state.u * lap.distance;
    const midBase = rowB + capsH + mid.baseline;
    nodes.push(
      smallCaps('DISTANCE', { left: LEFT, right: 640, y: rowB + capsBase }),
      ...lineOfRuns(
        [
          { text: rest ? '—' : String(Math.round(lapDist)), face: display('bold'), size: midSize, fill: ink },
          {
            text: rest ? '' : `/ ${Math.round(lap.distance)} m`,
            face: display('medium'),
            size: midUnit,
            fill: soft,
            gap: 8,
          },
        ],
        { left: LEFT, right: 640, y: midBase },
      ).nodes,
    );
    if (showHr) {
      const { i } = pointAt(activity, state.t);
      const p0 = activity.points[i];
      const p1 = activity.points[Math.min(i + 1, activity.points.length - 1)];
      const hr = p0.hr ?? p1.hr;
      const line = lineOfRuns(
        [
          { text: hr ? String(hr) : '—', face: display('bold'), size: midSize, fill: hr ? hrColor(hr) : ink },
          { text: 'bpm', face: display('medium'), size: midUnit, fill: soft, gap: 8 },
        ],
        { left: 660 + 52, right: RIGHT, y: midBase, align: 'right' },
      );
      nodes.push(...line.nodes);
      // The heart, 40 px, 12 px left of the number, centred on the line, beating at the heart rate.
      const phase = ((frame / 30) * ((hr ?? 60) / 60)) % 1;
      const beat = 1 + 0.16 * Math.max(0, Math.sin(phase * Math.PI * 2)) ** 3;
      const cx = line.left - 12 - 20;
      const cy = rowB + capsH + mid.height / 2;
      nodes.push({
        type: 'group',
        x: cx,
        y: cy,
        scale: (40 / 24) * beat,
        children: [{ type: 'group', x: -12, y: -12, children: [{ type: 'path', d: HEART, fill: hrColor(hr) }] }],
      });
    }

    // The strip: one bar per lap, as wide as its screen time and as tall as its speed.
    if (tl.laps.length > 1) {
      const width = WIDTH - SIDE * 2;
      const height = 76;
      const gap = tl.laps.length > 30 ? 3 : 6;
      const span = tl.frames[tl.frames.length - 1] - tl.frames[0];
      const usable = width - gap * (tl.laps.length - 1);
      const widths = tl.laps.map((_, i) => Math.max(3, ((tl.frames[i + 1] - tl.frames[i]) / span) * usable));
      // CSS: bars that together overflow the strip shrink in proportion to their width.
      const over = widths.reduce((a, w) => a + w, 0) - usable;
      const shrink = over > 0 ? usable / (usable + over) : 1;
      const bottom = PANEL + 420 + height;
      let x = LEFT;
      tl.laps.forEach((l, i) => {
        const w = widths[i] * shrink;
        const h = l.role === 'rest' ? 8 : Math.max(12, (l.avgSpeed / top) * height);
        const done = state.phase !== 'intro' && (i < state.lap || frame >= tl.frames[i + 1]);
        const current = i === state.lap && state.phase === 'draw';
        nodes.push({ type: 'rect', x, y: bottom - h, w, h, r: 4, fill: dim(t, 0.14) });
        if (done) nodes.push({ type: 'rect', x, y: bottom - h, w, h, r: 4, fill: effortColor(l) });
        else if (current && state.u > 0) {
          nodes.push({
            type: 'group',
            clip: { rect: [x, bottom - h, w, h, 4] },
            children: [{ type: 'rect', x, y: bottom - h, w: w * state.u, h, fill: effortColor(l) }],
          });
        }
        x += w + gap;
      });
    }
    return nodes;
  }

  // ----- the totals card -----
  function cardEntrances(frame: number, beat: Beat) {
    if (beat === 'card') {
      const pose = effect.pose(easeInOutQuad(ramp(frame, 0, 60)));
      return { cover: 1, countUp: (_delay: number) => 1, appear: (_delay: number) => pose };
    }
    return {
      cover: ramp(frame, 0, 10),
      countUp: (delay: number) => (effect.count > 0 ? easeOutCubic(ramp(frame, delay, delay + effect.count)) : 1),
      appear: (delay: number) => effect.pose(ramp(frame, delay, delay + effect.frames)),
    };
  }

  const numbered = tl.laps
    .map((lap, i) => ({ lap, n: tl.numbers[i] }))
    .filter((r): r is { lap: Lap; n: number } => r.n !== null);
  let rows = numbered.length > 14 ? numbered.filter((r) => r.lap.role === 'main') : numbered;
  const hidden = rows.length > 14 ? rows.length - 13 : 0;
  if (hidden) rows = rows.slice(0, 13);
  const best =
    work.length > 1
      ? numbered.filter((r) => r.lap.role === 'main').reduce((a, b) => (b.lap.avgSpeed > a.lap.avgSpeed ? b : a)).n
      : null;
  const rowH = Math.min(64, Math.floor(800 / (rows.length + (hidden ? 1 : 0))));
  const rowFont = Math.round(rowH * 0.72);
  const statSize = fs(96);
  const statUnit = fs(40);
  const totalSize = fs(200);

  function totals(frame: number): Node[] {
    const { cover, countUp, appear } = cardEntrances(frame, pc.beat);
    const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: alpha(t.bg, cover) }];
    // CSS: a column from 250 px down, each item under the last.
    let y = 250;
    nodes.push(
      entrance(appear(6), [
        smallCaps(`${TITLE} · MOVING TIME`, { left: LEFT, right: RIGHT, y: y + base(body('strong'), 28), size: 28 }),
      ]),
    );
    y += 28 * LINE;
    nodes.push(
      entrance(appear(6), [
        textBox(formatClock(activity.moving * countUp(6), hours), {
          face: display('heavy'),
          size: totalSize,
          fill: ink,
          left: LEFT,
          right: RIGHT,
          y: y + base(display('heavy'), totalSize, 210),
        }),
      ]),
    );
    y += 210;
    // The device credit: static, never part of an entrance.
    if (credit) {
      nodes.push(smallCaps(credit, { left: LEFT, right: RIGHT, y: y + capsBase, tracking: 0.12, fill: dim(t, 0.65) }));
      y += capsH;
    }

    // Stats, spread across the row: each a label over a value with its unit.
    y += 8;
    const stat = valueLine(display('bold'), statSize, display('medium'), statUnit, 100);
    const dist = formatDistance(activity.distance * countUp(12));
    const stats: { label: string; value: string; unit: string; color: string; delay: number }[] = [];
    if (activity.distance > 0)
      stats.push({ label: 'DISTANCE', value: dist.value, unit: dist.unit, color: ink, delay: 12 });
    if (showHr && activity.avgHr !== null) {
      stats.push({
        label: 'AVG HR',
        value: String(Math.round(activity.avgHr * countUp(16))),
        unit: 'bpm',
        color: hrColor(activity.avgHr),
        delay: 16,
      });
    }
    const widths = stats.map((s) =>
      Math.max(
        measure(face(body('strong')), s.label, 24, 0.2),
        measure(face(display('bold')), s.value, statSize) + 10 + measure(face(display('medium')), s.unit, statUnit),
      ),
    );
    const free = RIGHT - LEFT - widths.reduce((a, w) => a + w, 0);
    let sx = LEFT;
    stats.forEach((s, k) => {
      nodes.push(
        entrance(appear(s.delay), [
          smallCaps(s.label, { left: sx, right: RIGHT + 40, y: y + capsBase }),
          ...lineOfRuns(
            [
              { text: s.value, face: display('bold'), size: statSize, fill: s.color },
              { text: s.unit, face: display('medium'), size: statUnit, fill: soft, gap: 10 },
            ],
            { left: sx, right: RIGHT + 40, y: y + capsH + stat.baseline },
          ).nodes,
        ]),
      );
      sx += widths[k] + (stats.length > 1 ? free / (stats.length - 1) : 0);
    });
    y += capsH + stat.height;

    // One row per lap: number, time, distance and pace, the best lap's badge, average heart rate.
    y += 40;
    const noFace = display('bold');
    const noSize = fs(rowFont);
    const detailSize = Math.max(18, rowFont * 0.55);
    const bestSize = Math.max(16, rowFont * 0.42);
    // CSS: every cell is centred in the row's 2 px-bordered height, each on its own line box.
    const cellBase = (faceId: string, size: number) => (rowH - 2 - size * LINE) / 2 + base(faceId, size);
    rows.forEach(({ lap, n }, k) => {
      const delay = 20 + Math.min(k * 3, 30);
      const pace = formatPace('run', lap.avgSpeed);
      const hrW = rowFont * 2;
      const showLapHr = showHr && lap.avgHr !== null;
      let right = RIGHT - (showLapHr ? hrW + 20 : 0);
      const cells: Node[] = [
        textBox(`L${n}`, {
          face: noFace,
          size: noSize,
          fill: effortColor(lap),
          left: LEFT,
          right: LEFT + rowFont * 2.4 + 4,
          y: y + cellBase(noFace, noSize),
        }),
        textBox(formatClock(lap.end - lap.start), {
          face: noFace,
          size: noSize,
          fill: ink,
          left: LEFT + rowFont * 2.4 + 20,
          right: LEFT + rowFont * 5.6 + 24,
          y: y + cellBase(noFace, noSize),
        }),
      ];
      if (n === best) {
        const bw = measure(face(body('strong')), 'BEST', bestSize, 0.15) + 24;
        const bh = bestSize * LINE + 4;
        const bx = right - bw;
        const by = y + (rowH - 2 - bh) / 2;
        cells.push({
          type: 'group',
          children: [
            { type: 'rect', x: bx, y: by, w: bw, h: bh, r: bh / 2, fill: t.accent },
            {
              type: 'text',
              text: 'BEST',
              x: bx + 12,
              y: by + 2 + base(body('strong'), bestSize),
              size: bestSize,
              face: body('strong'),
              fill: onColor(t.accent),
              tracking: 0.15,
              box: [bx, bx + bw],
            },
          ],
        });
        right = bx - 20;
      }
      cells.push(
        textBox(`${Math.round(lap.distance)} m · ${pace.value}${pace.unit}`, {
          face: body('regular'),
          size: detailSize,
          fill: dim(t, 0.72),
          left: LEFT + rowFont * 5.6 + 40,
          right,
          y: y + cellBase(body('regular'), detailSize),
        }),
      );
      if (showLapHr) {
        cells.push(
          textBox(String(lap.avgHr), {
            face: BODY_BOLD,
            size: detailSize,
            fill: hrColor(lap.avgHr),
            left: RIGHT - hrW - 4,
            right: RIGHT,
            y: y + cellBase(BODY_BOLD, detailSize),
            align: 'right',
          }),
        );
      }
      cells.push({ type: 'rect', x: LEFT, y: y + rowH - 2, w: RIGHT - LEFT, h: 2, fill: dim(t, 0.1) });
      nodes.push(entrance(appear(delay), cells, lap.role === 'main' ? 1 : 0.55));
      y += rowH;
    });
    if (hidden > 0) {
      nodes.push(
        entrance(appear(50), [
          textBox(`+${hidden} more laps`, {
            face: body('regular'),
            size: 26,
            fill: dim(t, 0.5),
            left: LEFT,
            right: RIGHT,
            y: y + (rowH - 26 * LINE) / 2 + base(body('regular'), 26),
          }),
        ]),
      );
    }

    // The closing credit: static, one size, never animated (Strava's brand rules).
    const parts = ['Made with endou', activity.source.from === 'strava' ? 'Powered by Strava' : null].filter(Boolean);
    const creditTop = HEIGHT - 300 - 36;
    nodes.push(
      textBox(parts.join(' · '), {
        face: body('regular'),
        size: 24,
        fill: soft,
        left: LEFT,
        right: RIGHT,
        y: creditTop + base(body('regular'), 24, 36),
        align: 'center',
      }),
    );
    return nodes;
  }

  return {
    width: WIDTH,
    height: HEIGHT,
    fps: FPS,
    frames: pc.durationFrames,
    faces: LAP_TRACK_FACES,
    sceneAt(frame) {
      const state = lapFrameState(frame, tl);
      const onTotals = state.phase === 'totals';
      const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: t.bg }];
      // Once the card covers the frame, what is under it is not drawn at all.
      const covered = onTotals && cardEntrances(frame - pc.outroEnd, pc.beat).cover >= 1;
      if (journey && !covered) {
        nodes.push(venue(frame), ...header(frame, state));
        if (!onTotals) nodes.push(...chips(frame));
        nodes.push(...panel(frame, state));
      }
      if (onTotals) nodes.push(...totals(frame - pc.outroEnd));
      return nodes;
    },
  };
}
