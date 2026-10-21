// Lap views as flat line figures: one ink, one accent, a plain background and a
// single line underneath that fills lap by lap as the session plays.

import { useMemo } from 'react';
import { lapFrameState, sessionFrame, type LapTimeline } from '@endou/core/story/lapTimeline';
import { alpha, type Theme } from '@endou/core/story/themes';
import { MAX_FRAMES, FPS, WIDTH } from '@endou/core/story/timeline';
import { SIDE, useTheme } from '../ui';
import type { Series } from './Indoor';
import { joint, rideMotion } from './Room';

type Pt = { x: number; y: number };

/** The lap line under every scene. */
const LINE_Y = 1150;
const LINE_X0 = SIDE + 8;
const LINE_X1 = WIDTH - SIDE - 8;

const path = (...pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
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
        const lw = lap.effort === 'rest' ? w * 0.45 : w;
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
                stroke={lap.effort === 'work' ? t.accent : t.ink}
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

/** Per-frame stride turns for a run: quicker legs on faster laps, standing still on rests. */
function runMotion(tl: LapTimeline) {
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));
  const turns = new Float32Array(MAX_FRAMES + 1);
  const moving = new Float32Array(MAX_FRAMES);
  for (let f = 0; f < MAX_FRAMES; f++) {
    const st = lapFrameState(f, tl);
    const lap = tl.laps[st.lap];
    const rest = lap.effort === 'rest' || st.phase === 'intro' || st.phase === 'totals';
    const e = rest ? 0 : lap.avgSpeed / top;
    moving[f] = rest ? 0 : 1;
    turns[f + 1] = turns[f] + (rest ? 0 : 0.9 + 0.9 * e) / FPS;
  }
  return { turns, moving };
}

/** A side-on runner facing right, placed so the lower foot is on `ground` at `x`. */
function Runner({ x, phase, moving, ground }: { x: number; phase: number; moving: number; ground: number }) {
  const t = useTheme();
  const w = weight(t);
  const thigh = 98;
  const shin = 98;
  const lean = 0.16 * moving;

  const legAt = (k: number, h: Pt) => {
    const p = phase + k * Math.PI;
    const a = moving ? 0.6 * Math.sin(p) : k ? -0.06 : 0.06;
    const b = moving ? 0.15 + 1.35 * Math.max(0, Math.cos(p)) ** 1.4 : 0.02;
    const knee = { x: h.x + thigh * Math.sin(a), y: h.y + thigh * Math.cos(a) };
    const foot = { x: knee.x + shin * Math.sin(a - b), y: knee.y + shin * Math.cos(a - b) };
    return { knee, foot };
  };
  // Drop the hip until the lower foot touches the ground, so the figure never floats.
  const probe = { x, y: 0 };
  const lowest = Math.max(legAt(0, probe).foot.y, legAt(1, probe).foot.y);
  const h = { x, y: ground - lowest - w / 2 };
  const shoulder = { x: h.x + 126 * Math.sin(lean), y: h.y - 126 * Math.cos(lean) };
  const head = { x: shoulder.x + 14 + 8 * moving, y: shoulder.y - 46 };

  const leg = (k: number) => {
    const { knee, foot } = legAt(k, h);
    return path(h, knee, foot, { x: foot.x + 24, y: foot.y });
  };
  const arm = (k: number) => {
    const p = phase + k * Math.PI;
    const u = moving ? -0.75 * Math.sin(p) : 0.08;
    const elbow = { x: shoulder.x + 70 * Math.sin(u), y: shoulder.y + 70 * Math.cos(u) };
    const f = moving ? u + 1.7 : u + 0.2;
    const hand = { x: elbow.x + 62 * Math.sin(f), y: elbow.y + 62 * Math.cos(f) };
    return path(shoulder, elbow, hand);
  };
  return (
    <g>
      <path d={leg(1)} {...round} stroke={t.ink} strokeOpacity={0.4} strokeWidth={w} />
      <path d={arm(1)} {...round} stroke={t.ink} strokeOpacity={0.4} strokeWidth={w} />
      <path d={path(h, shoulder)} {...round} stroke={t.accent} strokeWidth={w * 1.7} />
      <path d={leg(0)} {...round} stroke={t.ink} strokeWidth={w} />
      <path d={arm(0)} {...round} stroke={t.ink} strokeWidth={w} />
      <circle cx={head.x} cy={head.y} r={28} fill={t.ink} />
    </g>
  );
}

/** Track laps: the runner travels along the lap line itself. */
export function MinimalRun({ frame, tl, resting }: { frame: number; tl: LapTimeline; resting: boolean }) {
  const t = useTheme();
  const motion = useMemo(() => runMotion(tl), [tl]);
  const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
  const moving = resting ? 0 : motion.moving[f];
  const x = Math.min(LINE_X1 - 60, Math.max(LINE_X0 + 40, lineX(tl, sessionFrame(frame, tl))));
  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Runner x={x} phase={motion.turns[f] * Math.PI * 2} moving={moving} ground={LINE_Y - weight(t) / 2 - 4} />
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

/** Indoor run: the runner stays put on a belt that moves under them. */
export function MinimalTreadmill({ frame, tl, resting }: { frame: number; tl: LapTimeline; resting: boolean }) {
  const t = useTheme();
  const w = weight(t);
  const motion = useMemo(() => runMotion(tl), [tl]);
  const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
  const moving = resting ? 0 : motion.moving[f];
  const deckY = 1040;
  const x0 = 250;
  const x1 = 790;
  // Belt marks slide back at the runner's stride rate.
  const belt = (motion.turns[f] * 160) % 60;
  const marks: string[] = [];
  for (let x = x1 - 20 - belt; x > x0 + 20; x -= 60) marks.push(`M${x} ${deckY + w * 1.6}h-18`);
  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <path d={`M${x1 - 30} ${deckY}L${x1 + 50} ${720}`} {...round} stroke={t.ink} strokeWidth={w} />
      <path
        d={`M${x1 + 50} ${720}L${x1 - 70} ${860}`}
        {...round}
        stroke={t.ink}
        strokeOpacity={0.55}
        strokeWidth={w * 0.8}
      />
      <rect x={x1 + 4} y={672} width={118} height={58} rx={10} fill="none" stroke={t.ink} strokeWidth={w * 0.8} />
      <path
        d={`M${x1 + 22} 701H${x1 + 22 + 82 * ((lineX(tl, sessionFrame(frame, tl)) - LINE_X0) / (LINE_X1 - LINE_X0))}`}
        {...round}
        stroke={t.accent}
        strokeWidth={w * 0.9}
      />
      <Runner x={500} phase={motion.turns[f] * Math.PI * 2} moving={moving} ground={deckY - w * 0.8} />
      <path d={`M${x0} ${deckY}H${x1}`} {...round} stroke={t.ink} strokeWidth={w * 1.6} />
      <path d={marks.join('')} {...round} stroke={t.ink} strokeOpacity={0.35} strokeWidth={Math.max(3, w * 0.5)} />
      <path
        d={`M${x0 + 40} ${deckY}L${x0 + 20} ${deckY + 54}M${x1 - 40} ${deckY}L${x1 - 20} ${deckY + 54}`}
        {...round}
        stroke={t.ink}
        strokeWidth={w * 0.8}
      />
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

// Bike geometry for the flat rider.
const WHEEL = 100;
const AXLE_Y = 950;
const REAR = { x: 330, y: AXLE_Y };
const FRONT = { x: 706, y: AXLE_Y };
const BB = { x: 482, y: AXLE_Y + 22 };
const SEAT = { x: BB.x - 64, y: BB.y - 214 };
const HEAD_TUBE = { x: FRONT.x - 68, y: AXLE_Y - 186 };
const BAR = { x: HEAD_TUBE.x + 52, y: HEAD_TUBE.y - 6 };
const HIP = { x: SEAT.x - 2, y: SEAT.y - 30 };

/** Indoor ride: a rider spinning on a trainer, pedalling faster when the power climbs. */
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
  const w = weight(t);
  const motion = useMemo(() => rideMotion(tl, series), [tl, series]);
  const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
  const effort = motion.effort[f];
  const crank = motion.turns[f] * Math.PI * 2;
  const pedal = (a: number): Pt => ({ x: BB.x + Math.cos(a) * 48, y: BB.y + Math.sin(a) * 48 });
  const near = pedal(crank);
  const far = pedal(crank + Math.PI);
  const shoulder = { x: HIP.x + 150, y: HIP.y - 96 };
  const head = { x: shoulder.x + 56, y: shoulder.y - 44 };
  const elbow = joint(shoulder, BAR, 84, 86, -1);
  const wheel = motion.turns[f] * 2.6 * Math.PI * 2;
  const ground = AXLE_Y + WHEEL + 18;
  const legs = (p: Pt) => path(HIP, joint(HIP, p, 150, 150, 1), p);

  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      {!resting &&
        [0, 1, 2].map((k) => {
          const u = (((frame * (0.02 + effort * 0.05) + k / 3) % 1) + 1) % 1;
          const x = REAR.x - 60 - u * 160;
          return (
            <path
              key={k}
              d={`M${x} ${760 + k * 70}h-70`}
              {...round}
              stroke={t.ink}
              strokeOpacity={(1 - u) * 0.35 * (0.3 + effort)}
              strokeWidth={w * 0.7}
            />
          );
        })}
      <path
        d={`M${REAR.x} ${REAR.y}V${ground}M${REAR.x - 56} ${ground}h112`}
        {...round}
        stroke={t.ink}
        strokeOpacity={0.55}
        strokeWidth={w * 1.3}
      />
      <path d={`M${FRONT.x - 46} ${ground}h92`} {...round} stroke={t.ink} strokeOpacity={0.55} strokeWidth={w * 1.6} />
      <path d={legs(far)} {...round} stroke={t.ink} strokeOpacity={0.4} strokeWidth={w} />
      {[REAR, FRONT].map((c, i) => (
        <g key={i}>
          <circle cx={c.x} cy={c.y} r={WHEEL} fill="none" stroke={t.ink} strokeWidth={w} />
          {i === 0 && (
            <circle
              cx={c.x + Math.cos(wheel) * (WHEEL - w * 2)}
              cy={c.y + Math.sin(wheel) * (WHEEL - w * 2)}
              r={w * 0.7}
              fill={t.accent}
            />
          )}
        </g>
      ))}
      <path d={path(REAR, BB, SEAT, REAR)} {...round} stroke={t.accent} strokeWidth={w * 1.1} />
      <path d={path(SEAT, HEAD_TUBE, BB)} {...round} stroke={t.accent} strokeWidth={w * 1.1} />
      <path d={path(HEAD_TUBE, FRONT)} {...round} stroke={t.accent} strokeWidth={w * 1.1} />
      <path
        d={`M${HEAD_TUBE.x} ${HEAD_TUBE.y}L${BAR.x} ${BAR.y}q26 4 18 40`}
        {...round}
        stroke={t.ink}
        strokeWidth={w}
      />
      <path d={`M${SEAT.x - 40} ${SEAT.y - 8}h70`} {...round} stroke={t.ink} strokeWidth={w * 1.2} />
      <path d={path(HIP, shoulder)} {...round} stroke={t.ink} strokeWidth={w * 1.7} />
      <path d={path(BB, near)} {...round} stroke={t.ink} strokeWidth={w * 0.8} />
      <path d={legs(near)} {...round} stroke={t.ink} strokeWidth={w} />
      <path d={path(shoulder, elbow, BAR)} {...round} stroke={t.ink} strokeWidth={w} />
      <circle cx={head.x} cy={head.y} r={30} fill={t.ink} />
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}

// The pool seen from the side: one lane, wall to wall.
const POOL_X0 = SIDE + 30;
const POOL_X1 = WIDTH - SIDE - 30;
const SURFACE = 840;
const FLOOR = 1080;
const BODY = 190;
const STROKE_FRAMES = 24;
/** Metres either side of a wall the turn takes. */
const TURN_M = 0.8;

/** Pool swim: a swimmer doing freestyle along one lane and turning at each wall. */
export function MinimalSwim({
  frame,
  tl,
  length,
  dist,
  resting,
}: {
  frame: number;
  tl: LapTimeline;
  length: number;
  dist: number;
  resting: boolean;
}) {
  const t = useTheme();
  const w = weight(t);
  const along = ((dist % (2 * length)) + 2 * length) % (2 * length);
  // Out to the far wall and back; 0 at the near wall, 1 at the far one.
  const u = along <= length ? along / length : 2 - along / length;
  const cx = POOL_X0 + 190 + u * (POOL_X1 - POOL_X0 - 380);
  // At each wall the swimmer turns: the side view narrows to nothing and opens facing back.
  const a = along < TURN_M ? along + 2 * length : along;
  const ease = (x: number) => x * x * (3 - 2 * x);
  let rot = 0;
  if (a >= length - TURN_M && a <= length + TURN_M) rot = Math.PI * ease((a - (length - TURN_M)) / (2 * TURN_M));
  else if (a > length + TURN_M && a < 2 * length - TURN_M) rot = Math.PI;
  else if (a >= 2 * length - TURN_M) rot = Math.PI + Math.PI * ease((a - (2 * length - TURN_M)) / (2 * TURN_M));
  const c = Math.cos(rot);
  const scaleX = Math.sign(c || 1) * Math.max(0.06, Math.abs(c));
  const phase = (frame % STROKE_FRAMES) / STROKE_FRAMES;
  const wave = (x: number) => SURFACE + 6 * Math.sin(x / 40 + frame * 0.15);
  let waves = '';
  for (let x = POOL_X0; x <= POOL_X1; x += 12) waves += `${x === POOL_X0 ? 'M' : 'L'}${x} ${wave(x).toFixed(1)}`;

  const arm = (p: number) => {
    const a = (phase + p) * Math.PI * 2;
    return { x: 66 + 86 * Math.cos(a), y: -10 - 86 * Math.sin(a) };
  };
  const kick = Math.sin(frame * 0.8) * 14;

  return (
    <svg width={WIDTH} height={1300} style={{ position: 'absolute', left: 0, top: 0 }}>
      <path
        d={`M${POOL_X0} ${SURFACE - 40}V${FLOOR}H${POOL_X1}V${SURFACE - 40}`}
        {...round}
        stroke={t.ink}
        strokeWidth={w}
      />
      <path d={waves} {...round} stroke={t.accent} strokeWidth={w * 0.7} />
      {resting ? (
        <g transform={`translate(${u < 0.5 ? POOL_X0 + 60 : POOL_X1 - 60} ${SURFACE + Math.sin(frame * 0.12) * 5})`}>
          <path d={`M0 0V120M0 40L${u < 0.5 ? -40 : 40} 6`} {...round} stroke={t.ink} strokeWidth={w} />
          <circle cx={0} cy={-26} r={26} fill={t.ink} />
          <path d="M-26 -30a26 26 0 0 1 52 0z" fill={t.accent} />
        </g>
      ) : (
        <g transform={`translate(${cx} ${SURFACE + 8}) scale(${scaleX * 1.2} 1.2)`}>
          {[0.5, 0].map((p, i) => {
            const hand = arm(p);
            return (
              <path
                key={i}
                d={`M66 -6L${hand.x} ${hand.y}`}
                {...round}
                stroke={t.ink}
                strokeOpacity={hand.y > 0 ? 0.4 : 1}
                strokeWidth={w}
              />
            );
          })}
          <path d={`M${-BODY / 2} 0H70`} {...round} stroke={t.ink} strokeWidth={w * 1.6} />
          <path
            d={`M${-BODY / 2} 0l-80 ${kick * 0.6}M${-BODY / 2} 0l-80 ${-kick * 0.6}`}
            {...round}
            stroke={t.ink}
            strokeWidth={w}
          />
          <circle cx={100} cy={-8} r={26} fill={t.ink} />
          <path d="M74 -12a26 26 0 0 1 52 0z" fill={t.accent} />
          {[0, 1, 2].map((k) => {
            const u = (((frame / 18 + k / 3) % 1) + 1) % 1;
            return (
              <circle
                key={k}
                cx={-BODY / 2 - 90 - u * 60}
                cy={-20 - u * 30}
                r={Math.max(2, w * 0.5 * (1 - u))}
                fill={t.ink}
                opacity={0.35 * (1 - u)}
              />
            );
          })}
        </g>
      )}
      <LapLine tl={tl} frame={frame} />
    </svg>
  );
}
