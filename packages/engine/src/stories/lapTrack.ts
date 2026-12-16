// The track lap story on our engine: the port of packages/story's LapStory with the Minimal run scene (a
// track session on any of the 14 minimal track themes), drawn as a draw list instead of HTML. It is the
// reference consumer of the story shell (src/shell.ts): the backdrop, header, credits and totals card come
// from there, and only the runner, the chips, the lap panel and the lap rows are this story's own.
//
// The timing and the domain logic are shared with the Remotion version (@endou/core: lap timeline, pacing,
// formats, runner pose, theme maths). Where a comment says "CSS:", it names the rule a number comes from.

import { movingAt, type Activity, type Lap } from '@endou/core/model';
import { ICON_STROKE, runnerPose } from '@endou/core/sportIcons';
import { easeOutCubic, type StoryEffects } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import {
  buildLapTimeline,
  lapFrameState,
  sessionFrame,
  type LapFrame,
  type LapTimeline,
} from '@endou/core/story/lapTimeline';
import type { Theme } from '@endou/core/story/themes';
import { FPS, HEIGHT, MAX_FRAMES, pacing, pointAt, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import { circlePath, linePath, roundRectPath, type Node, type Scene } from '../drawlist';
import { pathAbs } from '../pathAbs';
import {
  alpha,
  backdrop,
  baseline,
  caps,
  capsWidth,
  cardEntrances,
  cardHead,
  deviceCredit,
  entrance,
  fadePanel,
  kitFaces,
  LEFT,
  LINE,
  onColor,
  RIGHT,
  SIDE,
  storyHeader,
  storyKit,
  storyScene,
  statsRow,
  valueLine,
  type Kit,
  type StatItem,
  type StoryFrame,
} from '../shell';
import { BOX_MARGIN, face, lineOfRuns, measure, textBox, type Run } from '../text';

export type LapTrackProps = {
  activity: Activity;
  /** One of the minimal track themes (themes.ts THEMES.track with scene 'minimal'). */
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  showHr: boolean;
  length: StoryLength;
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor sessions only. */
  weather?: Weather | null;
};

/** The faces a theme's track story draws with: load their metrics (text.ts `loadMetrics`) before building it. */
export const lapTrackFaces = (theme: Theme) => kitFaces(theme);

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
const PANEL = 1230;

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

export function lapTrackScene({
  activity,
  theme: t,
  maxHr,
  showHr,
  length,
  effects,
  weather = null,
}: LapTrackProps): Scene {
  if (t.family !== 'track' || t.scene !== 'minimal')
    throw new Error(`Theme ${t.id}: the engine's track story draws the minimal track themes only.`);
  const kit: Kit = storyKit({ theme: t, maxHr, effects, weather });
  const { display, body, fs, soft } = kit;
  const ink = t.ink;

  const pc = pacing(length);
  const tl = buildLapTimeline(activity, pc);
  const motion = lapMotion(tl);
  const journey = pc.beat !== 'totals' && pc.beat !== 'card';

  const effortColor = (lap: Lap) =>
    lap.role === 'main' ? t.accent : lap.role === 'rest' ? kit.dim(0.42) : kit.dim(0.75);
  const lapName = (i: number) => (tl.numbers[i] === null ? 'REST' : `LAP ${tl.numbers[i]}`);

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
  const hours = activity.moving >= 3600;

  // ----- the runner on the lap line -----
  const lineWeight = t.line?.weight ?? 9;
  const lapLineW = Math.max(4, lineWeight * 0.8);
  const ground = t.line?.ground ?? 'solid';
  const dash: [number, number] | null =
    ground === 'dashed' ? [lapLineW * 2.2, lapLineW * 1.8] : ground === 'dots' ? [0.1, lapLineW * 2.2] : null;
  const lineX = (frame: number) => {
    const f0 = tl.frames[0];
    const f1 = tl.frames[tl.frames.length - 1];
    return LINE_X0 + clamp01((frame - f0) / (f1 - f0 || 1)) * (LINE_X1 - LINE_X0);
  };
  const round = { cap: 'round', join: 'round' } as const;

  function venue(frame: number): Node {
    const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
    const feet = LINE_Y - lineWeight / 2 - 6;
    const x = WIDTH / 2 - 14 * RUN_SCALE;
    const children: Node[] = [];

    // Speed lines behind the runner: quicker, longer and stronger on faster laps, gone on rests.
    const strength = clamp01((motion.pace[f] - 0.3) / 0.7);
    if (strength > 0.01) {
      const len = 40 + 50 * strength;
      const rows = [96, 136, 176].map((y) => feet - (240 - y) * RUN_SCALE);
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
      y: feet - 240 * RUN_SCALE,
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
      children.push({ type: 'path', d: dashedLine(a, b, LINE_Y, dash), stroke: alpha(ink, 0.2), width, ...round });
      const done = Math.min(b, Math.max(a, now));
      if (done > a)
        children.push({
          type: 'path',
          d: dashedLine(a, done, LINE_Y, dash),
          stroke: lap.role === 'main' ? t.accent : ink,
          width,
          ...round,
        });
    });

    const sceneIn = easeOutCubic(frame / SCENE_FADE);
    return { type: 'group', y: (1 - sceneIn) * 40, opacity: sceneIn, children };
  }

  // ----- header: session line, lap name and clock, credit row -----
  const header = storyHeader(kit, activity, {
    caption: [TITLE, summary].filter(Boolean).join(' · '),
    fade: { height: 560, stops: [55, 100] },
    clockSample: formatClock(activity.moving, hours),
  });

  function headerAt(frame: number, state: LapFrame) {
    const intro = state.phase === 'intro' || pc.beat === 'reveal';
    return header.draw({
      label: intro ? TITLE.split(' ')[0] : lapName(state.lap),
      labelFill: intro ? ink : effortColor(tl.laps[state.lap]),
      labelIn: easeOutCubic(ramp(frame - (intro ? 0 : tl.frames[state.lap]), 0, 8)),
      clock: formatClock(movingAt(activity, state.t), hours),
    });
  }

  // ----- chips: the last three finished work laps, newest on the right -----
  // The weather line sits across from the Garmin credit, where the chips would be; they move down under it.
  const CHIPS_TOP = weather ? 476 : 420;
  const chipNo = fs(30);
  const chipClock = fs(40);
  // CSS: two spans aligned on their baselines inside 10 px padding and a 2 px border.
  const chipBase = Math.max(baseline(display('bold'), chipNo), baseline(display('bold'), chipClock));
  const chipH = Math.max(chipBase - baseline(display('bold'), chipNo) + chipNo * LINE, chipClock * LINE) + 24;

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
      out.push({
        type: 'group',
        y: (1 - v) * 16,
        opacity: v,
        children: [
          { type: 'rect', x, y: CHIPS_TOP, w, h: chipH, r: chipH / 2, fill: alpha(t.bg, 0.72) },
          {
            type: 'path',
            d: roundRectPath(x + 1, CHIPS_TOP + 1, w - 2, chipH - 2, chipH / 2 - 1),
            stroke: kit.dim(0.12),
            width: 2,
          },
          ...lineOfRuns(runs, {
            left: x + 22,
            right: x + 22 + inner / (1 - BOX_MARGIN) + 1,
            y: CHIPS_TOP + 12 + chipBase,
          }).nodes,
        ],
      });
      right = x - 14;
    }
    return out.reverse();
  }

  // ----- the panel under the runner: lap time, lap pace, distance, heart rate, the lap strip -----
  const bigSize = fs(112);
  const bigUnit = fs(40);
  const midSize = fs(64);
  const midUnit = fs(32);
  const capsBase = baseline(body('strong'), 24);
  const capsH = 24 * LINE;
  const topSpeed = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));
  const label = (text: string, o: { left: number; right: number; y: number; align?: 'right' }) => caps(kit, text, o);

  function panel(frame: number, state: LapFrame): Node[] {
    const lap = tl.laps[state.lap];
    const rest = lap.role === 'rest';
    // CSS: linear-gradient(0deg, bg, bg at 92% by 60%, clear by 100%) from the bottom edge up to 1230.
    const nodes: Node[] = [fadePanel(t, { top: PANEL, height: HEIGHT - PANEL, direction: 'up', stops: [60, 100] })];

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
      label(rest ? 'RESTING' : 'LAP TIME', { left: LEFT, right: 520, y: leftTop + capsBase }),
      textBox(formatClock(state.t - lap.start), {
        face: display('bold'),
        size: bigSize,
        fill: ink,
        left: LEFT,
        right: 520,
        y: leftTop + capsH + baseline(display('bold'), bigSize, 112),
      }),
      label('LAP PACE', { left: 540, right: RIGHT, y: rightTop + capsBase, align: 'right' }),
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
      label('DISTANCE', { left: LEFT, right: 640, y: rowB + capsBase }),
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
          { text: hr ? String(hr) : '—', face: display('bold'), size: midSize, fill: hr ? kit.hrColor(hr) : ink },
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
        children: [{ type: 'group', x: -12, y: -12, children: [{ type: 'path', d: HEART, fill: kit.hrColor(hr) }] }],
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
        const h = l.role === 'rest' ? 8 : Math.max(12, (l.avgSpeed / topSpeed) * height);
        const done = state.phase !== 'intro' && (i < state.lap || frame >= tl.frames[i + 1]);
        const current = i === state.lap && state.phase === 'draw';
        nodes.push({ type: 'rect', x, y: bottom - h, w, h, r: 4, fill: kit.dim(0.14) });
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

  function totals(frame: number): { nodes: Node[]; credit: StoryFrame['credit'] } {
    const entr = cardEntrances(frame, pc.beat, kit.effects.totals);
    const { cover, countUp, appear } = entr;
    const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: alpha(t.bg, cover) }];
    // CSS: a column from 250 px down, each item under the last.
    const head = cardHead(kit, activity, {
      caption: `${TITLE} · MOVING TIME`,
      clock: formatClock(activity.moving * countUp(6), hours),
      entrances: entr,
    });
    nodes.push(...head.nodes);
    let y = head.bottom;

    // Stats, spread across the row: each a label over a value with its unit.
    y += 8;
    const dist = formatDistance(activity.distance * countUp(12));
    const stats: StatItem[] = [];
    if (activity.distance > 0) stats.push({ label: 'DISTANCE', value: dist.value, unit: dist.unit, delay: 12 });
    if (showHr && activity.avgHr !== null) {
      stats.push({
        label: 'AVG HR',
        value: String(Math.round(activity.avgHr * countUp(16))),
        unit: 'bpm',
        color: kit.hrColor(activity.avgHr),
        delay: 16,
      });
    }
    const row = statsRow(kit, stats, { top: y, appear });
    nodes.push(...row.nodes);
    y += row.height;

    // One row per lap: number, time, distance and pace, the best lap's badge, average heart rate.
    y += 40;
    const noFace = display('bold');
    const noSize = fs(rowFont);
    const detailSize = Math.max(18, rowFont * 0.55);
    const bestSize = Math.max(16, rowFont * 0.42);
    // CSS: font-weight 600 and 700 in the body family, matched against the weights the theme loads.
    const badgeFace = body(600);
    const hrFace = body(700);
    // CSS: every cell is centred in the row's 2 px-bordered height, each on its own line box.
    const cellBase = (faceId: string, size: number) => (rowH - 2 - size * LINE) / 2 + baseline(faceId, size);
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
        const bw = capsWidth(kit, 'BEST', bestSize, 0.15) + 24;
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
              y: by + 2 + baseline(badgeFace, bestSize),
              size: bestSize,
              face: badgeFace,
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
          fill: kit.dim(0.72),
          left: LEFT + rowFont * 5.6 + 40,
          right,
          y: y + cellBase(body('regular'), detailSize),
        }),
      );
      if (showLapHr) {
        cells.push(
          textBox(String(lap.avgHr), {
            face: hrFace,
            size: detailSize,
            fill: kit.hrColor(lap.avgHr),
            left: RIGHT - hrW - 4,
            right: RIGHT,
            y: y + cellBase(hrFace, detailSize),
            align: 'right',
          }),
        );
      }
      cells.push({ type: 'rect', x: LEFT, y: y + rowH - 2, w: RIGHT - LEFT, h: 2, fill: kit.dim(0.1) });
      nodes.push(entrance(appear(delay), cells, { left: LEFT, top: y, height: rowH }, lap.role === 'main' ? 1 : 0.55));
      y += rowH;
    });
    if (hidden > 0) {
      nodes.push(
        entrance(
          appear(50),
          [
            textBox(`+${hidden} more laps`, {
              face: body('regular'),
              size: 26,
              fill: kit.dim(0.5),
              left: LEFT,
              right: RIGHT,
              y: y + (rowH - 26 * LINE) / 2 + baseline(body('regular'), 26),
            }),
          ],
          { left: LEFT, top: y, height: rowH },
        ),
      );
    }
    return { nodes, credit: head.credit };
  }

  return storyScene(kit, activity, {
    frames: pc.durationFrames,
    frame(frame): StoryFrame {
      const state = lapFrameState(frame, tl);
      const onTotals = state.phase === 'totals';
      const nodes: Node[] = [];
      let credit: StoryFrame['credit'] | null = null;
      // Once the card covers the frame, what is under it is not drawn at all.
      const covered = onTotals && cardEntrances(frame - pc.outroEnd, pc.beat, kit.effects.totals).cover >= 1;
      if (journey && !covered) {
        nodes.push(...backdrop(t, frame), venue(frame));
        const head = headerAt(frame, state);
        nodes.push(...head.nodes);
        credit = head.credit;
        // While the card comes in over the header, the header's credit goes under it with everything else;
        // the shell draws the card's own on top.
        if (onTotals) {
          const under = deviceCredit(kit, activity, head.credit);
          if (under) nodes.push(under);
        }
        if (!onTotals) nodes.push(...chips(frame));
        nodes.push(...panel(frame, state));
      } else nodes.push({ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: t.bg });
      if (onTotals) {
        const card = totals(frame - pc.outroEnd);
        nodes.push(...card.nodes);
        credit = card.credit;
      }
      return { nodes, credit: credit!, closing: onTotals };
    },
  });
}
