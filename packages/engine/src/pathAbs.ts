// Turns any SVG path data into the draw list's subset: absolute M, L, C, Q and Z.
// Icons and traced figures come with relative commands, H/V, smooth curves and arcs; the backends
// only ever see the subset. Run this once when a scene is built, not per frame.

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

function tokenize(d: string): { cmd: string; args: number[] }[] {
  const out: { cmd: string; args: number[] }[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let cur: { cmd: string; args: number[] } | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    if (m[1]) {
      cur = { cmd: m[1], args: [] };
      out.push(cur);
    } else if (cur) {
      const need = ARGS[cur.cmd.toLowerCase()];
      // More numbers than the command takes repeat it (a moveto repeats as a lineto).
      if (need > 0 && cur.args.length === need) {
        const cmd: string = cur.cmd === 'M' ? 'L' : cur.cmd === 'm' ? 'l' : cur.cmd;
        cur = { cmd, args: [] };
        out.push(cur);
      }
      // Arc flags can be written without separators ("a1 1 0 011 2"): split them off.
      if (cur.cmd.toLowerCase() === 'a' && (cur.args.length === 3 || cur.args.length === 4) && /^[01]\d/.test(m[2])) {
        cur.args.push(+m[2][0]);
        re.lastIndex = m.index + 1;
      } else cur.args.push(+m[2]);
    }
  }
  return out;
}

/** An elliptical arc as cubic curves (the SVG implementation notes' conversion). */
function arc(
  x0: number,
  y0: number,
  rx: number,
  ry: number,
  rot: number,
  large: number,
  sweep: number,
  x: number,
  y: number,
): string {
  if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) return `L${n(x)} ${n(y)}`;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (rot * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x0 - x) / 2;
  const dy = (y0 - y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * y1) / ry;
  const cyp = (-k * ry * x1) / rx;
  const cx = cos * cxp - sin * cyp + (x0 + x) / 2;
  const cy = sin * cxp + cos * cyp + (y0 + y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
  let dt = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / segs;
  const t = (4 / 3) * Math.tan(step / 4);
  let out = '';
  for (let i = 0; i < segs; i++) {
    const a = t1 + i * step;
    const b = a + step;
    const pt = (th: number) => [
      cx + rx * Math.cos(th) * cos - ry * Math.sin(th) * sin,
      cy + rx * Math.cos(th) * sin + ry * Math.sin(th) * cos,
    ];
    const dv = (th: number) => [
      -rx * Math.sin(th) * cos - ry * Math.cos(th) * sin,
      -rx * Math.sin(th) * sin + ry * Math.cos(th) * cos,
    ];
    const [ax, ay] = pt(a);
    const [bx, by] = pt(b);
    const [adx, ady] = dv(a);
    const [bdx, bdy] = dv(b);
    out += `C${n(ax + t * adx)} ${n(ay + t * ady)} ${n(bx - t * bdx)} ${n(by - t * bdy)} ${n(bx)} ${n(by)}`;
  }
  return out;
}

export function pathAbs(d: string): string {
  let out = '';
  let x = 0,
    y = 0; // current point
  let sx = 0,
    sy = 0; // subpath start
  let px = 0,
    py = 0; // last control point, for S and T
  let prev = '';
  for (const { cmd, args: a } of tokenize(d)) {
    const rel = cmd !== cmd.toUpperCase();
    const c = cmd.toUpperCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (c) {
      case 'M':
        x = a[0] + ox;
        y = a[1] + oy;
        sx = x;
        sy = y;
        out += `M${n(x)} ${n(y)}`;
        break;
      case 'L':
        x = a[0] + ox;
        y = a[1] + oy;
        out += `L${n(x)} ${n(y)}`;
        break;
      case 'H':
        x = a[0] + ox;
        out += `L${n(x)} ${n(y)}`;
        break;
      case 'V':
        y = a[0] + oy;
        out += `L${n(x)} ${n(y)}`;
        break;
      case 'C':
        out += `C${n(a[0] + ox)} ${n(a[1] + oy)} ${n(a[2] + ox)} ${n(a[3] + oy)} ${n(a[4] + ox)} ${n(a[5] + oy)}`;
        px = a[2] + ox;
        py = a[3] + oy;
        x = a[4] + ox;
        y = a[5] + oy;
        break;
      case 'S': {
        const c1x = prev === 'C' || prev === 'S' ? 2 * x - px : x;
        const c1y = prev === 'C' || prev === 'S' ? 2 * y - py : y;
        out += `C${n(c1x)} ${n(c1y)} ${n(a[0] + ox)} ${n(a[1] + oy)} ${n(a[2] + ox)} ${n(a[3] + oy)}`;
        px = a[0] + ox;
        py = a[1] + oy;
        x = a[2] + ox;
        y = a[3] + oy;
        break;
      }
      case 'Q':
        out += `Q${n(a[0] + ox)} ${n(a[1] + oy)} ${n(a[2] + ox)} ${n(a[3] + oy)}`;
        px = a[0] + ox;
        py = a[1] + oy;
        x = a[2] + ox;
        y = a[3] + oy;
        break;
      case 'T': {
        const cx = prev === 'Q' || prev === 'T' ? 2 * x - px : x;
        const cy = prev === 'Q' || prev === 'T' ? 2 * y - py : y;
        out += `Q${n(cx)} ${n(cy)} ${n(a[0] + ox)} ${n(a[1] + oy)}`;
        px = cx;
        py = cy;
        x = a[0] + ox;
        y = a[1] + oy;
        break;
      }
      case 'A':
        out += arc(x, y, a[0], a[1], a[2], a[3], a[4], a[5] + ox, a[6] + oy);
        x = a[5] + ox;
        y = a[6] + oy;
        break;
      case 'Z':
        out += 'Z';
        x = sx;
        y = sy;
        break;
    }
    prev = c;
  }
  return out;
}
