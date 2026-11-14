// A pinhole camera looking down at a flat venue (track, pool). Geometry is
// projected to plain SVG paths, which the web renderer exports reliably,
// unlike CSS 3D transforms.

/** World metres: x right, y away from the camera, z up. */
export type View = {
  yaw: number;
  /** Camera elevation above the ground plane, radians. */
  pitch: number;
  /** Camera distance from the venue centre, metres. */
  dist: number;
  focal: number;
  cx: number;
  cy: number;
};

export function project(v: View, x: number, y: number, z = 0): [number, number] {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const rx = x * c - y * s;
  const ry = x * s + y * c;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  const dy = ry + v.dist * cp;
  const dz = z - v.dist * sp;
  const up = dy * sp + dz * cp;
  const depth = dy * cp - dz * sp;
  return [v.cx + (v.focal * rx) / depth, v.cy - (v.focal * up) / depth];
}

/** How far in front of the camera a point is: what `project` divides by, so bigger is farther. */
export function depth(v: View, x: number, y: number, z = 0): number {
  const ry = x * Math.sin(v.yaw) + y * Math.cos(v.yaw);
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  return (ry + v.dist * cp) * cp - (z - v.dist * sp) * sp;
}

/** The ground point (z = 0) a screen point shows, or null when it is at or above the horizon. */
export function unproject(v: View, sx: number, sy: number): [number, number] | null {
  const u = (sx - v.cx) / v.focal;
  const w = (v.cy - sy) / v.focal;
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  const below = sp - w * cp;
  if (below <= 1e-6) return null;
  const dy = (v.dist * sp * (cp + w * sp)) / below;
  const depth = dy * cp + v.dist * sp * sp;
  if (depth <= 1e-6) return null;
  const rx = u * depth;
  const ry = dy - v.dist * cp;
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  return [rx * c + ry * s, -rx * s + ry * c];
}

/** Focal length and centre that keep `outline` inside `box` at every yaw in `yaws`. */
export function fitView(
  outline: [number, number][],
  box: { x: number; y: number; w: number; h: number },
  camera: { pitch: number; dist: number },
  yaws: number[],
): (yaw: number) => View {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const yaw of yaws) {
    const unit: View = { ...camera, yaw, focal: 1, cx: 0, cy: 0 };
    for (const [x, y] of outline) {
      const [px, py] = project(unit, x, y);
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
  }
  const focal = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
  const cx = box.x + box.w / 2 - ((x0 + x1) / 2) * focal;
  const cy = box.y + box.h / 2 - ((y0 + y1) / 2) * focal;
  return (yaw) => ({ ...camera, yaw, focal, cx, cy });
}

export function pathOf(v: View, pts: [number, number][], close = false): string {
  let d = '';
  pts.forEach(([x, y], i) => {
    const [px, py] = project(v, x, y);
    d += `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
  });
  return close ? `${d}Z` : d;
}

/** Axis-aligned world rectangle as a closed path. */
export function rectPath(v: View, x0: number, y0: number, x1: number, y1: number): string {
  return pathOf(
    v,
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    true,
  );
}
