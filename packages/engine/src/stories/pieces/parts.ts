// What the route stories share (PiecesStory.tsx's Header, LiveStats, Totals, PaceTag, the outro, the route
// draw): the parts of packages/story's PiecesStory that the flat pieces and the wireframe both draw.
// Where a comment says "CSS:", it names the rule a number comes from.

import { movingAt, type Activity } from '@endou/core/model';
import { elevationProfile, type Split } from '@endou/core/splits';
import { easeOutCubic } from '@endou/core/story/effects';
import { formatClock, formatDistance, formatPace, type Pace } from '@endou/core/story/format';
import { onColor } from '@endou/core/story/themes';
import {
  activityTitle,
  FPS,
  HEIGHT,
  pacing,
  pointAt,
  stepProgress,
  WIDTH,
  type Beat,
  type Pacing,
} from '@endou/core/story/timeline';
import type { StoryMap } from '@endou/core/map/types';
import { circlePath, type Node, type Paint, type Text } from '../../drawlist';
import {
  baseline,
  caps,
  cardEntrances,
  CARD_FADE,
  displayText,
  entrance,
  headerDate,
  LEFT,
  LINE,
  RIGHT,
  statLayout,
  statsRow,
  storyHeader,
  valueLine,
  valueUnit,
  type Kit,
  type Pose,
  type StatItem,
} from '../../shell';
import { BOX_MARGIN, face, lineOfRuns, measure, textBox, type Run } from '../../text';

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** Remotion's interpolate(x, [from, to], [0, 1]) with both ends clamped. */
export const ramp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from));
/** Remotion's Easing.inOut(Easing.cubic). */
export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/** Frames its callout line takes to draw once it has landed. */
export const LEADER_FRAMES = 10;
export const LIVE_TOP = 1440;
/** The finished route holds until here (or the story's own totals frame, if sooner), then makes room for the totals. */
export const TOTALS_START = Math.round(10 * FPS);
export const ART_CENTER: [number, number] = [WIDTH / 2, 960];
const OUTRO_SCALE = 0.56;
const OUTRO_CENTER_Y = 730;
/** In a steps story the pieces land one after another, this many frames apart. */
export const STEP_STAGGER_FRAMES = 8;
/** However many pieces a steps story has, the last one starts within this many frames of the first. */
export const STEP_SPREAD_FRAMES = 150;
/** The pace starts this far from the badge. */
export const FLAG_TEXT_GAP = 10;
/** In a steps story, frames each split takes to fade in (the wireframe's own, also the drawing's last step). */
export const WIRE_STEP_FADE = 10;

/** Frame the totals card arrives: 10 s, or sooner in a shorter story. */
export const totalsStartOf = (length: Parameters<typeof pacing>[0]) =>
  Math.max(0, Math.min(TOTALS_START, pacing(length).outroEnd));

/** One colour per split, cycled through the palette so neighbours always contrast; rests are dimmed ink. */
export function splitColors(kit: Kit, splits: Split[], one?: string): string[] {
  let n = 0;
  return splits.map((s) => (s.rest ? kit.dim(0.4) : (one ?? kit.t.palette[n++ % kit.t.palette.length])));
}

/** A group around one node at an opacity: nothing at 0, the node itself at 1. */
export function faded(n: Node, a: number): Node[] {
  if (a <= 0) return [];
  return a >= 1 ? [n] : [{ type: 'group', opacity: a, children: [n] }];
}

/** A box wide enough for `width` px of text, from text.ts's point of view (it keeps BOX_MARGIN free). */
const room = (width: number) => width / (1 - BOX_MARGIN) + 1;

/**
 * SVG text: one line of runs placed by its anchor, with no box of its own in the SVG; its box here is its own
 * width, so it never shrinks. `anchor` is text-anchor: x is the start, the middle or the end of the line.
 */
export function svgRuns(runs: Run[], x: number, y: number, anchor: 'start' | 'middle' | 'end' = 'start'): Text[] {
  return anchoredRuns(runs, x, y, anchor).map((n) => ({ ...n, svg: true }));
}

/** Runs on baseline `y`, starting, centred on or ending at `x`; for HTML text (a right-aligned span), not SVG. */
export function anchoredRuns(runs: Run[], x: number, y: number, anchor: 'start' | 'middle' | 'end'): Text[] {
  const width = runs.reduce(
    (w, r, i) => w + (i ? (r.gap ?? 0) : 0) + measure(face(r.face), r.text, r.size, r.tracking),
    0,
  );
  const w = room(width);
  const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  const align = anchor === 'start' ? 'left' : anchor === 'end' ? 'right' : 'center';
  return lineOfRuns(runs, { left, right: left + w, y, align }).nodes;
}

/** The fade-in, and the finished artwork shrinking up to make room for the totals (PiecesStory useOutro). */
export function outroAt(
  frame: number,
  beat: Beat,
  totalsStart: number,
  { center = ART_CENTER, to = OUTRO_SCALE, toY = OUTRO_CENTER_Y } = {},
) {
  // The 5-second card fades in slowly, all at once.
  const fadeIn = Math.min(1, frame / (beat === 'card' ? CARD_FADE : 18));
  // Without a journey the totals arrive with the artwork already in its place above them.
  const outro = totalsStart <= 0 ? 1 : easeInOutCubic(ramp(frame, totalsStart, totalsStart + 20));
  const scale = 1 - (1 - to) * outro;
  const cy = center[1] + (toY - center[1]) * outro;
  /** CSS: translate(centre x, cy) scale(s) translate(-centre), as one group. */
  const art = (children: Node[], opacity = fadeIn): Node => ({
    type: 'group',
    x: center[0] - center[0] * scale,
    y: cy - center[1] * scale,
    scale,
    opacity,
    children,
  });
  return { fadeIn, outro, scale, cy, art };
}

/** "14 Oct 2026": PiecesStory prints the date as toLocaleDateString gives it, not upper case as the lap stories. */
export const routeDate = (activity: Activity): string =>
  headerDate(activity).replace(/ ([A-Z]+) /, (_, m: string) => ` ${m[0]}${m.slice(1).toLowerCase()} `);

/**
 * The header (PiecesStory Header): the title and the area name in small caps with the date across, which fade
 * in with the 5-second card; the title and the moving clock, which fade out as the totals come; the credit row.
 */
export function routeHeader(kit: Kit, activity: Activity, map: StoryMap) {
  const title = activityTitle(activity);
  const hours = activity.moving >= 3600;
  const header = storyHeader(kit, activity, {
    caption: [title, map.areaName].filter(Boolean).join(' · '),
    date: routeDate(activity),
    fade: null,
    clockSample: formatClock(activity.moving, hours),
  });
  /** `fade` takes the title and the clock out for the card; `titleIn`, when given, keeps the title on its own. */
  const draw = (seconds: number, fade: number, labelIn: number, titleIn = fade) =>
    header.draw({
      label: title,
      labelIn: titleIn,
      labelRise: 0,
      clock: formatClock(seconds, hours),
      clockIn: fade,
      captionIn: labelIn,
      weatherIn: labelIn,
    });
  /** Where the header ends: under the device credit, or under the weather when it drops to its own line. */
  return Object.assign(draw, { bottom: header.bottom });
}

/** Distance counting up and the average pace, under the artwork while it comes together (LiveStats). */
export function liveStats(kit: Kit, activity: Activity, splits: Split[]) {
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const kind = activity.legs[0].kind;
  const pace = formatPace(kind, activity.moving > 0 ? distance / activity.moving : 0);
  const label = kind === 'bike' ? 'AVG SPEED' : 'AVG PACE';
  // CSS: a small caps line (24 px, line 1.5), then the value at 72 px on an 84 px line with its 32 px unit.
  const capsH = 24 * LINE;
  const line = valueLine(kit.display('bold'), kit.fs(72), kit.display('medium'), kit.fs(32), 84);
  const valueY = LIVE_TOP + capsH + line.baseline;
  const half = (LEFT + RIGHT) / 2;
  return (progress: number, opacity: number): Node[] => {
    if (opacity <= 0) return [];
    const dist = formatDistance(distance * progress);
    const v = { px: 72, unitPx: 32, gap: 8, y: valueY };
    const nodes: Node[] = [
      caps(kit, 'DISTANCE', { left: LEFT, right: half - 10, top: LIVE_TOP }),
      ...valueUnit(kit, { ...v, left: LEFT, right: half - 10, value: dist.value, unit: dist.unit }).nodes,
      caps(kit, label, { left: half + 10, right: RIGHT, top: LIVE_TOP, align: 'right' }),
      ...valueUnit(kit, { ...v, left: half + 10, right: RIGHT, value: pace.value, unit: pace.unit, align: 'right' })
        .nodes,
    ];
    return nodes.flatMap((n) => faded(n, opacity));
  };
}

/** The OpenStreetMap and OpenMapTiles credit on the closing card (MapCredit): 22 px, centred, 370 px from the bottom. */
export function mapCredit(kit: Kit): { text: Text; top: number } {
  const size = 22;
  const top = HEIGHT - 370 - size * LINE;
  const faceId = kit.body('regular');
  return {
    top,
    text: textBox('© OpenMapTiles · Map data © OpenStreetMap contributors', {
      face: faceId,
      size,
      fill: kit.dim(0.45),
      left: LEFT,
      right: RIGHT,
      y: top + baseline(faceId, size),
      align: 'center',
    }),
  };
}

/** "© OpenStreetMap" in the corner while the wireframe's map fills the screen (MapCorner). */
export function mapCorner(kit: Kit, opacity: number): Node[] {
  const size = 20;
  const faceId = kit.body('regular');
  const top = HEIGHT - 300 - size * LINE;
  const text = textBox('© OpenStreetMap', {
    face: faceId,
    size,
    fill: kit.dim(0.4),
    left: WIDTH / 2,
    right: RIGHT,
    y: top + baseline(faceId, size),
    align: 'right',
  });
  return faded(text, opacity);
}

/**
 * MOVING TIME and the clock counting up to it at the top of a totals card (Totals, WorkoutTotals): CSS, a
 * column from 1010 px, 28 px small caps (line 42), then the 168 px time on a 172 px line.
 */
export function movingTime(kit: Kit, duration: number) {
  const top = 1010;
  const capsH = 28 * LINE;
  const clockTop = top + capsH;
  const clockBase = baseline(kit.display('heavy'), kit.fs(168), 172);
  return {
    bottom: clockTop + 172,
    draw: (appear: (delay: number) => Pose, countUp: (delay: number) => number): Node[] => [
      entrance(appear(10), [caps(kit, 'MOVING TIME', { left: LEFT, right: RIGHT, top, size: 28 })], {
        left: LEFT,
        top,
        height: capsH,
      }),
      entrance(
        appear(10),
        [
          displayText(kit, formatClock(duration * countUp(10), duration >= 3600), {
            weight: 'heavy',
            px: 168,
            left: LEFT,
            right: RIGHT,
            y: clockTop + clockBase,
          }),
        ],
        { left: LEFT, top: clockTop, height: 172 },
      ),
    ],
  };
}

/**
 * A line of runs in different sizes that each take the body's line height of 1.5 of their own size (a span
 * inside a span, neither with its own line height): the baseline from the line's top, and its height.
 */
export function mixedLine(runs: Pick<Run, 'face' | 'size'>[]) {
  const above = runs.map((r) => baseline(r.face, r.size));
  const below = runs.map((r, i) => r.size * LINE - above[i]);
  const top = Math.max(...above);
  return { baseline: top, height: top + Math.max(...below) };
}

/**
 * The totals under the finished route (PiecesStory Totals): the moving time, distance, average pace or speed,
 * heart rate or elevation, the fastest split, and the map's credit. `frame` counts from the card's arrival.
 */
export function routeTotals(kit: Kit, activity: Activity, splits: Split[], showHr: boolean, beat: Beat) {
  const elev = elevationProfile(activity.points);
  const kind = activity.legs[0].kind;
  // Time and pace leave the pauses out, as Strava and the watch count them.
  const duration = activity.moving;
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const avg = formatPace(kind, duration > 0 ? distance / duration : 0);
  const gain = elev.has ? elev.gain[splits[splits.length - 1].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);
  const hr = showHr ? activity.avgHr : null;
  const credit = mapCredit(kit);
  // CSS: the moving time (movingTime), the stats 8 px under it, then the fastest split's line 28 px under them.
  const clock = movingTime(kit, duration);
  const statsTop = clock.bottom + 8;
  const fastestTop = statsTop + statLayout(kit).height + 28;

  return (frame: number, colors: string[]): Node[] => {
    const { countUp, appear } = cardEntrances(frame, beat, kit.effects.totals);
    const nodes: Node[] = clock.draw(appear, countUp);
    const dist = formatDistance(distance * countUp(16));
    const stats: StatItem[] = [
      { label: 'DISTANCE', value: dist.value, unit: dist.unit, delay: 16 },
      { label: kind === 'bike' ? 'AVG SPEED' : 'AVG PACE', value: avg.value, unit: avg.unit, delay: 18 },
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
    // FASTEST <the split's label in its colour> · 4:32 /km, all in the small caps.
    const capsFace = kit.body('strong');
    const run = (text: string, fill: Paint): Run => ({ text, face: capsFace, size: 24, tracking: 0.2, fill });
    nodes.push(
      entrance(
        appear(26),
        lineOfRuns(
          [
            run('FASTEST ', kit.soft),
            run(splits[fastest].label, colors[fastest]),
            run(` · ${fastestPace.value} ${fastestPace.unit}`, kit.soft),
          ],
          { left: LEFT, right: RIGHT, y: fastestTop + baseline(capsFace, 24) },
        ).nodes,
        { left: LEFT, top: fastestTop, height: 24 * LINE },
      ),
      entrance(appear(40), [credit.text], { left: LEFT, top: credit.top, height: 22 * LINE }),
    );
    return nodes;
  };
}

/**
 * A split's km badge centred at (x, y), its pace and unit beside it to `side` (PaceTag); `size` is the badge's
 * diameter and the pace's size. With `halo`, the pace is outlined in the background colour first, so it reads
 * over the lines under it.
 */
export function paceTag(
  kit: Kit,
  {
    x,
    y,
    size,
    color,
    km,
    pace,
    side,
    gap = FLAG_TEXT_GAP,
    halo = false,
  }: {
    x: number;
    y: number;
    size: number;
    color: string;
    km: string;
    pace: Pace;
    side: 'left' | 'right';
    gap?: number;
    halo?: boolean;
  },
): Node[] {
  const t = kit.t;
  const r = size * 0.5;
  const left = side === 'left';
  const px = left ? x - r - gap : x + r + gap;
  const py = y + size * 0.36;
  const anchor = left ? 'end' : 'start';
  const paceRuns = (valueFill: Paint, unitFill: Paint): Run[] => [
    { text: pace.value, face: kit.display('bold'), size: kit.fs(size), fill: valueFill },
    { text: pace.unit, face: kit.display('medium'), size: kit.fs(size * 0.5), fill: unitFill, gap: size * 0.12 },
  ];
  const nodes: Node[] = [];
  if (halo)
    nodes.push(
      ...svgRuns(paceRuns(t.bg, t.bg), px, py, anchor).map((n) => ({ ...n, halo: { paint: t.bg, width: size * 0.2 } })),
    );
  const small = km.length > 2;
  nodes.push(
    { type: 'path', d: circlePath(x, y, r), fill: color },
    ...svgRuns(
      [{ text: km, face: kit.display('heavy'), size: kit.fs(small ? r * 0.8 : r * 1.05), fill: onColor(color) }],
      x,
      y + r * (small ? 0.28 : 0.36),
      'middle',
    ),
    ...svgRuns(paceRuns(t.ink, kit.dim(0.6)), px, py, anchor),
  );
  return nodes;
}

/** The split's number on its badge: "3" for "KM 3", "2" for "LAP 2". */
export const badgeText = (s: Split) => s.label.replace(/^(KM|LAP) /, '');

/** The inverse of the drawing's in-out cubic easing: how far through the draw it reaches progress `p`. */
const unease = (p: number) => (p < 0.5 ? Math.cbrt(p / 4) : 1 - Math.cbrt((1 - p) / 4));

/**
 * How far a route drawn as one line has got (PiecesStory useRouteDraw). A full story draws it in by time over
 * `frames`, a steps story lands each split whole, one after another, and the shorter stories start with it finished.
 */
export function routeDraw(activity: Activity, splits: Split[], p: Pacing, frames: number) {
  const steps = p.beat === 'steps';
  const first = splits[0].firstPoint;
  const last = splits[splits.length - 1].lastPoint;
  const startT = splits[0].start;
  const duration = splits[splits.length - 1].end - startT;
  const stagger = Math.min(STEP_STAGGER_FRAMES, STEP_SPREAD_FRAMES / Math.max(1, splits.length - 1));
  const drawEnd = steps ? p.introEnd + (splits.length - 1) * stagger + WIRE_STEP_FADE : p.introEnd + frames;
  /**
   * The frame the drawing reaches point `i`: when the line runs past it in a full story, when its split
   * starts to land in a steps one, at the start in a reveal, and long before the story in the shorter ones.
   */
  const reachedAt = (i: number) => {
    if (p.beat === 'reveal') return 0;
    if (steps) {
      let k = 0;
      while (k + 1 < splits.length && splits[k + 1].firstPoint <= i) k++;
      return p.introEnd + k * stagger;
    }
    if (p.beat !== 'full') return -Infinity;
    const t = activity.points[Math.min(i, activity.points.length - 1)].t;
    const u = clamp01((t - startT) / Math.max(1e-6, duration));
    return p.introEnd + unease(u) * (drawEnd - p.introEnd);
  };
  return {
    steps,
    first,
    last,
    duration,
    reachedAt,
    at(frame: number) {
      const progress = easeInOutCubic(ramp(frame, p.introEnd, drawEnd));
      let reach: number;
      if (steps || progress >= 1) reach = last;
      else if (progress <= 0) reach = first;
      else {
        const { i, frac } = pointAt(activity, startT + duration * progress);
        reach = Math.max(first, Math.min(last, i + frac));
      }
      const stepIn = (k: number) => (steps ? stepProgress(frame - (p.introEnd + k * stagger), stagger) : 1);
      /** How much of split `k` is done: as the line runs through it, or as it lands in a steps story. */
      const ran = (k: number) => {
        if (steps) return stepIn(k);
        const s = splits[k];
        return clamp01((startT + duration * progress - s.start) / Math.max(1e-6, s.end - s.start));
      };
      return { progress, reach, stepIn, ran, drawing: !steps && progress > 0 && progress < 1 };
    },
  };
}

/** The clock in the header while the route comes together: the moving time at `progress` of the splits' time. */
export const headerSeconds = (activity: Activity, splits: Split[], progress: number) =>
  movingAt(activity, (splits[splits.length - 1].end - splits[0].start) * progress);

export { easeOutCubic };
