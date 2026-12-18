// The contract between a design direction and the stills harness (apps/directions), and the shape of the
// demo run every direction draws. Plain types and two pure helpers; no data and no runtime dependencies.
// The harness builds the data (apps/directions/src/data.ts) from the demo activities in @endou/story, which
// the engine only has as a dev dependency, so the engine itself never imports demo data.
//
// A direction is one file in this folder, <slug>.ts, exporting:
//
//   export const meta = { slug: 'tempo-poster', name: 'Tempo poster', concept: 'One sentence on the idea.' };
//   export const MID_FRAME = 450;                       // the frame that best shows the story under way
//   export const FACES = ['anton-400', 'space-grotesk-500'];   // bundled face ids the scene draws with
//   export function scene(data: RunData): Scene { … }   // 1080×1920, 30 fps, 900 frames, faces: FACES
//
// Files whose names start with "_" are never loaded as directions.

import type { Activity } from '@endou/core/model';
import type { Scene } from '../../drawlist';

export type DirectionMeta = {
  /** The file name without .ts; also the label the stills are saved under. */
  slug: string;
  name: string;
  /** One or two sentences: what the story is, what it feels like. */
  concept: string;
};

export type DirectionModule = {
  meta: DirectionMeta;
  /** The frame rendered beside the closing card (899): the story clearly under way. */
  MID_FRAME: number;
  /** Bundled face ids (see fonts/README.md). Their metrics are loaded before `scene` is called; no others are. */
  FACES: readonly string[];
  scene: (data: RunData) => Scene;
};

/** Every direction's frame: an Instagram story. */
export const STORY = { width: 1080, height: 1920, fps: 30, frames: 900 } as const;

/** One recorded sample of the run, placed in the route's unit box. */
export type RoutePoint = {
  /**
   * Position in the route's unit box: x grows east, y grows south (north is up), equirectangular around
   * the route's middle, aspect ratio kept. The route spans 0…route.width across and 0…route.height down;
   * the longer of the two is 1.
   */
  x: number;
  y: number;
  /** Seconds since the start, pauses included (the time axis). */
  t: number;
  /** The moving-time clock at this point: what a clock counting up should show. */
  moving: number;
  /** Metres since the start. */
  dist: number;
  /** Metres above sea level as recorded, or null. */
  alt: number | null;
  /** m/s, the watch's rolling average. */
  speed: number;
  /** Seconds per km from `speed`, or null when standing (under 0.5 m/s). */
  pace: number | null;
  hr: number | null;
};

export type Split = {
  /** 1, 2, 3… */
  index: number;
  /** "KM 1"; the last split, when it is short, "KM 8.4". */
  label: string;
  /** Metres covered (1000 except a short last split). */
  distance: number;
  /** Seconds the split took. */
  time: number;
  /** Seconds per km. */
  pace: number;
  /** "5:08/km". */
  paceText: string;
  avgHr: number | null;
  /** Metres: climbed, descended, and the net change from its start to its end. */
  gain: number | null;
  loss: number | null;
  elevationChange: number | null;
  /** Index range into `route.points` (end exclusive). */
  firstPoint: number;
  lastPoint: number;
  /** Seconds since the start where the split begins and ends. */
  start: number;
  end: number;
};

export type RunData = {
  /** The full activity model, for anything not summarised below. */
  activity: Activity;
  /** The activity's name as on Strava: "Morning Run". */
  title: string;
  /** The sport label the app prints: "RUN". */
  sport: string;
  /** Start of the run. Dates are in UTC, so every machine renders the same text. */
  date: { iso: string; day: number; month: string; year: number; weekday: string; label: string; time: string };
  /** "Garmin Forerunner 965", printed under the title on every frame, never animated. Null when not a Garmin. */
  deviceCredit: string | null;
  /** "Made with endou · Powered by Strava": static, on the closing card. */
  closingCredit: string;
  totals: {
    /** Metres. */
    distance: number;
    /** Seconds in motion, and seconds from start to finish. */
    moving: number;
    elapsed: number;
    /** Seconds per km over the moving time. */
    pace: number;
    avgHr: number | null;
    maxHr: number | null;
    /** Metres climbed and descended (smoothed altitude, 2 m threshold), or null without altitude. */
    gain: number | null;
    loss: number | null;
  };
  /** The same totals as the app prints them. */
  text: {
    distance: { value: string; unit: string };
    moving: string;
    pace: { value: string; unit: string };
    avgHr: string | null;
    maxHr: string | null;
    gain: string | null;
  };
  splits: Split[];
  route: {
    points: RoutePoint[];
    /** The route's extent in the unit box; the longer is 1. */
    width: number;
    height: number;
    /** width / height. */
    aspect: number;
    /** Ground metres per unit of the box. */
    metersPerUnit: number;
  };
  /** Smoothed altitude against distance, one entry per route point. */
  elevation: { dist: number; alt: number }[] | null;
  elevationRange: { min: number; max: number } | null;
  /**
   * Made-up weather for the demo, as the app prints it ("21°C", "WIND 10 KM/H N"), with the sky's icon as
   * one filled path on a 256 grid (already in the draw list's M/L/C/Q/Z subset). A real story with real
   * weather also puts "Weather by Open-Meteo" on its closing card; the demo's weather has no credit.
   */
  weather: { temp: string; wind: string; sky: string; icon: string } | null;
};

/** A box in frame pixels. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * The route's points in frame pixels, as large as fits in `box` and centred in it (aspect kept, north up).
 * `inset` keeps that many px free on every side, for a thick stroke.
 */
export function fitRoute(route: RunData['route'], box: Box, inset = 0): [x: number, y: number][] {
  const w = box.w - 2 * inset;
  const h = box.h - 2 * inset;
  const s = Math.min(w / route.width, h / route.height);
  const ox = box.x + inset + (w - route.width * s) / 2;
  const oy = box.y + inset + (h - route.height * s) / 2;
  return route.points.map((p) => [ox + p.x * s, oy + p.y * s]);
}

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

/**
 * Path data for a polyline through `pts[from]` … `pts[to - 1]`, optionally ending part-way to the next point
 * (`tail` 0…1), for a line that draws itself smoothly as the story plays.
 */
export function polylinePath(pts: [number, number][], from = 0, to = pts.length, tail = 0): string {
  let d = '';
  for (let i = Math.max(0, from); i < Math.min(pts.length, to); i++)
    d += `${d ? 'L' : 'M'}${n2(pts[i][0])} ${n2(pts[i][1])}`;
  if (tail > 0 && to > 0 && to < pts.length) {
    const [ax, ay] = pts[to - 1];
    const [bx, by] = pts[to];
    d += `L${n2(ax + (bx - ax) * tail)} ${n2(ay + (by - ay) * tail)}`;
  }
  return d;
}
