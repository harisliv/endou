// The weather inside the 3D scene, drawn with canvas 2D. Every particle's position is worked out from the
// frame number and a seeded table, so a frame looks the same in the preview, the export and any order.
// `drawSky` paints under the map (sky, light, and what lies on the ground), `drawAir` over the route.

import { depth, project, type View } from '../../../../packages/core/src/story/scenes/perspective';
import { FPS, HEIGHT, smooth, WIDTH, type Conditions, type Scene } from './scene';

type Ctx = CanvasRenderingContext2D;

type Look = {
  sky: [string, string, string];
  /** Light pooled on the ground, as r,g,b. */
  light: string;
  lightA: number;
  clouds: number;
  cloud: string;
  cloudA: number;
  rain: number;
  snow: number;
  fog: number;
  streak: string;
};

const DAY: Record<string, Look> = {
  clear: { sky: ['#2a86d1', '#155089', '#08203c'], light: '255,214,140', lightA: 0.18, clouds: 0, cloud: '255,255,255', cloudA: 0.3, rain: 0, snow: 0, fog: 0, streak: '220,244,255' },
  partly: { sky: ['#4a83ad', '#27506f', '#0d2133'], light: '255,224,170', lightA: 0.15, clouds: 9, cloud: '240,246,255', cloudA: 0.42, rain: 0, snow: 0, fog: 0, streak: '225,240,255' },
  cloudy: { sky: ['#70808f', '#414d5a', '#171e27'], light: '205,218,235', lightA: 0.13, clouds: 24, cloud: '196,206,220', cloudA: 0.46, rain: 0, snow: 0, fog: 0.1, streak: '230,238,248' },
  fog: { sky: ['#929da6', '#5d6770', '#2a3138'], light: '235,240,244', lightA: 0.16, clouds: 4, cloud: '230,234,238', cloudA: 0.25, rain: 0, snow: 0, fog: 1, streak: '240,244,248' },
  drizzle: { sky: ['#55687c', '#2e3d4e', '#101821'], light: '170,200,230', lightA: 0.12, clouds: 18, cloud: '150,166,186', cloudA: 0.46, rain: 520, snow: 0, fog: 0.22, streak: '200,222,245' },
  rain: { sky: ['#3d5065', '#212e3e', '#0a1018'], light: '130,175,220', lightA: 0.13, clouds: 20, cloud: '120,138,160', cloudA: 0.52, rain: 1250, snow: 0, fog: 0.18, streak: '180,205,235' },
  snow: { sky: ['#7c8da6', '#47586f', '#1a2537'], light: '225,238,255', lightA: 0.2, clouds: 14, cloud: '214,224,240', cloudA: 0.42, rain: 0, snow: 1100, fog: 0.22, streak: '235,244,255' },
  thunder: { sky: ['#37324f', '#1c1a30', '#08070f'], light: '150,130,220', lightA: 0.14, clouds: 24, cloud: '96,88,128', cloudA: 0.62, rain: 1350, snow: 0, fog: 0.14, streak: '190,185,240' },
};

const NIGHT: Record<string, Partial<Look>> = {
  clear: { sky: ['#14205a', '#0a1033', '#030512'], light: '120,150,255', lightA: 0.17, cloud: '120,134,190', cloudA: 0.24 },
  partly: { sky: ['#17214d', '#0c112c', '#040612'], light: '120,145,230', lightA: 0.13, cloud: '100,112,160', cloudA: 0.36 },
  cloudy: { sky: ['#252c3d', '#141925', '#07090f'], light: '140,155,190', lightA: 0.1, cloud: '86,96,122', cloudA: 0.5 },
  fog: { sky: ['#3b4252', '#232835', '#0e1118'], light: '180,190,215', lightA: 0.12, cloud: '120,128,148', cloudA: 0.25 },
  drizzle: { sky: ['#1d2840', '#101728', '#05080f'], light: '100,140,200', lightA: 0.11, cloud: '72,86,116', cloudA: 0.48 },
  rain: { sky: ['#182238', '#0c1222', '#03060d'], light: '80,125,200', lightA: 0.12, cloud: '62,76,108', cloudA: 0.54 },
  snow: { sky: ['#2c3658', '#182038', '#080c18'], light: '160,185,240', lightA: 0.14, cloud: '96,110,148', cloudA: 0.42 },
  thunder: { sky: ['#1c1736', '#0e0b20', '#030208'], light: '130,105,220', lightA: 0.12, cloud: '58,50,92', cloudA: 0.62 },
};

export function lookOf(c: Conditions): Look {
  const day = DAY[c.sky];
  return c.night ? { ...day, ...NIGHT[c.sky] } : day;
}

const mulberry = (seed: number) => () => {
  let t = (seed = (seed + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const table = (seed: number, n: number, k: number) => {
  const r = mulberry(seed);
  return Array.from({ length: n }, () => Array.from({ length: k }, r));
};
const mod = (a: number, b: number) => ((a % b) + b) % b;

const WIND = table(11, 420, 6);
const DROPS = table(23, 1400, 5);
const FLAKES = table(37, 1200, 6);
const CLOUDS = table(41, 24, 5);
const FOG = table(53, 46, 5);
const STARS = table(67, 220, 4);

const sprites = new Map<string, HTMLCanvasElement>();
/** A soft round sprite of one colour, made once. Canvas blur filters don't exist in Safari; gradients do. */
function soft(rgb: string): HTMLCanvasElement {
  let s = sprites.get(rgb);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = s.height = 128;
  const c = s.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.35, `rgba(${rgb},0.62)`);
  g.addColorStop(0.7, `rgba(${rgb},0.18)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  sprites.set(rgb, s);
  return s;
}

/** A cloud: a heap of soft puffs, flatter underneath. */
function cloudSprite(rgb: string, variant: number): HTMLCanvasElement {
  const key = `cloud${rgb}${variant}`;
  let s = sprites.get(key);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = 512;
  s.height = 320;
  const c = s.getContext('2d')!;
  const r = mulberry(900 + variant);
  for (let i = 0; i < 26; i++) {
    const x = 256 + (r() - 0.5) * 300;
    const bell = 1 - Math.abs(x - 256) / 200;
    const rad = 34 + r() * 50 * bell + 20 * bell;
    const y = 200 - r() * 80 * bell;
    const g = c.createRadialGradient(x - rad * 0.2, y - rad * 0.3, 0, x, y, rad);
    g.addColorStop(0, `rgba(${rgb},0.75)`);
    g.addColorStop(0.65, `rgba(${rgb},0.5)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  sprites.set(key, s);
  return s;
}

/** Wind in the world: x east, y north. `windFrom` is where it blows from. */
const windVector = (from: number): [number, number] => {
  const a = (from * Math.PI) / 180;
  return [-Math.sin(a), -Math.cos(a)];
};

type World = {
  /** Half-width of the square of air the particles live in. */
  r: number;
  wx: number;
  wy: number;
  /** World units the air moves per frame. */
  speed: number;
};

function world(scene: Scene, c: Conditions): World {
  const [wx, wy] = windVector(c.windFrom);
  return { r: scene.size * 0.92, wx, wy, speed: 3 + c.windKmh * 0.48 };
}

/** Lightning strikes: the frame each begins. */
export const STRIKES = [46, 51, 158, 163, 292, 404];
export function flashAt(c: Conditions, frame: number): number {
  if (c.sky !== 'thunder') return 0;
  let a = 0;
  for (const s of STRIKES) if (frame >= s && frame < s + 12) a = Math.max(a, (1 - (frame - s) / 12) ** 2);
  return a;
}

/** Size on screen of one world unit at a ground or air point. */
const unit = (v: View, x: number, y: number, z: number) => v.focal / depth(v, x, y, z);

/** Draws with the ground plane as the canvas plane around (x, y), so circles lie flat. */
function onGround(ctx: Ctx, v: View, x: number, y: number, r: number, draw: () => void) {
  const [cx, cy] = project(v, x, y, 0);
  const [ax, ay] = project(v, x + r, y, 0);
  const [bx, by] = project(v, x, y + r, 0);
  ctx.save();
  ctx.transform(ax - cx, ay - cy, bx - cx, by - cy, cx, cy);
  draw();
  ctx.restore();
}

function cloudAt(i: number, frame: number, w: World, size: number) {
  const [a, b, c, d] = CLOUDS[i];
  const span = w.r * 2.6;
  // Clouds ride the wind, a little slower than the air near the ground.
  const drift = frame * w.speed * 0.55;
  return {
    x: mod(a * span + w.wx * drift, span) - span / 2,
    y: mod(b * span + w.wy * drift, span) - span / 2,
    z: size * (0.34 + c * 0.12),
    r: size * (0.11 + d * 0.11),
    // Fades in and out where it wraps round.
    edge: Math.min(1, (span / 2 - Math.max(Math.abs(mod(a * span + w.wx * drift, span) - span / 2), Math.abs(mod(b * span + w.wy * drift, span) - span / 2))) / (span * 0.12)),
  };
}

export function drawSky(ctx: Ctx, scene: Scene, c: Conditions, frame: number) {
  const look = lookOf(c);
  const v = scene.viewAt(frame);
  const w = world(scene, c);
  const flash = flashAt(c, frame);
  const intro = smooth(frame / 24);

  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, look.sky[0]);
  bg.addColorStop(0.42, look.sky[1]);
  bg.addColorStop(1, look.sky[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.globalCompositeOperation = 'lighter';
  if (c.night && (c.sky === 'clear' || c.sky === 'partly')) {
    for (const [a, b, s, p] of STARS) {
      const tw = 0.55 + 0.45 * Math.sin((frame / FPS) * (1.2 + p * 2.4) + p * 40);
      ctx.fillStyle = `rgba(214,228,255,${(0.25 + s * 0.65) * tw * (1 - b * 0.8)})`;
      const r = 0.8 + s * s * 2.2;
      ctx.fillRect(a * WIDTH, b * 900, r, r);
    }
  }

  // Sun or moon, high on the right, and its light on the ground under it.
  const open = c.sky === 'clear' || c.sky === 'partly';
  const sx = 906;
  const sy = 150;
  if (open) {
    const glow = c.night ? '150,180,255' : '255,205,110';
    ctx.globalAlpha = c.night ? 0.4 : 0.85;
    ctx.drawImage(soft(glow), sx - 520, sy - 520, 1040, 1040);
    ctx.globalAlpha = 1;
    if (!c.night) {
      // Shafts of light, slowly turning.
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate((frame / FPS) * 0.05);
      for (let i = 0; i < 14; i++) {
        const len = 1500 + 300 * Math.sin(i * 2.7);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        const a = 0.075 + 0.03 * Math.sin((frame / FPS) * 1.3 + i * 1.9);
        g.addColorStop(0, `rgba(255,226,160,${a})`);
        g.addColorStop(1, 'rgba(255,226,160,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const half = 0.045 + 0.028 * (i % 3);
        ctx.lineTo(Math.cos(half) * len, Math.sin(half) * len);
        ctx.lineTo(Math.cos(-half) * len, Math.sin(-half) * len);
        ctx.closePath();
        ctx.fill();
        ctx.rotate((Math.PI * 2) / 14);
      }
      ctx.restore();
    }
  }

  // The light pooled on the ground.
  onGround(ctx, v, scene.size * 0.12, scene.size * 0.1, scene.size * 1.15, () => {
    ctx.globalAlpha = look.lightA * intro * (1 + flash * 1.6);
    ctx.drawImage(soft(look.light), -1, -1, 2, 2);
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // Cloud shadows sliding over the ground with the wind.
  for (let i = 0; i < look.clouds; i++) {
    const k = cloudAt(i, frame, w, scene.size);
    if (k.edge <= 0) continue;
    onGround(ctx, v, k.x + scene.size * 0.06, k.y - scene.size * 0.04, k.r * 1.35, () => {
      ctx.globalAlpha = (c.night ? 0.3 : 0.44) * k.edge * intro;
      ctx.drawImage(soft('0,6,16'), -1.25, -0.85, 2.5, 1.7);
    });
  }

  // Wind seen on the ground: long faint lines running downwind.
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const s = streak(WIND[i + 300], frame, w, 0, scene.size);
    if (!s || s.a <= 0.02) continue;
    strokeTrail(ctx, v, s.path, `rgba(${look.streak},${0.2 * s.a * intro})`, 1.6);
  }

  // Rings where drops land, wet glints, and settled snow.
  if (look.rain) {
    for (let i = 0; i < look.rain; i += 3) {
      const [a, b, p, q] = DROPS[i];
      const period = 22 + q * 10;
      const age = mod(frame + p * period, period);
      if (age > 9) continue;
      const cycle = Math.floor((frame + p * period) / period);
      const x = (mod(a + cycle * 0.618, 1) * 2 - 1) * w.r;
      const y = (mod(b + cycle * 0.387, 1) * 2 - 1) * w.r;
      const [px, py] = project(v, x, y, 0);
      if (px < -40 || px > WIDTH + 40 || py < 300 || py > HEIGHT) continue;
      const k = unit(v, x, y, 0);
      const rx = (2 + age * 1.9) * k;
      ctx.strokeStyle = `rgba(${look.streak},${0.62 * (1 - age / 9)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, rx * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  if (look.snow) {
    const n = Math.floor(900 * smooth(frame / 300));
    ctx.fillStyle = 'rgba(232,242,255,0.34)';
    for (let i = 0; i < n; i++) {
      const [a, b, s] = DROPS[i];
      const x = (a * 2 - 1) * w.r;
      const y = (b * 2 - 1) * w.r;
      const [px, py] = project(v, x, y, 0);
      if (px < 0 || px > WIDTH || py < 300 || py > HEIGHT) continue;
      ctx.beginPath();
      ctx.arc(px, py, (1 + s * 2.4) * unit(v, x, y, 0), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  // Fog lying on the ground.
  if (look.fog) {
    const rgb = c.night ? '150,162,190' : '214,224,232';
    for (let i = 0; i < FOG.length; i++) {
      const [a, b, s] = FOG[i];
      const span = w.r * 2.4;
      const x = mod(a * span + w.wx * frame * w.speed * 0.32, span) - span / 2;
      const y = mod(b * span + w.wy * frame * w.speed * 0.32, span) - span / 2;
      onGround(ctx, v, x, y, scene.size * (0.13 + s * 0.14), () => {
        ctx.globalAlpha = 0.24 * look.fog * intro;
        ctx.drawImage(soft(rgb), -1.4, -0.9, 2.8, 1.8);
      });
    }
    ctx.globalAlpha = 1;
  }
}

/** One wind particle: its trail in world space and how visible it is, or null while it is away. */
function streak(seed: number[], frame: number, w: World, z: number, size: number) {
  const [a, b, h, p, q, sp] = seed;
  const period = 52 + q * 50;
  const t = frame + p * period;
  const age = mod(t, period);
  const cycle = Math.floor(t / period);
  // A new start each life, so the pattern never visibly repeats.
  const x0 = (mod(a + cycle * 0.618, 1) * 2 - 1) * w.r;
  const y0 = (mod(b + cycle * 0.414, 1) * 2 - 1) * w.r;
  const speed = w.speed * (0.8 + sp * 0.55);
  const amp = size * (0.008 + sp * 0.016);
  const wave = size * (0.05 + h * 0.05);
  const at = (f: number): [number, number, number] => {
    const along = f * speed - (period * speed) / 2;
    // Gentle gusts: a sway across the wind that depends on where along it the particle is.
    const across = Math.sin(along / wave + a * 30) * amp + Math.sin(along / (wave * 0.43) + b * 30) * amp * 0.35;
    return [x0 + w.wx * along - w.wy * across, y0 + w.wy * along + w.wx * across, z];
  };
  const trail = 11 + sp * 8;
  const path: [number, number, number][] = [];
  for (let k = 0; k <= 9; k++) path.push(at(Math.max(0, age - (trail * (9 - k)) / 9)));
  return { path, a: Math.min(1, age / 12, (period - age) / 14) };
}

function strokeTrail(ctx: Ctx, v: View, path: [number, number, number][], style: string, width: number) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.beginPath();
  path.forEach(([x, y, z], i) => {
    const [px, py] = project(v, x, y, z);
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.stroke();
}

export function drawAir(ctx: Ctx, scene: Scene, c: Conditions, frame: number) {
  const look = lookOf(c);
  const v = scene.viewAt(frame);
  const w = world(scene, c);
  const intro = smooth(frame / 30);
  const flash = flashAt(c, frame);
  // The weather steps back a little behind the totals.
  const calm = 1 - 0.35 * smooth((frame - 354) / 36);
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Lightning from the cloud base to the ground, behind the rain.
  if (c.sky === 'thunder') {
    STRIKES.forEach((s, n) => {
      if (frame < s || frame >= s + 7) return;
      const r = mulberry(500 + n);
      const x = (r() - 0.5) * scene.size * 0.9;
      const y = scene.size * (0.15 + r() * 0.35);
      const top = scene.size * 0.46;
      const pts: [number, number, number][] = [];
      let ox = 0;
      let oy = 0;
      for (let i = 0; i <= 11; i++) {
        ox += (r() - 0.5) * scene.size * 0.05;
        oy += (r() - 0.5) * scene.size * 0.05;
        pts.push([x + ox, y + oy, top * (1 - i / 11)]);
      }
      const a = 1 - (frame - s) / 7;
      ctx.globalCompositeOperation = 'lighter';
      strokeTrail(ctx, v, pts, `rgba(160,140,255,${0.22 * a})`, 22);
      strokeTrail(ctx, v, pts, `rgba(196,184,255,${0.5 * a})`, 8);
      strokeTrail(ctx, v, pts, `rgba(255,255,255,${a})`, 2.5);
      const fork = [pts[5], [pts[5][0] + 40, pts[5][1] - 20, pts[5][2] * 0.7], [pts[5][0] + 55, pts[5][1] - 55, pts[5][2] * 0.4]] as [number, number, number][];
      strokeTrail(ctx, v, fork, `rgba(230,224,255,${0.7 * a})`, 1.6);
      ctx.globalCompositeOperation = 'source-over';
    });
  }

  // Wind: streamlines at all heights, blowing the true way over the map.
  ctx.globalCompositeOperation = 'lighter';
  const busy = look.rain || look.snow ? 110 : 240;
  for (let i = 0; i < busy; i++) {
    const z = scene.size * (0.015 + WIND[i][2] ** 1.6 * 0.24);
    const s = streak(WIND[i], frame, w, z, scene.size);
    if (s.a <= 0.02) continue;
    const head = s.path[s.path.length - 1];
    const k = Math.min(1.8, unit(v, head[0], head[1], head[2]) / (v.focal / v.dist));
    const a = s.a * intro * calm;
    // Tail, body and head, each brighter, so the line shows which way it goes.
    strokeTrail(ctx, v, s.path.slice(0, 5), `rgba(${look.streak},${0.13 * a})`, 1.4 * k);
    strokeTrail(ctx, v, s.path.slice(4, 8), `rgba(${look.streak},${0.3 * a})`, 2.1 * k);
    strokeTrail(ctx, v, s.path.slice(7), `rgba(${look.streak},${0.62 * a})`, 2.8 * k);
    if (i % 3 === 0) {
      const [px, py] = project(v, head[0], head[1], head[2]);
      ctx.globalAlpha = 0.55 * a;
      ctx.drawImage(soft(look.streak), px - 7 * k, py - 7 * k, 14 * k, 14 * k);
      ctx.globalAlpha = 1;
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  // Rain: drops falling through the scene, slanted by the wind.
  if (look.rain) {
    const top = scene.size * 0.5;
    const fall = top / 24;
    const slant = w.speed * 0.9;
    const bands: number[][] = [[], [], []];
    for (let i = 0; i < look.rain; i++) {
      const [a, b, p, q, s] = DROPS[i];
      const period = 22 + q * 10;
      const age = mod(frame + p * period, period);
      const cycle = Math.floor((frame + p * period) / period);
      // Lands where this cycle's ring appears, one cycle on.
      const lx = (mod(a + (cycle + 1) * 0.618, 1) * 2 - 1) * w.r;
      const ly = (mod(b + (cycle + 1) * 0.387, 1) * 2 - 1) * w.r;
      const left = period - age;
      const z = left * fall * (0.85 + s * 0.3);
      if (z > top) continue;
      const x = lx - w.wx * slant * left;
      const y = ly - w.wy * slant * left;
      const [px, py] = project(v, x, y, z);
      if (px < -60 || px > WIDTH + 60 || py < -60 || py > HEIGHT + 60) continue;
      const [qx, qy] = project(v, x - w.wx * slant * 1.5, y - w.wy * slant * 1.5, z + fall * 1.7);
      bands[s < 0.5 ? 0 : s < 0.85 ? 1 : 2].push(px, py, qx, qy);
    }
    [
      [0.32, 1.4],
      [0.52, 2.2],
      [0.74, 3.2],
    ].forEach(([a, width], j) => {
      ctx.strokeStyle = `rgba(${look.streak},${a * intro * calm * (1 + flash)})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      const l = bands[j];
      for (let i = 0; i < l.length; i += 4) {
        ctx.moveTo(l[i], l[i + 1]);
        ctx.lineTo(l[i + 2], l[i + 3]);
      }
      ctx.stroke();
    });
  }

  // Snow: flakes of different sizes, swaying, carried by the wind.
  if (look.snow) {
    const top = scene.size * 0.5;
    const flake = soft('255,255,255');
    for (let i = 0; i < look.snow; i++) {
      const [a, b, p, q, s, u] = FLAKES[i];
      const fall = 2.2 + q * 2.4;
      const period = top / fall;
      const age = mod(frame + p * period, period);
      const cycle = Math.floor((frame + p * period) / period);
      const sway = Math.sin(frame * 0.07 * (0.6 + u) + p * 40) * 12;
      const x = (mod(a + cycle * 0.618, 1) * 2 - 1) * w.r + w.wx * w.speed * 0.4 * age + sway;
      const y = (mod(b + cycle * 0.387, 1) * 2 - 1) * w.r + w.wy * w.speed * 0.4 * age;
      const z = top - age * fall;
      const [px, py] = project(v, x, y, z);
      if (px < -30 || px > WIDTH + 30 || py < -30 || py > HEIGHT + 30) continue;
      const r = (2 + s ** 3 * 8) * unit(v, x, y, z);
      ctx.globalAlpha = (0.45 + u * 0.5) * intro * calm * Math.min(1, age / 8);
      ctx.drawImage(flake, px - r * 1.6, py - r * 1.6, r * 3.2, r * 3.2);
    }
    ctx.globalAlpha = 1;
  }

  // Wisps of fog in the air, and a haze that thickens with distance.
  if (look.fog > 0.3) {
    const rgb = c.night ? '150,162,190' : '222,230,236';
    for (let i = 0; i < 20; i++) {
      const [a, b, s, h] = FOG[i];
      const span = w.r * 2.4;
      const x = mod(b * span + w.wx * frame * w.speed * 0.6, span) - span / 2;
      const y = mod(a * span + w.wy * frame * w.speed * 0.6, span) - span / 2;
      const z = scene.size * (0.03 + h * 0.1);
      const [px, py] = project(v, x, y, z);
      const r = scene.size * (0.14 + s * 0.14) * unit(v, x, y, z);
      ctx.globalAlpha = 0.2 * intro * calm;
      ctx.drawImage(soft(rgb), px - r * 1.5, py - r * 0.65, r * 3, r * 1.3);
    }
    ctx.globalAlpha = 1;
  }
  if (look.fog) {
    const rgb = c.night ? '60,68,90' : '150,162,172';
    const haze = ctx.createLinearGradient(0, 0, 0, 1250);
    haze.addColorStop(0, `rgba(${rgb},0)`);
    haze.addColorStop(0.42, `rgba(${rgb},${0.55 * look.fog})`);
    haze.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, WIDTH, 1250);
  }

  // Clouds over the scene, thinner where they would hide the route.
  for (let i = 0; i < look.clouds; i++) {
    const k = cloudAt(i, frame, w, scene.size);
    if (k.edge <= 0) continue;
    const [px, py] = project(v, k.x, k.y, k.z);
    const r = k.r * unit(v, k.x, k.y, k.z);
    if (px < -r * 2 || px > WIDTH + r * 2) continue;
    const over = Math.max(0, 1 - Math.hypot((px - 540) / 520, (py - 960) / 480));
    // Gone before they reach the numbers under the map.
    const low = Math.max(0, Math.min(1, (1360 - py) / 320));
    ctx.globalAlpha = look.cloudA * k.edge * intro * calm * low * (1 - over * 0.62);
    ctx.drawImage(cloudSprite(look.cloud, i % 5), px - r * 2, py - r * 1.25, r * 4, r * 2.5);
  }
  ctx.globalAlpha = 1;

  if (flash > 0) {
    ctx.fillStyle = `rgba(205,196,255,${flash * 0.3})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // Darker top and bottom, so the type always reads.
  const top = ctx.createLinearGradient(0, 0, 0, 620);
  top.addColorStop(0, 'rgba(2,8,18,0.62)');
  top.addColorStop(0.7, 'rgba(2,8,18,0.3)');
  top.addColorStop(1, 'rgba(2,8,18,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, WIDTH, 620);
  const low = ctx.createLinearGradient(0, 1340, 0, HEIGHT);
  low.addColorStop(0, 'rgba(2,8,18,0)');
  low.addColorStop(0.35, 'rgba(2,8,18,0.5)');
  low.addColorStop(1, 'rgba(2,8,18,0.85)');
  ctx.fillStyle = low;
  ctx.fillRect(0, 1340, WIDTH, HEIGHT - 1340);
}
