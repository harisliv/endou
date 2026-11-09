// Sport icons as plain path data on a 256 grid, shared by the activity list and the story's lap views:
// the indoor ride draws the same rider and trainer and turns the crank, and the treadmill and pool move
// the runner and swimmer traced from the run and swim icons.
// Preview sheet: docs/design/activity-icons/icons.html.
//
// The run, swim and rider figures are Phosphor's person-simple-run, -swim and -bike (regular weight):
// MIT License, Copyright (c) 2023 Phosphor Icons, https://github.com/phosphor-icons/core

export type Sport = 'run' | 'bike' | 'swim';

export type SportIconName =
  | 'run'
  | 'track-run'
  | 'bike'
  | 'bike-indoor'
  | 'swim'
  | 'pool-swim'
  | 'duathlon'
  | 'triathlon'
  | 'other';

/** Every icon's stroke width on the 256 grid. */
export const ICON_STROKE = 16;

/**
 * One piece of an icon. `line` is stroked, `solid` filled and stroked, and `outline` is one of
 * Phosphor's filled outlines, which is stroked as well only when its icon is scaled down, to keep the
 * weight. `sport` overrides the icon's colour, for the multisport rings.
 */
export type IconMark = { d: string; kind: 'line' | 'solid' | 'outline'; dash?: string; sport?: Sport };

/** An icon's marks, drawn inside a translate-then-scale; strokes are `ICON_STROKE / scale` wide. */
export type IconGlyph = { marks: IconMark[]; x: number; y: number; scale: number };

const RUN =
  'M152,88a32,32,0,1,0-32-32A32,32,0,0,0,152,88Zm0-48a16,16,0,1,1-16,16A16,16,0,0,1,152,40Zm67.31,100.68c-.61.28-7.49,3.28-19.67,3.28-13.85,0-34.55-3.88-60.69-20a169.31,169.31,0,0,1-15.41,32.34,104.29,104.29,0,0,1,31.31,15.81C173.92,186.65,184,207.35,184,232a8,8,0,0,1-16,0c0-41.7-34.69-56.71-54.14-61.85-.55.7-1.12,1.41-1.69,2.1-19.64,23.8-44.25,36.18-71.63,36.18A92.29,92.29,0,0,1,31.2,208,8,8,0,0,1,32.8,192c25.92,2.58,48.47-7.49,67-30,12.49-15.14,21-33.61,25.25-47C86.13,92.35,61.27,111.63,61,111.84A8,8,0,1,1,51,99.36c1.5-1.2,37.22-29,89.51,6.57,45.47,30.91,71.93,20.31,72.18,20.19a8,8,0,1,1,6.63,14.56Z';
const SWIM =
  'M176,104a32,32,0,1,0-32-32A32,32,0,0,0,176,104Zm0-48a16,16,0,1,1-16,16A16,16,0,0,1,176,56Zm46.16,129.24a8,8,0,0,1-1,11.26c-17.36,14.39-32.86,19.5-47,19.5-18.58,0-34.82-8.82-49.93-17-25.35-13.76-47.24-25.65-79.07.74a8,8,0,1,1-10.22-12.31c40.17-33.29,70.32-16.93,96.93-2.49,25.35,13.77,47.24,25.65,79.07-.74A8,8,0,0,1,222.16,185.24ZM34.89,147.42a8,8,0,1,0,10.22,12.31c31.83-26.38,53.72-14.5,79.07-.74,15.11,8.2,31.35,17,49.93,17,14.14,0,29.64-5.11,47-19.5a8,8,0,1,0-10.22-12.31,75.79,75.79,0,0,1-19.28,12.06l-53.84-53.82A103.34,103.34,0,0,0,64.24,72H40a8,8,0,0,0,0,16H64.24a87.66,87.66,0,0,1,41.88,10.56L76.49,128.17C63.82,129.35,50.07,134.84,34.89,147.42Zm91.57-33.67,46.13,46.12c-14-.43-26.88-7.39-40.77-14.93-10.75-5.84-22.09-12-34.42-15.05l22.26-22.26A87.14,87.14,0,0,1,126.46,113.75Z';

type Pt = { x: number; y: number };
export type Ring = Pt & { r: number };

const ring = ({ x, y, r }: Ring) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const polyline = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${+p.x.toFixed(2)} ${+p.y.toFixed(2)}`).join('');

// The rider's centrelines, traced from person-simple-bike. The leg runs hip, knee, foot, with the foot
// on a crank round the bottom bracket; in the icon the foot is at the bottom of the crank.
// The hands sit a little higher than Phosphor's, on the hoods of drop bars, so the drops clear the wheel.
const HAND = { x: 192, y: 100 };
const ELBOW = { x: 152, y: 100 };
const SHOULDER = { x: 120, y: 80 };
const HIP = { x: 88, y: 112 };
const BB = { x: 128, y: 176 };
const CRANK = 24;
const KNEE = { x: 128, y: 152 };
const THIGH = Math.hypot(KNEE.x - HIP.x, KNEE.y - HIP.y);
const SHIN = BB.y + CRANK - KNEE.y;
const HEAD: Ring = { x: 164, y: 52, r: 20 };
export const RIDER_WHEELS: [Ring, Ring] = [
  { x: 56, y: 176, r: 32 },
  { x: 200, y: 176, r: 32 },
];
/** The fork, from the stem under the bars down to the front hub. */
export const RIDER_FORK = polyline([{ x: HAND.x - 14, y: HAND.y }, RIDER_WHEELS[1]]);

/** The rider's body and leg as one line, with the crank at `angle` (π/2 puts the foot at the bottom). */
export function riderLine(angle = Math.PI / 2): string {
  const foot = { x: BB.x + CRANK * Math.cos(angle), y: BB.y + CRANK * Math.sin(angle) };
  const dx = foot.x - HIP.x;
  const dy = foot.y - HIP.y;
  const d = Math.min(Math.hypot(dx, dy), (THIGH + SHIN) * 0.995);
  // The knee bends forward, towards the bars.
  const a = Math.atan2(dy, dx) - Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
  const knee = { x: HIP.x + THIGH * Math.cos(a), y: HIP.y + THIGH * Math.sin(a) };
  return polyline([HAND, ELBOW, SHOULDER, HIP, knee, foot]);
}
export const RIDER_HEAD = ring(HEAD);
/** Road drop bars, side on: from the hand on the hood forward, then round and down into the drop. */
export const RIDER_BARS = `M${HAND.x} ${HAND.y}H${HAND.x + 8}A11 11 0 0 1 ${HAND.x + 8} ${HAND.y + 22}`;

// The trainer: a direct-drive trainer in place of the rear wheel, its housing hanging from the rear axle
// to the floor, and the front wheel standing on the same floor. `RIDE_GROUND` is where the strokes of
// things on the floor are centred; their outer edges touch the floor at `RIDE_GROUND + ICON_STROKE / 2`.
const [REAR, FRONT] = RIDER_WHEELS;
export const RIDER_FRONT_WHEEL = ring(FRONT);
export const RIDE_GROUND = FRONT.y + FRONT.r;
export const TRAINER_HOUSING = `M${REAR.x - 12} ${REAR.y - 8}H${REAR.x + 12}L${REAR.x + 36} ${RIDE_GROUND}H${REAR.x - 44}Z`;
/** The chainstay from the trainer's axle to the cranks. No saddle: the rider sits on nothing drawn, as in the icon. */
export const RIDER_CHAINSTAY = polyline([REAR, BB]);
/** The flywheel inside the housing; the story spins it in the accent colour. */
export const TRAINER_FLYWHEEL: Ring = { x: REAR.x - 2, y: REAR.y + 16, r: 12 };

/** The indoor ride's bounds on the grid, strokes included: [x0, y0, x1, y1]. */
export const INDOOR_RIDE_BOX = [
  REAR.x - 44 - ICON_STROKE / 2,
  HEAD.y - HEAD.r - ICON_STROKE / 2,
  FRONT.x + FRONT.r + ICON_STROKE / 2,
  RIDE_GROUND + ICON_STROKE / 2,
] as const;

// The runner and the swimmer as centrelines, traced from person-simple-run and -swim so the story can
// move them. Limbs are drawn as one curve through the middle joint, which keeps Phosphor's soft lines.
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const limb = ([a, m, b]: [Pt, Pt, Pt]) => {
  const c = { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
  return `M${+a.x.toFixed(2)} ${+a.y.toFixed(2)}Q${+c.x.toFixed(2)} ${+c.y.toFixed(2)} ${+b.x.toFixed(2)} ${+b.y.toFixed(2)}`;
};

/** The runner's pieces: lines drawn back to front (far leg and arm, body, near leg and arm) and the head. */
export type RunnerPose = { lines: string[]; head: Ring };

const RUN_THIGH = 48;
const RUN_SHIN = 50;
const RUN_UPPER_ARM = 42;
const RUN_FOREARM = 40;
const RUN_TORSO = 56;
const RUN_NECK = 58;
/** Where the runner's hip sits across the grid; the figure spans about 36 to 216 when sprinting. */
const RUN_HIP_X = 112;

/**
 * The runner facing right at stride `phase` (radians), with the lower foot on `ground`. `stride` goes
 * from 0, an easy walk, to 1, the icon's flat-out sprint; anything between is a lighter run.
 */
export function runnerPose(phase: number, stride: number, ground: number): RunnerPose {
  const s = Math.min(1, Math.max(0, stride));
  const leg = (k: number) => {
    const q = phase + k * Math.PI;
    const swing = Math.max(0, Math.cos(q));
    // Thigh angle from vertical (forward is positive) and knee bend: the knee folds most as the leg swings
    // through. Walking, the legs swing less and the standing leg stays straight.
    const a = lerp(0.04 + 0.36 * Math.sin(q), 0.17 + Math.sin(q), s);
    const b = lerp(0.08 + 0.75 * swing ** 2, 0.35 + 0.25 * Math.abs(Math.sin(q)) + swing ** 1.5, s);
    return (hip: Pt): [Pt, Pt, Pt] => {
      const knee = { x: hip.x + RUN_THIGH * Math.sin(a), y: hip.y + RUN_THIGH * Math.cos(a) };
      return [hip, knee, { x: knee.x + RUN_SHIN * Math.sin(a - b), y: knee.y + RUN_SHIN * Math.cos(a - b) }];
    };
  };
  const legs = [leg(0), leg(1)];
  // Drop the hip until the lower foot touches the ground, so the figure never floats.
  const lowest = Math.max(...legs.map((l) => l({ x: 0, y: 0 })[2].y));
  const hip = { x: RUN_HIP_X, y: ground - lowest };
  const lean = lerp(0.06, 0.42, s);
  const shoulder = { x: hip.x + RUN_TORSO * Math.sin(lean), y: hip.y - RUN_TORSO * Math.cos(lean) };
  const arm = (k: number): [Pt, Pt, Pt] => {
    // Each arm swings with the opposite leg.
    const q = phase + (1 - k) * Math.PI;
    // Walking, the arms hang and swing a little, the forearm bending as the arm comes forward.
    const u = lerp(0.1 + 0.4 * Math.sin(q), -0.48 + 1.57 * Math.sin(q), s);
    const e = lerp(0.2 + 0.25 * Math.max(0, Math.sin(q)), 0.66 + 0.15 * Math.sin(q), s);
    const elbow = { x: shoulder.x + RUN_UPPER_ARM * Math.sin(u), y: shoulder.y + RUN_UPPER_ARM * Math.cos(u) };
    return [
      shoulder,
      elbow,
      { x: elbow.x + RUN_FOREARM * Math.sin(u + e), y: elbow.y + RUN_FOREARM * Math.cos(u + e) },
    ];
  };
  const tilt = lean * 0.75;
  return {
    lines: [limb(legs[1](hip)), limb(arm(1)), polyline([hip, shoulder]), limb(legs[0](hip)), limb(arm(0))],
    head: { x: shoulder.x + RUN_NECK * Math.sin(tilt), y: shoulder.y - RUN_NECK * Math.cos(tilt), r: 22 },
  };
}

/**
 * The swimmer's pieces: what is under the water (legs, the pulling arm), the body, the arm coming over, and the
 * head, drawn last and filled with the page so the arm passes behind it.
 */
export type SwimmerPose = { under: string[]; body: string; over: string[]; head: Ring };

/**
 * The swimmer's arm angles through one cycle: [phase, upper arm, forearm], in degrees counterclockwise from
 * pointing forward, unwrapped so each step turns the short way.
 */
const SWIM_ARM: [number, number, number][] = [
  // Over the water: the elbow comes up first with the forearm hanging, then the arm reaches forward.
  [0, 140, 215],
  [0.2, 120, 238],
  [0.4, -12, 338],
  // The pull: the forearm drops straight down early, then the whole arm sweeps back to the hip
  // and lifts out elbow first.
  [0.55, -40, 268],
  [0.8, -110, 228],
  [0.94, -190, 190],
  [1, -220, 215],
];
const SWIM_BONE = 44;
const SWIM_FOOT = 22;

/**
 * The freestyle swimmer facing right, `phase` 0–1 through one arm cycle, lying flat along the
 * surface at `surface`: the head riding on the waterline, the legs kicking just under it, one arm pulling
 * under the water while the other comes over, elbow high.
 */
export function swimmerPose(phase: number, surface: number): SwimmerPose {
  const hip = { x: 78, y: surface + 6 };
  const shoulder = { x: 162, y: surface - 2 };
  const turn = (k: number) => (((phase + k) % 1) + 1) % 1;
  const arms = [0, 0.5].map((k) => {
    const p = turn(k);
    const i = Math.max(0, SWIM_ARM.findIndex(([q]) => q > p) - 1);
    const [p0, a0, f0] = SWIM_ARM[i];
    const [p1, a1, f1] = SWIM_ARM[i + 1];
    const x = (p - p0) / (p1 - p0);
    const u = x * x * (3 - 2 * x);
    const rad = (d: number) => (d * Math.PI) / 180;
    const up = rad(lerp(a0, a1, u));
    const fore = rad(lerp(f0, f1, u));
    const elbow = { x: shoulder.x + SWIM_BONE * Math.cos(up), y: shoulder.y - SWIM_BONE * Math.sin(up) };
    const hand = { x: elbow.x + SWIM_BONE * Math.cos(fore), y: elbow.y - SWIM_BONE * Math.sin(fore) };
    return { d: limb([shoulder, elbow, hand]), over: p < SWIM_ARM[2][0] };
  });
  // A small flutter kick, the legs in turn (one up while the other is down), four kicks to a stroke. Each
  // leg ends in a pointed foot, the toes pointing back and down: nearly in line with the shin as the leg
  // kicks down, dropping further as it comes back up.
  const legs = [0, 1].map((k) => {
    const q = 4 * Math.PI * phase + k * Math.PI;
    const a = Math.PI + 0.14 + 0.2 * Math.sin(q);
    const knee = { x: hip.x + 48 * Math.cos(a), y: hip.y - 48 * Math.sin(a) };
    const b = a - 0.08 - 0.2 * Math.max(0, Math.cos(q));
    const ankle = { x: knee.x + 48 * Math.cos(b), y: knee.y - 48 * Math.sin(b) };
    const c = b + 0.55 - 0.25 * Math.cos(q);
    const toe = { x: ankle.x + SWIM_FOOT * Math.cos(c), y: ankle.y - SWIM_FOOT * Math.sin(c) };
    return `${limb([hip, knee, ankle])}L${+toe.x.toFixed(2)} ${+toe.y.toFixed(2)}`;
  });
  return {
    under: [...legs, ...arms.filter((a) => !a.over).map((a) => a.d)],
    body: polyline([hip, shoulder]),
    over: arms.filter((a) => a.over).map((a) => a.d),
    head: { x: shoulder.x + 34, y: surface - 28 + 2 * Math.sin(phase * 4 * Math.PI), r: 22 },
  };
}

/** Fit content with grid bounds `box` into the icon's 16–240 live area, centred, never enlarged. */
function fit(marks: IconMark[], box: readonly number[]): IconGlyph {
  const [x0, y0, x1, y1] = box;
  const scale = Math.min(1, 224 / Math.max(x1 - x0, y1 - y0));
  return { marks, scale, x: 128 - ((x0 + x1) / 2) * scale, y: 128 - ((y0 + y1) / 2) * scale };
}
const plain = (marks: IconMark[]): IconGlyph => ({ marks, x: 0, y: 0, scale: 1 });

const GLYPHS: Record<SportIconName, IconGlyph> = {
  run: plain([{ d: RUN, kind: 'outline' }]),
  // The runner on a track seen from the side, which reads as a treadmill too.
  'track-run': fit(
    [
      { d: RUN, kind: 'outline' },
      { d: 'M56 264H200A20 20 0 0 1 200 304H56A20 20 0 0 1 56 264Z', kind: 'line' },
    ],
    [24, 24, 232, 312],
  ),
  bike: plain([
    { d: riderLine(), kind: 'line' },
    { d: RIDER_BARS, kind: 'line' },
    { d: RIDER_FORK, kind: 'line' },
    { d: RIDER_HEAD, kind: 'line' },
    ...RIDER_WHEELS.map((w) => ({ d: ring(w), kind: 'line' as const })),
  ]),
  // The rider on a direct-drive trainer: the housing takes the rear wheel's place.
  'bike-indoor': fit(
    [
      { d: TRAINER_HOUSING, kind: 'solid' },
      { d: RIDER_CHAINSTAY, kind: 'line' },
      { d: riderLine(), kind: 'line' },
      { d: RIDER_BARS, kind: 'line' },
      { d: RIDER_FORK, kind: 'line' },
      { d: RIDER_HEAD, kind: 'line' },
      { d: RIDER_FRONT_WHEEL, kind: 'line' },
    ],
    INDOOR_RIDE_BOX,
  ),
  swim: plain([{ d: SWIM, kind: 'outline' }]),
  // The swimmer over a lane rope.
  'pool-swim': fit(
    [
      { d: SWIM, kind: 'outline' },
      { d: 'M44 244H212', kind: 'line', dash: `0 ${168 / 5}` },
    ],
    [32, 40, 224, 252],
  ),
  duathlon: plain([
    { d: ring({ x: 98, y: 128, r: 66 }), kind: 'line', sport: 'run' },
    { d: ring({ x: 158, y: 128, r: 66 }), kind: 'line', sport: 'bike' },
  ]),
  triathlon: plain([
    { d: ring({ x: 128, y: 90, r: 54 }), kind: 'line', sport: 'swim' },
    { d: ring({ x: 93, y: 150, r: 54 }), kind: 'line', sport: 'bike' },
    { d: ring({ x: 163, y: 150, r: 54 }), kind: 'line', sport: 'run' },
  ]),
  other: plain([{ d: 'M32 128H75L107 53L149 203L181 128H224', kind: 'line' }]),
};

export function sportGlyph(name: SportIconName): IconGlyph {
  return GLYPHS[name];
}

export const SPORT_OF: Partial<Record<SportIconName, Sport>> = {
  run: 'run',
  'track-run': 'run',
  bike: 'bike',
  'bike-indoor': 'bike',
  swim: 'swim',
  'pool-swim': 'swim',
};
