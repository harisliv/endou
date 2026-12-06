// Everything derived from the fixture, once: the race in world units, the camera fit and the timeline.
// Plain TypeScript; the camera maths is packages/core's pinhole projection, mirrored onto a three.js camera.
import { formatClock, formatDistance, formatPace } from '../../../../packages/core/src/story/format';
import { depth, project, unproject, type View } from '../../../../packages/core/src/story/scenes/perspective';
import { wireLabels, wireModel, type Vec3, type WireLabel } from '../../../../packages/core/src/story/wire';
import type { Activity, LegKind } from '../../../../packages/core/src/model';
import type { Sketch } from '../../../../packages/core/src/map/types';
import { SKY_LABEL, weatherText, type Sky, type Weather } from '../../../../packages/core/src/weather';
import raceUrl from '../../fixture/race.json?url';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const DURATION = 15 * FPS;

export type Race = {
  activity: Activity;
  weather: Weather;
  map: { xs: (number | null)[]; ys: (number | null)[]; areaName: string | null; sketch: Sketch };
};

export const loadRace = async (): Promise<Race> => (await fetch(raceUrl)).json();

export const SKY_CHOICES = ['clear', 'cloudy', 'fog', 'rain', 'snow', 'thunder'] as const;

export const LEG_COLORS: Record<LegKind, string> = {
  swim: '#29d3ff',
  bike: '#ffab2e',
  run: '#ff4f7b',
  other: '#cfd8e3', transition: '#ffffff',
};

/** Frames over which each of the five legs draws: swim, T1, bike, T2, run. */
export const LEG_FRAMES: [number, number][] = [
  [27, 78],
  [78, 92],
  [92, 222],
  [222, 236],
  [236, 308],
];
export const CARD_FROM = 326;
export const CARD_TO = 366;

export const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
export const smooth = (u: number) => {
  const c = clamp01(u);
  return c * c * (3 - 2 * c);
};
export const ramp = (frame: number, from: number, to: number) => smooth((frame - from) / (to - from));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;

/** How far the race has drawn, 0..5: whole part is the leg, fraction is the share of its length. */
export function drawHead(frame: number): number {
  let head = 0;
  LEG_FRAMES.forEach(([a, b], i) => {
    if (frame <= a) return;
    const u = clamp01((frame - a) / (b - a));
    head = i + u * 0.75 + smooth(u) * 0.25;
  });
  return head;
}

/** The turntable: about 50° over the video, easing to rest. */
const END_YAW = -0.3;
const SWEEP = (50 * Math.PI) / 180;
export const yawAt = (frame: number) => {
  const u = clamp01(frame / (DURATION - 1));
  return END_YAW - SWEEP * (1 - (u * 0.7 + Math.sin((u * Math.PI) / 2) * 0.3));
};

const PITCH = 0.66;
const HORIZON_Y = 500;
const ROUTE_BOX = { x: 90, y: 660, w: 900, h: 800 };
const CARD_BOX = { x: 190, y: 520, w: 700, h: 600 };

export type Leg = {
  kind: LegKind;
  label: string;
  color: string;
  /** World points with their draw position (`s`, as `drawHead`). */
  path: { p: Vec3; s: number }[];
  mid: Vec3;
  distance: string;
  time: string;
  pace: string;
};

export type Model = ReturnType<typeof buildModel>;

export function buildModel(race: Race) {
  const { activity, map } = race;
  // Height comes only from the altitude stream. The swim has none, so it lies at the lowest altitude
  // (on the ground), and T1 climbs from there to where the bike starts.
  const alts = activity.points.map((p) => p.alt).filter((a): a is number => a !== null);
  const floor = Math.min(...alts);
  const swim = activity.legs[0];
  const points = activity.points.map((p, k) => (k < swim.lastPoint ? { ...p, alt: floor } : p));
  const wire = wireModel(points, map.xs, map.ys);
  const span = Math.max(wire.ground.x1 - wire.ground.x0, wire.ground.y1 - wire.ground.y0);

  const legs: Leg[] = activity.legs.map((leg, i) => {
    let idx: number[] = [];
    for (let k = leg.firstPoint; k < leg.lastPoint; k++) idx.push(k);
    // Join each leg to the next one's start, so the race reads as one line.
    if (leg.lastPoint < points.length) idx.push(leg.lastPoint);
    idx = idx.filter((k) => wire.pts[k]);
    const cum = [0];
    for (let n = 1; n < idx.length; n++) {
      const a = wire.pts[idx[n - 1]]!;
      const b = wire.pts[idx[n]]!;
      cum.push(cum[n - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[cum.length - 1] || 1;
    const path = idx.map((k, n) => ({ p: wire.pts[k]!, s: i + cum[n] / total }));
    const speed = leg.moving > 0 ? leg.distance / leg.moving : 0;
    const d = formatDistance(leg.distance);
    const pace = formatPace(leg.kind, speed);
    return {
      kind: leg.kind,
      label: leg.label,
      color: LEG_COLORS[leg.kind],
      path,
      mid: path[Math.floor(path.length / 2)].p,
      distance: leg.kind === 'transition' ? '' : `${d.value} ${d.unit}`,
      time: formatClock(leg.moving),
      pace: leg.kind === 'transition' ? '' : `${pace.value} ${pace.unit}`,
    };
  });

  // The camera: fixed pitch, one distance and focal length that keep the race in its box at every
  // turntable angle, with the horizon at HORIZON_Y so the sky is part of the scene.
  const outline = wire.kept.flatMap((i) => {
    const p = wire.pts[i]!;
    return [p, [p[0], p[1], 0] as Vec3];
  });
  const yaws = Array.from({ length: 13 }, (_, i) => yawAt(((DURATION - 1) * i) / 12));
  const fit = (dist: number, box: typeof ROUTE_BOX): Omit<View, 'yaw'> => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const yaw of yaws) {
      const unit: View = { pitch: PITCH, dist, yaw, focal: 1, cx: 0, cy: 0 };
      for (const [x, y, z] of outline) {
        const [sx, sy] = project(unit, x, y, z);
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
    }
    const focal = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
    return {
      pitch: PITCH,
      dist,
      focal,
      cx: box.x + box.w / 2 - ((x0 + x1) / 2) * focal,
      cy: box.y + box.h / 2 - ((y0 + y1) / 2) * focal,
    };
  };
  // Nearer cameras need a shorter lens, which lifts the horizon less: bisect for the horizon.
  let lo = span * 0.8;
  let hi = span * 5;
  for (let k = 0; k < 30; k++) {
    const d = (lo + hi) / 2;
    const v = fit(d, ROUTE_BOX);
    if (v.cy - v.focal * Math.tan(PITCH) > HORIZON_Y) lo = d;
    else hi = d;
  }
  const base = fit((lo + hi) / 2, ROUTE_BOX);

  // The closing card: the same picture, moved up and made smaller once to leave room for the totals.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, z] of outline) {
    const [sx, sy] = project({ ...base, yaw: END_YAW }, x, y, z);
    x0 = Math.min(x0, sx);
    x1 = Math.max(x1, sx);
    y0 = Math.min(y0, sy);
    y1 = Math.max(y1, sy);
  }
  const k = Math.min(1, CARD_BOX.w / (x1 - x0), CARD_BOX.h / (y1 - y0));
  const card = {
    ...base,
    focal: base.focal * k,
    cx: CARD_BOX.x + CARD_BOX.w / 2 - ((x0 + x1) / 2 - base.cx) * k,
    cy: CARD_BOX.y + CARD_BOX.h / 2 - ((y0 + y1) / 2 - base.cy) * k,
  };
  const viewAt = (frame: number): View => {
    const u = ramp(frame, CARD_FROM, CARD_TO);
    return {
      pitch: PITCH,
      dist: base.dist,
      yaw: yawAt(frame),
      focal: mix(base.focal, card.focal, u),
      cx: mix(base.cx, card.cx, u),
      cy: mix(base.cy, card.cy, u),
    };
  };

  const end = viewAt(DURATION - 1);
  const names: WireLabel[] = wireLabels(
    wire,
    map.sketch,
    map.areaName,
    viewAt(150),
    { x: 90, y: 640, w: 900, h: 900 },
    [],
    { reach: 'wide', count: 6, hills: false, localScript: false, overRoute: false },
  );

  // Where the ground map must reach: what the screen shows below the horizon, capped near the horizon.
  const cover = span * 3.2;

  return { race, wire, span, legs, viewAt, end, names, cover, floor };
}

export type Conditions = {
  sky: Sky;
  night: boolean;
  temp: string;
  wind: string;
  windKmh: number;
  /** Unit vector the wind blows toward, in world x east, y north. */
  windTo: [number, number] | null;
  windFrom: number | null;
  label: string;
};

export function conditions(weather: Weather, sky?: Sky | null, night?: boolean | null): Conditions {
  const w: Weather = { ...weather, sky: sky ?? weather.sky, night: night ?? weather.night };
  const from = w.windFrom === null ? null : (w.windFrom * Math.PI) / 180;
  return {
    sky: w.sky,
    night: w.night,
    ...weatherText(w),
    windKmh: w.wind,
    windTo: from === null ? null : [-Math.sin(from), -Math.cos(from)],
    windFrom: w.windFrom,
    label: SKY_LABEL[w.sky],
  };
}

export { depth, project, unproject };
export type { Vec3, View };
