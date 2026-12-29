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

/** Half a straight of a 400 m track, and the middle of its lanes' distance from the line between its two bends. */
const HALF_STRAIGHT = 42;
const LANES_AT = 40;
/** GPS puts a runner this far off those lanes and still on the track. */
const LANES_SLACK = 16;
const TRACK_SECTORS = 16;
/** The route is walked in steps this long, so a lap is about 40 of them: fewer with corners cut, more with noise. */
const STEP_M = 10;
const LAP_STEPS = [36, 52];
const STRAIGHT_STEPS = 5;
/** A lap reaches about 79 m either way along its straights, less when a simplified route cuts the bends. */
const LAP_REACH_M = 67;
/** How close to its start a lap has to end. */
const LAP_CLOSES_M = 25;

/** Points every `step` along a line. */
function paced(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
    const d = Math.hypot(x1 - x0, y1 - y0);
    for (; left <= d; left += step) out.push([x0 + ((x1 - x0) * left) / d, y0 + ((y1 - y0) * left) / d]);
    left -= d;
  }
  return out;
}

/**
 * A track session: laps of a 400 m track make up at least half of the distance. Any stretch of about 400 m that ends
 * where it began may be a lap, and its middle and direction place the track, so jogging there and back, crossing the
 * infield and stray GPS don't hide it. Strava's simplified route may leave laps out, so what isn't on the track is
 * measured instead.
 */
export function isTrack(route: Pt[], distance: number): boolean {
  const pts = paced(route, STEP_M);
  const some = pts.filter((_, i) => i % Math.ceil(pts.length / 200) === 0);
  let best = { on: 0, cx: 0, cy: 0, cos: 1, sin: 0 };
  /** Whether a point is on the lanes of a track centred on (cx, cy) with its straights along (cos, sin). */
  const onLanes = ([x, y]: Pt, { cx, cy, cos, sin }: typeof best) => {
    const along = Math.abs((x - cx) * cos + (y - cy) * sin);
    const across = (y - cy) * cos - (x - cx) * sin;
    return Math.abs(Math.hypot(Math.max(0, along - HALF_STRAIGHT), across) - LANES_AT) <= LANES_SLACK;
  };
  for (let i = 0; i + LAP_STEPS[0] < pts.length; i++) {
    let [steps, gap] = [0, LAP_CLOSES_M];
    for (let n = LAP_STEPS[0]; n <= LAP_STEPS[1] && i + n < pts.length; n++) {
      const d = Math.hypot(pts[i + n][0] - pts[i][0], pts[i + n][1] - pts[i][1]);
      if (d < gap) [steps, gap] = [n, d];
    }
    if (!steps) continue;
    const lap = pts.slice(i, i + steps);
    const cx = lap.reduce((a, p) => a + p[0], 0) / steps;
    const cy = lap.reduce((a, p) => a + p[1], 0) / steps;
    let [xx, yy, xy] = [0, 0, 0];
    for (const [x, y] of lap) {
      xx += (x - cx) ** 2;
      yy += (y - cy) ** 2;
      xy += (x - cx) * (y - cy);
    }
    const turn = Math.atan2(2 * xy, xx - yy) / 2;
    const track = { on: 0, cx, cy, cos: Math.cos(turn), sin: Math.sin(turn) };
    // A street block can be as long round as a track, but it is shorter.
    const along = lap.map(([x, y]) => (x - cx) * track.cos + (y - cy) * track.sin);
    if (Math.max(...along) - Math.min(...along) < 2 * LAP_REACH_M) continue;
    for (const p of some) if (onLanes(p, track)) track.on++;
    if (track.on > best.on) best = track;
  }

  const sectors = new Set<number>();
  let elsewhere = 0;
  pts.forEach((p, i) => {
    if (onLanes(p, best)) {
      const around = Math.atan2(p[1] - best.cy, p[0] - best.cx) / (2 * Math.PI) + 0.5;
      sectors.add(Math.floor(around * TRACK_SECTORS) % TRACK_SECTORS);
      return;
    }
    // Each step counts as its share of the straight line over the next few: GPS noise would make the way there longer.
    const ahead = pts[i + STRAIGHT_STEPS];
    if (ahead) elsewhere += Math.hypot(ahead[0] - p[0], ahead[1] - p[1]) / STRAIGHT_STEPS;
  });
  return best.on > 0 && sectors.size >= TRACK_SECTORS - 1 && elsewhere <= distance / 2;
}

/** Indoors, GPS drifts around the building, and its wandering can add up to kilometres. */
const DRIFT_M = 100;

/**
 * Whether a run marked as indoor went somewhere all the same: nobody moves that far on a treadmill. A simplified
 * route may show the laps of a track once.
 */
export function wentSomewhere(route: Pt[], distance: number): boolean {
  const b = boxOf(route);
  if (Math.max(b.x1 - b.x0, b.y1 - b.y0) < DRIFT_M) return false;
  return lengthOf(route) >= distance / 2 || isTrack(route, distance);
}
