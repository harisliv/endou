// The street-map splits story on our engine: the port of packages/story's SplitsStory, drawn as a draw list.
// One GPS leg (a race's leg cut out with legActivity) on the whole-route street map, the route drawing split by
// split in the theme's palette, the header naming the split being drawn, the split rows dropping in under the
// map, then the totals card with the splits chart.
//
// The map is a scene image (images.ts) built once before frame 0 (map.ts loadStoryMap), placed by camera.ts
// exactly as Remotion places it, with Remotion's slow 5% push-in over the draw phase (PUSH_IN: a uniform scale
// about the route box's middle, not a camera that follows anything). Without the map (no network, tiles too
// slow) the route draws on the theme's background; everything else is the same.
//
// The timing and the domain logic are shared with the Remotion version (@endou/core: splits, splitsTimeline,
// pacing, camera, route paths, formats, theme maths). Where a comment says "CSS:", it names the rule a number
// comes from.

import type { StoryMap } from '@endou/core/map/types';
import type { AreaLevel, MapOptions } from '@endou/story/map/buildMap';
import { movingAt, type Activity } from '@endou/core/model';
import { computeSplits, elevationProfile, relativeSpeeds, type Split, type SplitBy } from '@endou/core/splits';
import { layerTransform, routeToScreen } from '@endou/core/story/camera';
import { easeOutCubic, type StoryEffects } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { dotXY, pathBetween } from '@endou/core/story/route';
import { buildSplitSegments, ROW_DROP_FRAMES, splitFrame, type SplitFrame } from '@endou/core/story/splitsTimeline';
import { casing, dim, mapColors, ramp, type Theme } from '@endou/core/story/themes';
import { activityTitle, HEIGHT, pacing, pointAt, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import { circlePath, type Node, type SceneImage } from '../drawlist';
import { pathAbs } from '../pathAbs';
import {
  alpha,
  baseline,
  cardEntrances,
  cardHead,
  caps,
  capsWidth,
  deviceCredit,
  entrance,
  fadePanel,
  kitFaces,
  LEFT,
  LINE,
  RIGHT,
  routeStroke,
  SIDE,
  statsRow,
  storyHeader,
  storyKit,
  storyScene,
  withAlpha,
  type Kit,
  type StatItem,
  type StoryFrame,
} from '../shell';
import { BOX_MARGIN, face, lineOfRuns, measure, textBox, type Run } from '../text';

export type SplitsProps = {
  /** One leg: a race's leg cut out with legActivity. */
  activity: Activity;
  /** Route space and placement (map.ts loadStoryMap's `map`, or routeOnlyMap when there are no tiles). */
  map: StoryMap;
  /** The street map's raster (loadStoryMap's `image`); null draws the route on the theme's background. */
  mapImage?: SceneImage | null;
  splitBy: SplitBy;
  showHr: boolean;
  /** A route theme with the map layout (run, bike or swim family). */
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor stories only. */
  weather?: Weather | null;
  length: StoryLength;
};

/** The faces a theme's splits story draws with: load their metrics (text.ts `loadMetrics`) before building it. */
export const splitsFaces = (theme: Theme) => kitFaces(theme);

/** The route sits between the title and the elevation strip (SplitsStory SPLITS_ROUTE_BOX, LABEL_BOX). */
export const SPLITS_ROUTE_BOX: [[number, number], [number, number]] = [
  [110, 500],
  [970, 1090],
];
export const SPLITS_LABEL_BOX: [[number, number], [number, number]] = [
  [40, 460],
  [1040, 1110],
];

/**
 * The map options a splits story's map is built with (Story.tsx buildRouteMap for a map theme): the whole frame,
 * the route in its box, the theme's map colours. Pass them to map.ts loadStoryMap.
 */
export function splitsMapOptions(
  theme: Theme,
  { areaLevel = 'city', trimMeters = 200 }: { areaLevel?: AreaLevel; trimMeters?: number } = {},
): MapOptions {
  return {
    width: WIDTH,
    height: HEIGHT,
    routeBox: SPLITS_ROUTE_BOX,
    labelBox: SPLITS_LABEL_BOX,
    areaLevel,
    trimMeters,
    colors: mapColors(theme),
  };
}

/** Total climb so far, at the bottom right of the map. */
const CLIMB_TOP = 1130;
const ROWS_TOP = 1200;
const ROW_H = 80;
/** Rows on screen at once; Instagram's reply bar covers anything lower. */
const VISIBLE_ROWS = 4;
/** The map creeps in this much over the draw phase so the frame never sits still. */
const PUSH_IN = 0.05;
/** Frames the map takes to fade in. */
const MAP_IN = 18;
/** The map's id in Scene.images. */
export const MAP_IMAGE = 'map';
/** Most splits on screen before only every 5th gets a marker and an axis label. */
const LABEL_ALL_MAX = 21;
/** Flat pace numbers on the chart up to this many splits, then turned sideways. */
const FLAT_MAX = 12;
/** Up to this many splits the unit follows each flat number; past it the bars are too narrow and it sits above. */
const UNIT_INLINE_MAX = 6;

const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);
/** SplitsStory's Triangle: a 10 × 10 view box. */
const TRI_UP = 'M5 1L9.5 9L0.5 9Z';
const TRI_DOWN = 'M5 9L9.5 1L0.5 1Z';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ramp01 = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));

/** "14 Oct 2026": toLocaleDateString('en-GB', day, short month, year), as SplitsStory prints it (mixed case). */
function splitsDate(activity: Activity): string {
  const d = new Date(activity.startTime);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** A line box holding inline boxes of different faces, sizes and line heights: its baseline and height (CSS). */
function lineOf(...parts: [faceId: string, size: number, lineHeight: number][]) {
  const above = parts.map(([f, s, lh]) => baseline(f, s, lh));
  const below = parts.map(([, , lh], i) => lh - above[i]);
  const a = Math.max(...above);
  return { baseline: a, height: a + Math.max(...below) };
}

/** A box wide enough for `width` px of text, from text.ts's point of view (it keeps BOX_MARGIN free). */
const room = (width: number) => width / (1 - BOX_MARGIN) + 1;

/** Text starting exactly at `x`, as a flex item of its own width puts it, in a box with room to spare. */
function inline(text: string, faceId: string, size: number, fill: string, x: number, y: number, tracking?: number) {
  const w = measure(face(faceId), text, size, tracking);
  return textBox(text, { face: faceId, size, fill, left: x, right: x + room(w), y, tracking });
}

/** Each node at opacity `a`: the same look as one faded group when they don't overlap, with no layer. */
const fadeEach = (nodes: Node[], a: number): Node[] =>
  a >= 1 ? nodes : a <= 0 ? [] : nodes.map((n): Node => ({ type: 'group', opacity: a, children: [n] }));

/** SplitsStory's Triangle at `size` px with its top left at x, y. */
const triangle = (up: boolean, size: number, x: number, y: number, fill: string): Node => ({
  type: 'group',
  x,
  y,
  scale: size / 10,
  children: [{ type: 'path', d: up ? TRI_UP : TRI_DOWN, fill }],
});

export function splitsScene({
  activity,
  map,
  mapImage = null,
  splitBy,
  showHr,
  theme: t,
  maxHr,
  effects,
  weather = null,
  length,
}: SplitsProps): ReturnType<typeof storyScene> {
  if (t.layout !== 'map' || !['run', 'bike', 'swim'].includes(t.family))
    throw new Error(`Theme ${t.id}: the splits story draws the street-map route themes only.`);
  if (activity.legs.length !== 1)
    throw new Error('The splits story draws one leg: cut a race into its legs with legActivity first.');
  const kit: Kit = storyKit({ theme: t, maxHr, effects, weather });
  const { display, fs, soft } = kit;
  const ink = t.ink;
  const pc = pacing(length);
  const splits = computeSplits(activity, splitBy);
  const last = splits.length - 1;
  const rel = relativeSpeeds(splits);
  // Split colours run along the theme's palette, slow to fast.
  const colors = rel.map((r) => (r === null ? dim(t, 0.45) : ramp(t, r)));
  const elev = elevationProfile(activity.points);
  const segments = buildSplitSegments(splits, pc);
  const kind = activity.legs[0].kind;
  const hours = activity.moving >= 3600;
  const title = activityTitle(activity);
  /** Whether the splits play out on screen, rather than the route arriving finished. */
  const journey = pc.beat === 'full' || pc.beat === 'steps';
  const shortest = pc.beat === 'totals' || pc.beat === 'card';
  const layer = mapImage ? map.layers[0] : undefined;

  // ----- the route, in route space -----
  const basePath = pathBetween(map, splits[0].firstPoint, splits[last].lastPoint);
  const wholeSplits = splits.map((s) => pathBetween(map, s.firstPoint, s.lastPoint));
  const badge = casing(t);
  const markers = splits.slice(0, -1).flatMap((s, k) => {
    const every = splits.length <= LABEL_ALL_MAX ? 1 : 5;
    if (s.rest || (k + 1) % every !== 0) return [];
    const { i, frac } = pointAt(activity, s.end);
    const xy = dotXY(map, i, frac);
    if (!xy) return [];
    return [{ x: xy[0], y: xy[1], label: s.label.replace(/^(KM|LAP) /, ''), split: k }];
  });

  /** CSS: the camera's scale, 1 to 1.05 over the draw phase (Remotion's interpolate, extended left). */
  const camScale = (frame: number) => {
    const a = Math.min(0, pc.introEnd);
    const u = Math.min(1, (frame - a) / (pc.drawEnd - a));
    return 1 + PUSH_IN * u;
  };

  function mapAndRoute(frame: number, state: SplitFrame): Node[] {
    const cam = { ...map.full, s: camScale(frame) };
    const view = routeToScreen(cam, map.focus);
    const mapIn = clamp01(frame / MAP_IN);
    const nodes: Node[] = [];
    if (layer && mapIn > 0) {
      const lt = layerTransform(layer, cam, map.focus);
      nodes.push({
        type: 'group',
        opacity: mapIn,
        children: [
          {
            type: 'image',
            id: MAP_IMAGE,
            x: lt.tx,
            y: lt.ty,
            w: Math.round(layer.rect.w * layer.s) * lt.r,
            h: Math.round(layer.rect.h * layer.s) * lt.r,
          },
        ],
      });
    }

    const started = state.phase !== 'intro';
    const finished = state.phase === 'outro' || state.phase === 'totals';
    const { i, frac } = pointAt(activity, state.t);
    const dotRoute = dotXY(map, i, frac);
    // SVG's non-scaling strokes: widths in screen pixels inside the scaled route group.
    const unit = 1 / view.s;
    const route: Node[] = [
      { type: 'path', d: basePath, stroke: withAlpha(badge, 0.85), width: 14 * unit, cap: 'round', join: 'round' },
      { type: 'path', d: basePath, stroke: withAlpha(ink, 0.2), width: 5 * unit, cap: 'round', join: 'round' },
    ];
    splits.forEach((s, k) => {
      if (!started || k > state.index) return;
      const d =
        k < state.index || finished
          ? wholeSplits[k]
          : pathBetween(map, s.firstPoint, Math.min(i + 1, s.lastPoint), dotRoute);
      // In a steps story each split flashes as it lands.
      const landing = pc.beat === 'steps' && k === state.index && state.phase === 'draw';
      const flash = landing ? 0.7 * (1 - ramp01(state.sinceStart, 6, 18)) : 0;
      route.push(...routeStroke(t, d, { color: colors[k], width: 9, flash, unit }));
    });
    const svg: Node[] = basePath ? [{ type: 'group', x: view.tx, y: view.ty, scale: view.s, children: route }] : [];

    for (const m of markers) {
      if (!started || !(m.split < state.index || finished)) continue;
      const x = m.x * view.s + view.tx;
      const y = m.y * view.s + view.ty;
      const r = m.label.length > 2 ? 15 : 13;
      const markFace = display('bold');
      svg.push(
        { type: 'path', d: circlePath(x, y, r), fill: ink, stroke: badge, width: 2 },
        textBox(m.label, {
          face: markFace,
          size: fs(17),
          fill: t.bg,
          left: x - r,
          right: x + r,
          y: y + 6,
          align: 'center',
        }),
      );
    }
    if (dotRoute && started && !finished && pc.beat === 'full') {
      const x = dotRoute[0] * view.s + view.tx;
      const y = dotRoute[1] * view.s + view.ty;
      const c = colors[state.index];
      svg.push(
        { type: 'path', d: circlePath(x, y, 36), fill: withAlpha(c, 0.18) },
        { type: 'path', d: circlePath(x, y, 12), fill: c, stroke: ink, width: 4 },
      );
    }
    // CSS: the SVG's opacity is one layer over all of it (the casing, the lines and the badges overlap).
    if (svg.length)
      nodes.push(mapIn >= 1 ? { type: 'group', children: svg } : { type: 'group', opacity: mapIn, children: svg });
    return nodes;
  }

  // ----- header: title and place, date, split name and clock, credit row -----
  const header = storyHeader(kit, activity, {
    caption: [title, map.areaName].filter(Boolean).join(' · '),
    date: splitsDate(activity),
    fade: { height: 540, stops: [45, 100] },
    clockSample: formatClock(activity.moving, hours),
  });

  function headerAt(frame: number, state: SplitFrame) {
    const intro = state.phase === 'intro' || !journey;
    return header.draw({
      label: intro ? title : splits[state.index].label,
      labelFill: intro ? ink : colors[state.index],
      labelIn: easeOutCubic(ramp01(frame - (intro ? 0 : segments[state.index].f0), 0, 8)),
      clock: formatClock(movingAt(activity, state.t - splits[0].start), hours),
    });
  }

  // ----- the climb so far, right-aligned under the map -----
  const capsFace = kit.body('strong');
  const boldFace = display('bold');
  const mediumFace = display('medium');
  const s40 = fs(40);
  const s26 = fs(26);
  const climbH = Math.max(24 * LINE, s40 * LINE, s26 * LINE, 18);

  function climb(meters: number): Node[] {
    // CSS: flex, align-items center, gaps 12 and 8, right edge at RIGHT. The number and "m" have no tracking.
    const num = String(Math.round(meters));
    const mW = measure(face(mediumFace), 'm', s26);
    const numW = measure(face(boldFace), num, s40);
    const labelW = capsWidth(kit, 'ELEVATION');
    const mX = RIGHT - mW;
    const numX = mX - 8 - numW;
    const triX = numX - 8 - 18;
    const labelX = triX - 12 - labelW;
    const top = (h: number) => CLIMB_TOP + (climbH - h) / 2;
    return [
      caps(kit, 'ELEVATION', {
        left: labelX,
        right: labelX + room(labelW),
        y: top(24 * LINE) + baseline(capsFace, 24),
      }),
      triangle(true, 18, triX, top(18), ink),
      inline(num, boldFace, s40, ink, numX, top(s40 * LINE) + baseline(boldFace, s40)),
      inline('m', mediumFace, s26, soft, mX, top(s26 * LINE) + baseline(mediumFace, s26)),
    ];
  }

  // ----- the split rows: the current split drops in on top and pushes the finished ones down -----
  const s44 = fs(44);
  const s62 = fs(62);
  const s28 = fs(28);
  const content = ROW_H - 2; // CSS: border-box, 2 px bottom border
  const labelLine = s44 * LINE;
  const paceLine = lineOf([boldFace, s62, s62 * LINE], [mediumFace, s28, s28 * LINE]);
  const unitLine = s28 * LINE;

  function row(
    s: Split,
    color: string,
    y: number,
    opacity: number,
    pace: { value: string; unit: string },
    gain: number | null,
    loss: number | null,
    hr: number | null | undefined,
    frame: number,
  ): Node[] {
    const mid = (h: number) => y + (content - h) / 2;
    const textBase = mid(labelLine) + baseline(boldFace, s44, labelLine);
    const unitBase = (f: string) => mid(unitLine) + baseline(f, s28, unitLine);
    const nodes: Node[] = [
      { type: 'rect', x: LEFT, y: mid(50), w: 12, h: 50, r: 6, fill: color },
      textBox(s.label, { face: boldFace, size: s44, fill: color, left: LEFT + 34, right: LEFT + 214, y: textBase }),
      ...lineOfRuns(
        [
          { text: pace.value, face: boldFace, size: s62, fill: ink },
          { text: pace.unit, face: mediumFace, size: s28, fill: soft, gap: 8 },
        ],
        { left: LEFT + 214, right: LEFT + 464, y: mid(paceLine.height) + paceLine.baseline },
      ).nodes,
    ];
    // Heart rate on the right: the heart, the number, "bpm", 10 px apart.
    if (hr !== undefined) {
      const bpmW = measure(face(mediumFace), 'bpm', s28);
      const hrText = hr === null ? '—' : String(Math.round(hr));
      const hrW = measure(face(boldFace), hrText, s44);
      const bpmX = RIGHT - bpmW;
      const hrX = bpmX - 10 - hrW;
      const heartX = hrX - 10 - 32;
      const phase = ((frame / 30) * ((hr ?? 60) / 60)) % 1;
      const beat = 1 + 0.16 * Math.max(0, Math.sin(phase * Math.PI * 2)) ** 3;
      nodes.push(
        {
          type: 'group',
          x: heartX + 16,
          y: mid(32) + 16,
          scale: (32 / 24) * beat,
          children: [{ type: 'group', x: -12, y: -12, children: [{ type: 'path', d: HEART, fill: kit.hrColor(hr) }] }],
        },
        inline(hrText, boldFace, s44, hr ? kit.hrColor(hr) : ink, hrX, textBase),
        inline('bpm', mediumFace, s28, soft, bpmX, unitBase(mediumFace)),
      );
    }
    // Elevation: after the pace, or at the right edge when there is no heart-rate column.
    if (gain !== null && loss !== null) {
      const g = String(Math.round(gain));
      const l = String(Math.round(loss));
      const gW = measure(face(boldFace), g, s44);
      const lW = measure(face(boldFace), l, s44);
      const mW = measure(face(mediumFace), 'm', s28);
      const width = 20 + 8 + gW + 8 + 14 + 8 + 20 + 8 + lW + 8 + mW;
      // CSS: with the heart rate, it follows the pace span and may run under the heart-rate column, as flexbox lets it.
      let x = hr === undefined ? RIGHT - width : LEFT + 464;
      nodes.push(triangle(true, 20, x, mid(20), ink));
      x += 28;
      nodes.push(inline(g, boldFace, s44, ink, x, textBase));
      x += gW + 8 + 14 + 8;
      nodes.push(triangle(false, 20, x, mid(20), dim(t, 0.55)));
      x += 28;
      nodes.push(inline(l, boldFace, s44, soft, x, textBase));
      x += lW + 8;
      nodes.push(inline('m', mediumFace, s28, soft, x, unitBase(mediumFace)));
    }
    nodes.push({ type: 'rect', x: LEFT, y: y + content, w: RIGHT - LEFT, h: 2, fill: kit.dim(0.1) });
    return fadeEach(nodes, opacity);
  }

  function rows(frame: number, state: SplitFrame, point: number): Node[] {
    const drop = easeOutCubic(Math.min(1, state.sinceStart / ROW_DROP_FRAMES));
    const out: Node[] = [];
    for (let slot = 0; slot <= VISIBLE_ROWS; slot++) {
      const k = state.index - slot;
      if (k < 0) break;
      const pos = slot - 1 + drop;
      const opacity = slot === 0 ? drop : Math.max(0, 1 - pos * 0.22 - Math.max(0, pos - (VISIBLE_ROWS - 1)));
      if (opacity <= 0) continue;
      const s = splits[k];
      const live = slot === 0 && state.phase === 'draw';
      const p = activity.points[point];
      const gain = elev.has ? (live ? elev.gain[point] - elev.gain[s.firstPoint] : s.gain!) : null;
      const loss = elev.has ? (live ? elev.loss[point] - elev.loss[s.firstPoint] : s.loss!) : null;
      const hr = live ? p.hr : s.avgHr;
      out.push(
        ...row(
          s,
          colors[k],
          ROWS_TOP + pos * ROW_H,
          opacity,
          s.rest ? { value: formatClock(s.end - s.start), unit: 'rest' } : formatPace(kind, s.speed),
          gain,
          loss,
          showHr ? hr : undefined,
          live ? frame : 0,
        ),
      );
    }
    return out;
  }

  // ----- the totals card -----
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);
  const cardGain = elev.has ? elev.gain[splits[last].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const chartW = WIDTH - SIDE * 2;
  const chartH = 260;
  const gap = splits.length > 30 ? 3 : 6;
  const barW = (chartW - gap * (splits.length - 1)) / splits.length;
  const labelEvery = splits.length <= LABEL_ALL_MAX ? 1 : 5;
  const stagger = Math.min(2, 36 / splits.length);
  const sideways = splits.length > FLAT_MAX;
  const unitInline = splits.length <= UNIT_INLINE_MAX;
  // Sideways numbers shrink with the bars, so a marathon's 42 still sit side by side.
  const sidewaysSize = Math.min(28, Math.max(14, (barW + gap) * 1.05));
  // Room above the tallest bar for its pace number and unit.
  const head = sideways ? 128 : unitInline ? 64 : 76;

  /** A bar's pace: flat while they fit (unit inline or above), else turned sideways (SplitsStory PaceLabel). */
  function paceLabel(s: Split, bx: number, top: number, chartLeft: number, chartTop: number): Node[] {
    const pace = formatPace(kind, s.speed);
    const cx = chartLeft + bx + barW / 2;
    const col = { left: cx - (barW + gap) / 2, right: cx + (barW + gap) / 2 };
    const y = chartTop + top;
    if (sideways) {
      // Digits stand about 0.7em tall; shift the baseline so they centre on the bar. Runs up from the bar.
      const runs: Run[] = [
        { text: pace.value, face: display('bold'), size: fs(sidewaysSize), fill: ink },
        {
          text: pace.unit,
          face: display('medium'),
          size: fs(sidewaysSize * 0.6),
          fill: kit.dim(0.55),
          gap: sidewaysSize * 0.15,
        },
      ];
      return [
        {
          type: 'group',
          x: cx + sidewaysSize * 0.35,
          y: y - 12,
          rotate: -90,
          children: lineOfRuns(runs, { left: 0, right: top - 12, y: 0 }).nodes,
        },
      ];
    }
    if (!unitInline)
      return [
        textBox(pace.unit, {
          face: display('medium'),
          size: fs(18),
          fill: kit.dim(0.55),
          ...col,
          y: y - 46,
          align: 'center',
        }),
        textBox(pace.value, { face: display('bold'), size: fs(32), fill: ink, ...col, y: y - 14, align: 'center' }),
      ];
    return lineOfRuns(
      [
        { text: pace.value, face: display('bold'), size: fs(44), fill: ink },
        { text: pace.unit, face: display('medium'), size: fs(24), fill: kit.dim(0.55), gap: 6 },
      ],
      { ...col, y: y - 14, align: 'center' },
    ).nodes;
  }

  function totals(frame: number): {
    nodes: Node[];
    credit: StoryFrame['credit'];
    mapCreditPose: StoryFrame['mapCreditPose'];
  } {
    const entr = cardEntrances(frame, pc.beat, kit.effects.totals);
    const { cover, countUp, appear } = entr;
    const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: alpha(t.bg, cover) }];
    // CSS: a column from 250 px down, each item under the last.
    const cardTop = cardHead(kit, activity, {
      caption: `${title} · MOVING TIME`,
      clock: formatClock(activity.moving * countUp(6), hours),
      entrances: entr,
      px: 210,
      lineHeight: 210,
    });
    nodes.push(...cardTop.nodes);
    let y = cardTop.bottom + 20;

    const dist = formatDistance(activity.distance * countUp(12));
    const stats: StatItem[] = [{ label: 'DISTANCE', value: dist.value, unit: dist.unit, delay: 12 }];
    if (cardGain !== null)
      stats.push({ label: 'ELEVATION', value: String(Math.round(cardGain * countUp(14))), unit: 'm', delay: 14 });
    if (showHr && activity.avgHr !== null)
      stats.push({
        label: 'AVG HR',
        value: String(Math.round(activity.avgHr * countUp(16))),
        unit: 'bpm',
        color: kit.hrColor(activity.avgHr),
        delay: 16,
      });
    const statRow = statsRow(kit, stats, { top: y, appear, gap: 64 });
    nodes.push(...statRow.nodes);
    y += statRow.height + 52;

    // "SPLITS" across from "FASTEST KM 3 · 4:58 /km", in small caps.
    const capsH = 24 * LINE;
    const capsBase = y + baseline(capsFace, 24);
    const splitsW = capsWidth(kit, 'SPLITS');
    const tracked = (text: string, fill: string, gapPx = 0): Run => ({
      text,
      face: capsFace,
      size: 24,
      tracking: 0.2,
      fill,
      gap: gapPx,
    });
    nodes.push(
      entrance(
        appear(20),
        [
          caps(kit, 'SPLITS', { left: LEFT, right: LEFT + room(splitsW), y: capsBase }),
          ...lineOfRuns(
            [
              tracked('FASTEST ', soft),
              tracked(splits[fastest].label, colors[fastest]),
              tracked(` · ${fastestPace.value} ${fastestPace.unit}`, soft),
            ],
            { left: LEFT + splitsW + 24, right: RIGHT, y: capsBase, align: 'right' },
          ).nodes,
        ],
        { left: LEFT, top: y, height: capsH },
      ),
    );
    y += capsH + 16;

    // The chart: one bar per split, as tall as its speed, growing one after another, its pace above it.
    const chart: Node[] = [];
    splits.forEach((s, k) => {
      const grow = countUp(22 + k * stagger);
      const h = (rel[k] === null ? 0.12 : 0.3 + 0.7 * rel[k]!) * chartH * grow;
      const bx = k * (barW + gap);
      const top = head + chartH - h;
      const labelIn = clamp01((grow - 0.6) / 0.4);
      if (h > 0)
        chart.push({ type: 'rect', x: LEFT + bx, y: y + top, w: barW, h, r: Math.min(6, barW / 3), fill: colors[k] });
      if (!s.rest && labelIn > 0) chart.push(...fadeEach(paceLabel(s, bx, top, LEFT, y), labelIn));
      if ((k + 1) % labelEvery === 0) {
        const cx = LEFT + bx + barW / 2;
        chart.push(
          textBox(s.rest ? 'R' : s.label.replace(/^(KM|LAP) /, ''), {
            face: display('medium'),
            size: fs(24),
            fill: kit.dim(0.55),
            left: cx - Math.max(24, barW / 2 + gap / 2),
            right: cx + Math.max(24, barW / 2 + gap / 2),
            y: y + head + chartH + 32,
            align: 'center',
          }),
        );
      }
    });
    nodes.push(...fadeEach(chart, appear(22).opacity));
    return { nodes, credit: cardTop.credit, mapCreditPose: appear(40) };
  }

  return storyScene(kit, activity, {
    frames: pc.durationFrames,
    images: mapImage ? { [MAP_IMAGE]: mapImage } : {},
    mapCredit: true,
    frame(frame): StoryFrame {
      const state = splitFrame(frame, segments, splits, pc);
      const onTotals = state.phase === 'totals';
      const nodes: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: t.bg }];
      // Once the card covers the frame, what is under it is not drawn at all.
      const covered = onTotals && cardEntrances(frame - pc.outroEnd, pc.beat, kit.effects.totals).cover >= 1;
      let credit: StoryFrame['credit'] | null = null;
      if (!shortest && !covered) {
        const { i } = pointAt(activity, state.t);
        nodes.push(...mapAndRoute(frame, state));
        const head = headerAt(frame, state);
        nodes.push(...head.nodes);
        credit = head.credit;
        if (onTotals) {
          const under = deviceCredit(kit, activity, head.credit);
          if (under) nodes.push(under);
        }
        nodes.push(fadePanel(t, { top: 1000, height: HEIGHT - 1000, direction: 'up', stops: [70, 100] }));
        const finished = state.phase === 'outro' || onTotals;
        const climbedTo = finished ? splits[last].lastPoint - 1 : state.phase !== 'intro' ? i : splits[0].firstPoint;
        if (elev.has) nodes.push(...climb(elev.gain[climbedTo] - elev.gain[splits[0].firstPoint]));
        if (state.phase !== 'intro' && journey) nodes.push(...rows(frame, state, i));
      }
      if (onTotals) {
        const card = totals(frame - pc.outroEnd);
        nodes.push(...card.nodes);
        return { nodes, credit: card.credit, closing: true, mapCreditPose: card.mapCreditPose };
      }
      return { nodes, credit: credit!, closing: false };
    },
  });
}
