// The lap story on our engine: the port of packages/story's LapStory, drawn as a draw list instead of HTML.
// Every lap view (a track session, a treadmill run, a pool swim, an indoor ride) in every theme of its family:
// the minimal line figures, the cartoon pool and trainer room, and the classic 3D track, 3D pool and power graph.
// The backdrop, header, credits and totals card come from the story shell (src/shell.ts); the venue under the
// header is one of the scenes in ./lap/, and the chips, the lap panel and the lap rows are this story's own.
//
// The timing and the domain logic are shared with the Remotion version (@endou/core: lap timeline, pacing,
// formats, the ride's metric, the figures' motion, theme maths). Where a comment says "CSS:", it names the rule a
// number comes from.

import { movingAt, type Activity, type Lap } from '@endou/core/model';
import { easeOutCubic, type StoryEffects } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import {
  buildLapTimeline,
  lapFrameState,
  type LapFrame,
  type LapScene,
  type LapTimeline,
} from '@endou/core/story/lapTimeline';
import {
  formatMetric,
  lapMetric,
  METRIC_UNIT,
  rideMetric,
  rideSeries,
  seriesAt,
  type RideMetric,
} from '@endou/core/story/ride';
import type { Theme, ThemeFamily } from '@endou/core/story/themes';
import { FPS, HEIGHT, pacing, pointAt, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import { roundRectPath, type Node, type Scene } from '../drawlist';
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
  upper,
  valueLine,
  type Kit,
  type StatItem,
  type StoryFrame,
} from '../shell';
import { BOX_MARGIN, face, lineOfRuns, measure, textBox, type Run } from '../text';
import { cartoonPool } from './lap/cartoonPool';
import { minimalRide, minimalRun, minimalSwim, minimalTreadmill } from './lap/minimal';
import { poolStadium } from './lap/poolStadium';
import { powerGraph } from './lap/powerGraph';
import { trainerRoom } from './lap/room';
import { trackStadium } from './lap/trackStadium';
import type { SceneBox, Venue, VenueInput } from './lap/venue';

export type LapStoryProps = {
  activity: Activity;
  /** Which lap view: the theme must come from the same family. */
  scene: LapScene;
  /** Metres; only used by the pool. */
  poolLength: number;
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  showHr: boolean;
  length: StoryLength;
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor sessions only. */
  weather?: Weather | null;
};

/** The faces a theme's lap story draws with: load their metrics (text.ts `loadMetrics`) before building it. */
export const lapFaces = (theme: Theme) => kitFaces(theme);

const TITLE: Record<LapScene, string> = {
  track: 'TRACK SESSION',
  treadmill: 'TREADMILL RUN',
  pool: 'POOL SWIM',
  indoor: 'INDOOR RIDE',
};
/** Each view's theme family. */
const FAMILY: Record<LapScene, ThemeFamily> = {
  track: 'track',
  treadmill: 'treadmill',
  pool: 'pool',
  indoor: 'indoor',
};
const BOX: Record<LapScene, SceneBox> = {
  track: { x: 50, y: 590, w: 980, h: 620 },
  treadmill: { x: 50, y: 590, w: 980, h: 620 },
  pool: { x: 50, y: 590, w: 980, h: 620 },
  indoor: { x: SIDE, y: 560, w: WIDTH - SIDE * 2, h: 660 },
};
/** Frames the venue takes to fade in. */
const SCENE_FADE = FPS;
const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);
const PANEL = 1230;
/** A CSS length as Chrome keeps it: whole 1/64 px units, cut toward zero. */
const layoutUnit = (v: number) => Math.trunc(v * 64) / 64;
/** Where Chrome paints a box edge-to-edge: both edges rounded to whole pixels. [start, size] */
const snapSpan = (at: number, size: number): [number, number] => [
  Math.round(at),
  Math.round(at + size) - Math.round(at),
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));

/** The venue a view draws in a theme: the minimal figures, the cartoon scenes or the classic ones. */
function venueFor(scene: LapScene, t: Theme, input: VenueInput, box: SceneBox): Venue {
  if (scene === 'treadmill') return minimalTreadmill(input);
  if (t.scene === 'minimal') {
    if (scene === 'track') return minimalRun(input);
    if (scene === 'pool') return minimalSwim(input);
    return minimalRide(input);
  }
  if (scene === 'track') return trackStadium(input, box);
  if (scene === 'pool') return t.scene === 'cartoon' ? cartoonPool(input) : poolStadium(input, box);
  return t.scene === 'cartoon' ? trainerRoom(input) : powerGraph(input, box);
}

export function lapScene({
  activity,
  scene,
  poolLength,
  theme: t,
  maxHr,
  showHr,
  length,
  effects,
  weather = null,
}: LapStoryProps): Scene {
  if (t.family !== FAMILY[scene])
    throw new Error(`Theme ${t.id}: the ${scene} lap story draws the ${FAMILY[scene]} themes only.`);
  const kit: Kit = storyKit({ theme: t, maxHr, effects, weather });
  const { display, body, fs, soft } = kit;
  const ink = t.ink;
  const indoor = scene === 'indoor';

  const pc = pacing(length);
  const tl = buildLapTimeline(activity, pc);
  const journey = pc.beat !== 'totals' && pc.beat !== 'card';
  const metric: RideMetric | null = indoor ? rideMetric(activity) : null;
  const series = metric ? rideSeries(activity, metric, tl.laps[0].start, tl.laps[tl.laps.length - 1].end) : [];
  const unit = metric ? METRIC_UNIT[metric] : '';
  const venue = journey ? venueFor(scene, t, { kit, activity, tl, poolLength, metric, series }, BOX[scene]) : null;

  const effortColor = (lap: Lap) =>
    lap.role === 'main' ? t.accent : lap.role === 'rest' ? kit.dim(0.42) : kit.dim(0.75);
  const lapName = (i: number) => (tl.numbers[i] === null ? 'REST' : `LAP ${tl.numbers[i]}`);
  const sport = scene === 'pool' ? 'swim' : 'run';

  // ----- static text -----
  const work = tl.laps.filter((l) => l.role === 'main');
  /** "8 × 400 M" when the work laps share a distance, else "8 LAPS". */
  const summary = (() => {
    if (work.length < 2) return null;
    const d = work[0].distance;
    const same = !indoor && d > 0 && work.every((l) => Math.abs(l.distance - d) <= Math.max(5, d * 0.03));
    if (!same) return `${work.length} LAPS`;
    const dist = formatDistance(Math.round(d / 25) * 25);
    return `${work.length} × ${dist.value} ${upper(dist.unit)}`;
  })();
  const hours = activity.moving >= 3600;

  function sceneAt(frame: number, state: LapFrame): Node {
    const lap = tl.laps[state.lap];
    const nodes = venue!({
      frame,
      state,
      resting: lap.role === 'rest' && state.phase === 'draw',
      color: effortColor(lap),
    });
    const sceneIn = easeOutCubic(frame / SCENE_FADE);
    return { type: 'group', y: (1 - sceneIn) * 40, opacity: sceneIn, children: nodes };
  }

  // ----- header: session line, lap name and clock, credit row -----
  const header = storyHeader(kit, activity, {
    caption: [TITLE[scene], summary].filter(Boolean).join(' · '),
    fade: { height: 560, stops: [55, 100] },
    clockSample: formatClock(activity.moving, hours),
  });

  function headerAt(frame: number, state: LapFrame) {
    const intro = state.phase === 'intro' || pc.beat === 'reveal';
    return header.draw({
      label: intro ? TITLE[scene].split(' ')[0] : lapName(state.lap),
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
  // An indoor ride's chip adds the lap's average in the body face (inherited, so its regular weight).
  const extraFace = body(400);
  const extraSize = 24;
  // CSS: spans aligned on their baselines inside 10 px padding and a 2 px border, each in its 1.5 line box.
  const chipItems: [string, number][] = [
    [display('bold'), chipNo],
    [display('bold'), chipClock],
  ];
  if (indoor && metric) chipItems.push([extraFace, extraSize]);
  const chipBase = Math.max(...chipItems.map(([f, s]) => baseline(f, s)));
  const chipH = Math.max(...chipItems.map(([f, s]) => chipBase - baseline(f, s) + s * LINE)) + 24;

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
      const extra = indoor ? lapMetric(lap, metric) : null;
      if (extra !== null && metric)
        runs.push({
          text: `${formatMetric(extra, metric)} ${unit}`,
          face: extraFace,
          size: extraSize,
          fill: kit.dim(0.65),
          gap: 12,
        });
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

  // ----- the panel under the venue: lap time, pace or power, distance or lap average, heart rate, the strip -----
  const bigSize = fs(112);
  const bigUnit = fs(40);
  const midSize = fs(64);
  const midUnit = fs(32);
  const capsBase = baseline(body('strong'), 24);
  const capsH = 24 * LINE;
  const topSpeed = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));
  const label = (text: string, o: { left: number; right: number; y: number; align?: 'right' }) => caps(kit, text, o);
  const mainLabel = metric === 'watts' ? 'POWER' : metric === 'speed' ? 'SPEED' : 'HEART RATE';

  function panel(frame: number, state: LapFrame): Node[] {
    const lap = tl.laps[state.lap];
    const rest = lap.role === 'rest';
    // CSS: linear-gradient(0deg, bg, bg at 92% by 60%, clear by 100%) from the bottom edge up to 1230.
    const nodes: Node[] = [fadePanel(t, { top: PANEL, height: HEIGHT - PANEL, direction: 'up', stops: [60, 100] })];

    // Row A: the lap's time on the left; its pace, or the ride's metric now, on the right.
    let main: { label: string; value: string; unit: string };
    if (indoor) {
      const now = metric ? seriesAt(series, state.t) : null;
      main = { label: mainLabel, value: now === null || !metric ? '—' : formatMetric(now, metric), unit };
    } else {
      const pace = formatPace(sport, lap.avgSpeed);
      main = { label: 'LAP PACE', value: rest ? '—' : pace.value, unit: rest ? '' : pace.unit };
    }
    // CSS: two blocks with their bottoms aligned. The right one's value line holds a unit, which makes it
    // taller than the left one's 112 px, so the left block starts lower.
    const rowA = PANEL + 110;
    const right = valueLine(display('bold'), bigSize, display('medium'), bigUnit, 112);
    const leftH = capsH + 112;
    const rightH = capsH + right.height;
    const leftTop = rowA + Math.max(0, rightH - leftH);
    const rightTop = rowA + Math.max(0, leftH - rightH);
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
      label(main.label, { left: 540, right: RIGHT, y: rightTop + capsBase, align: 'right' }),
      ...lineOfRuns(
        [
          { text: main.value, face: display('bold'), size: bigSize, fill: ink },
          { text: main.unit, face: display('medium'), size: bigUnit, fill: soft, gap: 10 },
        ],
        { left: 540, right: RIGHT, y: rightTop + capsH + right.baseline, align: 'right' },
      ).nodes,
    );

    // Row B: the lap's distance (or the ride's lap average) on the left, heart rate on the right, one baseline.
    let second: { label: string; value: string; unit: string };
    if (indoor) {
      const avg = lapMetric(lap, metric);
      second = {
        label: 'LAP AVERAGE',
        value: avg === null || !metric ? '—' : formatMetric(avg, metric),
        // CSS: the span's trailing space when there is no cadence collapses at the end of the line.
        unit: [unit, lap.avgCadence ? `· ${lap.avgCadence} rpm` : ''].join(' ').trim(),
      };
    } else {
      const lapDist = state.u * lap.distance;
      const lengths =
        scene === 'pool' && !rest
          ? ` · ${Math.min(Math.round(lap.distance / poolLength), Math.floor(lapDist / poolLength) + 1)}/${Math.round(lap.distance / poolLength)} lengths`
          : '';
      second = {
        label: 'DISTANCE',
        value: rest ? '—' : String(Math.round(lapDist)),
        unit: rest ? '' : `/ ${Math.round(lap.distance)} m${lengths}`,
      };
    }
    const rowB = PANEL + 296;
    const mid = valueLine(display('bold'), midSize, display('medium'), midUnit, 72);
    const midBase = rowB + capsH + mid.baseline;
    nodes.push(
      label(second.label, { left: LEFT, right: 640, y: rowB + capsBase }),
      ...lineOfRuns(
        [
          { text: second.value, face: display('bold'), size: midSize, fill: ink },
          { text: second.unit, face: display('medium'), size: midUnit, fill: soft, gap: 8 },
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

    // The strip: one bar per lap, as wide as its screen time and as tall as its speed (not for rides).
    if (!indoor && tl.laps.length > 1) {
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
      // Chrome lays the bars out in 1/64 px units and paints each box on whole pixels (round both
      // edges), so the bars here snap the same way: a fractional edge would blur where Chrome's is crisp.
      let x = LEFT;
      tl.laps.forEach((l, i) => {
        const w = layoutUnit(widths[i] * shrink);
        const h = layoutUnit(l.role === 'rest' ? 8 : Math.max(12, (l.avgSpeed / topSpeed) * height));
        const done = state.phase !== 'intro' && (i < state.lap || frame >= tl.frames[i + 1]);
        const current = i === state.lap && state.phase === 'draw';
        const [bx, bw] = snapSpan(x, w);
        const [by, bh] = snapSpan(bottom - h, h);
        nodes.push({ type: 'rect', x: bx, y: by, w: bw, h: bh, r: 4, fill: kit.dim(0.14) });
        if (done) nodes.push({ type: 'rect', x: bx, y: by, w: bw, h: bh, r: 4, fill: effortColor(l) });
        else if (current && state.u > 0) {
          const fw = snapSpan(x, layoutUnit(widths[i] * shrink * state.u))[1];
          nodes.push({
            type: 'group',
            clip: { rect: [bx, by, bw, bh, 4] },
            children: [{ type: 'rect', x: bx, y: by, w: fw, h: bh, fill: effortColor(l) }],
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
  const score = (l: Lap) => (indoor ? (lapMetric(l, metric) ?? 0) : l.avgSpeed);
  const workRows = numbered.filter((r) => r.lap.role === 'main');
  const best = workRows.length > 1 ? workRows.reduce((a, b) => (score(b.lap) > score(a.lap) ? b : a)).n : null;
  const rowH = Math.min(64, Math.floor(800 / (rows.length + (hidden ? 1 : 0))));
  const rowFont = Math.round(rowH * 0.72);
  const avgWatts = (() => {
    const ws = activity.points.map((p) => p.watts).filter((w): w is number => w !== null);
    return ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : null;
  })();
  const detail = (l: Lap) => {
    if (indoor) {
      const v = lapMetric(l, metric);
      return [
        v !== null && metric ? `${formatMetric(v, metric)} ${unit}` : null,
        l.avgCadence ? `${l.avgCadence} rpm` : null,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    const p = formatPace(sport, l.avgSpeed);
    return `${Math.round(l.distance)} m · ${p.value}${p.unit}`;
  };

  function totals(frame: number): { nodes: Node[]; credit: StoryFrame['credit'] } {
    const entr = cardEntrances(frame, pc.beat, kit.effects.totals);
    const { cover, countUp, appear } = entr;
    const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: alpha(t.bg, cover) }];
    // CSS: a column from 250 px down, each item under the last.
    const head = cardHead(kit, activity, {
      caption: `${TITLE[scene]} · MOVING TIME`,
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
    if (indoor && avgWatts !== null)
      stats.push({
        label: 'AVG POWER',
        value: String(Math.round(avgWatts * countUp(14))),
        unit: 'W',
        color: t.accent,
        delay: 14,
      });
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

    // One row per lap: number, time, the lap's detail, the best lap's badge, average heart rate.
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
        textBox(detail(lap), {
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
        nodes.push(...backdrop(t, frame), sceneAt(frame, state));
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

export type { LapTimeline };
