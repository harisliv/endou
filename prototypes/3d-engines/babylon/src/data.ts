// Everything about the story that is not drawing: the race, the camera, the timeline and the palettes.
// Plain TypeScript (no DOM, no Babylon), so it could be shared with a native renderer.

import fixture from '../../fixture/race.json';
import type { Sketch } from '../../../../packages/core/src/map/types';
import type { Activity } from '../../../../packages/core/src/model';
import {
  wireCardFit,
  wireCover,
  wireLabels,
  wireModel,
  wireSketch,
  wireView,
  wireYaw,
  type Vec3,
} from '../../../../packages/core/src/story/wire';
import { DEFAULT_MAP_NAMES } from '../../../../packages/core/src/story/mapNames';
import { project, type View } from '../../../../packages/core/src/story/scenes/perspective';
import { endFrame } from '../../../../packages/core/src/story/timeline';
import { formatClock, formatDistance, formatPace } from '../../../../packages/core/src/story/format';
import type { Sky, Weather } from '../../../../packages/core/src/weather';

export const FPS = 30;
export const W = 1080;
export const H = 1920;
export const FRAMES = 15 * FPS;

export const activity = fixture.activity as unknown as Activity;
export const sketch = fixture.map.sketch as unknown as Sketch;
export const areaName: string = fixture.map.areaName ?? '';

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const progress = (f: number, from: number, to: number) => clamp((f - from) / (to - from));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Seeded PRNG (mulberry32): particles are the same in preview and export. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- weather ----

export type Conditions = { sky: Sky; night: boolean; temp: number; wind: number; windFrom: number };

export function conditions(search: URLSearchParams): Conditions {
  const w = fixture.weather as unknown as Weather;
  const sky = search.get('sky') as Sky | null;
  const night = search.get('night');
  return {
    sky: sky && ['clear', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'thunder'].includes(sky) ? sky : w.sky,
    night: night === null ? w.night : night === '1',
    temp: w.temp,
    wind: w.wind,
    windFrom: w.windFrom ?? 0,
  };
}

/** Where the wind blows TO, as a unit vector on the ground: x east, y north. */
export const windVector = (windFrom: number): [number, number] => {
  const r = (windFrom * Math.PI) / 180;
  return [-Math.sin(r), -Math.cos(r)];
};

export type Palette = {
  top: string;
  horizon: string;
  ground: string;
  glow: string;
  line: string;
  water: string;
  park: string;
  cloud: string;
  /** Share of the sky that is cloud, 0..1: drives cloud shadows and the cloud layers. */
  cover: number;
  shadow: number;
  fog: number;
  rain: number;
  snow: number;
  stars: number;
  sun: number;
  wind: string;
};

const base = {
  cover: 0.25,
  shadow: 0.25,
  fog: 0,
  rain: 0,
  snow: 0,
  stars: 0,
  sun: 1,
  wind: '#e8f6ff',
};

const DAY: Record<Sky, Palette> = {
  clear: { ...base, top: '#3d8fd6', horizon: '#f2c48d', ground: '#163049', glow: '#2d5a78', line: '#8fb2c9', water: '#4fc3ee', park: '#245a4a', cloud: '#ffffff', cover: 0.28, shadow: 0.28 },
  partly: { ...base, top: '#4a86bd', horizon: '#d9cdb8', ground: '#1a2f43', glow: '#2c4f68', line: '#8eaabd', water: '#4cb4dc', park: '#25504a', cloud: '#f4f7fa', cover: 0.5, shadow: 0.36, sun: 0.75 },
  cloudy: { ...base, top: '#59687a', horizon: '#a8b2bc', ground: '#252f3a', glow: '#384654', line: '#93a2af', water: '#649fbc', park: '#2e4a46', cloud: '#c9d1da', cover: 0.8, shadow: 0.32, sun: 0.12 },
  fog: { ...base, top: '#8b959d', horizon: '#bcc3c7', ground: '#3a444b', glow: '#4d585f', line: '#a9b5bb', water: '#83b0c4', park: '#45584f', cloud: '#cfd6da', cover: 0.55, shadow: 0.1, fog: 1, sun: 0.2 },
  drizzle: { ...base, top: '#435468', horizon: '#8393a3', ground: '#1d2a38', glow: '#2d4155', line: '#7f97aa', water: '#4c9cc2', park: '#24443f', cloud: '#97a5b3', cover: 0.8, shadow: 0.28, rain: 0.35, sun: 0.08 },
  rain: { ...base, top: '#2b394b', horizon: '#647689', ground: '#131f2d', glow: '#22374c', line: '#6f8ba1', water: '#3f93bf', park: '#1b3a38', cloud: '#75859a', cover: 0.88, shadow: 0.3, rain: 1, sun: 0 },
  snow: { ...base, top: '#6d7f96', horizon: '#c4ceda', ground: '#34445a', glow: '#516581', line: '#bccbdc', water: '#8cc6ea', park: '#48625f', cloud: '#dfe6ee', cover: 0.7, shadow: 0.18, snow: 1, sun: 0.15 },
  thunder: { ...base, top: '#1a1d33', horizon: '#4a4a68', ground: '#101627', glow: '#1f2a45', line: '#68789c', water: '#3c7fb5', park: '#19303a', cloud: '#565a7a', cover: 0.95, shadow: 0.35, rain: 1, sun: 0 },
};

export function palette(c: Conditions): Palette {
  const day = DAY[c.sky];
  if (!c.night) return day;
  const dim = (hex: string, k: number, toward = '#050a18') => mixHex(hex, toward, k);
  const open = 1 - day.cover;
  return {
    ...day,
    top: dim(day.top, 0.85, '#02040d'),
    horizon: dim(day.horizon, 0.72, '#101a3a'),
    ground: dim(day.ground, 0.55),
    glow: dim(day.glow, 0.5),
    line: dim(day.line, 0.3),
    water: dim(day.water, 0.25),
    park: dim(day.park, 0.4),
    cloud: dim(day.cloud, 0.65, '#1a2442'),
    shadow: day.shadow * 0.7,
    stars: open,
    sun: open,
    wind: '#b9d4ff',
  };
}

export function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

export const LEG_COLOR = { swim: '#3fe0ff', bike: '#ffb938', run: '#ff5c86', transition: '#ffffff' } as const;
export const legColor = (kind: string) => LEG_COLOR[kind as keyof typeof LEG_COLOR] ?? '#ffffff';

// ---- the route ----

// The swim is on the water: give it the lowest altitude of the land legs so it lies flat on the ground.
const alts = activity.points.map((p) => p.alt).filter((a): a is number => a !== null);
const lowest = Math.min(...alts);
const swimEnd = activity.legs.find((l) => l.kind === 'swim')?.lastPoint ?? 0;
const points = activity.points.map((p, i) => (i < swimEnd ? { ...p, alt: lowest } : p));

const flat = wireModel(points, fixture.map.xs as number[], fixture.map.ys as number[]);
const span = Math.max(flat.ground.x1 - flat.ground.x0, flat.ground.y1 - flat.ground.y0);
// wire.ts keeps relief very low on a 40 km race; this story is about the 3D shape, so stand it up more (still capped).
const relief = Math.max(...alts) - lowest;
const HEIGHT_UNITS = Math.min(span * 0.12, Math.max(flat.height, relief * 1.3));
const lift = flat.height > 0 ? HEIGHT_UNITS / flat.height : 0;
export const model = {
  ...flat,
  height: flat.height * lift,
  pts: flat.pts.map((p): Vec3 | null => (p ? [p[0], p[1], p[2] * lift + 3] : null)),
};

export type LegInfo = {
  kind: string;
  label: string;
  color: string;
  first: number;
  last: number;
  /** Point indices drawn, including the first point of the next leg so the line is unbroken. */
  draw: number[];
  distance: string;
  time: string;
  pace: string;
  /** Frames the leg draws over. */
  from: number;
  to: number;
};

const SCHEDULE: [number, number][] = [
  [24, 78],
  [78, 90],
  [90, 196],
  [196, 208],
  [208, 284],
];
export const OUTRO = 324;

export const legs: LegInfo[] = activity.legs.map((leg, i) => {
  const draw = model.kept.filter((k) => k >= leg.firstPoint && k < leg.lastPoint);
  if (draw[0] !== leg.firstPoint) draw.unshift(leg.firstPoint);
  if (leg.lastPoint < model.pts.length) draw.push(leg.lastPoint);
  const d = formatDistance(leg.distance);
  const pace = leg.kind === 'transition' ? null : formatPace(leg.kind, leg.distance / leg.moving);
  return {
    kind: leg.kind,
    label: leg.label,
    color: legColor(leg.kind),
    first: leg.firstPoint,
    last: leg.lastPoint,
    draw,
    distance: leg.kind === 'transition' ? '' : `${d.value} ${d.unit}`,
    time: formatClock(leg.moving),
    pace: pace ? `${pace.value} ${pace.unit === 'km/h' ? 'km/h' : pace.unit}` : '',
    from: SCHEDULE[i]?.[0] ?? 24,
    to: SCHEDULE[i]?.[1] ?? 284,
  };
});

// ---- the camera ----

const ROUTE_BOX = { x: 110, y: 610, w: 860, h: 800 };
const CARD_BOX = { x: 110, y: 488, w: 860, h: 540 };
const viewAt = wireView(model, ROUTE_BOX, model.height + 60);
const fit = wireCardFit(model, viewAt, CARD_BOX);

const YAW_FROM = wireYaw(0, 30);
const YAW_TO = wireYaw(endFrame(30), 30);

/** One turntable turn of about 50°, and at the end one move of the artwork to make room for the totals. */
export function viewFor(frame: number): View {
  const u = frame / (FRAMES - 1);
  const v = viewAt(lerp(YAW_FROM, YAW_TO, 0.7 * u + 0.3 * easeInOut(u)));
  const k = easeInOut(progress(frame, OUTRO, OUTRO + 40));
  if (k === 0) return v;
  const s = lerp(1, fit.scale, k);
  return { ...v, focal: v.focal * s, cx: lerp(v.cx, fit.x + fit.scale * v.cx, k), cy: lerp(v.cy, fit.y + fit.scale * v.cy, k) };
}

export const screen = (v: View, p: Vec3): [number, number] => project(v, p[0], p[1], p[2]);

// ---- tags and names ----

/**
 * Each leg's tag sits at a fixed spot on screen with a leader to its own stretch of the route, which moves with
 * the turntable. The short legs share one corner of a 40 km race, so tags placed on the route would cover them.
 */
const SLOTS: Record<string, { x: number; y: number; w: number; h: number }> = {
  SWIM: { x: 600, y: 1440, w: 340, h: 96 },
  T1: { x: 872, y: 1352, w: 160, h: 54 },
  BIKE: { x: 48, y: 524, w: 340, h: 96 },
  T2: { x: 862, y: 772, w: 166, h: 54 },
  RUN: { x: 690, y: 584, w: 340, h: 96 },
};

/** The route point each leader starts at: the one of the leg's points closest to its tag when the run ends. */
const anchors = activity.legs.map((leg) => {
  const v = viewFor(270);
  const slot = SLOTS[leg.label];
  const drawn = model.kept.filter((k) => k >= leg.firstPoint && k < leg.lastPoint);
  if (leg.kind === 'transition' || !drawn.length) return leg.firstPoint;
  const d = (k: number) => {
    const [x, y] = screen(v, model.pts[k]!);
    return Math.hypot(x - (slot.x + slot.w / 2), y - (slot.y + slot.h / 2));
  };
  // A little in from the ends, so the leader doesn't start where two legs meet.
  const inner = drawn.slice(Math.floor(drawn.length * 0.12), Math.ceil(drawn.length * 0.88));
  return inner.reduce((best, k) => (d(k) < d(best) ? k : best), inner[0]);
});
export const tags = activity.legs.map((leg, i) => ({ slot: SLOTS[leg.label] ?? SLOTS.SWIM, at: anchors[i] }));

const coverRect = wireCover(viewAt, { x: 0, y: 0, w: W, h: H });
export const ground = wireSketch(model, sketch, coverRect);

export const labels = wireLabels(
  model,
  sketch,
  areaName,
  viewFor(OUTRO - 1),
  { x: 60, y: 480, w: 960, h: 1100 },
  // Clear of the tags, and of the leader that drops to the swim.
  [...tags.map(({ slot: s }) => ({ x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h })), { x0: 830, y0: 1230, x1: 900, y1: 1440 }],
  { ...DEFAULT_MAP_NAMES, reach: 'wide', count: 6 },
);

export const totals = (() => {
  const d = formatDistance(activity.distance);
  return { time: formatClock(activity.moving, true), distance: `${d.value} ${d.unit}` };
})();

// ---- lightning ----

const STRIKES = [46, 168, 171, 262, 352];
/** Brightness of the lightning at a frame, 0..1, and which bolt shows. */
export function lightning(frame: number): { flash: number; bolt: number } {
  for (let i = 0; i < STRIKES.length; i++) {
    const age = frame - STRIKES[i];
    if (age >= 0 && age < 10) return { flash: [1, 0.35, 0.8, 0.55, 0.35, 0.22, 0.14, 0.08, 0.05, 0.02][age], bolt: age < 6 ? i % 3 : -1 };
  }
  return { flash: 0, bolt: -1 };
}
