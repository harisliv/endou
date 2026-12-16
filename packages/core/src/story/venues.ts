// Where the athlete is in each lap venue, from the metres covered: the 400 m track's lane 1, the classic pool's
// lane, and the cartoon pool's swimmer with its flip turns. Shared by both engines and the native app.
// Plain TypeScript: no DOM, no React.

// ---------- a standard 400 m athletics track, from the finish line, counter-clockwise ----------

export const TRACK_STRAIGHT = 84.39;
/** Inner kerb radius; lane 1 is measured 0.3 m outside it, which makes the 400 m. */
export const TRACK_KERB = 36.5;
export const TRACK_LANE = 1.22;
export const TRACK_LANES = 8;
export const TRACK_OUTER = TRACK_KERB + TRACK_LANES * TRACK_LANE;
const RUN_RADIUS = TRACK_KERB + 0.3;
const LAP = 400;

/** Point `a` metres along the oval of radius `r`, from the finish line, counter-clockwise. */
export function ovalPoint(a: number, r: number): [number, number] {
  const half = TRACK_STRAIGHT / 2;
  const bend = Math.PI * r;
  const perimeter = 2 * TRACK_STRAIGHT + 2 * bend;
  a = ((a % perimeter) + perimeter) % perimeter;
  if (a < bend) {
    const th = -Math.PI / 2 + a / r;
    return [half + r * Math.cos(th), r * Math.sin(th)];
  }
  a -= bend;
  if (a < TRACK_STRAIGHT) return [half - a, r];
  a -= TRACK_STRAIGHT;
  if (a < bend) {
    const th = Math.PI / 2 + a / r;
    return [-half + r * Math.cos(th), r * Math.sin(th)];
  }
  return [-half + (a - bend), -r];
}

/** The oval of radius `r` as `n` points. */
export function trackRing(r: number, n = 180): [number, number][] {
  const perimeter = 2 * TRACK_STRAIGHT + 2 * Math.PI * r;
  return Array.from({ length: n }, (_, i) => ovalPoint((i / n) * perimeter, r));
}

/** Where the runner is on the track after `dist` metres. */
export function trackRunnerPoint(dist: number): [number, number] {
  const perimeter = 2 * TRACK_STRAIGHT + 2 * Math.PI * RUN_RADIUS;
  return ovalPoint(((dist % LAP) / LAP) * perimeter, RUN_RADIUS);
}

// ---------- the classic pool ----------

/** Where along the pool the swimmer is after `dist` metres (0 in the middle), and which way they swim. */
export function poolSwimmerX(dist: number, length: number): { x: number; dir: 1 | -1 } {
  const along = ((dist % (2 * length)) + 2 * length) % (2 * length);
  return along <= length ? { x: -length / 2 + along, dir: 1 } : { x: length / 2 - (along - length), dir: -1 };
}

// ---------- the cartoon pool, from above ----------

/** The cartoon pool's water inside its coping, in the card's own pixels. */
export const CARTOON_POOL = { x0: 170, x1: 766, y0: 62, y1: 698 } as const;
/** Head-to-wall gap at a turn, in pixels. */
const WALL_GAP = 46;
/** Metres either side of the wall the flip turn takes. */
const TURN_M = 0.9;

const smooth = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

/** Where the cartoon swimmer is and which way they face after `dist` metres; 0° faces up the screen. */
export function cartoonSwimmer(dist: number, length: number) {
  const { y0: PY0, y1: PY1 } = CARTOON_POOL;
  const along = ((dist % (2 * length)) + 2 * length) % (2 * length);
  const run = PY1 - PY0 - WALL_GAP * 2;
  const y =
    along <= length ? PY1 - WALL_GAP - (along / length) * run : PY0 + WALL_GAP + ((along - length) / length) * run;
  // The turn starts a little before each wall and finishes a little after.
  const a = along < TURN_M ? along + 2 * length : along;
  let rot = 0;
  if (a >= length - TURN_M && a <= length + TURN_M) rot = 180 * smooth((a - (length - TURN_M)) / (2 * TURN_M));
  else if (a > length + TURN_M && a < 2 * length - TURN_M) rot = 180;
  else if (a >= 2 * length - TURN_M) rot = 180 + 180 * smooth((a - (2 * length - TURN_M)) / (2 * TURN_M));
  // 0 swimming straight, 1 mid-tumble.
  const turning = Math.sin(((rot % 180) * Math.PI) / 180);
  return { y, rot, turning };
}

/** Small seeded random, so scene textures are the same on every frame and every export. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
