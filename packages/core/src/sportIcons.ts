// Sport icons as plain path data on a 256 grid, shared by the activity list and the story's
// indoor ride, which draws the same rider and trainer and only turns the crank.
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
type Ring = Pt & { r: number };

const ring = ({ x, y, r }: Ring) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const polyline = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${+p.x.toFixed(2)} ${+p.y.toFixed(2)}`).join('');

// The rider's centrelines, traced from person-simple-bike. The leg runs hip, knee, foot, with the foot
// on a crank round the bottom bracket; in the icon the foot is at the bottom of the crank.
const HAND = { x: 192, y: 112 };
const ELBOW = { x: 152, y: 112 };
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

// The trainer: a post from the rear hub down to a foot, and a block the front wheel stands on.
const [REAR, FRONT] = RIDER_WHEELS;
const FLOOR = REAR.y + REAR.r + ICON_STROKE / 2 + 32;
const BLOCK_TOP = FRONT.y + FRONT.r + ICON_STROKE;
export const TRAINER_POST = `M${REAR.x} ${REAR.y}V${FLOOR}M${REAR.x - 28} ${FLOOR}H${REAR.x + 28}`;
export const TRAINER_BLOCK = `M${FRONT.x - 22} ${FLOOR}V${BLOCK_TOP}H${FRONT.x + 22}V${FLOOR}Z`;

/** The indoor ride's bounds on the grid, strokes included: [x0, y0, x1, y1]. */
export const INDOOR_RIDE_BOX = [
  REAR.x - REAR.r - ICON_STROKE / 2,
  HEAD.y - HEAD.r - ICON_STROKE / 2,
  FRONT.x + FRONT.r + ICON_STROKE / 2,
  FLOOR + ICON_STROKE / 2,
] as const;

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
    { d: RIDER_HEAD, kind: 'line' },
    ...RIDER_WHEELS.map((w) => ({ d: ring(w), kind: 'line' as const })),
  ]),
  'bike-indoor': fit(
    [
      { d: TRAINER_POST, kind: 'line' },
      { d: TRAINER_BLOCK, kind: 'solid' },
      { d: riderLine(), kind: 'line' },
      { d: RIDER_HEAD, kind: 'line' },
      ...RIDER_WHEELS.map((w) => ({ d: ring(w), kind: 'line' as const })),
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
