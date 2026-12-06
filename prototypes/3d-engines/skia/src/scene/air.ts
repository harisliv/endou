// Weather that lives in the scene's 3D space: wind ribbons, rain, snow and lightning. Every particle is
// a function of its index and the frame, so the preview and the export are the same picture.
import type { WireModel } from '../../../../../packages/core/src/story/wire';
import { depth, project, type View } from '../../../../../packages/core/src/story/scenes/perspective';
import { FPS, H, W, col, hash, type Kit } from './kit';
import type { Palette } from './palette';
import { BlendMode, PointMode, TileMode, VertexMode, type SkCanvas } from './sk';

/** The air moves in a square this wide around the route, wrapping along the wind. */
const SPAN = 1900;

export type Wind = { x: number; y: number; speed: number };

/** World direction the air moves towards (x east, y north), and its speed on the sketch's scale. */
export function windOf(windFrom: number | null, kmh: number): Wind {
  const a = ((windFrom ?? 0) * Math.PI) / 180;
  return { x: -Math.sin(a), y: -Math.cos(a), speed: windFrom === null ? 12 : 70 + Math.min(60, kmh) * 9 };
}

const wrap = (v: number, n: number) => ((v % n) + n) % n;

export function createAir(kit: Kit, wind: Wind, pal: Palette, model: WireModel) {
  const { Skia } = kit;
  const side = { x: -wind.y, y: wind.x };
  const ceiling = Math.max(150, model.height * 1.5);
  const world = (along: number, across: number) => [wind.x * along + side.x * across, wind.y * along + side.y * across] as const;

  // ---- wind ribbons ----
  // A breeze draws fewer, fainter ribbons than a gale.
  const force = Math.min(1, 0.55 + (wind.speed - 70) / 500);
  const STREAKS = Math.round((pal.rain > 0 || pal.flakes > 0 ? 150 : 260) * force);
  const SEGMENTS = 9;
  const ribbon = Skia.Paint();
  ribbon.setAntiAlias(true);
  const tint = pal.night ? '#9ec4ff' : '#eaf9ff';
  ribbon.setShader(
    Skia.Shader.MakeLinearGradient(
      { x: 0, y: 0 }, { x: 100, y: 0 },
      [col(tint, 0), col(tint, 0.22), col(tint, 0.85)], [0, 0.45, 1], TileMode.Clamp,
    ),
  );
  if (pal.night) ribbon.setBlendMode(BlendMode.Plus);
  const tipPaint = kit.stroke('#ffffff', 4.5, 0.75);
  tipPaint.setMaskFilter(kit.blur(1.2));

  function windRibbons(canvas: SkCanvas, v: View, f: number, layer: 'low' | 'high', alpha: number) {
    const t = f / FPS;
    const pos: { x: number; y: number }[] = [];
    const tex: { x: number; y: number }[] = [];
    const idx: number[] = [];
    const tips: { x: number; y: number }[] = [];
    // A gust front: every so often the whole field quickens, a little.
    const clock = t + 0.18 * Math.sin(t * 1.7);
    for (let i = 0; i < STREAKS; i++) {
      const z0 = 6 + hash(i, 3) ** 1.7 * ceiling * 2.1;
      if ((z0 < ceiling * 0.55) !== (layer === 'low')) continue;
      const speed = wind.speed * (0.75 + 0.6 * hash(i, 2));
      const along = wrap(hash(i, 0) * SPAN + speed * clock, SPAN) - SPAN / 2;
      const across = (hash(i, 1) - 0.5) * SPAN;
      const edge = Math.min(1, (SPAN / 2 - Math.abs(along)) / 260);
      const tail = speed * (0.42 + 0.35 * hash(i, 4));
      const width = (1.6 + 2.6 * hash(i, 5)) * (wind.speed > 260 ? 1.3 : 1);
      const ph = hash(i, 6) * 6.283;
      const swirl = hash(i, 7) > 0.9;
      const spine: [number, number, number][] = [];
      for (let s = 0; s < SEGMENTS; s++) {
        const a = along - (tail * s) / (SEGMENTS - 1);
        // Turbulence is fixed in the air the streak crosses, so its tail follows its head's path.
        let x = a;
        let y = across + 22 * Math.sin(a * 0.0095 + ph) + 8 * Math.sin(a * 0.027 + ph * 2);
        let z = z0 + 9 * Math.sin(a * 0.012 + ph * 3);
        if (swirl) {
          // One in ten curls once on its way: a little eddy.
          const u = (a - hash(i, 8) * SPAN * 0.6 + SPAN * 0.3) / 85;
          const k = Math.exp(-u * u);
          const turn = Math.PI * 2 * (0.5 + 0.5 * Math.tanh(u * 1.6));
          x += Math.sin(turn) * 52 * k;
          y += (1 - Math.cos(turn)) * 30 * k;
          z += (1 - Math.cos(turn)) * 9 * k;
        }
        const [wx, wy] = world(x, y);
        if (depth(v, wx, wy, z) < v.dist * 0.25) break;
        const [sx, sy] = project(v, wx, wy, z);
        spine.push([sx, sy, Math.min(1.8, v.dist / depth(v, wx, wy, z))]);
      }
      if (spine.length < 3) continue;
      const n = pos.length;
      for (let s = 0; s < spine.length; s++) {
        const [x, y, k] = spine[s];
        const [px, py] = spine[Math.max(0, s - 1)];
        const [qx, qy] = spine[Math.min(spine.length - 1, s + 1)];
        const len = Math.hypot(qx - px, qy - py) || 1;
        const u = 1 - s / (spine.length - 1);
        const half = (width * k * (0.15 + 0.85 * u)) / 2;
        const nx = (-(qy - py) / len) * half;
        const ny = ((qx - px) / len) * half;
        pos.push({ x: x + nx, y: y + ny }, { x: x - nx, y: y - ny });
        const strength = u * edge * alpha * (0.4 + 0.6 * force) * 100;
        tex.push({ x: strength, y: 0 }, { x: strength, y: 0 });
        if (s) {
          const m = n + s * 2;
          idx.push(m - 2, m - 1, m, m - 1, m + 1, m);
        }
      }
      if (hash(i, 9) > 0.72 && edge > 0.8) tips.push({ x: spine[0][0], y: spine[0][1] });
    }
    if (!pos.length) return;
    const verts = Skia.MakeVertices(VertexMode.Triangles, pos, tex, undefined, idx);
    canvas.drawVertices(verts, BlendMode.SrcOver, ribbon);
    verts.dispose?.();
    tipPaint.setColor(col('#ffffff', 0.7 * alpha));
    canvas.drawPoints(PointMode.Points, tips, tipPaint);
  }

  // ---- rain ----
  const DROPS = Math.round(1900 * pal.rain);
  const rainPaints = [0.22, 0.4, 0.62].map((a, i) => kit.stroke('#cfe8ff', 1.2 + i * 0.8, a));

  function rain(canvas: SkCanvas, v: View, f: number, alpha: number) {
    if (!DROPS) return;
    const t = f / FPS;
    const fall = 900;
    const top = 760;
    const push = wind.speed * 0.9;
    const buckets: { x: number; y: number }[][] = [[], [], []];
    for (let i = 0; i < DROPS; i++) {
      const speed = fall * (0.85 + 0.3 * hash(i, 1));
      const z = top - wrap(hash(i, 2) * top + speed * t, top);
      const life = (top - z) / speed;
      const x = wrap(hash(i, 3) * SPAN + wind.x * push * life, SPAN) - SPAN / 2;
      const y = wrap(hash(i, 4) * SPAN + wind.y * push * life, SPAN) - SPAN / 2;
      const d = depth(v, x, y, z);
      if (d < v.dist * 0.3) continue;
      const a = project(v, x, y, z);
      if (a[0] < -40 || a[0] > W + 40 || a[1] < -60 || a[1] > H + 60) continue;
      const len = 0.055;
      const b = project(v, x - wind.x * push * len, y - wind.y * push * len, z + speed * len);
      const k = d < v.dist * 0.75 ? 2 : d < v.dist * 1.05 ? 1 : 0;
      buckets[k].push({ x: a[0], y: a[1] }, { x: b[0], y: b[1] });
    }
    buckets.forEach((pts, k) => {
      rainPaints[k].setAlphaf([0.22, 0.38, 0.6][k] * alpha);
      if (pts.length) canvas.drawPoints(PointMode.Lines, pts, rainPaints[k]);
    });
  }

  // ---- snow ----
  const FLAKES = Math.round(1700 * pal.flakes);
  const SIZES = [3.2, 5, 7.5, 11, 18];
  const flakePaints = SIZES.map((s, i) => {
    const p = kit.stroke(pal.night ? '#cfdcff' : '#ffffff', s, 0.9);
    if (i >= 3) p.setMaskFilter(kit.blur(i === 4 ? 4.5 : 1.5));
    return p;
  });

  function snow(canvas: SkCanvas, v: View, f: number, alpha: number) {
    if (!FLAKES) return;
    const t = f / FPS;
    const top = 760;
    const push = wind.speed * 0.42;
    const buckets: { x: number; y: number }[][] = SIZES.map(() => []);
    for (let i = 0; i < FLAKES; i++) {
      const speed = 55 + 60 * hash(i, 1);
      const z = top - wrap(hash(i, 2) * top + speed * t, top);
      const ph = hash(i, 5) * 6.283;
      const x = wrap(hash(i, 3) * SPAN + wind.x * push * t + 18 * Math.sin(t * 1.3 + ph), SPAN) - SPAN / 2;
      const y = wrap(hash(i, 4) * SPAN + wind.y * push * t + 18 * Math.cos(t * 1.1 + ph), SPAN) - SPAN / 2;
      const d = depth(v, x, y, z);
      if (d < v.dist * 0.3) continue;
      const [sx, sy] = project(v, x, y, z);
      if (sx < -20 || sx > W + 20 || sy < -20 || sy > H + 20) continue;
      const near = (v.dist / d) * (0.55 + 0.75 * hash(i, 6));
      const k = near < 0.7 ? 0 : near < 0.95 ? 1 : near < 1.25 ? 2 : near < 1.75 ? 3 : 4;
      buckets[k].push({ x: sx, y: sy });
    }
    buckets.forEach((pts, k) => {
      flakePaints[k].setAlphaf([0.6, 0.75, 0.85, 0.65, 0.38][k] * alpha);
      if (pts.length) canvas.drawPoints(PointMode.Points, pts, flakePaints[k]);
    });
  }

  // ---- lightning ----
  /** Frames a bolt strikes. */
  const STRIKES = [38, 128, 246, 318, 404];
  const flash = (f: number) => {
    if (!pal.thunder) return 0;
    let a = 0;
    for (const s of STRIKES) {
      const d = f - s;
      if (d >= 0 && d < 14) a = Math.max(a, [1, 0.35, 0.1, 0.75, 0.55, 0.4, 0.3, 0.22, 0.16, 0.12, 0.08, 0.05, 0.03, 0.01][d]);
    }
    return a;
  };
  const boltGlow = kit.stroke('#9d9bff', 18, 0.8);
  boltGlow.setMaskFilter(kit.blur(14));
  const boltCore = kit.stroke('#ffffff', 4, 1);

  function bolts(canvas: SkCanvas, f: number) {
    if (!pal.thunder) return;
    STRIKES.forEach((s, n) => {
      const d = f - s;
      if (d < 0 || d > 7 || d === 2) return;
      // Midpoint displacement from the top of the frame down past the header, with one fork.
      const walk = (x0: number, y0: number, x1: number, y1: number, seed: number) => {
        let pts: [number, number][] = [[x0, y0], [x1, y1]];
        for (let pass = 0, j = 95; pass < 6; pass++, j *= 0.55) {
          const next: [number, number][] = [pts[0]];
          for (let k = 1; k < pts.length; k++) {
            const [ax, ay] = pts[k - 1];
            const [bx, by] = pts[k];
            next.push([(ax + bx) / 2 + (hash(seed + k, pass) - 0.5) * j * 2, (ay + by) / 2], pts[k]);
          }
          pts = next;
        }
        const b = Skia.PathBuilder.Make();
        pts.forEach(([x, y], k) => (k ? b.lineTo(x, y) : b.moveTo(x, y)));
        return { path: b.detach(), pts };
      };
      const x = [880, 200, 760, 420, 940][n];
      const main = walk(x, -20, x + (hash(n, 1) - 0.5) * 320, 620 + hash(n, 2) * 160, n * 997);
      const from = main.pts[Math.floor(main.pts.length * 0.4)];
      const fork = walk(from[0], from[1], from[0] + (hash(n, 3) - 0.5) * 500, from[1] + 260, n * 571);
      const a = d < 2 ? 1 : 1 - d / 8;
      for (const { path } of [main, fork]) {
        boltGlow.setAlphaf(0.8 * a);
        canvas.drawPath(path, boltGlow);
        boltCore.setAlphaf(a);
        canvas.drawPath(path, boltCore);
        path.dispose?.();
      }
    });
  }

  return { windRibbons, rain, snow, bolts, flash };
}
