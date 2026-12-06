// The story's input and everything worked out once from it: legs, weather (with the ?sky/?night
// overrides), the wireframe geometry, the camera and the timeline. No DOM, no three.js.

import raw from '../../fixture/race.json';
import { DEFAULT_MAP_NAMES } from '../../../../packages/core/src/story/mapNames';
import { formatClock, formatDistance, formatPace } from '../../../../packages/core/src/story/format';
import { wireCardFit, wireModel, wireView, type Box, type WireModel } from '../../../../packages/core/src/story/wire';
import { project, type View } from '../../../../packages/core/src/story/scenes/perspective';
import type { Activity, Leg } from '../../../../packages/core/src/model';
import type { Sketch } from '../../../../packages/core/src/map/types';
import type { Sky, Weather } from '../../../../packages/core/src/weather';

export const FPS = 30;
export const W = 1080;
export const H = 1920;
export const FRAMES = 15 * FPS;

export const activity = raw.activity as unknown as Activity;
export const sketch = raw.map.sketch as unknown as Sketch;
export const areaName = raw.map.areaName as string;

export type Condition = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunder';
export const CONDITIONS: Condition[] = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'thunder'];

const fromSky: Record<Sky, Condition> = {
  clear: 'clear',
  partly: 'cloudy',
  cloudy: 'cloudy',
  fog: 'fog',
  drizzle: 'rain',
  rain: 'rain',
  snow: 'snow',
  thunder: 'thunder',
};

export type Options = { condition: Condition; night: boolean; weather: Weather };

export function readOptions(search: string): Options {
  const q = new URLSearchParams(search);
  const weather = raw.weather as Weather;
  const asked = q.get('sky') as Condition | null;
  const condition = asked && CONDITIONS.includes(asked) ? asked : fromSky[weather.sky];
  const night = q.has('night') ? q.get('night') === '1' : weather.night;
  return { condition, night, weather: { ...weather, sky: condition, night } };
}

// ---- geometry ----

const swim = activity.legs.find((l) => l.kind === 'swim');
const isSwim = (i: number) => !!swim && i >= swim.firstPoint && i < swim.lastPoint;
const landAlts = activity.points.filter((p, i) => !isSwim(i) && p.alt !== null).map((p) => p.alt!);
const lowest = Math.min(...landAlts);
// The swim is flat on the water: the ground. Everything else keeps its recorded altitude.
const points = activity.points.map((p, i) => (isSwim(i) ? { ...p, alt: lowest } : p));

export const model: WireModel = wireModel(points, raw.map.xs, raw.map.ys);
// Smoothing can lift the swim's last samples toward T1, so pin the swim to the ground.
model.pts.forEach((p, i) => {
  if (p && isSwim(i)) p[2] = 0;
});

/** Where the route plays (screen pixels), and where it goes on the closing card. */
const PLAY_BOX: Box = { x: 110, y: 600, w: 860, h: 720 };
const CARD_BOX: Box = { x: 150, y: 455, w: 780, h: 560 };

const viewAt = wireView(model, PLAY_BOX);
const cardFit = wireCardFit(model, viewAt, CARD_BOX);
const YAW_END = -0.32;
const YAW_SWEEP = 0.873; // 50°

export const CARD_FROM = 330;
const CARD_TO = 374;

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const ease = (v: number) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
export const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

export const cardProgress = (frame: number) => ease((frame - CARD_FROM) / (CARD_TO - CARD_FROM));

/** The camera at a frame: a 50° turntable, and one projection move to make room for the totals. */
export function storyView(frame: number): View {
  const yaw = YAW_END - (1 - clamp01(frame / (FRAMES - 1))) * YAW_SWEEP;
  const v = viewAt(yaw);
  const u = cardProgress(frame);
  if (u === 0) return v;
  const s = lerp(1, cardFit.scale, u);
  return { ...v, focal: v.focal * s, cx: lerp(v.cx, cardFit.x + v.cx * cardFit.scale, u), cy: lerp(v.cy, cardFit.y + v.cy * cardFit.scale, u) };
}

/** A world point (x east, y north, z up) on screen. */
export const toScreen = (v: View, p: readonly number[]) => project(v, p[0], p[1], p[2]);

// ---- timeline ----

/** Frames each leg takes to draw. Not in proportion to time: the swim needs to be seen. */
const DRAW: Record<string, [number, number]> = {
  SWIM: [36, 96],
  T1: [96, 108],
  BIKE: [108, 224],
  T2: [224, 236],
  RUN: [236, 312],
};

export const COLORS: Record<string, string> = { swim: '#2fe3ff', bike: '#ffa21f', run: '#ff3d78', transition: '#ffffff' };

export type StoryLeg = {
  leg: Leg;
  index: number;
  color: string;
  from: number;
  to: number;
  /** World positions of its drawn points, with the index of each in the activity. */
  path: { p: [number, number, number]; i: number }[];
};

export const legs: StoryLeg[] = activity.legs.map((leg, index) => {
  const [from, to] = DRAW[leg.label] ?? [0, FRAMES];
  const path: StoryLeg['path'] = [];
  // Run on to the next leg's first point, so the race reads as one line.
  const end = Math.min(leg.lastPoint, activity.points.length - 1);
  for (let i = leg.firstPoint; i <= end; i++) {
    const p = model.pts[i];
    if (p) path.push({ p: [p[0], p[1], p[2]], i });
  }
  return { leg, index, color: COLORS[leg.kind] ?? '#ffffff', from, to, path };
});

/** How far through its line a leg is at a frame, 0..1. */
export const legHead = (l: StoryLeg, frame: number) => {
  const u = clamp01((frame - l.from) / (l.to - l.from));
  // Ease the ends a little, keep the middle steady.
  return lerp(u, ease(u), 0.45);
};

export function legStats(leg: Leg) {
  const time = formatClock(leg.moving);
  if (leg.kind === 'transition') return { distance: '', time, pace: '' };
  const d = formatDistance(leg.distance);
  const pace = formatPace(leg.kind, leg.distance / Math.max(1, leg.moving));
  return { distance: `${d.value} ${d.unit}`, time, pace: `${pace.value} ${pace.unit === 'km/h' ? 'km/h' : pace.unit}` };
}

// ---- wind ----

/** The direction the wind blows toward, as a unit vector on the map (x east, y north). */
export function windToward(w: Weather): [number, number] {
  const to = (((w.windFrom ?? 0) + 180) * Math.PI) / 180;
  return [Math.sin(to), Math.cos(to)];
}

export const NAMES = { ...DEFAULT_MAP_NAMES, reach: 'wide' as const, count: 6 as const, hills: true, localScript: true };
