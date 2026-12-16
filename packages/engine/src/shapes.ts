// Shapes a ported SVG scene needs that the draw list spells out by hand: ellipses, arcs, and dashed strokes.
//
// The draw list has no dashes (plan §0: one code path, and canvas setLineDash is one more thing to prove), so a
// dashed stroke becomes its dashes as separate subpaths, cut where Chrome's SVG renderer (Skia) cuts them:
//   - the pattern starts `offset` into itself at the start of each subpath (SVG stroke-dashoffset);
//   - on a closed subpath the first dash is moved to the end and joined to the last one when that is on, so a
//     dash that crosses the start point is one dash;
//   - circles and ellipses start at their rightmost point and run clockwise on screen, rects at the top left
//     (the SVG 2 path equivalents).
// Curves are cut into short straight pieces before measuring, fine enough that a dash lands within a tenth of a
// pixel of where Skia puts it. Everything here is pure and runs once per scene or per frame, in plain TypeScript.

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

/** An ellipse as four cubic arcs, from its rightmost point, clockwise on screen. */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const kx = 0.5522847498 * rx;
  const ky = 0.5522847498 * ry;
  return (
    `M${n2(cx + rx)} ${n2(cy)}` +
    `C${n2(cx + rx)} ${n2(cy + ky)} ${n2(cx + kx)} ${n2(cy + ry)} ${n2(cx)} ${n2(cy + ry)}` +
    `C${n2(cx - kx)} ${n2(cy + ry)} ${n2(cx - rx)} ${n2(cy + ky)} ${n2(cx - rx)} ${n2(cy)}` +
    `C${n2(cx - rx)} ${n2(cy - ky)} ${n2(cx - kx)} ${n2(cy - ry)} ${n2(cx)} ${n2(cy - ry)}` +
    `C${n2(cx + kx)} ${n2(cy - ry)} ${n2(cx + rx)} ${n2(cy - ky)} ${n2(cx + rx)} ${n2(cy)}Z`
  );
}

/**
 * The arc of the circle around (cx, cy) from angle `a0` to `a1` (radians, clockwise on screen when a1 > a0), as
 * cubic pieces of at most a quarter turn. `move` starts it with M; otherwise it continues the current subpath.
 */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number, move = true): string {
  const steps = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9));
  const da = (a1 - a0) / steps;
  const k = (4 / 3) * Math.tan(da / 4) * r;
  let d = move ? `M${n2(cx + r * Math.cos(a0))} ${n2(cy + r * Math.sin(a0))}` : '';
  for (let i = 0; i < steps; i++) {
    const p = a0 + i * da;
    const q = p + da;
    const [c0, s0, c1, s1] = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q)];
    d +=
      `C${n2(cx + r * c0 - k * s0)} ${n2(cy + r * s0 + k * c0)} ` +
      `${n2(cx + r * c1 + k * s1)} ${n2(cy + r * s1 - k * c1)} ${n2(cx + r * c1)} ${n2(cy + r * s1)}`;
  }
  return d;
}

/** An axis-aligned rect as a path, from the top left, clockwise (SVG rect's path). */
export const rectPathD = (x: number, y: number, w: number, h: number) =>
  `M${n2(x)} ${n2(y)}L${n2(x + w)} ${n2(y)}L${n2(x + w)} ${n2(y + h)}L${n2(x)} ${n2(y + h)}Z`;

/** Points as an open polyline (M, then L). */
export const polylinePath = (pts: readonly (readonly [number, number])[]) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n2(x)} ${n2(y)}`).join('');

// ---------- flattening and dashing ----------

type Contour = { pts: number[]; closed: boolean };

/** Absolute M/L/C/Q/Z path data (pathAbs's subset) as contours of points, curves cut into short pieces. */
export function flatten(d: string, tolerance = 0.05): Contour[] {
  const out: Contour[] = [];
  const re = /([MLCQZ])([^MLCQZ]*)/g;
  let cur: Contour | null = null;
  let x = 0,
    y = 0,
    sx = 0,
    sy = 0;
  const pieces = (len: number) => Math.max(2, Math.min(256, Math.ceil(Math.sqrt(len / tolerance))));
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const nums = (m[2].match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    switch (m[1]) {
      case 'M':
        for (let i = 0; i + 1 < nums.length; i += 2) {
          if (i === 0) {
            cur = { pts: [nums[0], nums[1]], closed: false };
            out.push(cur);
            sx = x = nums[0];
            sy = y = nums[1];
          } else {
            x = nums[i];
            y = nums[i + 1];
            cur!.pts.push(x, y);
          }
        }
        break;
      case 'L':
        for (let i = 0; i + 1 < nums.length; i += 2) {
          x = nums[i];
          y = nums[i + 1];
          cur!.pts.push(x, y);
        }
        break;
      case 'C':
        for (let i = 0; i + 5 < nums.length; i += 6) {
          const [x1, y1, x2, y2, x3, y3] = nums.slice(i, i + 6);
          const n = pieces(Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2));
          for (let k = 1; k <= n; k++) {
            const t = k / n;
            const u = 1 - t;
            cur!.pts.push(
              u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
              u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
            );
          }
          x = x3;
          y = y3;
        }
        break;
      case 'Q':
        for (let i = 0; i + 3 < nums.length; i += 4) {
          const [x1, y1, x2, y2] = nums.slice(i, i + 4);
          const n = pieces(Math.hypot(x1 - x, y1 - y) + Math.hypot(x2 - x1, y2 - y1));
          for (let k = 1; k <= n; k++) {
            const t = k / n;
            const u = 1 - t;
            cur!.pts.push(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
          }
          x = x2;
          y = y2;
        }
        break;
      case 'Z':
        if (cur) {
          cur.closed = true;
          if (cur.pts[cur.pts.length - 2] !== sx || cur.pts[cur.pts.length - 1] !== sy) cur.pts.push(sx, sy);
        }
        x = sx;
        y = sy;
        cur = null;
        break;
    }
  }
  return out;
}

/** The piece of a contour from length `a` to `b` along it, as M/L data (or L only, continuing). */
function segment(pts: number[], cum: number[], a: number, b: number, move: boolean): string {
  const at = (s: number): [number, number, number] => {
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < s) i++;
    const len = cum[i + 1] - cum[i];
    const u = len > 0 ? (s - cum[i]) / len : 0;
    return [pts[2 * i] + (pts[2 * i + 2] - pts[2 * i]) * u, pts[2 * i + 1] + (pts[2 * i + 3] - pts[2 * i + 1]) * u, i];
  };
  const [x0, y0, i0] = at(a);
  const [x1, y1, i1] = at(b);
  let d = `${move ? 'M' : 'L'}${n2(x0)} ${n2(y0)}`;
  for (let i = i0 + 1; i <= i1; i++) d += `L${n2(pts[2 * i])} ${n2(pts[2 * i + 1])}`;
  return `${d}L${n2(x1)} ${n2(y1)}`;
}

/**
 * A dashed stroke as separate subpaths: `d` (absolute M/L/C/Q/Z) cut by `pattern` (SVG stroke-dasharray, on
 * and off lengths) starting `offset` in (stroke-dashoffset), the way Skia cuts it. Stroke the result with the
 * same width and caps the dashed stroke had.
 */
export function dashPath(d: string, pattern: readonly number[], offset = 0): string {
  const iv = pattern.length % 2 ? [...pattern, ...pattern] : [...pattern];
  const period = iv.reduce((a, b) => a + b, 0);
  if (!(period > 0)) return d;
  // Skia's phase: negative offsets flip, large ones wrap.
  let phase = offset;
  if (phase < 0) {
    phase = -phase;
    if (phase > period) phase %= period;
    phase = period - phase;
    if (phase === period) phase = 0;
  } else if (phase >= period) phase %= period;
  let index = 0;
  let first = iv[0];
  for (let i = 0; i < iv.length; i++) {
    if (phase > iv[i] || (phase === iv[i] && iv[i])) phase -= iv[i];
    else {
      index = i;
      first = iv[i] - phase;
      break;
    }
  }
  let out = '';
  for (const c of flatten(d)) {
    const cum = [0];
    for (let i = 2; i < c.pts.length; i += 2)
      cum.push(cum[cum.length - 1] + Math.hypot(c.pts[i] - c.pts[i - 2], c.pts[i + 1] - c.pts[i - 1]));
    const length = cum[cum.length - 1];
    if (!(length > 0)) continue;
    let skipFirst = c.closed;
    let added = false;
    let k = index;
    let dist = 0;
    let len = first;
    while (dist < length) {
      added = false;
      if (k % 2 === 0 && !skipFirst) {
        added = true;
        out += segment(c.pts, cum, dist, Math.min(length, dist + len), true);
      }
      dist += len;
      skipFirst = false;
      k = (k + 1) % iv.length;
      len = iv[k];
    }
    // The skipped first dash, joined to the last one when that one was on.
    if (c.closed && index % 2 === 0) out += segment(c.pts, cum, 0, Math.min(length, first), !added);
  }
  return out;
}
