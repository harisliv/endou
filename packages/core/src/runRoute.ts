// What a run's GPS route says about where it happened: laps of a track, or a treadmill, where GPS only drifts.

export type Pt = [number, number];

export const boxOf = (pts: Pt[]) => {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, x1, y0, y1 };
};

/** Extra points so that none are further apart than `step`, for checking what a line passes over. */
export function dense(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let j = 1; j <= n; j++) out.push([x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n]);
  }
  return out;
}

/** Shorter than this across, a GPS trace is a recording that never went anywhere. */
const MIN_ROUTE_M = 30;
/** A route of [lat, lng] pairs, north up in metres, or null when there is none to speak of. */
export function flatRoute(pts: Pt[]): Pt[] | null {
  if (pts.length < 2) return null;
  const k = Math.cos((pts[0][0] * Math.PI) / 180);
  // Measured from the start, the short way round, so a route over the date line stays whole.
  const east = (lng: number) => ((((lng - pts[0][1] + 180) % 360) + 360) % 360) - 180;
  const flat = pts.map(([lat, lng]): Pt => [east(lng) * k * 111_320, -lat * 111_320]);
  const b = boxOf(flat);
  return Math.max(b.x1 - b.x0, b.y1 - b.y0) < MIN_ROUTE_M ? null : flat;
}

const lengthOf = (line: Pt[]) =>
  line.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - line[i - 1][0], y - line[i - 1][1]) : 0), 0);

/** Whether a run marked as indoor went somewhere all the same: nobody moves that far on a treadmill. */
export const coversDistance = (route: Pt[], distance: number) => lengthOf(route) >= distance / 2;

/** Half a straight of a 400 m track, and the middle of its lanes' distance from the line between its two bends. */
const HALF_STRAIGHT = 42;
const LANES_AT = 40;
/** GPS puts a runner this far off those lanes and still on the track. */
const LANES_SLACK = 16;
const TRACK_SECTORS = 16;

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

/**
 * A track session: at least three laps of a 400 m track, making up at least half of the distance. The track is
 * looked for wherever most of the run is, at any angle, so jogging there and back, crossing the infield and stray
 * GPS don't hide it. Strava's simplified route may leave laps out, so what isn't on the track is measured instead.
 */
export function isTrack(route: Pt[], distance: number): boolean {
  if (distance < 1200) return false;
  const pts = dense(route, 10);
  const mid = [median(pts.map((p) => p[0])), median(pts.map((p) => p[1]))];
  const close = pts.filter(([x, y]) => Math.hypot(x - mid[0], y - mid[1]) < 230);
  const box = boxOf(close);
  // Too small for a track, or too narrow (hill repeats, a road there and back).
  if (close.length < 30 || Math.hypot(box.x1 - box.x0, box.y1 - box.y0) < 140) return false;

  /** How far a point is from the middle of the lanes, for a track centred on (cx, cy) and turned by `turn`. */
  const offLanes = ([x, y]: Pt, cx: number, cy: number, cos: number, sin: number) => {
    const along = Math.abs((x - cx) * cos + (y - cy) * sin);
    const across = (y - cy) * cos - (x - cx) * sin;
    return Math.abs(Math.hypot(Math.max(0, along - HALF_STRAIGHT), across) - LANES_AT);
  };
  let best = { score: 0, cx: mid[0], cy: mid[1], turn: 0 };
  const search = (sample: Pt[], reach: number, step: number, turns: number, turnStep: number) => {
    const from = best;
    best = { ...best, score: 0 };
    for (let k = -turns; k <= turns; k++) {
      const turn = from.turn + k * turnStep;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      for (let cx = from.cx - reach; cx <= from.cx + reach; cx += step)
        for (let cy = from.cy - reach; cy <= from.cy + reach; cy += step) {
          let score = 0;
          for (const p of sample) score += Math.max(0, 1 - offLanes(p, cx, cy, cos, sin) / LANES_SLACK);
          if (score > best.score) best = { score, cx, cy, turn };
        }
    }
  };
  const some = (n: number) => {
    const every = Math.ceil(close.length / n);
    return close.filter((_, i) => i % every === 0);
  };
  // Half a turn covers every angle. Roughly first, on few points: a phone does this for every run in the picture.
  search(some(60), 120, 15, 6, Math.PI / 12);
  search(some(200), 10, 5, 3, Math.PI / 48);

  const { cx, cy, turn } = best;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const sectors = new Set<number>();
  let elsewhere = 0;
  pts.forEach((p, i) => {
    if (offLanes(p, cx, cy, cos, sin) <= LANES_SLACK)
      sectors.add(Math.floor((Math.atan2(p[1] - cy, p[0] - cx) / (2 * Math.PI) + 0.5) * TRACK_SECTORS) % TRACK_SECTORS);
    else if (i) elsewhere += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
  });
  const laps = distance - elsewhere;
  return sectors.size >= TRACK_SECTORS - 1 && laps >= 1200 && laps >= distance / 2;
}
