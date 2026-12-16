// The theme's background, as draw-list nodes: the port of ui.tsx Backdrop (gradient, accent glow and the
// fifteen patterns). Static shapes are built once per theme and reused every frame; the moving ones (rings,
// contours, waves, sunburst, stars, confetti) are rebuilt from the frame, so `backdrop()` stays pure.
//
// Overlapping shapes are rare and faint, so each shape carries the pattern's opacity itself instead of
// sharing one composited layer (the SVG's <g opacity>): the same look without a full-frame layer per frame.

import { alpha, isLight, type Theme } from '@endou/core/story/themes';
import { HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { circlePath, type Node } from '../drawlist';

const n1 = (v: number) => (Math.round(v * 100) / 100).toString();

/** Small seeded random so textures are the same on every frame and every export (ui.tsx seeded). */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

type Texture = ReturnType<typeof texture>;

function texture(t: Theme) {
  const rnd = seeded(t.id.length * 7919 + t.name.charCodeAt(0));
  let dots = '';
  for (let y = 30; y < HEIGHT; y += 60) for (let x = 30; x < WIDTH; x += 60) dots += circlePath(x, y, 2);
  let grid = '';
  for (let x = 0; x <= WIDTH; x += 90) grid += `M${x} 0L${x} ${HEIGHT}`;
  for (let y = 0; y <= HEIGHT; y += 90) grid += `M0 ${y}L${WIDTH} ${y}`;
  let lines = '';
  for (let y = 24; y < HEIGHT; y += 48) lines += `M0 ${y}L${WIDTH} ${y}`;
  let scan = '';
  for (let y = 0; y < HEIGHT; y += 8) scan += `M0 ${y}L${WIDTH} ${y}`;
  let diagonal = '';
  for (let x = -HEIGHT; x < WIDTH; x += 90)
    diagonal += `M${x} ${HEIGHT}L${x + HEIGHT} 0L${x + HEIGHT + 36} 0L${x + 36} ${HEIGHT}Z`;
  const rings = Array.from({ length: 16 }, (_, i) => 60 + i * 70);
  let halftone = '';
  for (let y = 20, row = 0; y < HEIGHT; y += 36, row++)
    for (let x = row % 2 ? 38 : 20; x < WIDTH; x += 36) {
      const r = 15 * Math.max(0, (y - HEIGHT * 0.45) / (HEIGHT * 0.55)) ** 1.4;
      if (r > 0.8) halftone += circlePath(x, y, r);
    }
  // Around the burst's centre, so the group can turn it there.
  let sunburst = '';
  for (let i = 0; i < 36; i += 2) {
    const a0 = (i / 36) * Math.PI * 2;
    const a1 = ((i + 1) / 36) * Math.PI * 2;
    const R = 2400;
    sunburst += `M0 0L${n1(R * Math.cos(a0))} ${n1(R * Math.sin(a0))}L${n1(R * Math.cos(a1))} ${n1(R * Math.sin(a1))}Z`;
  }
  const stars = Array.from(
    { length: 150 },
    () => [rnd() * WIDTH, rnd() * HEIGHT, 1 + rnd() * 2.2, rnd() * 6.28] as [number, number, number, number],
  );
  const confetti = Array.from(
    { length: 55 },
    (_, i) => [rnd() * WIDTH, rnd() * HEIGHT, rnd() * 360, i] as [number, number, number, number],
  );
  let polka = '';
  for (let y = 40, row = 0; y < HEIGHT + 60; y += 130, row++)
    for (let x = row % 2 ? 105 : 40; x < WIDTH + 60; x += 130) polka += circlePath(x, y, 30);
  return { dots, grid, lines, scan, diagonal, rings, halftone, sunburst, stars, confetti, polka };
}

/** Contour lines drifting with the frame (topo and waves). */
function contour(frame: number, amp: number, gap: number, speed: number): string[] {
  const out: string[] = [];
  for (let k = 0, y0 = 40; y0 < HEIGHT + 40; y0 += gap, k++) {
    let d = '';
    for (let x = -20; x <= WIDTH + 20; x += 30) {
      const y = y0 + amp * Math.sin(x / 170 + k * 0.9 + frame * speed) + amp * 0.5 * Math.sin(x / 61 + k * 2.3);
      d += `${x === -20 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
    }
    out.push(d);
  }
  return out;
}

const textures = new WeakMap<Theme, Texture>();
const textureOf = (t: Theme) => {
  let x = textures.get(t);
  if (!x) textures.set(t, (x = texture(t)));
  return x;
};

/** The SVG's rect outline (stroked rectangle) as a closed path. */
const rectOutline = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;

/**
 * The theme's background for one frame: its colour, the gradient to bg2, the accent glow at `glowAt` and the
 * pattern. `opacity` fades the glow and the pattern (not the colours), as Pieces does while its art comes in.
 */
export function backdrop(
  t: Theme,
  frame: number,
  { opacity = 1, glowAt = [WIDTH / 2, 960] }: { opacity?: number; glowAt?: [number, number] } = {},
): Node[] {
  const ink = t.ink;
  const light = isLight(t);
  const a = light ? 0.09 : 0.07;
  const x = textureOf(t);
  const drift = frame * 0.6;
  const out: Node[] = [{ type: 'rect', x: 0, y: 0, w: WIDTH, h: HEIGHT, fill: t.bg }];
  if (t.bg2 !== t.bg) {
    out.push({
      type: 'rect',
      x: 0,
      y: 0,
      w: WIDTH,
      h: HEIGHT,
      fill: {
        linear: [0, 0, 0, HEIGHT],
        stops: [
          [0, t.bg],
          [1, t.bg2],
        ],
      },
    });
  }
  if (t.glow && opacity > 0) {
    // An ellipse 620 × 720 filled with a radial gradient over its own box: a circle stretched upright. The
    // fade goes into the gradient's colour rather than a group opacity, so it costs no extra layer.
    const g = (light ? 0.18 : 0.28) * opacity;
    out.push({
      type: 'group',
      x: glowAt[0],
      y: glowAt[1],
      scale: 6.2,
      scaleY: 720 / 620,
      children: [
        {
          type: 'path',
          d: circlePath(0, 0, 100),
          fill: {
            radial: [0, 0, 100],
            stops: [
              [0, alpha(t.accent, g)],
              [1, alpha(t.accent, 0)],
            ],
          },
        },
      ],
    });
  }
  if (!(opacity > 0)) return out;
  const stroke = (d: string, o: number, width = 2): Node => ({
    type: 'path',
    d,
    stroke: alpha(ink, o * opacity),
    width,
  });
  const fill = (d: string, color: string, o: number): Node => ({ type: 'path', d, fill: alpha(color, o * opacity) });
  switch (t.pattern) {
    case 'dots':
      out.push(fill(x.dots, ink, a));
      break;
    case 'grid':
      out.push(stroke(x.grid, a));
      break;
    case 'lines':
      out.push(stroke(x.lines, a));
      break;
    case 'scanlines':
      out.push(stroke(x.scan, a * 0.55));
      break;
    case 'diagonal':
      out.push(fill(x.diagonal, ink, a * 0.7));
      break;
    case 'rings':
      for (const r of x.rings) out.push(stroke(circlePath(WIDTH / 2, 960, r + ((drift * 0.5) % 70)), a));
      break;
    case 'topo':
      for (const d of contour(frame, 26, 64, 0.004)) out.push(stroke(d, a * 1.1));
      break;
    case 'waves':
      for (const d of contour(frame, 14, 56, 0.05)) out.push(stroke(d, a * 1.2, 3));
      break;
    case 'halftone':
      out.push(fill(x.halftone, t.accent, light ? 0.22 : 0.16));
      break;
    case 'sunburst':
      out.push({
        type: 'group',
        x: WIDTH / 2,
        y: 1320,
        rotate: frame * 0.05,
        children: [fill(x.sunburst, ink, a * 0.8)],
      });
      break;
    case 'stars':
      for (const [sx, sy, r, ph] of x.stars) {
        out.push(fill(circlePath(sx, sy, r), ink, 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(frame * 0.12 + ph))));
      }
      break;
    case 'confetti':
      for (const [cx, cy, rot, c] of x.confetti) {
        out.push({
          type: 'group',
          x: cx,
          y: (cy + drift * (0.4 + (c % 3) * 0.2)) % (HEIGHT + 40),
          rotate: rot + frame * (c % 2 ? 1 : -1),
          children: [
            {
              type: 'rect',
              x: -14,
              y: -5,
              w: 28,
              h: 10,
              r: 5,
              fill: alpha(t.palette[c % t.palette.length], (light ? 0.45 : 0.35) * opacity),
            },
          ],
        });
      }
      break;
    case 'polka':
      out.push(fill(x.polka, t.palette[0], 0.16));
      break;
    case 'frame':
      out.push(stroke(rectOutline(36, 36, WIDTH - 72, HEIGHT - 72), 0.35, 3));
      out.push(stroke(rectOutline(50, 50, WIDTH - 100, HEIGHT - 100), 0.15, 2));
      break;
    case 'plain':
      break;
  }
  return out;
}

/**
 * ui.tsx fade(): a panel's gradient from the background colour, solid at the edge, 92% by `stops[0]`, clear by
 * `stops[1]` (percent), from the top edge down ('down') or the bottom edge up ('up') over `height` px.
 */
export function fadePanel(
  t: Theme,
  { top, height, direction, stops }: { top: number; height: number; direction: 'down' | 'up'; stops: [number, number] },
): Node {
  const [y0, y1] = direction === 'down' ? [top, top + height] : [top + height, top];
  return {
    type: 'rect',
    x: 0,
    y: top,
    w: WIDTH,
    h: height,
    fill: {
      linear: [0, y0, 0, y1],
      stops: [
        [0, t.bg],
        [stops[0] / 100, alpha(t.bg, 0.92)],
        [stops[1] / 100, alpha(t.bg, 0)],
      ],
    },
  };
}
