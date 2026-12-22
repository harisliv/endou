import type { StoryMap } from '../map/types';
import { isTriathlon, type Activity, type Leg } from '../model';
import { computeSplits, relativeSpeeds, type SplitBy } from '../splits';
import { depth, project, type View } from './scenes/perspective';
import { endFrame, MAX_FRAMES, pacing, stepProgress, type StoryLength } from './timeline';
import { wireModel, type Vec3 } from './wire';

export const clamp = (x: number) => Math.min(1, Math.max(0, x));

// A shared transform keeps the map and its route registered, even on a tiny swim beside a long ride.
export function prismFootprint(xs: StoryMap['xs'], ys: StoryMap['ys']) {
  // Normalise before decimation, particularly for a short swim on the combined projection.
  let lo = Infinity,
    hi = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i],
      y = ys[i];
    if (x == null || y == null) continue;
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const span = Math.max(hi - lo, bottom - top);
  if (!(span > 0) || !Number.isFinite(span)) return null;
  const scale = 900 / span;
  const cx = (lo + hi) / 2;
  const cy = (top + bottom) / 2;
  let radius = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i],
      y = ys[i];
    if (x !== null && y !== null) radius = Math.max(radius, Math.hypot(x - cx, y - cy));
  }
  return { lo, top, cx, cy, scale, radius: radius * scale * 1.22 };
}

/** Keep each discipline at its own scale, so the swim reads even beside a 180 km ride.
 * Only map coordinates can supply positions. A hidden point always breaks the ribbon. */
function ribbon(activity: Activity, map: StoryMap, leg: Leg, race: boolean) {
  const { firstPoint: a, lastPoint: b } = leg;
  const points = activity.points.slice(a, b);
  const xs = map.xs.slice(a, b);
  const ys = map.ys.slice(a, b);
  const footprint = prismFootprint(xs, ys);
  if (!footprint) return { vertices: [], radius: 0 };
  const { lo, top, scale, radius } = footprint;
  const model = wireModel(
    points,
    xs.map((x) => (x === null ? null : (x - lo) * scale)),
    ys.map((y) => (y === null ? null : (y - top) * scale)),
  );
  const vertices = model.kept.map((index, k) => {
    const [x, y, z] = model.pts[index]!;
    return {
      point: [x, y, z + (race ? 75 : 115)] as Vec3,
      start: k === 0 || model.pts[index - 1] === null,
      progress: clamp((points[index].t - leg.start) / Math.max(1, leg.end - leg.start)),
    };
  });
  return { vertices, radius };
}

type Ribbon = ReturnType<typeof ribbon>['vertices'];
const angles = (i: number) => -1.32 + i * 1.65;

/** Fixed lens and framing across the entire turn, including the base of the sculpture. */
function lens(vertices: Ribbon, race: boolean, row: number) {
  const camera = { pitch: race ? 0.39 : 0.62, dist: 2450 };
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (let i = 0; i <= 24; i++) {
    const v: View = { ...camera, cx: 0, cy: 0, focal: 1, yaw: angles(i / 24) };
    for (const {
      point: [x, y, z],
    } of vertices) {
      const [px, py] = project(v, x, y, z);
      const [gx, gy] = project(v, x, y);
      l = Math.min(l, px, gx);
      r = Math.max(r, px, gx);
      t = Math.min(t, py);
      b = Math.max(b, gy);
    }
  }
  const focal = vertices.length ? Math.min((race ? 595 : 915) / (r - l), (race ? 225 : 675) / (b - t)) : 1;
  return {
    ...camera,
    focal,
    cx: (race ? 690 : 540) - (vertices.length ? (focal * (l + r)) / 2 : 0),
    cy: (race ? 705 + row * 256 : 935) - (vertices.length ? (focal * (t + b)) / 2 : 0),
  };
}

// Orthographic projection lets a dense street network be painted once and turned as a single plane.
function atlasLens(radius: number, race: boolean, row: number) {
  return {
    cx: race ? 694 : 540,
    cy: race ? 729 + row * 256 : 963,
    pitch: race ? 0.33 : 0.64,
    focal: (race ? 310 : 478) / radius,
    dist: 0,
  };
}

export function prismModel(activity: Activity, map: StoryMap, by: SplitBy) {
  const sports = activity.legs.filter((l) => l.kind !== 'transition');
  const race = sports.length > 1;
  const triathlon = isTriathlon(activity) || activity.hints.triathlonBike;
  const splits = race ? [] : computeSplits(activity, by);
  const tracks = sports.map((leg, i) => {
    const { vertices, radius } = ribbon(activity, map, leg, race);
    const atlas = radius ? (map.atlas?.[i] ?? null) : null;
    const before = activity.legs.slice(0, activity.legs.indexOf(leg)).reduce((seconds, l) => seconds + l.moving, 0);
    const camera = atlas ? atlasLens(radius, race, i) : lens(vertices, race, i);
    let heightScale = 1;
    if (atlas) {
      // At any yaw a vertex can be at most its radial distance behind the centre.
      const ceiling = race ? 121 : 365;
      for (const {
        point: [x, y, z],
      } of vertices) {
        const back = Math.hypot(x, y) * camera.focal * Math.sin(camera.pitch);
        heightScale = Math.min(heightScale, (ceiling - back) / (z * camera.focal * Math.cos(camera.pitch)));
      }
    }
    const athlete = leg.kind === 'bike' && triathlon ? ('tt' as const) : leg.kind;
    return { leg, athlete, before, vertices, atlas, radius, lens: camera, heightScale };
  });
  return { race, tracks, splits, speeds: relativeSpeeds(splits) };
}

export type PrismModel = ReturnType<typeof prismModel>;

/** Each race chapter gets equal screen time. The 20 s cut advances one split at a time. */
export function prismBeat(model: PrismModel, frame: number, length: StoryLength) {
  const p = pacing(length);
  const journey = p.beat === 'full' || p.beat === 'steps';
  const u = journey ? clamp((frame - p.introEnd) / (p.drawEnd - p.introEnd)) : 1;
  const count = model.race ? model.tracks.length : model.splits.length;
  const index = Math.min(count - 1, Math.floor(u * count));
  const span = (p.drawEnd - p.introEnd) / count;
  const part = u * count - index;
  const advance = p.beat === 'steps' && !model.race ? stepProgress(part * span, span) : part;
  const split = model.splits[index];
  const leg = model.tracks[0].leg;
  const progress =
    model.race || u === 1 ? u : clamp((split.start + (split.end - split.start) * advance) / Math.max(1, leg.end));
  const left = (endFrame(length) - frame) / MAX_FRAMES;
  const yaw = angles(0.82 - 0.6 * left - 0.21 * (1 - clamp(frame / 45)) ** 3);
  return { progress, index, yaw, journey, ending: frame >= p.outroEnd, part: advance };
}

export function projectRibbon(track: PrismModel['tracks'][number], yaw: number) {
  const v = { ...track.lens, yaw };
  if (track.atlas) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    // Leave the back rim clear of the row above, including near-vertical climbs.
    const lift = v.focal * Math.cos(v.pitch) * track.heightScale;
    return track.vertices.map(({ point: [x, y, z], start, progress }) => {
      const rx = x * c - y * s,
        ry = x * s + y * c;
      const base: [number, number] = [v.cx + rx * v.focal, v.cy - ry * v.focal * Math.sin(v.pitch)];
      return { base, top: [base[0], base[1] - z * lift] as [number, number], depth: ry, start, progress };
    });
  }
  return track.vertices.map(({ point: [x, y, z], start, progress }) => ({
    top: project(v, x, y, z),
    base: project(v, x, y),
    depth: depth(v, x, y, z),
    start,
    progress,
  }));
}
