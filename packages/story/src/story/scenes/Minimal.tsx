// Lap views as flat line figures: one ink, one accent, a plain background and a
// single line underneath that fills lap by lap as the session plays. The figures are the sport icons'
// own (core/sportIcons.ts) at story size, with every stroke as thick as the icons' scaled up.

import { useMemo } from 'react';
import {
  ICON_STROKE,
  INDOOR_RIDE_BOX,
  RIDER_FRONT_WHEEL,
  RIDER_HEAD,
  RIDER_BARS,
  RIDER_CHAINSTAY,
  RIDER_FORK,
  TRAINER_FLYWHEEL,
  TRAINER_HOUSING,
  riderLine,
  runnerPose,
  swimmerPose,
} from '@endou/core/sportIcons';
import { sessionFrame, type LapTimeline } from '@endou/core/story/lapTimeline';
import {
  lapMotion,
  lineDrift,
  minimalRideMotion,
  motionFrame as at,
  rideLines,
  speedOf,
} from '@endou/core/story/lapMotion';
import type { Series } from '@endou/core/story/ride';
import { alpha, luminance, mix, type Theme } from '@endou/core/story/themes';
import { WIDTH } from '@endou/core/story/timeline';
import { SIDE, useTheme } from '../ui';

/** The lap line under every scene. */
const LINE_Y = 1150;
const LINE_X0 = SIDE + 8;
const LINE_X1 = WIDTH - SIDE - 8;

const weight = (t: Theme) => t.line?.weight ?? 9;
const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Where on the lap line a frame falls: laps take the width their screen time takes. */
function lineX(tl: LapTimeline, frame: number): number {
  const f0 = tl.frames[0];
  const f1 = tl.frames[tl.frames.length - 1];
  const u = Math.min(1, Math.max(0, (frame - f0) / (f1 - f0 || 1)));
  return LINE_X0 + u * (LINE_X1 - LINE_X0);
}

/** The session as one line: finished laps in the accent, the rest faint, rests thinner. */
function LapLine({ tl, frame }: { tl: LapTimeline; frame: number }) {
  const t = useTheme();
  const w = Math.max(4, weight(t) * 0.8);
  const now = lineX(tl, sessionFrame(frame, tl));
  const dash =
    t.line?.ground === 'dashed' ? `${w * 2.2} ${w * 1.8}` : t.line?.ground === 'dots' ? `0.1 ${w * 2.2}` : undefined;
  return (
    <g>
      {tl.laps.map((lap, i) => {
        const a = lineX(tl, tl.frames[i]) + (i ? 5 : 0);
        const b = lineX(tl, tl.frames[i + 1]) - 5;
        if (b <= a) return null;
        const lw = lap.role === 'rest' ? w * 0.45 : w;
        const done = Math.min(b, Math.max(a, now));
        return (
          <g key={i}>
            <path
              d={`M${a} ${LINE_Y}H${b}`}
              {...round}
              stroke={alpha(t.ink, 0.2)}
              strokeWidth={lw}
              strokeDasharray={dash}
            />
            {done > a && (
              <path
                d={`M${a} ${LINE_Y}H${done}`}
                {...round}
                stroke={lap.role === 'main' ? t.accent : t.ink}
                strokeWidth={lw}
                strokeDasharray={dash}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

/** How much bigger than the icon grid the indoor ride is drawn; every scene's strokes match its weight. */
const RIDE_SCALE = 2.3;
const STROKE_PX = ICON_STROKE * RIDE_SCALE;
/** Round-ended icon lines for a figure drawn at `scale`, as thick on screen as the ride's. */
const icon = (scale: number) => ({ ...round, strokeWidth: STROKE_PX / scale });
const deg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Streaks trailing behind a figure that faces right, starting at `x` and drifting back from it: quicker,
 * longer and stronger the higher `strength` (0 to 1), and gone at 0. `travel` adds up `linesStep`.
 */
function SpeedLines({ x, rows, travel, strength }: { x: number; rows: number[]; travel: number; strength: number }) {
  const t = useTheme();
  if (strength <= 0.01) return null;
  const len = 40 + 50 * strength;
  return (
    <g>
      {rows.map((y, k) => {
        const u = lineDrift(travel, k, rows.length);
        return (
          <path
            key={k}
            d={`M${x - u * 160} ${y}h${-len}`}
            {...round}
            stroke={t.ink}
            strokeOpacity={(1 - u) * 0.45 * strength}
            strokeWidth={weight(t) * 0.7}
          />
        );
      })}
    </g>
  );
}

/** The run icon's runner, `scale` times the grid, hip at `x`, the lower foot standing on `ground`. */
function Runner({
  x,
  ground,
  scale,
  phase,
  stride,
}: {
  x: number;
  ground: number;
  scale: number;
  phase: number;
  stride: number;
}) {
  const t = useTheme();
  // On the grid the feet stand on 240; the hip sits at 112 across.
  const pose = runnerPose(phase, stride, 240 - ICON_STROKE / 2);
  const line = icon(scale);
  return (
    <g transform={`translate(${x - 112 * scale} ${ground - 240 * scale}) scale(${scale})`}>
      {pose.lines.map((d, i) => (
        <path key={i} d={d} {...line} stroke={t.ink} />
      ))}
      <circle cx={pose.head.x} cy={pose.head.y} r={pose.head.r} {...line} stroke={t.ink} />
    </g>
  );
}

/** Where the runner's hip goes so the figure (about 36 to 216 across the grid) is centred on screen. */
const runnerX = (scale: number) => WIDTH / 2 - 14 * scale;

/** The runner with its speed lines, centred, the lower foot on `ground`. */
function RunnerInPlace({
  motion,
  frame,
  ground,
  scale,
}: {
  motion: ReturnType<typeof lapMotion>;
  frame: number;
  ground: number;
  scale: number;
}) {
  const f = at(frame);
  const x = runnerX(scale);
  // Rows at the torso and hip, on the grid's 96, 136 and 176.
  const rows = [96, 136, 176].map((y) => ground - (240 - y) * scale);
  return (
    <g>
      <SpeedLines x={x - 96 * scale} rows={rows} travel={motion.travel[f]} strength={speedOf(motion.pace[f])} />
      <Runner x={x} ground={ground} scale={scale} phase={motion.turns[f] * Math.PI * 2} stride={motion.pace[f]} />
    </g>
  );
}

/** Track laps: the runner stays in the middle on the lap line, running harder on faster laps and walking the rests. */
export function MinimalRun({ frame, tl }: { frame: number; tl: LapTimeline }) {
  const t = useTheme();
  const motion = useMemo(() => lapMotion(tl), [tl]);
  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <RunnerInPlace motion={motion} frame={frame} ground={LINE_Y - weight(t) / 2 - 6} scale={1.9} />
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

// The treadmill on the runner's grid: a belt loop under the feet and the upright with its handlebar in front.
const BELT = 'M28 264H220A16 16 0 0 1 220 296H28A16 16 0 0 1 28 264Z';
const UPRIGHT = 'M234 276L254 138M238 130H270';
const MILL_SCALE = 2.1;
const MILL_X = runnerX(MILL_SCALE) - 112 * MILL_SCALE;
const MILL_Y = 1080 - 304 * MILL_SCALE;

/** Indoor run: the run icon's runner in the middle, on a belt that runs back under the feet at the runner's pace. */
export function MinimalTreadmill({ frame, tl }: { frame: number; tl: LapTimeline }) {
  const t = useTheme();
  const motion = useMemo(() => lapMotion(tl), [tl]);
  const line = icon(MILL_SCALE);
  const dash = 14;
  const gap = 22 + (line.strokeWidth - ICON_STROKE);
  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <g transform={`translate(${MILL_X} ${MILL_Y}) scale(${MILL_SCALE})`}>
        <path d={UPRIGHT} {...line} stroke={t.ink} />
        {/* The belt: pills that slide back along the top. */}
        <path
          d={BELT}
          {...line}
          stroke={t.accent}
          strokeDasharray={`${dash} ${gap}`}
          strokeDashoffset={motion.belt[at(frame)]}
        />
      </g>
      <RunnerInPlace
        motion={motion}
        frame={frame}
        ground={MILL_Y + (264 - line.strokeWidth / 2) * MILL_SCALE}
        scale={MILL_SCALE}
      />
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

// The indoor ride is the indoor-ride icon at story size: same drawing, strokes and all.
const [BOX_X0, , BOX_X1, BOX_Y1] = INDOOR_RIDE_BOX;
const RIDE_X = WIDTH / 2 - ((BOX_X0 + BOX_X1) / 2) * RIDE_SCALE;
const RIDE_Y = 1080 - BOX_Y1 * RIDE_SCALE;
const FLY = TRAINER_FLYWHEEL;
const FLY_ROUND = 2 * Math.PI * FLY.r;
/**
 * Indoor ride: the icon's rider on a direct-drive trainer, the front wheel on the floor, pedalling faster
 * when the power climbs; the flywheel in the trainer spins with the cranks, geared up.
 */
export function MinimalRide({
  frame,
  tl,
  series,
  resting,
}: {
  frame: number;
  tl: LapTimeline;
  series: Series;
  resting: boolean;
}) {
  const t = useTheme();
  const motion = useMemo(() => minimalRideMotion(tl, series), [tl, series]);
  const f = at(frame);
  // The icon's pose has the foot at the bottom of the crank.
  const crank = Math.PI / 2 + motion.turns[f] * Math.PI * 2;
  const line = { ...round, strokeWidth: ICON_STROKE };

  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <SpeedLines
        x={RIDE_X - 20}
        rows={[760, 830, 900]}
        travel={motion.travel[f]}
        strength={rideLines(motion.effort[f], resting)}
      />
      <g transform={`translate(${RIDE_X} ${RIDE_Y}) scale(${RIDE_SCALE})`}>
        <path d={TRAINER_HOUSING} {...line} fill={t.ink} stroke={t.ink} />
        <path d={RIDER_CHAINSTAY} {...line} stroke={t.ink} />
        <circle
          cx={FLY.x}
          cy={FLY.y}
          r={FLY.r}
          fill="none"
          stroke={t.accent}
          strokeWidth={ICON_STROKE}
          strokeDasharray={`${FLY_ROUND * 0.72} ${FLY_ROUND * 0.28}`}
          transform={`rotate(${deg(crank * 2.5)} ${FLY.x} ${FLY.y})`}
        />
        <path d={riderLine(crank)} {...line} stroke={t.ink} />
        <path d={RIDER_BARS} {...line} stroke={t.ink} />
        <path d={RIDER_FORK} {...line} stroke={t.ink} />
        <path d={RIDER_HEAD} {...line} stroke={t.ink} />
        <path d={RIDER_FRONT_WHEEL} {...line} stroke={t.accent} />
      </g>
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

// The swim: water from the left edge to a pool wall on the right, one rolling blue surface line, the water
// a tint under it that fades out with depth, and the swimmer in the middle, never reaching the wall.
const SURFACE = 930;
const SWIM_SCALE = 1.6;
/** The swimmer's and the wall's lines; the surface line is drawn a little thinner. */
const SWIM_STROKE = ICON_STROKE * SWIM_SCALE;
const SURFACE_STROKE = SWIM_STROKE * 0.7;
/** On the swimmer's grid: where the water is, and the figure's middle across (toes to the reaching hand). */
const SWIM_SURFACE = 200;
const SWIM_MID = 106;
/** The water's tint: bands under the surface, each fainter, so it fades out instead of ending on an edge. */
const DEPTH_BANDS = 9;
const BAND = 20;
/**
 * The pool wall: its centreline as far in from the right edge as the lap line, the deck this far above the
 * water and running off the right edge; under the water it fades out with the tint, in this many steps.
 */
const WALL_X = WIDTH - SIDE;
const DECK = 64;
const WALL_STEPS = 36;
/** Where the water stops, at the wall's inner face. */
const WATER_X1 = WALL_X - SWIM_STROKE / 2;

/**
 * Pool swim: the swim icon's swimmer doing freestyle in the middle of the pool, heading for the wall ahead
 * as the water drifts back past it; faster strokes and speed lines on faster laps, an easy stroke on rests.
 */
export function MinimalSwim({ frame, tl }: { frame: number; tl: LapTimeline }) {
  const t = useTheme();
  const motion = useMemo(() => lapMotion(tl), [tl]);
  const f = at(frame);
  const line = { ...round, strokeWidth: ICON_STROKE };
  const water = t.line?.water ?? (luminance(t.bg) > 0.4 ? '#1f7fd1' : '#4fb3ff');
  // Whatever is under the water shows through it, paler.
  const submerged = mix(t.ink, t.bg, 0.55);

  // One surface line, rolling back past the swimmer as it goes, from the left edge to the wall.
  const drift = motion.water[f];
  const wave = (x: number) => 5 * Math.sin(x / 34 + drift);
  let surface = '';
  for (let x = 0; x < WATER_X1; x += 8) surface += `${surface ? 'L' : 'M'}${x} ${(SURFACE + wave(x)).toFixed(1)}`;
  surface += `L${WATER_X1} ${(SURFACE + wave(WATER_X1)).toFixed(1)}`;
  const top = `${surface}L${WATER_X1} ${SURFACE + BAND}H0Z`;
  const tint = (k: number) => 0.12 * (1 - k / DEPTH_BANDS);
  // The wall under the water, in opaque steps from the submerged ink to the page, so the steps can overlap.
  const step = (BAND * DEPTH_BANDS) / WALL_STEPS;

  const cx = WIDTH / 2;
  const pose = swimmerPose(motion.stroke[f], SWIM_SURFACE);
  const place = `translate(${cx} ${SURFACE + wave(cx) * 0.6}) scale(${SWIM_SCALE}) translate(${-SWIM_MID} ${-SWIM_SURFACE})`;
  // The toes reach about 39 behind the grid's 0.
  const tail = cx - (SWIM_MID + 39) * SWIM_SCALE - 16;

  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <path d={top} fill={alpha(water, tint(0))} />
      {Array.from({ length: DEPTH_BANDS - 1 }, (_, k) => (
        <rect
          key={k}
          x={0}
          y={SURFACE + BAND * (k + 1)}
          width={WATER_X1}
          height={BAND}
          fill={alpha(water, tint(k + 1))}
        />
      ))}
      {Array.from({ length: WALL_STEPS }, (_, k) => (
        <path
          key={k}
          d={`M${WALL_X} ${SURFACE + step * k}v${step + 1}`}
          fill="none"
          stroke={mix(submerged, t.bg, k / WALL_STEPS)}
          strokeWidth={SWIM_STROKE}
        />
      ))}
      <SpeedLines
        x={tail}
        rows={[SURFACE - 46, SURFACE + 34, SURFACE + 70]}
        travel={motion.travel[f]}
        strength={speedOf(motion.pace[f])}
      />
      <g transform={place}>
        {pose.under.map((d, i) => (
          <path key={i} d={d} {...line} stroke={submerged} />
        ))}
      </g>
      <path d={surface} {...round} strokeWidth={SURFACE_STROKE} stroke={water} />
      {/* The deck, from off the right edge to the top of the wall, and the wall down to the water. */}
      <path
        d={`M${WIDTH + SWIM_STROKE} ${SURFACE - DECK}H${WALL_X}V${SURFACE}`}
        {...round}
        strokeWidth={SWIM_STROKE}
        stroke={t.ink}
      />
      <g transform={place}>
        <path d={pose.body} {...line} stroke={t.ink} />
        {pose.over.map((d, i) => (
          <path key={i} d={d} {...line} stroke={t.ink} />
        ))}
        <circle cx={pose.head.x} cy={pose.head.y} r={pose.head.r} {...line} fill={t.bg} stroke={t.ink} />
      </g>
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}
