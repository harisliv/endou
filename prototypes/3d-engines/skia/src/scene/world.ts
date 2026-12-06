// Everything worked out once per story: the 3D route (core/story/wire.ts), the leg timeline, the fixed
// camera, the flags and the map's names. Plain TypeScript, no Skia.
import type { LegKind } from '../../../../../packages/core/src/model';
import { DEFAULT_MAP_NAMES } from '../../../../../packages/core/src/story/mapNames';
import { formatClock, formatDistance, formatPace } from '../../../../../packages/core/src/story/format';
import { endFrame } from '../../../../../packages/core/src/story/timeline';
import {
  wireCardFit, wireCover, wireLabels, wireLift, wireModel, wireSketch, wireYaw, type WireModel,
} from '../../../../../packages/core/src/story/wire';
import { project, type View } from '../../../../../packages/core/src/story/scenes/perspective';
import { FRAMES, H, W, clamp, easeInOut, lerp, ramp } from './kit';
import type { Race } from './types';

export const SPORT_COLOR: Record<LegKind, string> = {
  swim: '#2fdcff', bike: '#ffb31f', run: '#ff4f81', transition: '#ffffff', other: '#9dff6a',
};

/** Frames each leg draws over, in race order. */
const DRAW: [number, number][] = [[24, 66], [66, 76], [76, 160], [160, 170], [170, 234]];
/** The closing card arrives over these frames. */
export const CARD = { from: 330, to: 372 };
const RISE = 18;
const PITCH = 0.66;
/** Height is the athlete's altitude only, times this at most, and never more than a fifth of the route. */
const LIFT = 2.4;
const LIFT_CAP = 0.165;

export type LegInfo = {
  index: number;
  kind: LegKind;
  label: string;
  color: string;
  first: number;
  last: number;
  from: number;
  to: number;
  distance: string;
  time: string;
  pace: string;
};

function fitView(model: WireModel, box: { x: number; y: number; w: number; h: number }) {
  const g = model.ground;
  const camera = { pitch: PITCH, dist: Math.max(g.x1 - g.x0, g.y1 - g.y0) * 2.4 };
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let k = 0; k <= 8; k++) {
    const yaw = lerp(wireYaw(0, 30), wireYaw(endFrame(30), 30), k / 8);
    for (const i of model.kept) {
      const p = model.pts[i]!;
      for (const z of [0, p[2]]) {
        const [x, y] = project({ ...camera, yaw, focal: 1, cx: 0, cy: 0 }, p[0], p[1], z);
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
  }
  const focal = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
  const cx = box.x + box.w / 2 - ((x0 + x1) / 2) * focal;
  const cy = box.y + box.h / 2 - ((y0 + y1) / 2) * focal;
  return (yaw: number): View => ({ ...camera, yaw, focal, cx, cy });
}

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type Tag = { legs: LegInfo[]; at: number; dx: number; dy: number; w: number; h: number };

export function tagRect(model: WireModel, v: View, t: Tag): Rect {
  const p = model.pts[t.at]!;
  const [x, y] = project(v, p[0], p[1], p[2]);
  return { x0: x + t.dx - t.w / 2, y0: y + t.dy - t.h / 2, x1: x + t.dx + t.w / 2, y1: y + t.dy + t.h / 2 };
}

const overlap = (a: Rect, b: Rect, pad: number) => a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0;

/** Puts each leg's card where it covers the least route, at every angle it is on screen. */
function placeTags(model: WireModel, legs: LegInfo[], views: View[]): Tag[] {
  const taken = [
    { x0: 50, y0: 340, x1: 590, y1: 470 }, // weather
    { x0: 870, y0: 320, x1: 1040, y1: 500 }, // compass
  ];
  const route = views.map((v) => model.kept.map((i) => project(v, ...model.pts[i]!)));
  const sports = legs.filter((l) => l.kind !== 'transition');
  const wanted = [
    ...[...sports].sort((a, b) => b.last - b.first - (a.last - a.first)).map((l) => ({ legs: [l], w: 326, h: 138 })),
    { legs: legs.filter((l) => l.kind === 'transition'), w: 330, h: 60 },
  ].filter((t) => t.legs.length);
  const out: Tag[] = [];
  /** Leaders already drawn, sampled, per view: no later card may sit on one. */
  const leaders = views.map(() => [] as [number, number][]);
  const leader = (v: View, t: Tag): [number, number][] => {
    const p = model.pts[t.at]!;
    const [x, y] = project(v, p[0], p[1], p[2]);
    const r = tagRect(model, v, t);
    const ex = clamp(x, r.x0 + 18, r.x1 - 18);
    const ey = clamp(y, r.y0 + 18, r.y1 - 18);
    return Array.from({ length: 24 }, (_, k) => [lerp(x, ex, k / 24), lerp(y, ey, k / 24)]);
  };
  const within = ([x, y]: [number, number], r: Rect, pad: number) => x > r.x0 - pad && x < r.x1 + pad && y > r.y0 - pad && y < r.y1 + pad;
  for (const want of wanted) {
    const leg = want.legs[0];
    const spots = leg.kind === 'transition' ? [leg.first] : Array.from({ length: 13 }, (_, k) => Math.round(lerp(leg.first, leg.last, k / 12)));
    let best: (Tag & { cost: number }) | null = null;
    for (const at of spots) {
      if (!model.pts[at]) continue;
      for (let a = 0; a < 24; a++) {
        for (let gap = 46; gap <= 420; gap += 22) {
          const ang = (a * Math.PI) / 12;
          const t = { legs: want.legs, at, w: want.w, h: want.h, dx: Math.cos(ang) * (gap + want.w / 2), dy: Math.sin(ang) * (gap + want.h / 2) };
          let cost = gap * 1.1;
          let ok = true;
          views.forEach((v, n) => {
            const r = tagRect(model, v, t);
            if (r.x0 < 30 || r.x1 > W - 30 || r.y0 < 486 || r.y1 > 1668) ok = false;
            if (taken.some((o) => overlap(r, o, 16)) || leaders[n].some((q) => within(q, r, 6))) ok = false;
            if (ok && leader(v, t).some((q) => taken.some((o) => within(q, o, 6)))) ok = false;
            for (const q of route[n]) if (within(q, r, 18)) cost += 5;
          });
          if (ok && (!best || cost < best.cost)) best = { ...t, cost };
        }
      }
    }
    if (!best) continue;
    out.push(best);
    views.forEach((v, n) => {
      taken.push(tagRect(model, v, best!));
      leaders[n].push(...leader(v, best!));
    });
  }
  return out;
}

export function buildWorld(race: Race) {
  const { activity, map } = race;
  const pts = activity.points;
  // A swim has no altitude of its own: hold it flat at the lowest reading the athlete has.
  const lowest = Math.min(...pts.flatMap((p) => (p.alt === null ? [] : [p.alt])), Infinity);
  const swim = activity.legs.filter((l) => l.kind === 'swim');
  const isSwim = (i: number) => swim.some((l) => i >= l.firstPoint && i < l.lastPoint);
  const flat = pts.map((p, i) => (isSwim(i) && Number.isFinite(lowest) ? { ...p, alt: lowest } : p));
  const raw = wireModel(flat, map.xs, map.ys);
  const span = Math.max(raw.ground.x1 - raw.ground.x0, raw.ground.y1 - raw.ground.y0);
  const tall = raw.height > 0 ? Math.min(LIFT, (span * LIFT_CAP) / raw.height) : 1;
  const model: WireModel = {
    ...raw,
    height: raw.height * tall,
    pts: raw.pts.map((p, i) => (p ? [p[0], p[1], isSwim(i) ? 0 : p[2] * tall] : p)),
  };

  const legs: LegInfo[] = activity.legs.map((l, i) => {
    const d = formatDistance(l.distance);
    const pace = formatPace(l.kind, l.distance / Math.max(1, l.moving));
    // A leg's line runs on to the next leg's first point, so the race has no breaks.
    const last = Math.min(pts.length - 1, l.lastPoint);
    return {
      index: i, kind: l.kind, label: l.label, color: SPORT_COLOR[l.kind], first: l.firstPoint, last,
      from: DRAW[i]?.[0] ?? 24, to: DRAW[i]?.[1] ?? 234,
      distance: l.distance > 0 ? `${d.value} ${d.unit}` : '', time: formatClock(l.moving),
      pace: l.distance > 0 ? `${pace.value} ${pace.unit}` : '',
    };
  });

  /** The frame each point is drawn at. */
  const drawnAt = new Float32Array(pts.length);
  for (const leg of legs) {
    const n = Math.max(1, leg.last - leg.first);
    for (let i = leg.first; i <= leg.last; i++) drawnAt[i] = lerp(leg.from, leg.to, (i - leg.first) / n);
  }
  /** The (fractional) point the line has reached at a frame. */
  const head = (f: number) => {
    if (f <= legs[0].from) return 0;
    for (const leg of legs) if (f < leg.to) return leg.first + (leg.last - leg.first) * clamp((f - leg.from) / (leg.to - leg.from));
    return pts.length - 1;
  };
  const lifted = (f: number) => wireLift(model, (i) => easeInOut(clamp((f - drawnAt[i]) / RISE)));

  // My own fit of the same pinhole: a lower camera than wire.ts's, so the climbs read.
  const baseView = fitView(model, { x: 140, y: 720, w: 800, h: 640 });
  // About 50° of turntable over the 15 s.
  const yawStart = wireYaw(0, 30);
  const yawEnd = wireYaw(endFrame(30), 30);
  const yawAt = (f: number) => lerp(yawStart, yawEnd, f / (FRAMES - 1));

  // On the closing card the artwork moves up once to make room for the totals.
  const fit = wireCardFit(model, baseView, { x: 150, y: 520, w: 780, h: 470 });
  const viewAt = (f: number): View => {
    const v = baseView(yawAt(f));
    const e = easeInOut(ramp(f, CARD.from, CARD.to));
    const s = lerp(1, fit.scale, e);
    return { ...v, focal: v.focal * s, cx: v.cx * s + fit.x * e, cy: v.cy * s + fit.y * e };
  };

  const tags = placeTags(model, legs, [170, 250, 320].map(viewAt));

  const cover = wireCover(baseView, { x: 0, y: 0, w: W, h: H });
  const sketch = wireSketch(model, map.sketch, cover);
  const mid = viewAt(250);
  const avoid = tags.map((t) => tagRect(model, mid, t));
  const named = wireLabels(model, map.sketch, map.areaName, mid, { x: 60, y: 520, w: 960, h: 1140 }, avoid, {
    ...DEFAULT_MAP_NAMES, count: 8, reach: 'screen', hills: true,
  });
  // A name must stay whole on screen through the turn.
  const labels = named.filter((l) =>
    [0, 120, 250, 330].every((f) => {
      const [x] = project(viewAt(f), l.at[0], l.at[1], 0);
      const half = l.text.length * 9.5 + 12;
      return x - half > 0 && x + half < W;
    }),
  );

  return { race, model, legs, tags, sketch, labels, drawnAt, head, lifted, viewAt, focal0: baseView(0).focal / baseView(0).dist };
}
export type World = ReturnType<typeof buildWorld>;
