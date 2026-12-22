import type { PrismModel } from '@endou/core/story/prism';
import { alpha, mix, type Theme } from '@endou/core/story/themes';
import { FPS } from '@endou/core/story/timeline';

type Point = [x: number, y: number, z: number];
type Ring = [along: number, radius: number, width?: number];
type Brush = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
const { sin, cos } = Math;
const fraction = (x: number) => x - Math.floor(x);
const move = ([x, y, z]: Point, dx: number, dy: number, dz = 0): Point => [x + dx, y + dy, z + dz];
const bone = (p: Point, length: number, angle: number) => move(p, length * cos(angle), length * sin(angle));

// The camera looks slightly down and towards the front of the athlete. Z is the
// near side of the body. Project the bike and water through the same lens.
function project([x, y, z]: Point): Point {
  const depth = 0.28 * x + 0.96 * z;
  return [0.96 * x - 0.28 * z, 0.995 * y + 0.1 * depth, 0.995 * depth - 0.1 * y];
}

const thigh: Ring[] = [
  [-0.21, 0],
  [-0.08, 10],
  [0.25, 11],
  [0.71, 8],
  [1, 6],
  [1.12, 0],
];
const calf: Ring[] = [
  [-0.13, 0],
  [0, 6],
  [0.3, 8],
  [0.67, 5],
  [1, 3.8],
  [1.08, 0],
];
const upper: Ring[] = [
  [-0.26, 0],
  [-0.07, 8],
  [0.18, 8.5],
  [0.81, 5.5],
  [1, 4.7],
  [1.14, 0],
];
const fore: Ring[] = [
  [-0.14, 0],
  [0.15, 5.6],
  [0.72, 3.6],
  [0.85, 4.7],
  [1, 4],
  [1.09, 0],
];
const torso: Ring[] = [
  [-0.18, 0],
  [-0.04, 12, 15],
  [0.29, 10, 13],
  [0.72, 14, 20],
  [0.94, 12, 21],
  [1.12, 6, 8],
  [1.15, 0],
];
const skull: Ring[] = [
  [0, 0],
  [0.13, 9],
  [0.47, 12],
  [0.7, 11],
  [0.93, 7],
  [1, 0],
];
const shoe: Ring[] = [
  [-0.3, 0],
  [-0.2, 5],
  [0.1, 6],
  [0.8, 4],
  [1, 0],
];
const helmet: Ring[] = [
  [-0.1, 0],
  [0.34, 8, 12],
  [0.72, 9, 13],
  [0.96, 5, 10],
  [1, 0],
];

/** Faceted solids swept between joints. Draw far limbs first, then the
 * torso, then near limbs so crossing feet and arms retain their silhouettes. */
function sculpture(ctx: Brush, t: Theme, color: string) {
  const shadow = mix(t.bg, color, 0.27);
  const gleam = mix(color, t.ink, 0.84);
  const shades = Array.from({ length: 41 }, (_, i) =>
    i < 20 ? mix(shadow, color, i / 20) : mix(color, gleam, (i - 20) / 20),
  );

  // Stroke the projected skeleton behind the facets in one pass so the
  // bloom stays even at elbows and knees.
  const halo = new Path2D();
  function glow() {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.lineCap = 'butt';
    ctx.lineWidth = 7;
    ctx.strokeStyle = alpha(color, 0.62);
    ctx.stroke(halo);
  }

  function solid(a: Point, b: Point, rings: Ring[], power = 1) {
    const [x, y] = project(a);
    const [endX, endY] = project(b);
    halo.moveTo(x, y);
    halo.lineTo(endX, endY);
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const length = Math.hypot(dx, dy);
    const nx = -dy / length,
      ny = dx / length;
    const tilt = Math.atan2(dz, length);
    let previous: Point[] = [];
    for (const [u, r, w = r] of rings) {
      const ring: Point[] = [];
      for (let k = 0; k < 8; k++) {
        const angle = (k * tau) / 8;
        const h = r * cos(angle),
          side = w * sin(angle);
        const offset = side * sin(tilt);
        ring.push(
          project(move(a, dx * u + nx * h - ny * offset, dy * u + ny * h + nx * offset, dz * u + side * cos(tilt))),
        );
      }
      if (previous.length) {
        for (let k = 0; k < 8; k++) {
          const j = (k + 1) % 8;
          facet(previous[k], previous[j], ring[k], power);
          facet(ring[k], previous[j], ring[j], power);
        }
      }
      previous = ring;
    }
  }

  function facet([x, y, z]: Point, b: Point, c: Point, power: number) {
    const dx = b[0] - x,
      dy = b[1] - y,
      dz = b[2] - z;
    const ex = c[0] - x,
      ey = c[1] - y,
      ez = c[2] - z;
    const nz = dx * ey - dy * ex;
    if (nz <= 0.001) return;
    const nx = dy * ez - dz * ey,
      ny = dz * ex - dx * ez;
    const length = Math.hypot(nx, ny, nz);
    const key = (0.52 * nx - 0.82 * ny + 0.24 * nz) / length;
    const rim = (1 - nz / length) ** 3;
    const light = Math.max(0, 0.38 + 0.67 * key) + rim * 0.94;
    const i = Math.min(40, Math.round(40 * power * light));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.closePath();
    ctx.fillStyle = shades[i];
    ctx.fill();
    ctx.strokeStyle = shades[Math.min(40, i + 6)];
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  function path(points: Point[]) {
    ctx.beginPath();
    for (const p of points) {
      const [x, y] = project(p);
      ctx.lineTo(x, y);
    }
  }

  function panel(points: Point[], paint: string) {
    path(points);
    ctx.fillStyle = paint;
    ctx.fill();
  }

  function line(points: Point[], width: number, paint: string) {
    path(points);
    ctx.lineWidth = width;
    ctx.strokeStyle = paint;
    ctx.stroke();
  }

  function body(hip: Point, shoulder: Point, head: Point, lean: number) {
    solid(hip, shoulder, torso);
    solid(
      shoulder,
      head,
      [
        [0, 7],
        [1, 6],
      ],
      0.72,
    );
    solid(bone(head, -14, lean), bone(head, 14, lean), skull, 1.14);
  }

  function limbs(near: boolean) {
    const power = near ? 1 : 0.66;
    return {
      leg(hip: Point, knee: Point, ankle: Point, toe: Point) {
        solid(hip, knee, thigh, power);
        solid(knee, ankle, calf, power);
        solid(ankle, toe, shoe, power * 1.2);
      },
      arm(shoulder: Point, elbow: Point, hand: Point) {
        solid(shoulder, elbow, upper, power);
        solid(elbow, hand, fore, power);
      },
    };
  }
  return { solid, line, panel, body, limbs, shadow, gleam, color, glow };
}
type Figure = ReturnType<typeof sculpture>;

// Periodic cubic interpolation keeps velocity continuous at the loop seam.
function sampleCycle(turn: number, keys: number[], rotation = 0) {
  const x = fraction(turn) * keys.length;
  const u = fraction(x);
  const at = (i: number) => {
    const k = Math.floor(x) + i;
    return keys[(k + keys.length) % keys.length] + rotation * Math.floor(k / keys.length);
  };
  const a = at(-1),
    b = at(0),
    c = at(1),
    d = at(2);
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

function cycle(turn: number, degrees: number[], rotation = 0) {
  return (sampleCycle(turn, degrees, rotation) * Math.PI) / 180;
}

// The thigh and shin are each 44 units long. Solve for the forward knee
// so the ankle can follow either a ground contact or a moving pedal.
function kneeFor(hip: Point, ankle: Point) {
  const dx = ankle[0] - hip[0],
    dy = ankle[1] - hip[1];
  const bend = Math.atan2(dy, dx) - Math.acos(Math.min(1, Math.hypot(dx, dy) / 88));
  return bone(hip, 44, bend);
}

// One stride, starting at touchdown. During stance the sole rolls from
// midfoot to toe on y = 88. Then the heel folds up before the knee drives through.
const ankleX = [14, 0, -14, -27, -38, -51, -61, -61, -51, -36, -21, -5, 13, 31, 38, 29];
const ankleY = [82, 82, 81, 78, 74, 66, 53, 34, 20, 19, 25, 34, 44, 53, 62, 75];
const footPitch = [5, 4, 10, 22, 44, 65, 83, 100, 107, 103, 87, 68, 43, 21, 5, 0];

function run(f: Figure, turn: number) {
  // Keep the head stacked over the shoulders and carry the hips forward.
  // The pelvis is lowest at midstance, highest in flight.
  const hip: Point = [0, -2.7 + 4.1 * cos(2 * tau * (turn - 0.125)), 0];
  const shoulder = move(hip, 9, -51);
  for (const side of [-1, 1]) {
    const u = turn + (side < 0 ? 0.5 : 0);
    const drive = cos(tau * (u + 0.19));
    const { leg, arm } = f.limbs(side > 0);
    if (side > 0) f.body(hip, shoulder, move(shoulder, 6, -21), 1.63);
    const joint = move(hip, 2.5 * drive, 0, side * 8);
    const ankle: Point = [sampleCycle(u, ankleX), sampleCycle(u, ankleY), joint[2]];
    leg(joint, kneeFor(joint, ankle), ankle, bone(ankle, 20, cycle(u, footPitch)));
    // A compact opposing arm swing, opening the elbow as it moves back.
    const socket = move(shoulder, -4.5 * drive, 1, side * 18);
    const elbow = bone(socket, 32, 1.87 + 0.85 * drive);
    const forearm = -0.12 + 1.18 * drive + 0.2 * drive ** 2;
    arm(socket, elbow, bone(elbow, 34, forearm));
  }
}

function wheel(f: Figure, hub: Point, phase: number, tt: boolean, rear: boolean) {
  const rim = (u: number, radius = 35) => bone(hub, radius, u * tau + phase * 3);
  const circle = Array.from({ length: 49 }, (_, i) => rim(i / 48));
  if (tt && rear) {
    // Radial facets on the solid rear disc turn with the wheel.
    for (let i = 0; i < 48; i += 4) {
      f.panel([hub, ...circle.slice(i, i + 5)], mix(f.shadow, f.color, (i % 24) / 42));
    }
  } else {
    for (let i = 0; i < 8; i++) f.line([hub, rim(i / 8)], 1.4, alpha(f.color, 0.56));
    if (tt)
      f.line(
        Array.from({ length: 49 }, (_, i) => rim(i / 48, 30)),
        9,
        f.shadow,
      );
  }
  f.line(circle, 7, f.shadow);
  f.line(circle, 3.5, f.color);
  f.line(circle.slice(0, 9), 2.5, f.gleam);
  f.line(circle.slice(24, 33), 2.5, f.gleam);
}

function ride(f: Figure, turn: number, tt: boolean) {
  const phase = turn * tau;
  const crank: Point = [-10, 46, 0],
    seat: Point = [tt ? -19 : -29, -20, 0];
  const rear: Point = [-53, 42, 0],
    front: Point = [53, 42, 0];
  const bars: Point = [41, tt ? -6 : -14, 0];
  // The steeper TT seat tube brings the hips forward over the crank.
  const hip = move(seat, 0, -6 + (tt ? 0.35 : 0.65) * sin(2 * phase));
  const shoulder = move(hip, tt ? 52 : 47, tt ? -9 : -22, (tt ? 1 : 4) * sin(phase));
  for (const side of [-1, 1]) {
    const { arm, leg } = f.limbs(side > 0);
    if (side > 0) {
      wheel(f, rear, phase, tt, true);
      wheel(f, front, phase, tt, false);
      const frame = [seat, crank, rear, move(seat, 3, 13), bars, crank];
      f.line(frame, tt ? 9 : 6, f.color);
      f.line(frame, 2, f.gleam);
      f.line([front, bars], tt ? 8 : 5, f.color);
      f.line([move(seat, -10, 0), move(seat, 10, 0)], 4, f.gleam);
      if (tt) {
        f.line([move(bars, -10, -1), bars, move(bars, 22, -7), move(bars, 28, -16)], 5, f.gleam);
        f.line([move(bars, -15, -1), move(bars, -4, -1)], 6, f.color);
      } else {
        f.line([bars, move(bars, 13, -2), move(bars, 16, 5), move(bars, 12, 12), move(bars, 5, 13)], 5, f.gleam);
      }
      const head = move(shoulder, tt ? 19 : 17, tt ? -7 : -12);
      f.body(hip, shoulder, head, tt ? 0.73 : 1.07);
      f.solid(move(head, tt ? -32 : -15, -14), move(head, 15, -5), helmet, 1.18);
    }
    const angle = phase + (side < 0 ? Math.PI : 0);
    const pedal = bone(move(crank, 0, 0, side * 11), 17, angle);
    const pitch = 0.31 + 0.17 * sin(angle - 0.8);
    const ankle = bone(pedal, -13, pitch);
    const joint = move(hip, 0, 0, side * 9);
    f.line([crank, pedal], 4, f.gleam);
    leg(joint, kneeFor(joint, ankle), ankle, bone(pedal, 7, pitch));
    const socket = move(shoulder, 0, 0, side * 18);
    if (tt) {
      // Narrow elbows braced on the pads, wrists lifted along the extensions.
      arm(socket, move(bars, -10, -6, side * 9), move(bars, 26, -16, side * 5));
    } else {
      arm(socket, move(socket, 3, 30), move(bars, 12, 10, side * 18));
    }
  }
}

function swim(f: Figure, turn: number) {
  const hip: Point = [-24, 6, 0],
    shoulder: Point = [30, 2, 0];
  for (const side of [-1, 1]) {
    const u = turn + (side < 0 ? 0.5 : 0);
    const { leg, arm } = f.limbs(side > 0);
    const roll = 0.68 * cos(tau * (u - 0.14));
    if (side > 0) f.body(hip, shoulder, move(shoulder, 23, -10), 0.49);
    // A compact six-beat kick travels from hip to pointed toes.
    const joint = move(hip, 0, -5 * sin(roll), side * 8);
    const kick = u * tau * 3;
    const knee = bone(joint, 44, Math.PI - 0.08 + 0.16 * sin(kick));
    const ankle = bone(knee, 43, Math.PI + 0.22 * sin(kick - 0.86));
    leg(joint, knee, ankle, bone(ankle, 20, Math.PI - 0.12 + 0.2 * sin(kick - 1.23)));
    // Rotate out for a high-elbow recovery, reach over the surface, then
    // catch with the forearm vertical before pushing back past the hip.
    const socket = move(shoulder, 6 * cos(tau * (u - 0.43)), -19 * sin(roll), side * 19 * cos(roll));
    const recovery = side * Math.max(0, cos(tau * (u - 0.16))) ** 2;
    const lift = 15 * recovery;
    const angle = cycle(u, [-147, -116, -69, -19, 0, 9, 26, 57, 118, 173], 360);
    const elbow = bone(move(socket, 0, 0, lift), Math.sqrt(35 ** 2 - lift ** 2), angle);
    const reach = cycle(u, [159, 119, 68, 29, 6, 35, 84, 105, 145, 177]);
    const sweep = 22 * recovery;
    arm(socket, elbow, bone(move(elbow, 0, 0, sweep), Math.sqrt(39 ** 2 - sweep ** 2), reach));
  }
  for (let i = 0; i < 4; i++) {
    const points = Array.from({ length: 41 }, (_, j): Point => [
      -134 + j * 6.3,
      4 + i * 6 + 4 * sin(j * 0.86 + turn * tau * 4 + i),
      18 + i * 8,
    ]);
    f.line(points.slice(i * 2, 41 - i * 3), 4.5 - i * 0.8, alpha(i ? f.color : f.gleam, 0.92 - i * 0.2));
  }
}

export function paintAthlete(
  ctx: Brush,
  t: Theme,
  kind: PrismModel['tracks'][number]['athlete'],
  frame: number,
  color: string,
) {
  if (kind === 'other' || kind === 'transition') return;
  ctx.save();
  ctx.translate(884, 412);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const f = sculpture(ctx, t, color);
  // Time is relative to the closing still. Keep the same pose there at every story length.
  const seconds = frame / FPS;
  if (kind !== 'swim') {
    // Short, tapering streaks echo the illuminated edge of the route.
    for (let i = 0; i < 3; i++) {
      const u = fraction(seconds * 2 + i / 3);
      const x = (kind === 'run' ? -27 : -49) - 48 * u;
      const y = -33 + i * 21;
      const streak = ctx.createLinearGradient(x - 58, 0, x, 0);
      streak.addColorStop(0, alpha(color, 0));
      streak.addColorStop(1, alpha(f.gleam, 0.78 * sin(Math.PI * u)));
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.moveTo(x - 58, y);
      ctx.lineTo(x, y - 2);
      ctx.lineTo(x, y + 2);
      ctx.fill();
    }
  }
  if (kind === 'swim') swim(f, seconds * 0.9 + 0.08);
  else if (kind === 'bike' || kind === 'tt') {
    if (kind === 'tt') ctx.translate(0, -9);
    ctx.scale(1.16, 1.16);
    ride(f, seconds * 1.65 + 0.04, kind === 'tt');
  } else {
    ctx.scale(1.06, 1.06);
    run(f, seconds * 1.7 + 0.85);
  }
  f.glow();
  ctx.restore();
}
