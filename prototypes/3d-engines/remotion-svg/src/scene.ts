// The 3D scene as plain TypeScript: geometry, camera, timeline and tag placement. No DOM, no React,
// so the same code could drive react-native-skia. Projection and the map sketch come from packages/core.

import type { Sketch } from '../../../../packages/core/src/map/types';
import { lowerBound, type Activity, type TrackPoint } from '../../../../packages/core/src/model';
import { DEFAULT_MAP_NAMES } from '../../../../packages/core/src/story/mapNames';
import { project, unproject, type View } from '../../../../packages/core/src/story/scenes/perspective';
import { wireLabels, wireModel, wireSketch, type Vec3 } from '../../../../packages/core/src/story/wire';
import type { Sky, Weather } from '../../../../packages/core/src/weather';

export type Race = {
  activity: Activity;
  weather: Weather;
  map: { xs: (number | null)[]; ys: (number | null)[]; areaName: string | null; sketch: Sketch };
};

export const FPS = 30;
export const FRAMES = 15 * FPS;
export const WIDTH = 1080;
export const HEIGHT = 1920;

/** Frames each of the five legs takes to draw: [start, end]. The swim is short in distance but gets its own beat. */
export const LEG_FRAMES: [number, number][] = [
  [24, 72],
  [72, 86],
  [86, 192],
  [192, 204],
  [204, 270],
];
export const CARD_START = 354;
export const CARD_END = 390;

export const LEG_COLORS = ['#3fe0ff', '#ffffff', '#ffb224', '#ffffff', '#ff4f9a'];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
export const ramp = (frame: number, from: number, to: number) => clamp01((frame - from) / (to - from));

// ---- camera ----

const PITCH = 0.84;
const TURN = (50 * Math.PI) / 180;
const YAW_START = -0.52;
export const yawAt = (frame: number) => YAW_START + TURN * (frame / (FRAMES - 1));

const SCENE_BOX = { x: 80, y: 650, w: 920, h: 820 };
const CARD_BOX = { x: 100, y: 470, w: 880, h: 590 };

/** Height of the highest point, as a share of the route's footprint, and how much the climb is exaggerated at most. */
const MAX_HEIGHT = 0.17;
/** On top of the wireframe's 10x. */
const EXTRA = 4;
const RISE_FRAMES = 26;

export type LegInfo = {
  label: string;
  kind: Activity['legs'][number]['kind'];
  first: number;
  last: number;
  start: number;
  end: number;
  moving: number;
  distance: number;
};

export type Scene = ReturnType<typeof buildScene>;

/** The swim has no altitude: it lies on the ground, and T1 climbs from it to where the ride starts. */
function flatSwim(activity: Activity): TrackPoint[] {
  const alts = activity.points.flatMap((p) => (p.alt === null ? [] : [p.alt]));
  const ground = Math.min(...alts);
  const points = activity.points.map((p) => ({ ...p }));
  for (const leg of activity.legs) {
    if (leg.kind === 'swim') for (let i = leg.firstPoint; i < leg.lastPoint; i++) points[i].alt = ground;
  }
  return points;
}

export function buildScene(race: Race) {
  const { activity, map } = race;
  const points = flatSwim(activity);
  const n = points.length;
  const model0 = wireModel(points, map.xs, map.ys);
  const g = model0.ground;
  const size = Math.max(g.x1 - g.x0, g.y1 - g.y0);
  const zScale = model0.height > 0 ? Math.min(size * MAX_HEIGHT, model0.height * EXTRA) / model0.height : 0;
  const pts = model0.pts.map((p): Vec3 => (p ? [p[0], p[1], p[2] * zScale] : [0, 0, 0]));
  const height = model0.height * zScale;
  const model = { ...model0, pts, height };

  const legs: LegInfo[] = activity.legs.map((l) => ({
    label: l.label,
    kind: l.kind,
    first: l.firstPoint,
    last: Math.min(n - 1, l.lastPoint),
    start: l.start,
    end: l.end,
    moving: l.moving ?? l.end - l.start,
    distance: l.distance,
  }));
  // Each leg starts where the one before ended, so the line has no breaks.
  for (let i = 1; i < legs.length; i++) legs[i].first = legs[i - 1].last;

  /** Drawn indices per leg: thinned, but fine enough for the 30 px wide swim. */
  const legKept = legs.map((l) => {
    const kept = [l.first];
    let a = pts[l.first];
    for (let i = l.first + 1; i < l.last; i++) {
      const p = pts[i];
      const keep = l.kind === 'swim' ? 0.4 : 1.6;
      if (Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) >= keep) {
        kept.push(i);
        a = p;
      }
    }
    kept.push(l.last);
    return kept;
  });

  /** Frame the drawing head reaches point `i` of leg `k`. */
  const reachedAt = (k: number, i: number) => {
    const l = legs[k];
    const [s, e] = LEG_FRAMES[k];
    const t0 = points[l.first].t;
    const t1 = points[l.last].t;
    return s + clamp01((points[i].t - t0) / Math.max(1e-6, t1 - t0)) * (e - s);
  };
  /** The head of leg `k` at a frame, as a fractional point index; null before the leg starts. */
  const headAt = (k: number, frame: number): number | null => {
    const [s, e] = LEG_FRAMES[k];
    const l = legs[k];
    if (frame <= s) return null;
    if (frame >= e) return l.last;
    const t = points[l.first].t + (points[l.last].t - points[l.first].t) * ((frame - s) / (e - s));
    const i = Math.max(l.first + 1, Math.min(l.last, lowerBound(points, t)));
    const a = points[i - 1];
    const b = points[i];
    return i - 1 + clamp01((t - a.t) / Math.max(1e-6, b.t - a.t));
  };
  /** How far point `i` has risen from the ground towards its height. */
  const lift = (k: number, i: number, frame: number) => {
    const u = clamp01((frame - reachedAt(k, i)) / RISE_FRAMES);
    return 1 - (1 - u) ** 3;
  };

  // ---- fit ----
  const camera = { pitch: PITCH, dist: size * 2.4 };
  const outline: Vec3[] = [];
  for (const kept of legKept)
    for (let j = 0; j < kept.length; j += 2) {
      const p = pts[kept[j]];
      outline.push(p, [p[0], p[1], 0]);
    }
  const bounds = (v: View) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of outline) {
      const [x, y] = project(v, p[0], p[1], p[2]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  };
  const yaws = Array.from({ length: 11 }, (_, i) => YAW_START + (TURN * i) / 10);
  const all = yaws.map((yaw) => bounds({ ...camera, yaw, focal: 1, cx: 0, cy: 0 }));
  const x0 = Math.min(...all.map((b) => b.x0));
  const y0 = Math.min(...all.map((b) => b.y0));
  const x1 = Math.max(...all.map((b) => b.x1));
  const y1 = Math.max(...all.map((b) => b.y1));
  const focal = Math.min(SCENE_BOX.w / (x1 - x0), SCENE_BOX.h / (y1 - y0));
  const base = {
    ...camera,
    focal,
    cx: SCENE_BOX.x + SCENE_BOX.w / 2 - ((x0 + x1) / 2) * focal,
    cy: SCENE_BOX.y + SCENE_BOX.h / 2 - ((y0 + y1) / 2) * focal,
  };
  // The closing card: one move that makes room for the totals, not a camera.
  const end = bounds({ ...base, yaw: yawAt(FRAMES - 1) });
  const s = Math.min(1, CARD_BOX.w / (end.x1 - end.x0), CARD_BOX.h / (end.y1 - end.y0));
  const fit = {
    s,
    x: CARD_BOX.x + CARD_BOX.w / 2 - ((end.x0 + end.x1) / 2) * s,
    y: CARD_BOX.y + CARD_BOX.h / 2 - ((end.y0 + end.y1) / 2) * s,
  };
  const viewAt = (frame: number): View => {
    const c = smooth(ramp(frame, CARD_START, CARD_END));
    const k = 1 + (fit.s - 1) * c;
    return {
      ...base,
      yaw: yawAt(frame),
      focal: base.focal * k,
      cx: fit.x * c + base.cx * k,
      cy: fit.y * c + base.cy * k,
    };
  };

  // ---- the ground ----
  // Everything any frame shows of the ground, so the sketch fills the screen.
  let gx0 = g.x0,
    gy0 = g.y0,
    gx1 = g.x1,
    gy1 = g.y1;
  for (let f = 0; f < FRAMES; f += 30) {
    const v = viewAt(f);
    for (const [sx, sy] of [
      [0, 0],
      [WIDTH, 0],
      [0, HEIGHT],
      [WIDTH, HEIGHT],
    ]) {
      const p = unproject(v, sx, sy);
      if (!p) continue;
      gx0 = Math.min(gx0, p[0]);
      gy0 = Math.min(gy0, p[1]);
      gx1 = Math.max(gx1, p[0]);
      gy1 = Math.max(gy1, p[1]);
    }
  }
  const sketch = wireSketch(model, map.sketch, { x0: gx0, y0: gy0, x1: gx1, y1: gy1 });
  return { race, activity, points, model, size, height, legs, legKept, reachedAt, headAt, lift, viewAt, sketch };
}

// ---- tags ----

/** Whether segment ab crosses segment cd. */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const side = (px: number, py: number, qx: number, qy: number, x: number, y: number) =>
    Math.sign((qx - px) * (y - py) - (qy - py) * (x - px));
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
}

export type TagSpec = { leg: number; anchor: number; w: number; h: number };
export type Tag = TagSpec & { dx: number; dy: number };

/** Where each leg's tag hangs: the point of it that stands clearest of the rest of the race. */
export function tagSpecs(scene: Scene): TagSpec[] {
  const { model, legs } = scene;
  const t1 = model.pts[legs[1].first];
  const farthest = (k: number) => {
    let best = legs[k].first;
    let d = -1;
    for (let i = legs[k].first; i <= legs[k].last; i++) {
      const q = model.pts[i];
      const e = Math.hypot(q[0] - t1[0], q[1] - t1[1]);
      if (e > d) {
        d = e;
        best = i;
      }
    }
    return best;
  };
  const mid = (k: number) => Math.floor((legs[k].first + legs[k].last) / 2);
  return [
    { leg: 0, anchor: farthest(0), w: 292, h: 128 },
    { leg: 2, anchor: farthest(2), w: 292, h: 128 },
    { leg: 4, anchor: farthest(4), w: 292, h: 128 },
    { leg: 1, anchor: mid(1), w: 150, h: 52 },
    { leg: 3, anchor: mid(3), w: 150, h: 52 },
  ];
}

/**
 * A fixed screen offset per tag, chosen once: on screen and clear of the other tags at every angle it shows,
 * covering as little route as possible.
 */
export function placeTags(scene: Scene, specs: TagSpec[]): Tag[] {
  const frames = Array.from({ length: 9 }, (_, i) => Math.round(80 + ((CARD_START - 80) * i) / 8));
  const views = frames.map(scene.viewAt);
  const route = scene.legKept.flatMap((kept) => kept.filter((_, j) => j % 3 === 0));
  const routeOn = views.map((v) => route.map((i) => project(v, ...scene.model.pts[i])));
  const placed: { x: number; y: number; w: number; h: number }[][] = views.map(() => []);
  const leaders: [number, number, number, number][] = [];
  return specs.map((spec) => {
    const at = views.map((v) => project(v, ...scene.model.pts[spec.anchor]));
    let best: { dx: number; dy: number; score: number } | null = null;
    for (const r of [90, 130, 180, 240, 310, 390, 470])
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const dx = Math.cos(ang) * (r + spec.w * 0.3);
        const dy = Math.sin(ang) * r;
        let score = r * 0.3;
        let ok = true;
        for (let i = 0; i < views.length && ok; i++) {
          const box = { x: at[i][0] + dx - spec.w / 2, y: at[i][1] + dy - spec.h / 2, w: spec.w, h: spec.h };
          if (box.x < 28 || box.x + box.w > WIDTH - 28 || box.y < 500 || box.y + box.h > 1480) ok = false;
          for (const o of placed[i])
            if (box.x < o.x + o.w + 14 && o.x < box.x + box.w + 14 && box.y < o.y + o.h + 14 && o.y < box.y + box.h + 14)
              ok = false;
          for (const [px, py] of routeOn[i])
            if (px > box.x - 8 && px < box.x + box.w + 8 && py > box.y - 8 && py < box.y + box.h + 8)
              score += spec.w < 200 ? 0.12 : 0.3;
        }
        // A leader that crosses another, or runs under another tag, is hard to follow.
        for (const o of leaders) if (crosses(at[4][0], at[4][1], at[4][0] + dx, at[4][1] + dy, ...o)) score += 90;
        if (ok && (!best || score < best.score)) best = { dx, dy, score };
      }
    const { dx, dy } = best ?? { dx: 0, dy: -150 };
    leaders.push([at[4][0], at[4][1], at[4][0] + dx, at[4][1] + dy]);
    views.forEach((_, i) =>
      placed[i].push({ x: at[i][0] + dx - spec.w / 2, y: at[i][1] + dy - spec.h / 2, w: spec.w, h: spec.h }),
    );
    return { ...spec, dx, dy };
  });
}

export type Conditions = { sky: Sky; night: boolean; windKmh: number; windFrom: number; temp: number };

export function conditions(race: Race, sky: string | null, night: boolean | null): Conditions {
  const w = race.weather;
  const skies = ['clear', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'thunder'];
  return {
    sky: (sky && skies.includes(sky) ? sky : w.sky) as Sky,
    night: night ?? w.night,
    windKmh: w.wind,
    windFrom: w.windFrom ?? 0,
    temp: w.temp,
  };
}

/** A few place names, kept clear of the route and of the tags as they stand while the race is on show. */
export function placeNames(scene: Scene, tags: Tag[]) {
  const v = scene.viewAt(300);
  const avoid = tags.map((t) => {
    const [x, y] = project(v, ...scene.model.pts[t.anchor]);
    const cx = x + t.dx;
    const cy = y + t.dy;
    return { x0: cx - t.w / 2 - 10, y0: cy - t.h / 2 - 10, x1: cx + t.w / 2 + 10, y1: cy + t.h / 2 + 10 };
  });
  return wireLabels(scene.model, scene.race.map.sketch, scene.race.map.areaName, v, { x: 110, y: 600, w: 860, h: 820 }, avoid, {
    ...DEFAULT_MAP_NAMES,
    count: 8,
    reach: 'screen',
    hills: true,
    overRoute: true,
  });
}
