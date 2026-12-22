import type { AtlasMap } from '@endou/core/map/types';
import type { PrismModel } from '@endou/core/story/prism';
import { alpha, dim, mix, type Theme } from '@endou/core/story/themes';

type Brush = CanvasRenderingContext2D;
type Track = PrismModel['tracks'][number];
const TAU = Math.PI * 2;

// The map is immutable for a given activity and theme. Keep only the most recent paint
// per disc, and release it with the story when the athlete picks another activity.
const textures = new WeakMap<AtlasMap, { theme: Theme; canvas: HTMLCanvasElement }>();

function texture(map: AtlasMap, radius: number, t: Theme, color: string, race: boolean) {
  const hit = textures.get(map);
  if (hit?.theme === t) return hit.canvas;
  const canvas = document.createElement('canvas');
  const half = race ? 520 : 800;
  canvas.width = canvas.height = half * 2;
  const c = canvas.getContext('2d')!;
  c.translate(half, half);
  c.scale(half / radius, -half / radius);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  function paths(lines: number[][]) {
    const path = new Path2D();
    for (const line of lines) {
      path.moveTo(line[0], line[1]);
      for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1]);
    }
    return path;
  }
  function stroke(path: Path2D, paint: string, width: number) {
    c.lineWidth = width;
    c.strokeStyle = paint;
    c.stroke(path);
  }
  const sea = mix(t.palette[Math.round((t.palette.length - 1) * 0.58)], color, 0.25);
  c.fillStyle = mix(t.bg, color, 0.095);
  c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  c.fillStyle = mix(t.bg, sea, 0.22);
  c.fill(paths(map.parks));
  const water = paths(map.water);
  c.save();
  c.clip(water);
  const ocean = c.createLinearGradient(-radius, radius, radius, -radius);
  ocean.addColorStop(0, mix(t.bg, sea, 0.49));
  ocean.addColorStop(0.52, mix(t.bg, sea, 0.21));
  ocean.addColorStop(1, mix(t.bg, sea, 0.06));
  c.fillStyle = ocean;
  c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  // Fine diagonal hatching distinguishes open water even in monochrome themes.
  const hatch = new Path2D();
  for (let i = -2 * radius; i < 2 * radius; i += 16) {
    hatch.moveTo(i - radius, -radius);
    hatch.lineTo(i + radius, radius);
  }
  stroke(hatch, alpha(sea, 0.44), 1.6);
  c.restore();
  stroke(paths(map.rivers), sea, 3);
  const major = paths(map.highways),
    roads = paths(map.roads);
  stroke(paths(map.streets), alpha(mix(color, t.ink, 0.42), 0.35), 1.65);
  stroke(roads, alpha(color, 0.22), 7);
  stroke(roads, alpha(mix(color, t.ink, 0.44), 0.6), 2.65);
  stroke(major, alpha(color, 0.4), 10);
  stroke(major, mix(color, t.ink, 0.57), 4.1);
  textures.set(map, { theme: t, canvas });
  return canvas;
}

/** The map and the feet of the sculpture use identical north-up world coordinates.
 * The rim tracks progress from north, while the light travels over the street network. */
export function paintAtlas(
  ctx: Brush,
  t: Theme,
  track: Track,
  race: boolean,
  yaw: number,
  reach: number,
  color: string,
) {
  const { atlas, lens, radius } = track;
  if (!atlas) return;
  const tile = texture(atlas, radius, t, color, race);
  const r = lens.focal * radius;
  const tilt = Math.sin(lens.pitch);
  const depth = race ? 11 : 21;
  ctx.save();
  ctx.translate(lens.cx, lens.cy);
  const ring = (y: number, scale: number, paint: string | CanvasGradient, width: number) => {
    ctx.beginPath();
    ctx.ellipse(0, y, r * scale, r * tilt * scale, 0, 0, TAU);
    ctx.strokeStyle = paint;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const rim = ctx.createLinearGradient(-r, 0, r, 0);
  rim.addColorStop(0, mix(color, t.ink, 0.6));
  rim.addColorStop(0.21, mix(color, t.bg, 0.52));
  rim.addColorStop(0.57, color);
  rim.addColorStop(0.77, mix(color, t.bg, 0.66));
  rim.addColorStop(1, mix(color, t.ink, 0.7));
  ring(depth, 1, alpha(color, 0.12), depth * 2);
  ring(depth, 1, rim, 3);
  ring(depth * 0.52, 1, mix(t.bg, color, 0.26), depth * 0.78);
  ring(depth * 0.45, 1, alpha(color, 0.72), 1.4);
  ctx.save();
  ctx.scale(1, tilt);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  ctx.rotate(-yaw);
  ctx.drawImage(tile, -r, -r, r * 2, r * 2);
  // An illuminated sector moves across the disc throughout the journey.
  const angle = reach * TAU - Math.PI / 2;
  const sweep = ctx.createConicGradient(angle, 0, 0);
  sweep.addColorStop(0, alpha(color, 0));
  sweep.addColorStop(0.74, alpha(color, 0));
  sweep.addColorStop(0.99, alpha(color, 0.35));
  sweep.addColorStop(1, alpha(t.ink, 0.56));
  ctx.globalAlpha = Math.min(1, reach * 18, (1 - reach) * 18);
  ctx.fillStyle = sweep;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  // Bright pinpoints catch the light along a sample of the main roads.
  ctx.globalAlpha = 1;
  const lights = atlas.highways.length ? atlas.highways : atlas.roads;
  const stride = Math.max(1, Math.floor(lights.length / 90));
  ctx.fillStyle = t.ink;
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  for (let i = 0; i < lights.length; i += stride) {
    const road = lights[i];
    const n = road.length / 2 - 1;
    if (n < 3) continue;
    const u = (i * 0.618 + yaw * 2.7 + 5) % 1;
    const k = 2 * Math.floor(u * n);
    const part = u * n - k / 2;
    const x = (road[k] + (road[k + 2] - road[k]) * part) * lens.focal;
    const y = -(road[k + 1] + (road[k + 3] - road[k + 1]) * part) * lens.focal;
    ctx.globalAlpha = Math.sin(u * Math.PI);
    ctx.beginPath();
    ctx.arc(x, y, race ? 2.5 : 3.3, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ring(0, 1, rim, 4);
  ring(0, 1.016, alpha(color, 0.72), 1.4);
  ctx.scale(1, tilt);
  ctx.rotate(-yaw - Math.PI / 2);
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.042, 0, reach * TAU);
  ctx.lineWidth = race ? 5 : 6;
  ctx.strokeStyle = mix(color, t.ink, 0.55);
  ctx.stroke();
  ctx.strokeStyle = dim(t, 0.58);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    ctx.moveTo(r * 1.065, 0);
    ctx.lineTo(r * (i % 10 === 0 ? 1.115 : 1.085), 0);
    ctx.rotate(TAU / 120);
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r * 1.045, 0);
  ctx.lineTo(r * 1.14, -14);
  ctx.lineTo(r * 1.14, 14);
  ctx.closePath();
  ctx.fillStyle = t.ink;
  ctx.fill();
  ctx.restore();
}
