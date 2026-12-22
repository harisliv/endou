import { paintAtlas } from './atlasArt';
import { clamp, projectRibbon, type PrismModel } from '@endou/core/story/prism';
import { alpha, dim, mix, ramp, type Theme } from '@endou/core/story/themes';
import { HEIGHT, WIDTH } from '@endou/core/story/timeline';

type Brush = CanvasRenderingContext2D;
type XY = [number, number];
const tau = Math.PI * 2;
const lerp = (a: XY, b: XY, u: number): XY => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];

export function prismColor(t: Theme, index: number) {
  return ramp(t, [0.58, 0.86, 0.04][index]);
}

function light(ctx: Brush, x: number, y: number, r: number, color: string, strength: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, alpha(color, strength));
  g.addColorStop(0.35, alpha(color, strength * 0.52));
  g.addColorStop(1, alpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A graduated turntable, drawn separately from the tracks so there is no invented terrain. */
function stage(ctx: Brush, t: Theme, race: boolean, yaw: number, atlas: boolean) {
  const x = race ? 690 : 540;
  const y = race ? 1215 : 995;
  light(ctx, x - 200, 815, 675, prismColor(t, 0), 0.105);
  light(ctx, x + 230, 1030, 660, prismColor(t, 1), 0.17);
  let seed = 127;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 1150; i++) {
    const dx = rand() * WIDTH,
      dy = rand() * HEIGHT;
    const a = clamp(1 - Math.abs(dy - 925) / 770);
    const size = rand() ** 3 * 2 + 0.6;
    ctx.fillStyle = dim(t, a * rand() * 0.5);
    ctx.fillRect(dx, dy + Math.sin(yaw * 4 + i) * 15, size, size);
  }
  if (atlas) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, race ? 0.34 : 0.56);
  const radius = race ? 340 : 515;
  ctx.lineWidth = 1.6;
  for (const s of [0.55, 0.8, 1, 1.08, 1.33, 1.65]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * s, radius * s, 0, 0, tau);
    ctx.strokeStyle = dim(t, s === 1 ? 0.28 : 0.09);
    ctx.stroke();
  }
  ctx.rotate(yaw);
  for (let i = 0; i < 144; i++) {
    ctx.beginPath();
    ctx.moveTo(radius + 6, 0);
    ctx.lineTo(radius + (i % 12 === 0 ? 36 : i % 3 === 0 ? 23 : 14), 0);
    ctx.strokeStyle = dim(t, i % 12 === 0 ? 0.72 : 0.24);
    ctx.lineWidth = i % 12 === 0 ? 3 : 2;
    ctx.stroke();
    ctx.rotate(tau / 144);
  }
  ctx.restore();
}

function sculpture(
  ctx: Brush,
  t: Theme,
  track: PrismModel['tracks'][number],
  row: number,
  race: boolean,
  yaw: number,
  reach: number,
) {
  const vertices = projectRibbon(track, yaw);
  const size = race ? 0.65 : 1;
  const color = prismColor(t, row);
  const hues = race
    ? [mix(color, t.ink, 0.24), color, mix(color, prismColor(t, (row + 1) % 3), 0.44)]
    : [prismColor(t, 0), ramp(t, 0.72), prismColor(t, 1), ramp(t, 1), prismColor(t, 2)];
  const tint = (x: number) => {
    const u = clamp((x - (race ? 390 : 95)) / (race ? 600 : 890)) * (hues.length - 1);
    const k = Math.min(hues.length - 2, Math.floor(u));
    return mix(hues[k], hues[k + 1], u - k);
  };
  const top = new Path2D(),
    foot = new Path2D(),
    lit = new Path2D();
  let head: XY | undefined;
  const faces = [];
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i];
    if (p.start) {
      top.moveTo(...p.top);
      foot.moveTo(...p.base);
      lit.moveTo(...p.top);
      continue;
    }
    const a = vertices[i - 1];
    top.lineTo(...p.top);
    foot.lineTo(...p.base);
    if (p.progress <= reach) lit.lineTo(...p.top);
    else if (a.progress <= reach) {
      head = lerp(a.top, p.top, (reach - a.progress) / (p.progress - a.progress));
      lit.lineTo(...head);
    }
    faces.push({ a, p, depth: a.depth + p.depth });
  }
  const spectrum = ctx.createLinearGradient(race ? 390 : 95, 0, race ? 990 : 985, 0);
  hues.forEach((h, i) => spectrum.addColorStop(i / (hues.length - 1), h));
  function line(path: Path2D, paint: string | CanvasGradient, width: number, opacity: number) {
    ctx.globalAlpha = opacity;
    ctx.lineWidth = width * size;
    ctx.strokeStyle = paint;
    ctx.stroke(path);
    ctx.globalAlpha = 1;
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const power = race && reach === 0 ? 0.53 : 1;
  for (const path of [top, foot]) {
    for (let i = 1; i <= 10; i++) line(path, spectrum, 15 + i * i * 1.35, 0.015 * power);
  }
  line(foot, spectrum, 4, 0.58 * power);
  // Painter's order for the vertical faces. Specular bands follow surface orientation.
  faces.sort((a, b) => b.depth - a.depth);
  for (const { a, p } of faces) {
    const dx = p.top[0] - a.top[0],
      dy = p.top[1] - a.top[1];
    const shine = Math.abs(dx * 0.7 + dy * 0.71) / Math.max(0.01, Math.hypot(dx, dy));
    const passed = reach >= p.progress;
    const c = tint(a.top[0]);
    const g = ctx.createLinearGradient(...a.top, ...a.base);
    const energy = power * (passed ? 1 : 0.68);
    g.addColorStop(0, mix(t.bg, c, energy * (0.6 + 0.38 * shine)));
    g.addColorStop(0.19, mix(t.bg, c, energy * (0.25 + 0.53 * shine)));
    g.addColorStop(0.78, mix(t.bg, c, energy * (0.07 + 0.23 * shine)));
    g.addColorStop(1, mix(t.bg, c, energy * 0.48));
    ctx.beginPath();
    ctx.moveTo(...a.top);
    ctx.lineTo(...p.top);
    ctx.lineTo(...p.base);
    ctx.lineTo(...a.base);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    for (let k = 1; k < 11; k++) {
      const u = (k / 11) ** 1.5;
      ctx.moveTo(...lerp(a.top, a.base, u));
      ctx.lineTo(...lerp(p.top, p.base, u));
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = alpha(c, energy * 0.52);
    ctx.stroke();
  }
  line(top, spectrum, 16, 0.28 * power);
  line(top, spectrum, 8, power);
  line(top, t.ink, 2.4, 0.72 * power);
  line(lit, spectrum, 35, 0.14);
  line(lit, spectrum, 19, 0.48);
  line(lit, spectrum, 12, 1);
  line(lit, t.ink, 5.5, 1);
  if (head) {
    const [x, y] = head;
    light(ctx, x, y, 100 * size, tint(x), 0.9);
    light(ctx, x, y, 37 * size, t.ink, 0.95);
    ctx.beginPath();
    ctx.arc(x, y, 11 * size, 0, tau);
    ctx.fillStyle = t.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 25 * size, 0, tau);
    ctx.lineWidth = 2;
    ctx.strokeStyle = t.ink;
    ctx.stroke();
  }
}

export function paintPrism(ctx: Brush, t: Theme, model: PrismModel, yaw: number, progress: number, photo: number) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.save();
  ctx.globalAlpha = 1 - photo;
  stage(
    ctx,
    t,
    model.race,
    yaw,
    model.tracks.some((track) => track.atlas),
  );
  ctx.restore();
  model.tracks.forEach((track, i) => {
    ctx.save();
    // In a race each miniature stays beside its own time as the photo comes in.
    const scale = 1 - (model.race ? 0.48 : 0.66) * photo;
    ctx.translate(model.race ? 490 * photo : 630 * photo, model.race ? (705 + 256 * i) * (1 - scale) : 395 * photo);
    ctx.scale(scale, scale);
    const reach = clamp(progress * model.tracks.length - i);
    paintAtlas(ctx, t, track, model.race, yaw, reach, prismColor(t, model.race ? i : 1));
    sculpture(ctx, t, track, i, model.race, yaw, reach);
    ctx.restore();
  });
}
