// Split by split: the run story grown from Afterglow and the route pieces (the still the owner approved is
// docs/design/run-story/split-by-split-450.png on design/run-story). Same header, pieces, callouts and palette
// per km as the pieces story, with the middle of the story spent on the run itself:
//
//   30 s  The km pieces land in the laps effect, as in the pieces story, their callouts draw out and a bar per km
//         rises under the route (width = distance, height = speed). Then the pieces fall back to grey and a
//         runner runs the route, one km every 2 s or so: each km takes its share of the run by the athlete's
//         own time over it (core runSchedule), so a fast km goes by quicker. Behind the runner the km inks back
//         in its colour, its callout lights, its bar fills, and the readout under the route shows its pace,
//         heart rate (Garmin zone colour) and climb while the clock and the distance count up. At 24 s the
//         finished route shrinks up and the totals card builds under it; the bars move onto the card with the
//         fastest km outlined.
//   20 s  The grey route, then each km lands whole, one after another, with its callout, bar and readout.
//   15 s  The finished route, callouts, bars and the fastest km fade in; then the totals card.
//   10 s  The totals card. 5 s: the closing card, everything fading in together.
//
// The faded street map lies under the route, the same raster the pieces story draws on (splitBySplitMapOptions
// for loadStoryMap); without tiles the route draws on the theme's background. The map moves only with the
// artwork as it shrinks for the card: the runner moves on a fixed map, no camera follows it.

import { movingAt, type Activity, type LegKind } from '@endou/core/model';
import type { StoryMap } from '@endou/core/map/types';
import { computeSplits, relativeSpeeds, splitUnit, type Split, type SplitBy } from '@endou/core/splits';
import { lapStarts, type StoryEffects } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { layoutPieces, LEFT_BADGE_X, partialPolyline, RIGHT_BADGE_X } from '@endou/core/story/piecesLayout';
import { dotXY, pathBetween } from '@endou/core/story/route';
import { runSchedule, SPLIT_RUN_LABELS, SPLIT_RUN_ROUTE_BOX } from '@endou/core/story/splitRun';
import { alpha, casing, mapColors, mix, onColor, type Theme } from '@endou/core/story/themes';
import { HEIGHT, pacing, stepProgress, WIDTH, type StoryLength } from '@endou/core/story/timeline';
import type { Weather } from '@endou/core/weather';
import { circlePath, roundRectPath, type Node, type Paint, type SceneImage } from '../drawlist';
import { pathAbs } from '../pathAbs';
import {
  backdrop,
  baseline,
  caps,
  cardEntrances,
  displayText,
  entrance,
  LEFT,
  LINE,
  RIGHT,
  routeStroke,
  statLayout,
  statsRow,
  storyKit,
  storyScene,
  withAlpha,
  type Pose,
  type StatItem,
  type StoryFrame,
} from '../shell';
import { face, lineOfRuns, textBox, type Run } from '../text';
import { CHAIN_SPREAD_FRAMES, drawnEnd, landFlash, landing, rangesCenter } from './pieces/flat';
import {
  badgeText,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  faded,
  FLAG_TEXT_GAP,
  LEADER_FRAMES,
  mapCredit,
  ramp,
  routeHeader,
  splitColors,
  svgRuns,
} from './pieces/parts';

export type SplitBySplitProps = {
  activity: Activity;
  /** Route space: loadStoryMap's `map`, built with splitBySplitMapOptions. */
  map: StoryMap;
  /** The faded street map under the route (loadStoryMap's `image`); null without tiles. */
  mapImage?: SceneImage | null;
  splitBy: SplitBy;
  showHr: boolean;
  /** Any run theme: its colours, palette, fonts, pattern and route style. */
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  effects?: StoryEffects;
  /** The weather during the run, shown under the title. */
  weather?: Weather | null;
  length: StoryLength;
};

// ---- timing (frames) ----
/** Frames between one piece setting off and the next as they land (the pieces story's). */
const STAGGER_FRAMES = 4;
const MAX_SPREAD_FRAMES = 48;
/** After the last callout has drawn out, the landed route holds this long before it greys. */
const LANDED_HOLD = 12;
/** Frames the pieces take to fall back to grey before the runner sets off. */
const GHOST_FRAMES = 18;
/** The finished route holds this long before the card. */
const RUN_HOLD = 8;
/** A km lighting up in a 20 s story: at most this many frames apart, and the last lands this long before the card. */
const STEP_MAX = 45;
const STEP_TAIL = 30;
/** Frames the readout takes to bring in a new km. */
const READOUT_IN = 8;

/** Frame the totals card arrives: as the run ends (24 s, or 13 s in a 20 s story), at 5 s in a 15 s story, else at once. */
export function splitBySplitTotalsStart(length: StoryLength): number {
  const p = pacing(length);
  if (p.beat === 'full' || p.beat === 'steps') return p.drawEnd;
  return Math.max(0, p.outroEnd);
}

// ---- layout ----
/** The street map is opaque in this box and fades out over MAP_FEATHER px beyond it, clear of the readout. */
const MAP_BOX: [[number, number], [number, number]] = [
  [250, 520],
  [830, 1100],
];
const MAP_FEATHER = 140;
/** Where a water label may sit on the street map: above the readout. */
const LABEL_BOX: [[number, number], [number, number]] = [
  [40, 460],
  [1040, 1150],
];
/** The artwork centre, and where it shrinks to for the card. */
const ART_CENTER: [number, number] = [WIDTH / 2, (SPLIT_RUN_ROUTE_BOX[0][1] + SPLIT_RUN_ROUTE_BOX[1][1]) / 2];
/** On the card the route and its callouts fill the room between the header and the totals, at most this big. */
const CARD_ART_MAX = 0.86;
const CARD_ART_GAP = { header: 36, card: 30 };
/** The street map steps back on the card, where it grows behind the header and the totals. */
const CARD_MAP_DIM = 0.45;
/**
 * The readout under the route while it runs, from its caps row down: the values stand `VALUE_GAP` px under the
 * caps (by the display face's cap height, so a tall face such as Anton never touches them), the heart rate and
 * climb under the values, then the bars and their labels.
 */
const PANEL_TOP = 1236;
const VALUE_GAP = 16;
const SUB_GAP = 48;
const BARS_GAP = 32;
const PANEL_BARS = 132;
const PANEL_LABEL_GAP = 36;
/** The totals card under the shrunk route. */
const CARD = { top: 916, clockLine: 172, statsGap: 8, fastestGap: 16, barsGap: 14, barTop: 0, barH: 82, labelGap: 30 };
/** The readout's sizes. */
const VALUE_PX = 104;
const VALUE_UNIT_PX = 40;
const BADGE_R = 38;
const SUB_PX = 26;
const SUB_UNIT_PX = 20;
/** Bars: gap between them, a rest's height share, and the share of a typical split a short one keeps. */
const BAR_GAP = 8;
const BAR_GAP_MANY = 3;
const BAR_MIN_SHARE = 0.3;
const BAR_LABEL_ALL = 21;

const HEART = pathAbs(
  'M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z',
);

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/**
 * The map the story is built on: the route fitted between the callout columns above the readout, over the street
 * map faded out around it (as the pieces story asks for it).
 */
export function splitBySplitMapOptions(
  theme: Theme,
  {
    areaLevel = 'city',
    trimMeters = 200,
  }: { areaLevel?: 'city' | 'neighbourhood' | 'hidden'; trimMeters?: number } = {},
) {
  return {
    width: WIDTH,
    height: HEIGHT,
    routeBox: SPLIT_RUN_ROUTE_BOX,
    labelBox: LABEL_BOX,
    areaLevel,
    trimMeters,
    basemap: true,
    colors: mapColors(theme),
    fade: { box: MAP_BOX, feather: MAP_FEATHER },
  };
}

/** "KM", "5 KM" or "LAP": what one split is, for the readout's label. */
function splitNoun(activity: Activity, splitBy: SplitBy, splits: Split[]): string {
  if (splitBy === 'laps' && splits.some((s) => s.label.startsWith('LAP'))) return 'LAP';
  return splitUnit(activity.legs[0]) === 5000 ? '5 KM' : 'KM';
}

/** A split's pace, or a rest's time. */
function splitValue(kind: LegKind, s: Split): { value: string; unit: string } {
  return s.rest ? { value: formatClock(s.end - s.start), unit: '' } : formatPace(kind, s.speed);
}

/**
 * The split bars, laid out once along a row: each as wide as its split was long (a short one keeps a share of
 * a typical split, so it still shows) and as tall as it was fast; a rest is low. Whole pixels, as a flex row is.
 */
function barLayout(splits: Split[]) {
  const rel = relativeSpeeds(splits);
  const gap = splits.length > 30 ? BAR_GAP_MANY : BAR_GAP;
  const sorted = splits.map((s) => s.distance).sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] || 1;
  const weights = splits.map((s) => Math.max(s.distance, typical * BAR_MIN_SHARE));
  const total = weights.reduce((a, b) => a + b, 0);
  const room = RIGHT - LEFT - gap * (splits.length - 1);
  let at = LEFT;
  const bars = weights.map((wt, k) => {
    const x0 = Math.round(at);
    at += (wt / total) * room;
    const bar = { x: x0, w: Math.max(1, Math.round(at) - x0), share: rel[k] === null ? 0.12 : 0.3 + 0.7 * rel[k]! };
    at += gap;
    return bar;
  });
  return { bars, gap, labelEvery: splits.length <= BAR_LABEL_ALL ? 1 : 5 };
}

export function splitBySplitScene({
  activity,
  map,
  mapImage = null,
  splitBy,
  showHr,
  theme,
  maxHr,
  effects,
  weather = null,
  length,
}: SplitBySplitProps) {
  if (theme.family !== 'run') throw new Error(`Theme ${theme.id}: Split by split draws the run themes.`);
  const kit = storyKit({ theme, maxHr, effects, weather });
  const t = kit.t;
  const p = pacing(length);
  const beat = p.beat;
  const kind = activity.legs[0].kind;
  const effect = kit.effects.laps;
  const splits = computeSplits(activity, splitBy);
  const n = splits.length;
  const colors = splitColors(kit, splits);
  const layout = layoutPieces(map, splits, SPLIT_RUN_LABELS);
  const paths = layout.pieces.map((pc) => (pc.visible ? pathBetween(map, pc.firstPoint, pc.lastPoint) : ''));
  const centers = layout.pieces.map((pc) => rangesCenter(map, [[pc.firstPoint, pc.lastPoint]]));
  const values = splits.map((s) => splitValue(kind, s));
  const kms = splits.map(badgeText);
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const noun = splitNoun(activity, splitBy, splits);
  const totalsStart = splitBySplitTotalsStart(length);
  const total = splits[n - 1].distEnd - splits[0].distStart;
  const totalTime = splits[n - 1].end - splits[0].start;

  /** What is still to run: the theme's ink sunk most of the way into its background, so the run carries the colour. */
  const GHOST = mix(t.bg, t.ink, 0.36);
  const under = casing(t);
  const pieceColor = (k: number, lit: number) =>
    splits[k].rest ? (lit >= 1 ? colors[k] : GHOST) : lit >= 1 ? colors[k] : mix(GHOST, colors[k], lit);

  // ---- when things happen ----
  const visible = layout.pieces.map((pc) => pc.visible);
  const shown = visible.filter(Boolean).length;
  const { starts, frames: landFrames } = lapStarts(
    p.introEnd,
    visible,
    effect,
    Math.min(STAGGER_FRAMES, MAX_SPREAD_FRAMES / Math.max(1, shown - 1)),
    CHAIN_SPREAD_FRAMES,
  );
  const lastLanding = Math.max(...starts) + landFrames;
  const ghostFrom = lastLanding + LEADER_FRAMES + LANDED_HOLD;
  const ghostTo = ghostFrom + GHOST_FRAMES;
  const run = runSchedule(splits, ghostTo, p.drawEnd - RUN_HOLD);
  /** A 20 s story lands one km after another, from introEnd. */
  const stepGap = Math.max(1, Math.min(STEP_MAX, Math.floor((p.drawEnd - p.introEnd - STEP_TAIL) / n)));
  const stepAt = (k: number) => p.introEnd + k * stepGap;
  /** Seconds and metres since the first split at the start of split k (k = n: the end). */
  const timeAt = (k: number) => (k >= n ? totalTime : splits[k].start - splits[0].start);
  const distAt = (k: number) => (k >= n ? total : splits[k].distStart - splits[0].distStart);

  // ---- where the runner is on the route ----
  const pts = activity.points;
  const firstShown = map.xs.findIndex((x, i) => x !== null && map.ys[i] !== null);
  let lastShown = -1;
  for (let i = map.xs.length - 1; i >= 0 && lastShown < 0; i--)
    if (map.xs[i] !== null && map.ys[i] !== null) lastShown = i;
  /** The point index and fraction the runner is at, `d` metres into the splits. */
  function pointAtDist(d: number) {
    const target = splits[0].distStart + d;
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pts[mid].dist <= target) lo = mid;
      else hi = mid - 1;
    }
    const i = Math.min(lo, pts.length - 2);
    const a = pts[i].dist;
    const b = pts[i + 1]?.dist ?? a;
    return { i, frac: b > a ? clamp01((target - a) / (b - a)) : 0, target };
  }
  /** The runner fades in and out where the route is hidden (the trimmed start and end are never shown). */
  const FADE_M = 40;
  const runnerAlpha = (target: number) => {
    if (firstShown < 0) return 0;
    const dIn = pts[firstShown].dist;
    const dOut = pts[lastShown].dist;
    return ramp(target, dIn, dIn + FADE_M) * (1 - ramp(target, dOut - FADE_M, dOut));
  };

  // ---- the parts drawn every frame ----
  const header = routeHeader(kit, activity, map);
  /**
   * The card's artwork: the route and its callouts as they stand, scaled to fill the room between the header and
   * the totals (no bigger than CARD_ART_MAX) and centred in it. The same at every length.
   */
  const cardArt = (() => {
    const ys = map.ys.filter((y): y is number => y !== null);
    const labels = layout.pieces.flatMap((pc) => (pc.callout ? [pc.callout.y] : []));
    const reach = Math.max(layout.labelSize * 0.5, 30) + 4;
    const top = Math.min(Math.min(...ys) - 12, ...labels.map((y) => y - reach));
    const bottom = Math.max(Math.max(...ys) + 12, ...labels.map((y) => y + 24));
    const roomTop = header.bottom + CARD_ART_GAP.header;
    const roomBottom = CARD.top - CARD_ART_GAP.card;
    const scale = Math.min(CARD_ART_MAX, (roomBottom - roomTop) / Math.max(1, bottom - top));
    return { scale, cy: (roomTop + roomBottom) / 2 - ((top + bottom) / 2 - ART_CENTER[1]) * scale };
  })();
  const wholeGhost: Node = {
    type: 'path',
    d: pathBetween(map, splits[0].firstPoint, splits[n - 1].lastPoint),
    stroke: alpha(t.ink, 0.08),
    width: 10,
    cap: 'round',
    join: 'round',
  };
  const layer = mapImage ? map.layers[0] : undefined;
  const basemap: Node | null = layer
    ? { type: 'image', id: 'map', x: layer.rect.x, y: layer.rect.y, w: layer.rect.w, h: layer.rect.h }
    : null;

  /** One piece in its route style over its casing; `lit` 0 is grey, 1 its colour. */
  function piece(k: number, d: string, lit: number, flash = 0): Node[] {
    if (!d) return [];
    return [
      { type: 'path', d, stroke: alpha(under, 0.85 * (0.3 + 0.7 * lit)), width: 16, cap: 'round', join: 'round' },
      ...routeStroke(t, d, { color: pieceColor(k, lit), width: 10, flash }),
    ];
  }

  /** A split's callout (the pieces story's CalloutMark and PaceTag); `lit` rings the km being run. */
  function callout(k: number, since: number, lit: number): Node[] {
    const c = layout.pieces[k].callout;
    if (!c || since < 0) return [];
    const color = colors[k];
    const left = c.side === 'left';
    const size = layout.labelSize;
    const r = size * 0.5;
    const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
    const elbow = left ? bx + r + 28 : bx - r - 28;
    const edge = left ? bx + r : bx - r;
    const line = partialPolyline(
      [c.anchor, [elbow, c.y], [edge, c.y]],
      easeOutCubic(Math.min(1, since / LEADER_FRAMES)),
    );
    const nodes: Node[] = [
      { type: 'path', d: circlePath(c.anchor[0], c.anchor[1], 5), fill: color },
      { type: 'path', d: line, stroke: withAlpha(color, 0.9), width: 3, cap: 'round', join: 'round' },
    ];
    const labelIn = ramp(since, LEADER_FRAMES * 0.6, LEADER_FRAMES + 6);
    if (labelIn <= 0) return nodes;
    const tag: Node[] = [];
    const br = r * (1 + 0.2 * lit);
    if (lit > 0)
      tag.push({ type: 'path', d: circlePath(bx, c.y, br + 8), stroke: withAlpha(color, 0.55 * lit), width: 3 });
    const km = kms[k];
    const small = km.length > 2;
    const px = left ? bx - r - FLAG_TEXT_GAP : bx + r + FLAG_TEXT_GAP;
    tag.push(
      { type: 'path', d: circlePath(bx, c.y, br), fill: color },
      ...svgRuns(
        [
          {
            text: km,
            face: kit.display('heavy'),
            size: kit.fs((small ? r * 0.8 : r * 1.05) * (br / r)),
            fill: onColor(color),
          },
        ],
        bx,
        c.y + br * (small ? 0.28 : 0.36),
        'middle',
      ),
      ...svgRuns(
        [
          { text: values[k].value, face: kit.display('bold'), size: kit.fs(size), fill: t.ink },
          {
            text: values[k].unit,
            face: kit.display('medium'),
            size: kit.fs(size * 0.5),
            fill: kit.dim(0.6),
            gap: size * 0.12,
          },
        ].filter((run) => run.text),
        px,
        c.y + size * 0.36,
        left ? 'end' : 'start',
      ),
    );
    nodes.push({ type: 'group', x: (1 - labelIn) * (left ? 16 : -16), opacity: labelIn, children: tag });
    return nodes;
  }

  // ---- the readout under the route ----
  const capsFace = kit.body('strong');
  const valueFace = kit.display('bold');
  const unitFace = kit.display('medium');
  const half = (LEFT + RIGHT) / 2;
  const subRun = (text: string, fill: Paint, size = SUB_PX, gap?: number): Run => ({
    text,
    face: capsFace,
    size,
    fill,
    tracking: size === SUB_UNIT_PX ? 0.12 : 0,
    gap,
  });
  const valueCap = face(valueFace).capHeight * kit.fs(VALUE_PX);
  const PANEL = (() => {
    const value = Math.round(PANEL_TOP + 24 * LINE + VALUE_GAP + valueCap);
    const sub = value + SUB_GAP;
    const barTop = sub + BARS_GAP;
    const barBase = barTop + PANEL_BARS;
    return { top: PANEL_TOP, value, sub, barTop, barBase, label: barBase + PANEL_LABEL_GAP };
  })();
  const badgeY = PANEL.value - valueCap / 2;

  /** The km on the left (badge, pace, heart rate and climb), coming in as the runner reaches it. */
  function readoutSplit(k: number, since: number, label: string): Node[] {
    const s = splits[k];
    const color = colors[k];
    const km = kms[k];
    const small = km.length > 2;
    const big: Node[] = [
      { type: 'path', d: circlePath(LEFT + BADGE_R, badgeY, BADGE_R), fill: color },
      textBox(km, {
        face: kit.display('heavy'),
        size: kit.fs(small ? BADGE_R * 0.8 : BADGE_R * 1.1),
        fill: onColor(color),
        left: LEFT,
        right: LEFT + BADGE_R * 2,
        y: badgeY + BADGE_R * (small ? 0.28 : 0.38),
        align: 'center',
        minSize: 12,
      }),
      ...lineOfRuns(
        [
          { text: values[k].value, face: valueFace, size: kit.fs(VALUE_PX), fill: t.ink },
          { text: values[k].unit, face: unitFace, size: kit.fs(VALUE_UNIT_PX), fill: kit.soft, gap: 10 },
        ].filter((r) => r.text),
        { left: LEFT + BADGE_R * 2 + 18, right: half + 20, y: PANEL.value },
      ).nodes,
    ];
    // Heart rate in its Garmin zone colour, then the climb, left to right.
    const sub: Node[] = [];
    let x = LEFT;
    const limit = half + 20;
    if (showHr && s.avgHr !== null) {
      const hr = kit.hrColor(s.avgHr);
      sub.push({
        type: 'group',
        x,
        y: PANEL.sub - 22,
        scale: 26 / 24,
        children: [{ type: 'path', d: HEART, fill: hr }],
      });
      const runs = lineOfRuns([subRun(String(Math.round(s.avgHr)), hr), subRun('BPM', kit.soft, SUB_UNIT_PX, 8)], {
        left: x + 36,
        right: limit,
        y: PANEL.sub,
      });
      sub.push(...runs.nodes);
      x = runs.left + runs.width + 40;
    }
    if (s.gain !== null && x < limit - 60) {
      const climb = Math.round(s.gain);
      sub.push(
        ...lineOfRuns([subRun(`+${climb}`, t.ink), subRun('M CLIMB', kit.soft, SUB_UNIT_PX, 8)], {
          left: x,
          right: limit,
          y: PANEL.sub,
        }).nodes,
      );
    }
    const u = easeOutCubic(since / READOUT_IN);
    const labelNode = caps(kit, label, { left: LEFT, right: half - 20, top: PANEL.top, fill: kit.soft });
    return [
      labelNode,
      ...(u >= 1
        ? [...big, ...sub]
        : [{ type: 'group', y: (1 - u) * 14, opacity: u, children: [...big, ...sub] } as Node]),
    ];
  }

  /** The distance so far on the right, with the average pace under it. */
  function readoutTotal(dist: number, time: number): Node[] {
    const d = formatDistance(dist);
    const seconds = time >= totalTime ? activity.moving : movingAt(activity, time);
    const avg = formatPace(kind, seconds > 0 && dist > 50 ? dist / seconds : 0);
    return [
      caps(kit, 'DISTANCE', { left: half + 20, right: RIGHT, top: PANEL.top, align: 'right' }),
      ...lineOfRuns(
        [
          { text: d.value, face: valueFace, size: kit.fs(VALUE_PX), fill: t.ink },
          { text: d.unit, face: unitFace, size: kit.fs(VALUE_UNIT_PX), fill: kit.soft, gap: 10 },
        ],
        { left: half + 40, right: RIGHT, y: PANEL.value, align: 'right' },
      ).nodes,
      ...lineOfRuns(
        [
          subRun('AVG', kit.soft, SUB_UNIT_PX),
          subRun(avg.value, t.ink, SUB_PX, 10),
          subRun(avg.unit.toUpperCase(), kit.soft, SUB_UNIT_PX, 6),
        ],
        { left: half + 40, right: RIGHT, y: PANEL.sub, align: 'right' },
      ).nodes,
    ];
  }

  // ---- the split bars ----
  const bl = barLayout(splits);
  const labelFace = kit.display('medium');
  /** Bars from `top` to `base`: each a grey bar with `fill[k]` of it in colour from the bottom, `rise[k]` of its height up. */
  function bars(
    top: number,
    base: number,
    labelBase: number,
    fill: number[],
    rise: number[],
    mark: number,
    labelPx: number,
  ): Node[] {
    const full = base - top;
    const out: Node[] = [];
    bl.bars.forEach(({ x, w, share }, k) => {
      const h = Math.round(full * share * rise[k]);
      if (h <= 0) return;
      const r = Math.min(6, w / 3, h / 2);
      out.push({ type: 'rect', x, y: base - h, w, h, r, fill: kit.dim(0.14) });
      const f = Math.round(h * clamp01(fill[k]));
      if (f > 0) out.push({ type: 'rect', x, y: base - f, w, h: f, r: Math.min(r, f / 2), fill: colors[k] });
      if (k === mark)
        out.push({ type: 'path', d: roundRectPath(x - 4, base - h - 4, w + 8, h + 8, r + 3), stroke: t.ink, width: 3 });
    });
    bl.bars.forEach(({ x, w }, k) => {
      if ((k + 1) % bl.labelEvery !== 0 && k !== mark) return;
      out.push(
        textBox(splits[k].rest ? 'R' : kms[k], {
          face: labelFace,
          size: kit.fs(labelPx),
          fill: k === mark ? t.ink : kit.dim(0.55),
          left: x - bl.gap / 2,
          right: x + w + bl.gap / 2,
          y: labelBase,
          align: 'center',
          minSize: 10,
        }),
      );
    });
    return out;
  }

  // ---- the totals card ----
  const card = (() => {
    const hours = activity.moving >= 3600;
    const capsH = 28 * LINE;
    const clockTop = CARD.top + capsH;
    const heavy = kit.display('heavy');
    const clockY = clockTop + baseline(heavy, kit.fs(168), CARD.clockLine);
    const statsTop = clockTop + CARD.clockLine + CARD.statsGap;
    const statsH = statLayout(kit).height;
    const fastestTop = statsTop + statsH + CARD.fastestGap;
    const barTop = fastestTop + 24 * LINE + CARD.barsGap;
    const barBase = barTop + CARD.barH;
    const hr = showHr ? activity.avgHr : null;
    const gain = (() => {
      const g = splits.reduce((a, s) => (s.gain === null ? null : (a ?? 0) + s.gain), 0 as number | null);
      return g;
    })();
    const avg = formatPace(kind, activity.moving > 0 ? total / activity.moving : 0);
    const fastestValue = values[fastest];
    const credit = basemap ? mapCredit(kit) : null;
    return {
      bars: { top: barTop, base: barBase, label: barBase + CARD.labelGap },
      draw(appear: (delay: number) => Pose, countUp: (delay: number) => number): Node[] {
        const nodes: Node[] = [
          entrance(appear(10), [caps(kit, 'MOVING TIME', { left: LEFT, right: RIGHT, top: CARD.top, size: 28 })], {
            left: LEFT,
            top: CARD.top,
            height: capsH,
          }),
          entrance(
            appear(10),
            [
              displayText(kit, formatClock(activity.moving * countUp(10), hours), {
                weight: 'heavy',
                px: 168,
                left: LEFT,
                right: RIGHT,
                y: clockY,
              }),
            ],
            { left: LEFT, top: clockTop, height: CARD.clockLine },
          ),
        ];
        const dist = formatDistance(total * countUp(16));
        const stats: StatItem[] = [
          { label: 'DISTANCE', value: dist.value, unit: dist.unit, delay: 16 },
          { label: 'AVG PACE', value: avg.value, unit: avg.unit, delay: 18 },
        ];
        if (hr !== null)
          stats.push({
            label: 'AVG HR',
            value: String(Math.round(hr * countUp(20))),
            unit: 'bpm',
            color: kit.hrColor(hr),
            delay: 20,
          });
        else if (gain !== null)
          stats.push({ label: 'ELEVATION', value: String(Math.round(gain * countUp(20))), unit: 'm', delay: 20 });
        nodes.push(...statsRow(kit, stats, { top: statsTop, appear, gap: 40 }).nodes);
        // FASTEST <the split's label in its colour> · 4:32 /km, as the pieces story's card has it.
        const run = (text: string, fill: Paint): Run => ({ text, face: capsFace, size: 24, tracking: 0.2, fill });
        nodes.push(
          entrance(
            appear(26),
            lineOfRuns(
              [
                run('FASTEST ', kit.soft),
                run(splits[fastest].label, colors[fastest]),
                run(` · ${fastestValue.value} ${fastestValue.unit}`.trimEnd(), kit.soft),
              ],
              { left: LEFT, right: RIGHT, y: fastestTop + baseline(capsFace, 24) },
            ).nodes,
            { left: LEFT, top: fastestTop, height: 24 * LINE },
          ),
        );
        if (credit) nodes.push(entrance(appear(40), [credit.text], { left: LEFT, top: credit.top, height: 22 * LINE }));
        return nodes;
      },
    };
  })();

  const allOne = splits.map(() => 1);
  const allZero = splits.map(() => 0);

  return storyScene(kit, activity, {
    frames: p.durationFrames,
    images: mapImage ? { map: mapImage } : undefined,
    frame(frame): StoryFrame {
      // ---- where the story is ----
      const fadeIn = Math.min(1, frame / (beat === 'card' ? 60 : 18));
      const outro = totalsStart <= 0 ? 1 : easeInOutCubic(ramp(frame, totalsStart, totalsStart + 20));
      const scale = 1 - (1 - cardArt.scale) * outro;
      const cy = ART_CENTER[1] + (cardArt.cy - ART_CENTER[1]) * outro;
      const art = (children: Node[], opacity = fadeIn): Node => ({
        type: 'group',
        x: ART_CENTER[0] - ART_CENTER[0] * scale,
        y: cy - ART_CENTER[1] * scale,
        scale,
        opacity,
        children,
      });

      /** How coloured each piece is, its flash, how far its callout has drawn (-1: not yet) and its strength. */
      const lit: number[] = [];
      const flash: number[] = [];
      const since: number[] = [];
      let fill: number[] = allOne;
      let rise: number[] = allOne;
      let cur = -1;
      let readout: { k: number; since: number; label: string; dist: number; time: number } | null = null;
      let runner: { x: number; y: number; alpha: number; k: number; inked: string } | null = null;
      let waitingStrength = 1;
      let clockTime = totalTime;

      if (beat === 'full') {
        const ghost = ramp(frame, ghostFrom, ghostTo);
        const running = frame >= ghostTo;
        const at = run.at(frame);
        const finished = frame >= run.to;
        cur = running && !finished ? at.split : -1;
        const done = (k: number) => finished || (running && k < at.split);
        clockTime = running ? at.time : 0;
        waitingStrength = 1 - 0.7 * ghost;
        fill = splits.map((_, k) => (done(k) ? 1 : k === cur ? at.ran : 1 - ghost));
        rise = splits.map((_, k) => easeOutCubic(ramp(frame, starts[k], starts[k] + landFrames)));
        splits.forEach((_, k) => {
          lit.push(done(k) ? 1 : 1 - ghost);
          // A km flashes as the runner finishes it, as a piece does when it lands.
          flash.push(running && done(k) ? 0.6 * landFlash(frame, run.reach[k + 1] + 8) : 0);
          since.push(frame - (starts[k] + landFrames));
        });
        if (frame >= ghostFrom) {
          const k = finished ? n - 1 : at.split;
          readout = {
            k,
            since: running ? frame - run.reach[k] : 99,
            label: splits[k].rest ? 'REST' : `THIS ${noun}`,
            dist: at.dist,
            time: at.time,
          };
        }
        if (cur >= 0) {
          const pos = pointAtDist(at.dist);
          const dot = dotXY(map, pos.i, pos.frac);
          const pc = layout.pieces[cur];
          if (dot)
            runner = {
              x: dot[0],
              y: dot[1],
              alpha: runnerAlpha(pos.target),
              k: cur,
              inked: pc.visible ? pathBetween(map, pc.firstPoint, Math.min(pc.lastPoint, pos.i + 1), dot) : '',
            };
        }
      } else if (beat === 'steps') {
        let last = -1;
        splits.forEach((_, k) => {
          const s = frame - stepAt(k);
          const u = stepProgress(s, stepGap);
          if (s >= 0) last = k;
          lit.push(s >= 0 ? u : 0);
          flash.push(s >= 0 ? landFlash(frame, stepAt(k) + 12) : 0);
          since.push(s);
        });
        fill = lit;
        cur = last >= 0 && frame < totalsStart ? last : -1;
        if (last >= 0) {
          const u = lit[last];
          readout = {
            k: last,
            since: frame - stepAt(last),
            label: splits[last].rest ? 'REST' : `THIS ${noun}`,
            dist: lerp(distAt(last), distAt(last + 1), u),
            time: lerp(timeAt(last), timeAt(last + 1), u),
          };
          clockTime = readout.time;
        } else {
          readout = { k: 0, since: -READOUT_IN, label: `THIS ${noun}`, dist: 0, time: 0 };
          clockTime = 0;
        }
      } else {
        // Reveal, totals and card: the run is over before the story starts.
        splits.forEach(() => {
          lit.push(1);
          flash.push(0);
          since.push(99);
        });
        if (beat === 'reveal')
          readout = { k: fastest, since: 99, label: `FASTEST ${noun}`, dist: total, time: totalTime };
      }
      if (beat === 'steps' && frame < p.introEnd) fill = allZero;

      // ---- the artwork: map, route, callouts, runner ----
      const nodes: Node[] = [
        ...backdrop(t, frame, { opacity: fadeIn * (1 - outro * 0.6), glowAt: [ART_CENTER[0], cy] }),
      ];
      if (basemap && fadeIn > 0) nodes.push(art([basemap], fadeIn * (1 - CARD_MAP_DIM * outro)));
      const artwork: Node[] = [wholeGhost];
      const waiting: Node[] = [];
      layout.pieces.forEach((pc, k) => {
        if (!pc.callout) return;
        const l = k === cur ? 1 : 0;
        if (beat === 'full') {
          const drawn = callout(k, since[k], l);
          if (lit[k] >= 1 || k === cur) artwork.push(...drawn);
          else waiting.push(...drawn);
        } else if (beat === 'steps') {
          artwork.push(...callout(k, since[k], l));
        } else artwork.push(...callout(k, 99, 0));
      });
      if (waiting.length) artwork.unshift(...faded({ type: 'group', children: waiting }, waitingStrength));
      layout.pieces.forEach((pc, k) => {
        if (!pc.visible) return;
        if (beat === 'full' && frame < starts[k]) return;
        if (beat === 'full' && frame < starts[k] + landFrames) {
          // Landing, as in the pieces story.
          const e = landing(effect, frame, starts[k], landFrames, pc.from, centers[k]);
          if (e.opacity <= 0) return;
          const d =
            e.draw >= 1 ? paths[k] : pathBetween(map, pc.firstPoint, drawnEnd(pc.firstPoint, pc.lastPoint, e.draw));
          artwork.push(e.group(piece(k, d, 1, landFlash(frame, starts[k] + landFrames))));
          return;
        }
        artwork.push(...piece(k, paths[k], lit[k], flash[k]));
      });
      if (runner && runner.alpha > 0) {
        const c = colors[runner.k];
        if (runner.inked)
          artwork.push(
            { type: 'path', d: runner.inked, stroke: withAlpha(c, 0.22), width: 36, cap: 'round', join: 'round' },
            ...piece(runner.k, runner.inked, 1),
          );
        const a = runner.alpha;
        artwork.push(
          { type: 'path', d: circlePath(runner.x, runner.y, 26), fill: withAlpha(c, 0.3 * a) },
          { type: 'path', d: circlePath(runner.x, runner.y, 14), fill: a >= 1 ? t.ink : withAlpha(t.ink, a) },
          { type: 'path', d: circlePath(runner.x, runner.y, 14), stroke: withAlpha(c, a), width: 5 },
        );
      }
      if (fadeIn > 0) nodes.push(art(artwork));

      // ---- header ----
      // The clock ends on the moving time the card shows.
      const clock = clockTime >= totalTime ? activity.moving : movingAt(activity, clockTime);
      // The title stays on the card (the header block stays whole); only the clock gives way to the card's.
      const labelIn = beat === 'card' ? fadeIn : 1;
      const head = header(clock, 1 - outro, labelIn, labelIn);
      nodes.push(...head.nodes);

      // ---- the readout and the bars, which move onto the card ----
      const panel =
        (beat === 'full' ? ramp(frame, ghostFrom, ghostTo) : fadeIn) * (1 - ramp(frame, totalsStart, totalsStart + 10));
      if (readout && panel > 0 && totalsStart > 0) {
        const r = readout;
        const left = readoutSplit(r.k, r.since, r.label);
        const right = readoutTotal(r.dist, r.time);
        const all = [...left, ...right];
        nodes.push(...(panel >= 1 ? all : [{ type: 'group', opacity: panel, children: all } as Node]));
      }
      const closing = frame >= totalsStart;
      // No bar is outlined while the pieces land: the readout's km once it shows, the fastest on the card.
      const mark = closing ? fastest : cur >= 0 ? cur : (readout?.k ?? -1);
      const barsIn = beat === 'full' ? 1 : beat === 'steps' || beat === 'reveal' ? fadeIn : 0;
      // The bars go on top of the card, as in the stories that start on it, so the closing card is the same list.
      const moving: Node[] = [];
      if (totalsStart > 0) {
        const top = lerp(PANEL.barTop, card.bars.top, outro);
        const base = lerp(PANEL.barBase, card.bars.base, outro);
        const label = lerp(PANEL.label, card.bars.label, outro);
        const b = bars(top, base, label, fill, rise, mark, lerp(24, 22, outro));
        if (barsIn > 0) moving.push(...(barsIn >= 1 ? b : [{ type: 'group', opacity: barsIn, children: b } as Node]));
      }

      // ---- the totals card ----
      if (!closing) nodes.push(...moving);
      else {
        const { countUp, appear } = cardEntrances(frame - totalsStart, beat, kit.effects.totals);
        nodes.push(...card.draw(appear, countUp), ...moving);
        if (totalsStart <= 0)
          nodes.push(
            // The bars overlap (grey under colour under the outline), so they come in as one group.
            entrance(
              appear(22),
              [
                {
                  type: 'group',
                  children: bars(card.bars.top, card.bars.base, card.bars.label, allOne, allOne, fastest, 22),
                },
              ],
              { left: LEFT, top: card.bars.top, height: card.bars.base - card.bars.top },
            ),
          );
      }
      return { nodes, credit: head.credit, closing };
    },
  });
}
