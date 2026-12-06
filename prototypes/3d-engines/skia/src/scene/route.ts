// The race in the air: shadow on the ground, a curtain down to it, a glowing line per sport,
// transition markers, the drawing head and, when the ground is wet, its reflection.
import { wirePointAt, type WireModel } from '../../../../../packages/core/src/story/wire';
import { depth, project, type View } from '../../../../../packages/core/src/story/scenes/perspective';
import { clamp, col, easeOut, ramp, type Kit } from './kit';
import type { Palette } from './palette';
import { BlendMode, TileMode, VertexMode, type SkCanvas, type SkPath } from './sk';
import type { World } from './world';

export function createRoute(kit: Kit, world: World, pal: Palette) {
  const { Skia } = kit;
  const { legs, model } = world;
  const glow = kit.stroke('#ffffff', 22);
  glow.setMaskFilter(kit.blur(13));
  glow.setBlendMode(BlendMode.Screen);
  const casing = kit.stroke('#000000', 13);
  const line = kit.stroke('#ffffff', 7.5);
  const shine = kit.stroke('#ffffff', 2);
  const shadow = kit.stroke('#000000', 12);
  shadow.setMaskFilter(kit.blur(7));
  const mirror = kit.stroke('#ffffff', 9);
  mirror.setMaskFilter(kit.blur(5));
  const dot = kit.paint('#ffffff');
  const halo = kit.paint('#ffffff');
  halo.setMaskFilter(kit.blur(16));
  const curtainPaints = new Map(
    legs.map((l) => {
      const p = Skia.Paint();
      p.setAntiAlias(true);
      // The vertices' texture x carries their strength: 0 at the ground, 100 at the route.
      p.setShader(
        Skia.Shader.MakeLinearGradient(
          { x: 0, y: 0 }, { x: 100, y: 0 },
          [col(l.color, 0.02), col(l.color, 0.2), col(l.color, 0.66)], [0, 0.4, 1], TileMode.Clamp,
        ),
      );
      return [l.index, p];
    }),
  );

  /** The drawn points of a leg up to `to`, with the fractional head. */
  const legPoints = (m: WireModel, from: number, to: number) => {
    const out: [number, number, number][] = [];
    for (const i of m.kept) if (i >= from && i <= to && m.pts[i]) out.push(m.pts[i]!);
    for (const i of [from, Math.floor(to)]) {
      const p = m.pts[i];
      if (p && (i === from ? out[0] !== p : out[out.length - 1] !== p)) i === from ? out.unshift(p) : out.push(p);
    }
    if (to % 1) {
      const p = wirePointAt(m, to);
      if (p) out.push(p);
    }
    return out;
  };
  const path = (v: View, pts: [number, number, number][], z: number): SkPath => {
    const b = Skia.PathBuilder.Make();
    pts.forEach((p, k) => {
      const [x, y] = project(v, p[0], p[1], p[2] * z);
      k ? b.lineTo(x, y) : b.moveTo(x, y);
    });
    return b.detach();
  };

  function draw(canvas: SkCanvas, v: View, f: number) {
    const m = world.lifted(f);
    const head = world.head(f);
    const drawn = legs
      .filter((l) => f > l.from)
      .map((l) => ({ l, pts: legPoints(m, l.first, Math.min(l.last, head)) }))
      .filter((d) => d.pts.length > 1);

    const air = drawn.map((d) => ({ ...d, top: path(v, d.pts, 1), floor: path(v, d.pts, 0) }));
    for (const { floor, l } of air) {
      shadow.setColor(col('#000000', 0.34));
      canvas.drawPath(floor, shadow);
      mirror.setColor(col(l.color, 0.14));
      mirror.setStrokeWidth(3);
      canvas.drawPath(floor, mirror);
      mirror.setStrokeWidth(9);
    }
    if (pal.wet > 0) {
      // A wet road shows the line again, upside down and broken by the water.
      for (const d of drawn) {
        const p = path(v, d.pts, -0.8);
        mirror.setColor(col(d.l.color, 0.3 * pal.wet));
        canvas.save();
        canvas.translate(Math.sin(f * 0.31) * 1.5, 14);
        canvas.drawPath(p, mirror);
        canvas.restore();
        p.dispose?.();
      }
    }

    // The curtain, far quads first so near walls lie over them.
    type Quad = { leg: number; d: number; xy: number[] };
    const quads: Quad[] = [];
    for (const { l, pts } of drawn) {
      if (l.kind === 'swim') continue;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1];
        const b = pts[k];
        if (a[2] < 0.5 && b[2] < 0.5) continue;
        const a0 = project(v, a[0], a[1], 0);
        const a1 = project(v, a[0], a[1], a[2]);
        const b0 = project(v, b[0], b[1], 0);
        const b1 = project(v, b[0], b[1], b[2]);
        quads.push({ leg: l.index, d: depth(v, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), xy: [...a0, ...a1, ...b1, ...b0] });
      }
    }
    quads.sort((a, b) => b.d - a.d);
    let k = 0;
    while (k < quads.length) {
      const leg = quads[k].leg;
      const pos: { x: number; y: number }[] = [];
      const tex: { x: number; y: number }[] = [];
      const idx: number[] = [];
      for (; k < quads.length && quads[k].leg === leg && pos.length < 60000; k++) {
        const q = quads[k].xy;
        const n = pos.length;
        for (let c = 0; c < 4; c++) {
          pos.push({ x: q[c * 2], y: q[c * 2 + 1] });
          tex.push({ x: c === 1 || c === 2 ? 100 : 0, y: 0 });
        }
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      const verts = Skia.MakeVertices(VertexMode.Triangles, pos, tex, undefined, idx);
      canvas.drawVertices(verts, BlendMode.SrcOver, curtainPaints.get(leg)!);
      verts.dispose?.();
    }

    for (const { l, top } of air) {
      if (l.kind === 'transition') continue;
      glow.setColor(col(l.color, 0.62 + 0.25 * pal.night));
      canvas.drawPath(top, glow);
    }
    // The swim is short and lies flat under the others: it goes on top so it is never lost.
    for (const { l, top } of [...air].sort((a, b) => Number(a.l.kind === 'swim') - Number(b.l.kind === 'swim'))) {
      casing.setColor(col(pal.ground, 0.75));
      canvas.drawPath(top, casing);
      line.setColor(col(l.color));
      canvas.drawPath(top, line);
      shine.setColor(col('#ffffff', l.kind === 'transition' ? 1 : 0.55));
      canvas.drawPath(top, shine);
    }
    for (const { top, floor } of air) {
      top.dispose?.();
      floor.dispose?.();
    }

    // Diamonds where one sport hands over to the next, and dots at start and finish.
    const mark = (i: number, color: string, at: number, diamond: boolean) => {
      const p = m.pts[i];
      if (!p || f < at) return;
      const grow = easeOut(ramp(f, at, at + 10));
      const [x, y] = project(v, p[0], p[1], p[2]);
      canvas.save();
      canvas.translate(x, y);
      if (diamond) canvas.rotate(45, 0, 0);
      const r = (diamond ? 8 : 10) * grow;
      dot.setColor(col(pal.ground));
      diamond ? canvas.drawRect(Skia.XYWHRect(-r - 4, -r - 4, 2 * r + 8, 2 * r + 8), dot) : canvas.drawCircle(0, 0, r + 5, dot);
      dot.setColor(col(color));
      diamond ? canvas.drawRect(Skia.XYWHRect(-r, -r, 2 * r, 2 * r), dot) : canvas.drawCircle(0, 0, r, dot);
      canvas.restore();
      const ring = ramp(f, at, at + 24);
      if (ring < 1) {
        const p2 = kit.stroke(color, 3, (1 - ring) * 0.9);
        canvas.drawCircle(x, y, 12 + 46 * easeOut(ring), p2);
        p2.dispose?.();
      }
    };
    mark(legs[0].first, legs[0].color, legs[0].from, false);
    for (const l of legs) if (l.kind === 'transition') mark(l.first, '#ffffff', l.from, true);
    const end = legs[legs.length - 1];
    mark(end.last, '#ffffff', end.to, false);

    // The head of the line while it draws.
    const leg = legs.find((l) => f > l.from && f < l.to);
    const tip = leg && wirePointAt(m, head);
    if (leg && tip) {
      const [x, y] = project(v, tip[0], tip[1], tip[2]);
      const [gx, gy] = project(v, tip[0], tip[1], 0);
      const drop = kit.stroke('#ffffff', 2, 0.6);
      canvas.drawLine(x, y, gx, gy, drop);
      drop.dispose?.();
      halo.setColor(col(leg.color, 0.95));
      canvas.drawCircle(x, y, 26 + 3 * Math.sin(f * 0.6), halo);
      dot.setColor(col('#ffffff'));
      canvas.drawCircle(x, y, 9, dot);
    }

    // A comet that keeps running the finished race, so the line stays alive under the weather.
    if (f > end.to + 6 && f < 340) {
      const at = clamp(((f - end.to - 6) % 80) / 70);
      const i = at * (m.pts.length - 1);
      for (let t = 0; t < 14; t++) {
        const p = wirePointAt(m, Math.max(0, i - t * 5));
        if (!p || at >= 1) continue;
        const [x, y] = project(v, p[0], p[1], p[2]);
        dot.setColor(col('#ffffff', 0.85 * (1 - t / 14)));
        canvas.drawCircle(x, y, 5 * (1 - t / 18), dot);
      }
    }
    return m;
  }

  return { draw };
}
