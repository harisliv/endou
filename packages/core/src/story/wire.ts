// The wireframe route: the route lifted into 3D by its own altitude, on a flat ground grid, seen from
// above at an angle while it slowly turns like an object on a turntable.
//
// It is deliberately not a 3D map: there is no terrain, imagery or basemap, and the camera never
// zooms or follows the athlete (Strava Policy §5.8 and the Flyover we promised not to build).
// Everything here is plain maths that turns points into SVG path strings, so the same geometry
// draws in the web story, react-native-svg or Skia, with no 3D engine.

import type { Sketch, SketchLabel } from '../map/types';
import type { TrackPoint } from '../model';
import { DEFAULT_MAP_NAMES, LATIN, nameId, nameIdText, PEAK_MIN_M, reachShare, type MapNames } from './mapNames';
import { depth, project, unproject, type View } from './scenes/perspective';
import { endFrame, type StoryLength } from './timeline';

export type Vec3 = [number, number, number];

export type WireModel = {
  /** World position per activity point, null where the route has no position. x right, y north, z up. */
  pts: (Vec3 | null)[];
  /** Point indices kept for drawing: about one per few route-space pixels, so long rides stay light. */
  kept: number[];
  /** Ground rectangle the grid covers, and the spacing of its lines. */
  ground: { x0: number; y0: number; x1: number; y1: number; step: number };
  /** Height of the highest point above the ground; 0 for a flat route. */
  height: number;
  /** The route-space point at the world's origin, to place other route-space geometry (the map sketch). */
  origin: [number, number];
};

/** Below this much climbing range, after smoothing, the route lies flat on the ground. */
const MIN_RELIEF_M = 3;
/**
 * Relief is exaggerated this much and capped to a share of the route's footprint. There is no floor: a
 * small climb stands low, so a flat run doesn't look hilly.
 */
const EXAGGERATION = 10;
const MAX_HEIGHT = 0.26;
/** Altitude is averaged over this much distance, so the watch's metre or two of noise doesn't stand up as relief. */
const SMOOTH_M = 120;
/** The ground grid reaches this far past the route, as a share of its footprint. */
const GROUND_PAD = 0.08;
/** Grid cells across the route's longer side. */
const GRID_LINES = 10;
/** Kept points are at least this far apart in route space. */
const KEEP_PX = 2.5;

/**
 * The route's points in 3D: x/y from their route-space position (the 2D map projection, centred),
 * z from altitude, scaled by the route's own metres-per-pixel so relief keeps its proportions.
 */
export function wireModel(points: TrackPoint[], xs: (number | null)[], ys: (number | null)[]): WireModel {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  let px = 0;
  let metres = 0;
  let prev = -1;
  for (let k = 0; k < points.length; k++) {
    const x = xs[k];
    const y = ys[k];
    if (x === null || y === null) {
      prev = -1;
      continue;
    }
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    if (prev >= 0) {
      px += Math.hypot(x - xs[prev]!, y - ys[prev]!);
      metres += Math.max(0, points[k].dist - points[prev].dist);
    }
    prev = k;
  }
  if (!Number.isFinite(x0)) {
    return {
      pts: points.map(() => null),
      kept: [],
      ground: { x0: 0, y0: 0, x1: 0, y1: 0, step: 1 },
      height: 0,
      origin: [0, 0],
    };
  }
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const span = Math.max(x1 - x0, y1 - y0, 1);
  const pxPerMetre = metres > 0 ? px / metres : 0;

  const alts = smoothAltitude(points);
  let lo = Infinity;
  let hi = -Infinity;
  for (const a of alts ?? []) {
    lo = Math.min(lo, a);
    hi = Math.max(hi, a);
  }
  const relief = hi - lo;
  const height =
    relief >= MIN_RELIEF_M && pxPerMetre > 0 ? Math.min(span * MAX_HEIGHT, relief * pxPerMetre * EXAGGERATION) : 0;

  const pts: (Vec3 | null)[] = [];
  const kept: number[] = [];
  let lastKept: [number, number] | null = null;
  for (let k = 0; k < points.length; k++) {
    const x = xs[k];
    const y = ys[k];
    if (x === null || y === null) {
      pts.push(null);
      lastKept = null;
      continue;
    }
    const z = height > 0 ? ((alts![k] - lo) / relief) * height : 0;
    // Route space has y pointing down (south); the world has y pointing away from the camera (north).
    pts.push([x - cx, cy - y, z]);
    const gap = !lastKept || pts[k - 1] === null;
    const last = k === points.length - 1 || xs[k + 1] === null;
    if (gap || last || Math.hypot(x - lastKept![0], y - lastKept![1]) >= KEEP_PX) {
      kept.push(k);
      lastKept = [x, y];
    }
  }

  // The grid follows the route's footprint, in whole cells, so a long thin route isn't lost on a square.
  const step = (span * (1 + GROUND_PAD * 2)) / GRID_LINES;
  const hx = (Math.ceil((x1 - x0 + span * GROUND_PAD * 2) / step) * step) / 2;
  const hy = (Math.ceil((y1 - y0 + span * GROUND_PAD * 2) / step) * step) / 2;
  return { pts, kept, ground: { x0: -hx, y0: -hy, x1: hx, y1: hy, step }, height, origin: [cx, cy] };
}

/**
 * Altitude per point, with gaps carried over from the last reading, averaged over SMOOTH_M of distance
 * around each point; null when the activity has no altitude at all.
 */
function smoothAltitude(points: TrackPoint[]): number[] | null {
  let alt = points.find((p) => p.alt !== null)?.alt;
  if (alt == null) return null;
  const sum = [0];
  for (const p of points) {
    if (p.alt !== null) alt = p.alt;
    sum.push(sum[sum.length - 1] + alt);
  }
  const out: number[] = [];
  let i = 0;
  let j = 0;
  for (let k = 0; k < points.length; k++) {
    const d = points[k].dist;
    while (i < k && points[i].dist < d - SMOOTH_M / 2) i++;
    j = Math.max(j, k + 1);
    while (j < points.length && points[j].dist <= d + SMOOTH_M / 2) j++;
    out.push((sum[j] - sum[i]) / (j - i));
  }
  return out;
}

// ---- the camera ----

/** Camera elevation above the ground, radians: steep enough to read the route's shape, low enough to show its relief. */
const PITCH = 0.8;
/** Camera distance as a multiple of the ground's size: far enough that perspective stays gentle. */
const DISTANCE = 2.4;
/** Where the turntable ends, on the closing card, at every story length. */
const END_YAW = -0.32;
/** How fast the route turns, radians per frame: about 50° over a 30-second story. */
const YAW_PER_FRAME = 0.00097;
/** The longest story's frames, so the fit covers every yaw any length reaches. */
const LONGEST: StoryLength = 30;

/**
 * Turntable angle at a frame. It ends at the same angle at every length, so the closing card,
 * and the image export of it, is the same picture whatever the length.
 */
export const wireYaw = (frame: number, length: StoryLength) => END_YAW - (endFrame(length) - frame) * YAW_PER_FRAME;

export type Box = { x: number; y: number; w: number; h: number };

/** Angles spread over the whole turntable turn of the longest story, which every shorter one stays within. */
function turntable(): number[] {
  const yaws: number[] = [];
  const first = wireYaw(0, LONGEST);
  const last = wireYaw(endFrame(LONGEST), LONGEST);
  for (let s = 0; s <= 12; s++) yaws.push(first + ((last - first) * s) / 12);
  return yaws;
}

/**
 * One focal length and centre that keep the route, and its shadow on the ground, inside `box` all the
 * way round the turntable, so the camera never zooms. The grid and the map around it may run past the
 * box: they are only the setting, and they fade. With a `lift`, the box also holds every point raised to
 * that height, the room the flags' posts take above the route.
 */
export function wireView(model: WireModel, box: Box, lift = 0): (yaw: number) => View {
  const { x0, y0, x1, y1 } = model.ground;
  const camera = { pitch: PITCH, dist: Math.max(x1 - x0, y1 - y0) * DISTANCE };
  const outline: Vec3[] = [];
  for (let k = 0; k < model.kept.length; k += 4) {
    const p = model.pts[model.kept[k]]!;
    outline.push(p, [p[0], p[1], 0]);
    if (lift > p[2]) outline.push([p[0], p[1], lift]);
  }
  if (!outline.length) outline.push([x0, y0, 0], [x1, y1, 0]);
  let bx0 = Infinity,
    by0 = Infinity,
    bx1 = -Infinity,
    by1 = -Infinity;
  for (const yaw of turntable()) {
    const unit: View = { ...camera, yaw, focal: 1, cx: 0, cy: 0 };
    for (const [x, y, z] of outline) {
      const [px, py] = project(unit, x, y, z);
      bx0 = Math.min(bx0, px);
      bx1 = Math.max(bx1, px);
      by0 = Math.min(by0, py);
      by1 = Math.max(by1, py);
    }
  }
  const focal = Math.min(box.w / Math.max(1e-6, bx1 - bx0), box.h / Math.max(1e-6, by1 - by0));
  const cx = box.x + box.w / 2 - ((bx0 + bx1) / 2) * focal;
  const cy = box.y + box.h / 2 - ((by0 + by1) / 2) * focal;
  return (yaw) => ({ ...camera, yaw, focal, cx, cy });
}

/** Where the closing card puts the artwork: a point at `art` lands on screen at (x, y) + scale × art. */
export type WireFit = { x: number; y: number; scale: number };

/**
 * How the closing card places the artwork: the route and its shadow, at the turntable's last angle, as big
 * as fits in `box` (but never past the size it plays at) and centred in it. One move at the end, not a camera.
 * A `lift` keeps the room above the route for the flags' posts, as in `wireView`.
 */
export function wireCardFit(model: WireModel, viewAt: (yaw: number) => View, box: Box, lift = 0): WireFit {
  const v = viewAt(END_YAW);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const i of model.kept) {
    const p = model.pts[i]!;
    for (const z of [p[2], 0, Math.max(p[2], lift)]) {
      const [sx, sy] = project(v, p[0], p[1], z);
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, scale: 1 };
  const scale = Math.min(1, box.w / Math.max(1e-6, x1 - x0), box.h / Math.max(1e-6, y1 - y0));
  return {
    x: box.x + box.w / 2 - ((x0 + x1) / 2) * scale,
    y: box.y + box.h / 2 - ((y0 + y1) / 2) * scale,
    scale,
  };
}

/** The map reaches this much past what the screen shows, as a share of it, so its lines never end in view. */
const COVER_MARGIN = 0.04;

/**
 * The ground the screen (`frame`, in the story's own pixels) shows at any angle of the turntable, in world
 * x/y: the map reaches this far, so it fills the screen while the route stays in its box.
 */
export function wireCover(viewAt: (yaw: number) => View, frame: Box): Rect {
  const corners: [number, number][] = [
    [frame.x, frame.y],
    [frame.x + frame.w, frame.y],
    [frame.x, frame.y + frame.h],
    [frame.x + frame.w, frame.y + frame.h],
  ];
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const yaw of turntable()) {
    const v = viewAt(yaw);
    for (const [sx, sy] of corners) {
      const p = unproject(v, sx, sy);
      if (!p) continue;
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
    }
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  const mx = (x1 - x0) * COVER_MARGIN;
  const my = (y1 - y0) * COVER_MARGIN;
  return { x0: x0 - mx, y0: y0 - my, x1: x1 + mx, y1: y1 + my };
}

/** A world rectangle in route space, for fetching the map under it. */
export function wireRouteRect(model: WireModel, r: Rect): { x: number; y: number; w: number; h: number } {
  const [ox, oy] = model.origin;
  return { x: r.x0 + ox, y: oy - r.y1, w: r.x1 - r.x0, h: r.y1 - r.y0 };
}

// ---- paths ----

const f = (n: number) => n.toFixed(1);

/** First index in `kept` at or after point `i`. */
function keptFrom(kept: number[], i: number): number {
  let lo = 0;
  let hi = kept.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (kept[mid] < i) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A point between two activity points, for the drawing head between samples. */
export function wirePointAt(model: WireModel, at: number): Vec3 | null {
  const i = Math.max(0, Math.min(model.pts.length - 1, Math.floor(at)));
  const a = model.pts[i];
  const b = model.pts[i + 1];
  if (!a) return null;
  if (!b) return a;
  const u = at - i;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/**
 * The model with each point's height scaled by `lift(i)`, from 0 (flat on the ground) to 1 (at its altitude):
 * the route drawing on the ground and rising out of it to its elevation. The ground and fit are unchanged.
 */
export function wireLift(model: WireModel, lift: (i: number) => number): WireModel {
  if (model.height <= 0) return model;
  const pts = model.pts.map((p, i): Vec3 | null => {
    if (!p || p[2] === 0) return p;
    const u = lift(i);
    return u >= 1 ? p : [p[0], p[1], p[2] * Math.max(0, u)];
  });
  return { ...model, pts };
}

/**
 * The route from point `from` up to (fractional) point `to`, in the air or (`ground`) as its shadow on the grid.
 */
export function wireRoute(model: WireModel, v: View, from: number, to: number, ground = false): string {
  let d = '';
  let pen = false;
  const end = Math.min(to, model.pts.length - 1);
  let prev = -1;
  for (let k = keptFrom(model.kept, from); k < model.kept.length && model.kept[k] <= end; k++) {
    const i = model.kept[k];
    const p = model.pts[i]!;
    // A gap in the GPS lifts the pen.
    if (prev >= 0 && model.pts.slice(prev + 1, i).some((q) => q === null)) pen = false;
    const [sx, sy] = project(v, p[0], p[1], ground ? 0 : p[2]);
    d += `${pen ? 'L' : 'M'}${f(sx)} ${f(sy)}`;
    pen = true;
    prev = i;
  }
  const tail = pen && end > prev ? wirePointAt(model, end) : null;
  if (tail) {
    const [sx, sy] = project(v, tail[0], tail[1], ground ? 0 : tail[2]);
    d += `L${f(sx)} ${f(sy)}`;
  }
  return d;
}

/**
 * Thin vertical lines from the ground up to the route, one every `every` route-space pixels along it,
 * between points `from` and `to`: the curtain that shows the climb.
 */
export function wireCurtain(model: WireModel, v: View, from: number, to: number, every: number): string {
  if (model.height <= 0) return '';
  let d = '';
  let run = every;
  let last: Vec3 | null = null;
  for (let k = keptFrom(model.kept, from); k < model.kept.length && model.kept[k] <= to; k++) {
    const p = model.pts[model.kept[k]]!;
    if (last) run += Math.hypot(p[0] - last[0], p[1] - last[1]);
    last = p;
    if (run < every) continue;
    run = 0;
    // A point still on the ground (rising, or the low point) has no line to draw; its round cap would be a dot.
    if (p[2] >= 1) d += wireDrop(v, p);
  }
  return d;
}

/** One vertical line from the ground up to a point. */
export function wireDrop(v: View, p: Vec3): string {
  const [ax, ay] = project(v, p[0], p[1], 0);
  const [bx, by] = project(v, p[0], p[1], p[2]);
  return `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}`;
}

/** The ground grid's lines, each with its depth from 0 (nearest) to 1 (farthest) so far lines can fade. */
export function wireGrid(model: WireModel, v: View): { d: string; depth: number }[] {
  const { x0, y0, x1, y1, step } = model.ground;
  const lines: [Vec3, Vec3][] = [];
  for (let x = x0; x <= x1 + 1e-6; x += step)
    lines.push([
      [x, y0, 0],
      [x, y1, 0],
    ]);
  for (let y = y0; y <= y1 + 1e-6; y += step)
    lines.push([
      [x0, y, 0],
      [x1, y, 0],
    ]);
  // Depth is how far into the scene a line's middle is, judged by its height on screen.
  const projected = lines.map(([a, b]) => {
    const pa = project(v, a[0], a[1], 0);
    const pb = project(v, b[0], b[1], 0);
    return { d: `M${f(pa[0])} ${f(pa[1])}L${f(pb[0])} ${f(pb[1])}`, y: (pa[1] + pb[1]) / 2 };
  });
  const top = Math.min(...projected.map((l) => l.y));
  const bottom = Math.max(...projected.map((l) => l.y));
  return projected.map(({ d, y }) => ({ d, depth: bottom > top ? (bottom - y) / (bottom - top) : 0 }));
}

/** Where a point lands on screen, in the air. */
export const wireScreen = (v: View, p: Vec3): [number, number] => project(v, p[0], p[1], p[2]);

/** How far a point is from the camera, to draw the far things first. */
export const wireDepth = (v: View, p: Vec3) => depth(v, p[0], p[1], p[2]);

// ---- flags ----

/** A split's flag: a post rising from route point `at` to world height `top`, its tag on top, the text to `side`. */
export type WireFlag = { at: number; top: number; side: 'left' | 'right' };
/**
 * A flag's tag at full size, in screen pixels: the badge's diameter and the width of the text beside it, and the
 * route points its post may stand on, best first (`wireFlagSpots`).
 */
export type WireTag = { at: number[]; size: number; text: number };

/** The lowest posts rise this share of the ground's size above their own point of the route; taller ones step up by this much. */
const FLAG_CLEAR = 0.05;
const FLAG_STEP = 0.04;
const FLAG_LEVELS = 10;
/** Tags draw bigger near the camera and smaller far from it, within these bounds. */
const FLAG_NEAREST = 1.2;
const FLAG_FARTHEST = 0.8;
/** Tags keep this many pixels apart, and posts this many pixels off other flags' tags. */
const FLAG_GAP = 8;
const POST_GAP = 6;

const groundSize = (model: WireModel) => Math.max(model.ground.x1 - model.ground.x0, model.ground.y1 - model.ground.y0);

/** World height the lowest flag tops reach at most (above the route's highest point): the room the camera keeps in view. */
export const wireFlagRoom = (model: WireModel) => model.height + FLAG_CLEAR * groundSize(model);

/** Where along its split a flag may stand, as shares of the split, best first: the middle, then out from it. */
const FLAG_SPOTS = [0.5, 0.35, 0.65, 0.2, 0.8];

/**
 * The drawn points a split's flag may stand on, for points `from` to `to` (end exclusive): the one nearest
 * the middle first, then others out toward its ends, for when the middle has no room. Empty when none is drawn.
 */
export function wireFlagSpots(model: WireModel, from: number, to: number): number[] {
  const drawn: number[] = [];
  for (let k = keptFrom(model.kept, from); k < model.kept.length && model.kept[k] < to; k++) drawn.push(model.kept[k]);
  const spots: number[] = [];
  for (const share of FLAG_SPOTS) {
    const want = from + (to - 1 - from) * share;
    let best: number | null = null;
    for (const i of drawn) if (best === null || Math.abs(i - want) < Math.abs(best - want)) best = i;
    if (best !== null && !spots.includes(best)) spots.push(best);
  }
  return spots;
}

/** How big a tag draws at world point `p`, by its distance from the camera. */
export function wireFlagScale(v: View, p: Vec3): number {
  return Math.min(FLAG_NEAREST, Math.max(FLAG_FARTHEST, v.dist / wireDepth(v, p)));
}

/** The screen rectangle a flag's tag covers: the badge stands on the post's top, the text beside it. */
export function wireFlagBox(v: View, model: WireModel, flag: WireFlag, tag: WireTag): Rect {
  const p = model.pts[flag.at]!;
  const top: Vec3 = [p[0], p[1], flag.top];
  const [x, y] = wireScreen(v, top);
  const k = wireFlagScale(v, top);
  const r = (tag.size / 2) * k;
  const w = tag.text * k;
  return flag.side === 'right'
    ? { x0: x - r, y0: y - 2 * r, x1: x + r + w, y1: y }
    : { x0: x - r - w, y0: y - 2 * r, x1: x + r, y1: y };
}

const within = (r: Rect, b: Box) => r.x0 >= b.x && r.y0 >= b.y && r.x1 <= b.x + b.w && r.y1 <= b.y + b.h;
const apart = (r: Rect, o: Rect, gap: number) =>
  r.x1 + gap <= o.x0 || o.x1 + gap <= r.x0 || r.y1 + gap <= o.y0 || o.y1 + gap <= r.y0;

type Segment = [[number, number], [number, number]];

/** Whether segment `s` passes through rectangle `r` grown by `gap` on every side (Liang–Barsky clipping). */
function crosses([a, b]: Segment, r: Rect, gap: number): boolean {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-dx, a[0] - (r.x0 - gap)],
    [dx, r.x1 + gap - a[0]],
    [-dy, a[1] - (r.y0 - gap)],
    [dy, r.y1 + gap - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** A flag's post on screen, from its foot on the route to the bottom of its badge. */
function flagPost(v: View, model: WireModel, flag: WireFlag): Segment {
  const p = model.pts[flag.at]!;
  return [wireScreen(v, p), wireScreen(v, [p[0], p[1], flag.top])];
}

/**
 * Where each split's flag stands, worked out once per story. Tags are placed in the order given, most wanted
 * first: each post rises above its point of the route to the lowest step at which its tag, from the first of its spots that
 * works and with the text toward the middle of the screen or else away from it, stays inside `frame` and clear
 * of the flags already placed (their tags and their posts, and its own post clear of their tags) at every angle
 * of the turntable, and inside `card.box` on the closing card. A tag that fits nowhere gets no flag (null).
 */
export function wireFlags(
  model: WireModel,
  viewAt: (yaw: number) => View,
  tags: WireTag[],
  frame: Box,
  card?: { fit: WireFit; box: Box },
): (WireFlag | null)[] {
  const views = turntable().map(viewAt);
  const end = viewAt(END_YAW);
  const rise = FLAG_CLEAR * groundSize(model);
  const step = FLAG_STEP * groundSize(model);
  const middle = frame.x + frame.w / 2;
  const placed: { box: Rect; post: Segment }[][] = views.map(() => []);
  const onCard = (r: Rect): Rect => {
    const { x, y, scale } = card!.fit;
    return { x0: x + scale * r.x0, y0: y + scale * r.y0, x1: x + scale * r.x1, y1: y + scale * r.y1 };
  };
  return tags.map((tag) => {
    const spots = tag.at.filter((at) => model.pts[at]);
    for (let level = 0; level < FLAG_LEVELS; level++)
      for (const at of spots) {
        const p = model.pts[at]!;
        const inward = project(end, p[0], p[1], p[2] + rise)[0] > middle ? 'left' : 'right';
        for (const side of [inward, inward === 'left' ? 'right' : 'left'] as const) {
          const flag: WireFlag = { at, top: p[2] + rise + level * step, side };
          const marks = views.map((v) => ({ box: wireFlagBox(v, model, flag, tag), post: flagPost(v, model, flag) }));
          const clear = marks.every(
            ({ box, post }, i) =>
              within(box, frame) &&
              placed[i].every(
                (o) =>
                  apart(box, o.box, FLAG_GAP) && !crosses(o.post, box, POST_GAP) && !crosses(post, o.box, POST_GAP),
              ),
          );
          if (!clear) continue;
          if (card && !within(onCard(wireFlagBox(end, model, flag, tag)), card.box)) continue;
          marks.forEach((m, i) => placed[i].push(m));
          return flag;
        }
      }
    return null;
  });
}

// ---- the map sketch ----

/** The sketch never draws more than this many points a frame; the faint rings' green gives way first, then buildings, then streets. */
const SKETCH_MAX_POINTS = 22000;
/**
 * The map around the grid fades in two steps: `far` reaches this far past the grid on every side, as a
 * share of the grid's size, and `edge` beyond it to EDGE_REACH.
 */
const FAR_REACH = 0.35;
const EDGE_REACH = 1;
/**
 * The rings around the grid draw small and faint, so their lines keep a point only this often, as a share
 * of the grid's size: far fewer points than the grid's own detail, so the cap rarely has to drop them.
 */
const FAR_KEEP = 0.008;
const EDGE_KEEP = 0.025;

/**
 * One ring of the sketch on the ground, in world x/y, flat x, y pairs per line: streets, roads, water,
 * the edges of parks and woods, building outlines, and (`area`) the parks and woods as closed rings to tint.
 */
export type SketchLayer = {
  street: number[][];
  major: number[][];
  water: number[][];
  green: number[][];
  building: number[][];
  area: number[][];
};

/**
 * The map on the ground: `near` is clipped to the grid around the route and drawn at full strength,
 * `far` is the ring around the grid, drawn faintly, and `edge` the ring beyond that, fainter still,
 * so the workout's own area stands out and the map fades away from it.
 */
export type WireSketch = { near: SketchLayer; far: SketchLayer; edge: SketchLayer };

const emptyLayer = (): SketchLayer => ({ street: [], major: [], water: [], green: [], building: [], area: [] });

/** The grid grown by `reach` of its size on every side. */
function grown(model: WireModel, reach: number): Rect {
  const g = model.ground;
  const rx = (g.x1 - g.x0) * reach;
  const ry = (g.y1 - g.y0) * reach;
  return { x0: g.x0 - rx, y0: g.y0 - ry, x1: g.x1 + rx, y1: g.y1 + ry };
}

/** Where the first, fainter ring of the map ends. */
export const wireFarRect = (model: WireModel) => grown(model, FAR_REACH);
/** Where the map ends altogether: a grid-width past the grid, and out to `cover`, what the screen shows. */
export function wireEdgeRect(model: WireModel, cover?: Rect): Rect {
  const r = grown(model, EDGE_REACH);
  if (!cover) return r;
  return {
    x0: Math.min(r.x0, cover.x0),
    y0: Math.min(r.y0, cover.y0),
    x1: Math.max(r.x1, cover.x1),
    y1: Math.max(r.y1, cover.y1),
  };
}

/** Route space to the wireframe's ground: x right, y north. */
const toWorld = (model: WireModel, xy: number[]) => {
  const [ox, oy] = model.origin;
  const world: number[] = [];
  for (let k = 0; k < xy.length; k += 2) world.push(xy[k] - ox, oy - xy[k + 1]);
  return world;
};

/**
 * The map's lines and areas moved onto the wireframe's ground, once per story: detailed ones inside the
 * grid, coarse ones in the rings around it. Projecting it is then a few thousand points a frame.
 */
export function wireSketch(model: WireModel, sketch: Sketch | undefined, cover?: Rect): WireSketch {
  const out: WireSketch = { near: emptyLayer(), far: emptyLayer(), edge: emptyLayer() };
  if (!sketch || model.kept.length === 0) return out;
  const grid = model.ground;
  const far = wireFarRect(model);
  const edge = wireEdgeRect(model, cover);
  const size = Math.max(grid.x1 - grid.x0, grid.y1 - grid.y0);
  const [farKeep, edgeKeep] = [size * FAR_KEEP, size * EDGE_KEEP];
  const thinned = (ls: number[][], keep: number) => ls.map((l) => thin(l, keep)).filter((l) => l.length >= 4);
  for (const { kind, zone, xy } of sketch.lines) {
    for (const part of clipPolyline(toWorld(model, xy), zone === 'near' ? grid : edge)) {
      // Each ring takes its own tiles' lines, so a road in both sets of tiles is drawn once.
      if (zone === 'near') {
        out.near[kind].push(part);
        continue;
      }
      const ring = splitPolyline(part, far);
      // Out there a park is just its tint; its edge would cost points the roads need.
      if (kind !== 'green') out.edge[kind].push(...thinned(ring.outside, edgeKeep));
      for (const inFar of ring.inside) out.far[kind].push(...thinned(splitPolyline(inFar, grid).outside, farKeep));
    }
  }
  for (const { zone, xy } of sketch.areas) {
    const world = toWorld(model, xy);
    if (zone === 'near') {
      const ring = clipRing(world, grid);
      if (ring.length) out.near.area.push(ring);
      continue;
    }
    out.far.area.push(...thinned(clipRingToBand(world, far, grid), farKeep).filter((r) => r.length >= 6));
    out.edge.area.push(...thinned(clipRingToBand(world, edge, far), edgeKeep).filter((r) => r.length >= 6));
  }
  // Keep within budget. The green of the outer rings goes first, then the smallest buildings, so streets and main
  // roads still fill the screen around the grid; then the streets far out, the roads, and the grid's own streets,
  // green and roads last. Water always stays.
  const count = (ls: number[][]) => ls.reduce((m, x) => m + x.length / 2, 0);
  const layerCount = (l: SketchLayer) =>
    count(l.street) + count(l.major) + count(l.water) + count(l.green) + count(l.building) + count(l.area);
  const total = () => layerCount(out.near) + layerCount(out.far) + layerCount(out.edge);
  const drops: [SketchLayer, keyof SketchLayer][] = [
    [out.edge, 'green'],
    [out.edge, 'area'],
    [out.far, 'green'],
    [out.far, 'area'],
    [out.near, 'building'],
    [out.edge, 'street'],
    [out.far, 'street'],
    [out.edge, 'major'],
    [out.far, 'major'],
    [out.near, 'street'],
    [out.near, 'green'],
    [out.near, 'area'],
    [out.near, 'major'],
  ];
  for (const [layer, kind] of drops) {
    let over = total() - SKETCH_MAX_POINTS;
    if (over <= 0) break;
    if (kind !== 'building') {
      layer[kind] = [];
      continue;
    }
    // The smallest buildings give way first, so landmarks stay.
    const bySize = layer.building.map((b) => ({ b, size: perimeter(b) })).sort((a, b) => a.size - b.size);
    let k = 0;
    while (over > 0 && k < bySize.length) over -= bySize[k++].b.length / 2;
    layer.building = bySize.slice(k).map((x) => x.b);
  }
  return out;
}

/** A line (flat x, y pairs) keeping a point only every `keep` units along it, and always its ends. */
function thin(xy: number[], keep: number): number[] {
  const n = xy.length;
  if (n <= 4) return xy;
  const out = [xy[0], xy[1]];
  for (let k = 2; k < n - 2; k += 2)
    if (Math.hypot(xy[k] - out[out.length - 2], xy[k + 1] - out[out.length - 1]) >= keep) out.push(xy[k], xy[k + 1]);
  out.push(xy[n - 2], xy[n - 1]);
  return out;
}

function perimeter(xy: number[]): number {
  let d = 0;
  for (let k = 2; k < xy.length; k += 2) d += Math.hypot(xy[k] - xy[k - 2], xy[k + 1] - xy[k - 1]);
  return d;
}

/** One ring's lines as path strings, seen from `v`; areas come closed, to fill. */
export function wireSketchPaths(v: View, layer: SketchLayer): Record<keyof SketchLayer, string> {
  const draw = (ls: number[][], close = false) => {
    let d = '';
    for (const l of ls) {
      for (let k = 0; k < l.length; k += 2) {
        const [sx, sy] = project(v, l[k], l[k + 1], 0);
        d += `${k ? 'L' : 'M'}${f(sx)} ${f(sy)}`;
      }
      if (close) d += 'Z';
    }
    return d;
  };
  return {
    street: draw(layer.street),
    major: draw(layer.major),
    water: draw(layer.water),
    green: draw(layer.green),
    building: draw(layer.building),
    area: draw(layer.area, true),
  };
}

// ---- names on the map ----

/** Names keep at least this far apart, as a share of the grid's size. */
const LABEL_GAP = 0.2;
/** Names are drawn this big, upright and spaced out, centred over their spot; the route keeps this far off them. */
export const WIRE_LABEL_SIZE = 26;
const LABEL_CHAR = WIRE_LABEL_SIZE * 0.85;
const LABEL_PAD = 12;

/** A name on the ground in world x/y, and the ring it sits in, which sets how strongly it is drawn. */
export type WireLabel = {
  kind: SketchLabel['kind'];
  text: string;
  at: [number, number];
  ring: keyof WireSketch;
};

/** The screen rectangle a name covers, seen from `v`, with its breathing room. */
function labelBox(v: View, text: string, x: number, y: number): Rect {
  const [sx, sy] = project(v, x, y, 0);
  const half = (text.length * LABEL_CHAR) / 2 + LABEL_PAD;
  return { x0: sx - half, y0: sy - 8 - LABEL_PAD, x1: sx + half, y1: sy + 10 + LABEL_PAD };
}

/**
 * What placing names needs to know about the closing card, seen from `end`: whether a spot is on screen (inside
 * `frame`), how far it is from the route, whether a name there keeps off the route line, and its ring.
 */
function nameGround(model: WireModel, end: View, frame: Box) {
  const g = model.ground;
  const far = wireFarRect(model);
  const inside = (r: Rect, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
  const route = model.kept.filter((_, k) => k % 3 === 0).map((i) => model.pts[i]!);
  // The route on the closing card: the line itself, its shadow and the curtain between them.
  const onCard = model.kept.flatMap((i) => {
    const p = model.pts[i]!;
    return [project(end, p[0], p[1], p[2]), project(end, p[0], p[1], p[2] / 2), project(end, p[0], p[1], 0)];
  });
  return {
    route,
    inside,
    onScreen: (x: number, y: number) => {
      const [sx, sy] = project(end, x, y, 0);
      return sx >= frame.x && sx <= frame.x + frame.w && sy >= frame.y && sy <= frame.y + frame.h;
    },
    distance: (x: number, y: number) => Math.min(...route.map((p) => Math.hypot(p[0] - x, p[1] - y))),
    offRoute: (box: Rect) => !onCard.some(([px, py]) => px > box.x0 && px < box.x1 && py > box.y0 && py < box.y1),
    ring: (x: number, y: number): keyof WireSketch => (inside(g, x, y) ? 'near' : inside(far, x, y) ? 'far' : 'edge'),
  };
}

/**
 * The few names worth showing, once per story: the mountains, parks, water and main roads near the route
 * (within `names.reach` of its size), closest first, then its streets, each once, at its spot nearest the route
 * that is on screen (inside `frame`) on the closing card, seen from `end`; at most `names.count`, spaced apart,
 * with the text clear of the screen rectangles in `avoid` (the flags' tags) and, unless `names.overRoute`, of
 * the route on that card, and never the area name the header shows (`skip`). Peaks under `PEAK_MIN_M` count
 * only with `names.hills`, and names with no Latin spelling only with `names.localScript`.
 */
export function wireLabels(
  model: WireModel,
  sketch: Sketch | undefined,
  skip: string | null,
  end: View,
  frame: Box,
  avoid: Rect[] = [],
  names: MapNames = DEFAULT_MAP_NAMES,
): WireLabel[] {
  if (!sketch?.labels.length || model.kept.length === 0 || names.count === 0) return [];
  const g = model.ground;
  const size = Math.max(g.x1 - g.x0, g.y1 - g.y0);
  const edge = wireEdgeRect(model);
  const ground = nameGround(model, end, frame);
  const xs = ground.route.map((p) => p[0]);
  const ys = ground.route.map((p) => p[1]);
  const near = reachShare(names.reach) * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const clear = (text: string, x: number, y: number) => {
    const box = labelBox(end, text, x, y);
    return (names.overRoute || ground.offRoute(box)) && avoid.every((o) => apart(box, o, 0));
  };
  const spots = sketch.labels
    .filter(
      (l) =>
        (!skip || l.text.toLowerCase() !== skip.toLowerCase()) &&
        (names.hills || l.kind !== 'peak' || (l.ele ?? 0) >= PEAK_MIN_M) &&
        (names.localScript || LATIN.test(l.text)),
    )
    .map((l) => {
      const [x, y] = toWorld(model, [l.x, l.y]);
      return { l, x, y, d: ground.distance(x, y) };
    })
    .filter(({ x, y, d }) => d <= near && ground.inside(edge, x, y) && ground.onScreen(x, y))
    // Streets only fill in where nothing else fits.
    .sort((a, b) => Number(a.l.kind === 'street') - Number(b.l.kind === 'street') || a.d - b.d);
  const picked: WireLabel[] = [];
  for (const { l, x, y } of spots) {
    if (picked.length >= names.count) break;
    if (picked.some((p) => p.text === l.text)) continue;
    if (picked.some((p) => Math.hypot(p.at[0] - x, p.at[1] - y) < size * LABEL_GAP)) continue;
    if (!clear(l.text, x, y)) continue;
    picked.push({ kind: l.kind, text: l.text, at: [x, y], ring: ground.ring(x, y) });
  }
  return picked;
}

// ---- names picked by hand ----

/** One name the athlete can pick: `inView` when the closing card has somewhere on screen to write it. */
export type WireName = { id: string; kind: SketchLabel['kind']; text: string; inView: boolean };

type NameSpot = { x: number; y: number; d: number };

/** Every name in the map's data once, with its on-screen spots, nearest the route first. */
function nameSpots(model: WireModel, sketch: Sketch, ground: ReturnType<typeof nameGround>) {
  const byId = new Map<string, { kind: SketchLabel['kind']; text: string; spots: NameSpot[]; d: number }>();
  for (const l of sketch.labels) {
    const id = nameId(l.kind, l.text);
    let name = byId.get(id);
    if (!name) byId.set(id, (name = { kind: l.kind, text: l.text, spots: [], d: Infinity }));
    // A main road anywhere makes it a main road.
    if (l.kind === 'road') name.kind = 'road';
    const [x, y] = toWorld(model, [l.x, l.y]);
    const d = ground.distance(x, y);
    name.d = Math.min(name.d, d);
    if (ground.onScreen(x, y)) name.spots.push({ x, y, d });
  }
  for (const name of byId.values()) name.spots.sort((a, b) => a.d - b.d);
  return byId;
}

/** Every name found around this activity, for the athlete to pick from: those on screen first, nearest first. */
export function wireNameChoices(model: WireModel, sketch: Sketch | undefined, end: View, frame: Box): WireName[] {
  if (!sketch?.labels.length || model.kept.length === 0) return [];
  return [...nameSpots(model, sketch, nameGround(model, end, frame))]
    .sort(([, a], [, b]) => Number(!a.spots.length) - Number(!b.spots.length) || a.d - b.d)
    .map(([id, n]) => ({ id, kind: n.kind, text: n.text, inView: n.spots.length > 0 }));
}

/**
 * Why a picked name isn't on the map: this map's data doesn't have it (another leg, say), the closing card shows
 * none of it, or every spot it has is taken by a flag or another name.
 */
export type MissedName = { id: string; text: string; reason: 'not-found' | 'off-screen' | 'no-room' };

/**
 * The names the athlete ticked, each once. Their pick replaces the reach, count and filters: any distance,
 * any height or script, the header's area name too. Each still has to be on screen on the closing card and keep
 * off the flags' tags (`avoid`) and the other names, there and at the turntable's other angles (`turn`). It takes
 * its spot nearest the route that is also clear of the line, else sits on the line. Names with the fewest spots
 * are placed first. Those that can't be placed come back in `missed`.
 */
export function wirePickedLabels(
  model: WireModel,
  sketch: Sketch | undefined,
  picks: string[],
  end: View,
  frame: Box,
  avoid: Rect[] = [],
  turn: View[] = [],
): { labels: WireLabel[]; missed: MissedName[] } {
  const labels: WireLabel[] = [];
  const missed: MissedName[] = [];
  if (!sketch?.labels.length || model.kept.length === 0)
    return { labels, missed: picks.map((id) => ({ id, text: nameIdText(id), reason: 'not-found' })) };
  const ground = nameGround(model, end, frame);
  const all = nameSpots(model, sketch, ground);
  const views = [end, ...turn];
  const taken: Rect[][] = views.map(() => []);
  const order = [...new Set(picks)].sort((a, b) => (all.get(a)?.spots.length ?? 0) - (all.get(b)?.spots.length ?? 0));
  for (const id of order) {
    const name = all.get(id);
    if (!name?.spots.length) {
      missed.push({ id, text: name?.text ?? nameIdText(id), reason: name ? 'off-screen' : 'not-found' });
      continue;
    }
    const free = ({ x, y }: NameSpot) =>
      avoid.every((o) => apart(labelBox(end, name.text, x, y), o, 0)) &&
      views.every((v, i) => {
        const box = labelBox(v, name.text, x, y);
        return taken[i].every((o) => apart(box, o, 0));
      });
    const spot =
      name.spots.find((s) => ground.offRoute(labelBox(end, name.text, s.x, s.y)) && free(s)) ?? name.spots.find(free);
    if (!spot) {
      missed.push({ id, text: name.text, reason: 'no-room' });
      continue;
    }
    views.forEach((v, i) => taken[i].push(labelBox(v, name.text, spot.x, spot.y)));
    labels.push({ kind: name.kind, text: name.text, at: [spot.x, spot.y], ring: ground.ring(spot.x, spot.y) });
  }
  return { labels, missed };
}

export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** A polyline (flat x, y pairs) cut to the parts inside a rectangle. */
export function clipPolyline(xy: number[], r: Rect): number[][] {
  const parts: number[][] = [];
  let cur: number[] = [];
  const end = () => {
    if (cur.length >= 4) parts.push(cur);
    cur = [];
  };
  for (let k = 0; k + 3 < xy.length; k += 2) {
    const seg = clipSegment(xy[k], xy[k + 1], xy[k + 2], xy[k + 3], r);
    if (!seg) {
      end();
      continue;
    }
    const [ax, ay, bx, by] = seg;
    const n = cur.length;
    // A segment that starts where the last one ended continues the line; otherwise one starts afresh.
    if (n === 0 || cur[n - 2] !== ax || cur[n - 1] !== ay) {
      end();
      cur.push(ax, ay);
    }
    cur.push(bx, by);
    // Leaving the rectangle ends the line.
    if (bx !== xy[k + 2] || by !== xy[k + 3]) end();
  }
  end();
  return parts;
}

/** Liang–Barsky: the stretch [t0, t1] of a segment inside a rectangle, or null. */
function clipRange(ax: number, ay: number, bx: number, by: number, r: Rect): [number, number] | null {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, ax - r.x0],
    [dx, r.x1 - ax],
    [-dy, ay - r.y0],
    [dy, r.y1 - ay],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/** The part of a segment inside a rectangle, or null. */
function clipSegment(ax: number, ay: number, bx: number, by: number, r: Rect): [number, number, number, number] | null {
  const t = clipRange(ax, ay, bx, by, r);
  if (!t) return null;
  const [t0, t1] = t;
  const dx = bx - ax;
  const dy = by - ay;
  return [
    t0 === 0 ? ax : ax + dx * t0,
    t0 === 0 ? ay : ay + dy * t0,
    t1 === 1 ? bx : ax + dx * t1,
    t1 === 1 ? by : ay + dy * t1,
  ];
}

/** A polyline (flat x, y pairs) split into its parts inside and outside a rectangle. */
export function splitPolyline(xy: number[], r: Rect): { inside: number[][]; outside: number[][] } {
  const inside: number[][] = [];
  const outside: number[][] = [];
  let run: number[] = [];
  let runIn: boolean | null = null;
  const add = (isIn: boolean, ax: number, ay: number, bx: number, by: number) => {
    if (ax === bx && ay === by) return;
    const n = run.length;
    if (runIn !== isIn || n === 0 || run[n - 2] !== ax || run[n - 1] !== ay) {
      if (run.length >= 4) (runIn ? inside : outside).push(run);
      run = [ax, ay];
      runIn = isIn;
    }
    run.push(bx, by);
  };
  for (let k = 0; k + 3 < xy.length; k += 2) {
    const [ax, ay, bx, by] = [xy[k], xy[k + 1], xy[k + 2], xy[k + 3]];
    const t = clipRange(ax, ay, bx, by, r);
    const at = (u: number): [number, number] => [ax + (bx - ax) * u, ay + (by - ay) * u];
    if (!t) {
      add(false, ax, ay, bx, by);
      continue;
    }
    const [p0x, p0y] = t[0] === 0 ? [ax, ay] : at(t[0]);
    const [p1x, p1y] = t[1] === 1 ? [bx, by] : at(t[1]);
    if (t[0] > 0) add(false, ax, ay, p0x, p0y);
    add(true, p0x, p0y, p1x, p1y);
    if (t[1] < 1) add(false, p1x, p1y, bx, by);
  }
  if (run.length >= 4) (runIn ? inside : outside).push(run);
  return { inside, outside };
}

/**
 * A closed ring (flat x, y pairs) cut to a rectangle, Sutherland–Hodgman, so it stays one closed ring to
 * fill. Empty when nothing is left.
 */
export function clipRing(xy: number[], r: Rect): number[] {
  let pts = xy;
  const sides: [axis: 0 | 1, bound: number, keepAbove: boolean][] = [
    [0, r.x0, true],
    [0, r.x1, false],
    [1, r.y0, true],
    [1, r.y1, false],
  ];
  for (const [axis, bound, keepAbove] of sides) {
    const n = pts.length / 2;
    if (n < 3) return [];
    const inside = (k: number) => (keepAbove ? pts[k * 2 + axis] >= bound : pts[k * 2 + axis] <= bound);
    const next: number[] = [];
    for (let k = 0; k < n; k++) {
      const j = (k + n - 1) % n;
      const [ax, ay, bx, by] = [pts[j * 2], pts[j * 2 + 1], pts[k * 2], pts[k * 2 + 1]];
      const inA = inside(j);
      const inB = inside(k);
      if (inA !== inB) {
        const a = axis === 0 ? ax : ay;
        const b = axis === 0 ? bx : by;
        const t = (bound - a) / (b - a);
        next.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
      if (inB) next.push(bx, by);
    }
    pts = next;
  }
  return pts.length >= 6 ? pts : [];
}

/** A closed ring cut to the band between an outer rectangle and the inner one it holds, as up to four rings. */
export function clipRingToBand(xy: number[], outer: Rect, inner: Rect): number[][] {
  const strips: Rect[] = [
    { x0: outer.x0, y0: outer.y0, x1: outer.x1, y1: inner.y0 },
    { x0: outer.x0, y0: inner.y1, x1: outer.x1, y1: outer.y1 },
    { x0: outer.x0, y0: inner.y0, x1: inner.x0, y1: inner.y1 },
    { x0: inner.x1, y0: inner.y0, x1: outer.x1, y1: inner.y1 },
  ];
  return strips.map((r) => clipRing(xy, r)).filter((ring) => ring.length > 0);
}
