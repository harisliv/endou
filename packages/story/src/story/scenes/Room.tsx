// Indoor ride, cartoon edition: a little rider spinning on a trainer in a room,
// pedalling faster when the power goes up, with the ride's graph on the wall TV.

import { useMemo } from 'react';
import { lapFrameState, type LapTimeline } from '@endou/core/story/lapTimeline';
import { mix, type RoomDecor } from '@endou/core/story/themes';
import { MAX_FRAMES, FPS, WIDTH } from '@endou/core/story/timeline';
import { bodyFamily, svgDisplay, useTheme } from '../ui';
import { METRIC_UNIT, seriesAt, type RideMetric, type Series } from './Indoor';

/** The room card on screen. */
const X0 = 72;
const Y0 = 500;
const W = WIDTH - X0 * 2;
const H = 720;
const FLOOR = 520;
const GROUND = 664;

// Bike geometry, in room coordinates.
const WHEEL = 86;
const AXLE_Y = 562;
const REAR = { x: 290, y: AXLE_Y };
const FRONT = { x: 616, y: AXLE_Y };
const BB = { x: 420, y: AXLE_Y + 22 };
const CRANK = 44;
const SEAT = { x: BB.x - 58, y: BB.y - 196 };
const HEAD_TOP = { x: FRONT.x - 62, y: AXLE_Y - 172 };
const HEAD_LOW = { x: FRONT.x - 42, y: AXLE_Y - 100 };
const HANDS = { x: HEAD_TOP.x + 48, y: HEAD_TOP.y - 4 };
const HIP = { x: SEAT.x - 4, y: SEAT.y - 30 };
const THIGH = 138;
const SHIN = 138;

type Pt = { x: number; y: number };

/** Per-frame effort (0..1) and cumulative crank turns, so the legs speed up and slow down smoothly. */
export function rideMotion(tl: LapTimeline, series: Series) {
  const sorted = series.map((s) => s.v).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.97)] ?? 1;
  const effort = new Float32Array(MAX_FRAMES);
  const turns = new Float32Array(MAX_FRAMES + 1);
  for (let f = 0; f < MAX_FRAMES; f++) {
    const st = lapFrameState(f, tl);
    const lap = tl.laps[st.lap];
    let e: number;
    if (lap.effort === 'rest') e = 0.04;
    else if (sorted.length) e = Math.min(1, Math.max(0.1, ((seriesAt(series, st.t) ?? lo) - lo) / (hi - lo || 1)));
    else e = lap.effort === 'work' ? 0.75 : 0.35;
    if (st.phase === 'intro') e = 0.3;
    effort[f] = e;
    turns[f + 1] = turns[f] + (0.5 + 1.7 * e) / FPS;
  }
  return { effort, turns };
}

/** Knee or elbow of a two-segment limb from `a` to `b`, bending to the given side. */
export function joint(a: Pt, b: Pt, l1: number, l2: number, side: 1 | -1): Pt {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.min(Math.hypot(dx, dy), (l1 + l2) * 0.995);
  const base = Math.atan2(dy, dx);
  const bend = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  return { x: a.x + l1 * Math.cos(base - side * bend), y: a.y + l1 * Math.sin(base - side * bend) };
}

const line = (...pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function RoomScene({
  frame,
  tl,
  series,
  metric,
  t,
  resting,
}: {
  frame: number;
  tl: LapTimeline;
  series: Series;
  metric: RideMetric | null;
  /** Activity seconds. */
  t: number;
  resting: boolean;
}) {
  const th = useTheme();
  const room = th.room!;
  const motion = useMemo(() => rideMotion(tl, series), [tl, series]);
  const f = Math.min(MAX_FRAMES - 1, Math.max(0, frame));
  const effort = motion.effort[f];
  const turns = motion.turns[f];
  const crank = turns * Math.PI * 2;
  const bob = Math.sin(crank * 2) * 2.5 * (0.3 + effort);

  // Corners of the card are covered in the page colour so the room reads as a rounded card.
  const R = 44;
  const corners = `M0 0H${W}V${H}H0Z M${R} 0H${W - R}A${R} ${R} 0 0 1 ${W} ${R}V${H - R}A${R} ${R} 0 0 1 ${W - R} ${H}H${R}A${R} ${R} 0 0 1 0 ${H - R}V${R}A${R} ${R} 0 0 1 ${R} 0Z`;

  return (
    <svg width={WIDTH} height={Y0 + H + 40} style={{ position: 'absolute', left: 0, top: 0 }}>
      <svg x={X0} y={Y0} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <Walls room={room} />
        <Window room={room} frame={frame} />
        {room.lights && <StringLights frame={frame} palette={th.palette} />}
        <WallArt room={room} frame={frame} />
        <Tv frame={frame} series={series} t={t} metric={metric} accent={th.accent} />
        {room.disco && <Disco frame={frame} palette={th.palette} />}
        {room.lamp && <Lamp frame={frame} />}
        {room.plants > 0 && <Plant x={92} y={GROUND - 6} scale={1.15} frame={frame} />}
        {room.plants > 2 && <Plant x={880} y={GROUND + 10} scale={0.8} frame={frame + 20} />}
        {room.rug && <Rug color={room.rug} />}
        <g transform={`translate(0 ${bob.toFixed(2)})`}>
          <Rider
            room={room}
            crank={crank}
            turns={turns}
            effort={effort}
            frame={frame}
            resting={resting}
            accent={th.accent}
          />
        </g>
        {room.fan && <Fan crankTurns={turns} effort={effort} frame={frame} />}
      </svg>
      <path d={corners} transform={`translate(${X0} ${Y0})`} fill={th.bg} fillRule="evenodd" />
    </svg>
  );
}

function Walls({ room }: { room: RoomDecor }) {
  const floorLine = mix(room.floor, '#000000', 0.18);
  const vp = { x: W / 2, y: 250 };
  const boards: string[] = [];
  for (let xb = -500; xb <= W + 500; xb += 120) {
    const at = (y: number) => vp.x + ((xb - vp.x) * (y - vp.y)) / (H - vp.y);
    boards.push(`M${at(FLOOR).toFixed(1)} ${FLOOR}L${at(H).toFixed(1)} ${H}`);
  }
  return (
    <g>
      <rect width={W} height={FLOOR} fill={room.wall} />
      {room.wainscot !== room.wall && (
        <>
          <rect y={372} width={W} height={FLOOR - 372} fill={room.wainscot} />
          <rect y={366} width={W} height={10} fill={mix(room.wainscot, '#ffffff', 0.35)} />
        </>
      )}
      <rect y={FLOOR} width={W} height={H - FLOOR} fill={room.floor} />
      <path d={boards.join('')} stroke={floorLine} strokeWidth={3} />
      <rect y={FLOOR + 70} width={W} height={3} fill={floorLine} opacity={0.5} />
      <rect y={FLOOR + 160} width={W} height={3} fill={floorLine} opacity={0.5} />
      <rect y={FLOOR - 14} width={W} height={16} fill={mix(room.wall, '#000000', 0.28)} />
    </g>
  );
}

const SKY: Record<RoomDecor['window'], [string, string]> = {
  day: ['#7cc8ff', '#d8f1ff'],
  sunset: ['#5b3a8c', '#ffa26b'],
  night: ['#0a1240', '#28407e'],
  rain: ['#5d7088', '#9cb0c6'],
  snow: ['#b9c9da', '#eef3f8'],
  city: ['#0a0f2c', '#2b2252'],
};

function Window({ room, frame }: { room: RoomDecor; frame: number }) {
  const x = 46;
  const y = 64;
  const w = 250;
  const h = 260;
  const frameColor = mix(room.wall, '#ffffff', 0.75);
  const [top, bottom] = SKY[room.window];
  const extras = useMemo(() => {
    const r = seeded(11);
    return {
      stars: Array.from({ length: 26 }, () => [r() * w, r() * h * 0.8, r() * 6.28] as const),
      drops: Array.from({ length: 34 }, () => [r() * w, r() * h, 0.6 + r() * 0.6] as const),
      flakes: Array.from({ length: 30 }, () => [r() * w, r() * h, 2 + r() * 3.5, r() * 6.28] as const),
      buildings: (() => {
        const out: { x: number; w: number; h: number; lit: boolean[] }[] = [];
        for (let bx = -10; bx < w;) {
          const bw = 34 + r() * 40;
          const bh = 70 + r() * 150;
          out.push({ x: bx, w: bw, h: bh, lit: Array.from({ length: 40 }, () => r() > 0.55) });
          bx += bw + 4;
        }
        return out;
      })(),
    };
  }, []);
  const curtain = mix(room.wall, '#000000', 0.22);

  return (
    <g>
      <rect x={x - 16} y={y - 16} width={w + 32} height={h + 32} rx={8} fill={frameColor} />
      <svg x={x} y={y} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <defs>
          <linearGradient id="room-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={top} />
            <stop offset="100%" stopColor={bottom} />
          </linearGradient>
        </defs>
        <rect width={w} height={h} fill="url(#room-sky)" />
        {room.window === 'day' && (
          <>
            <circle cx={190} cy={70} r={30} fill="#ffd166" />
            <circle cx={190} cy={70} r={44} fill="#ffd166" opacity={0.25} />
            <Cloud x={((frame * 0.5) % (w + 160)) - 80} y={120} s={1} />
            <Cloud x={((frame * 0.3 + 150) % (w + 160)) - 80} y={190} s={0.75} />
            <path d={`M0 ${h}L0 ${h - 40}Q60 ${h - 80} 120 ${h - 46}T${w} ${h - 52}V${h}Z`} fill="#7bc47f" />
          </>
        )}
        {room.window === 'sunset' && (
          <>
            <circle cx={120} cy={h - 50} r={56} fill="#ffd27a" />
            <circle cx={120} cy={h - 50} r={80} fill="#ffd27a" opacity={0.25} />
            <path d={`M0 ${h}L0 ${h - 36}Q70 ${h - 70} 140 ${h - 40}T${w} ${h - 46}V${h}Z`} fill="#4b2a5c" />
            <Cloud x={((frame * 0.25) % (w + 160)) - 80} y={70} s={0.8} color="#ffc2a8" />
          </>
        )}
        {(room.window === 'night' || room.window === 'city') &&
          extras.stars.map(([sx, sy, ph], i) => (
            <circle
              key={i}
              cx={sx}
              cy={sy}
              r={1.8}
              fill="#ffffff"
              opacity={0.3 + 0.6 * (0.5 + 0.5 * Math.sin(frame * 0.15 + ph))}
            />
          ))}
        {room.window === 'night' && (
          <>
            <circle cx={170} cy={80} r={34} fill="#fef3c7" />
            <circle cx={184} cy={70} r={30} fill={top} />
            <path d={`M0 ${h}L0 ${h - 30}Q80 ${h - 64} 160 ${h - 34}T${w} ${h - 40}V${h}Z`} fill="#0b1638" />
          </>
        )}
        {room.window === 'city' &&
          extras.buildings.map((b, i) => (
            <g key={i}>
              <rect x={b.x} y={h - b.h} width={b.w} height={b.h} fill={i % 2 ? '#141a38' : '#1b2148'} />
              {b.lit.map((on, k) => {
                const col = k % 3;
                const row = Math.floor(k / 3);
                const wy = h - b.h + 12 + row * 18;
                if (wy > h - 8) return null;
                const blink = on !== (frame + i * 37 + k * 13) % 240 < 6;
                return blink ? (
                  <rect
                    key={k}
                    x={b.x + 7 + col * ((b.w - 14) / 3)}
                    y={wy}
                    width={7}
                    height={9}
                    fill="#ffd36e"
                    opacity={0.85}
                  />
                ) : null;
              })}
            </g>
          ))}
        {room.window === 'rain' && (
          <>
            <Cloud x={20} y={40} s={1.2} color="#7d8ea3" />
            <Cloud x={150} y={60} s={1} color="#8597ac" />
            {extras.drops.map(([dx, dy, sp], i) => {
              const yy = ((dy + frame * 14 * sp) % (h + 40)) - 20;
              const xx = (dx - frame * 3 * sp) % w;
              return (
                <path
                  key={i}
                  d={`M${(xx + w) % w} ${yy}l-5 18`}
                  stroke="#e6f0ff"
                  strokeOpacity={0.65}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              );
            })}
          </>
        )}
        {room.window === 'snow' && (
          <>
            <path d={`M0 ${h}L0 ${h - 34}Q70 ${h - 58} 130 ${h - 36}T${w} ${h - 42}V${h}Z`} fill="#ffffff" />
            {extras.flakes.map(([fx, fy, r, ph], i) => (
              <circle
                key={i}
                cx={(fx + Math.sin(frame * 0.05 + ph) * 12 + w) % w}
                cy={((fy + frame * (0.8 + r * 0.25)) % (h + 10)) - 5}
                r={r}
                fill="#ffffff"
              />
            ))}
          </>
        )}
        <path d={`M-20 ${h * 0.75}L${w * 0.55} -20L${w * 0.7} -20L-20 ${h * 0.95}Z`} fill="#ffffff" opacity={0.1} />
      </svg>
      <rect x={x + w / 2 - 5} y={y} width={10} height={h} fill={frameColor} />
      <rect x={x} y={y + h / 2 - 5} width={w} height={10} fill={frameColor} />
      <rect x={x - 26} y={y + h + 10} width={w + 52} height={16} rx={4} fill={mix(frameColor, '#000000', 0.08)} />
      {room.window === 'snow' && (
        <path d={`M${x - 20} ${y + h + 12}q40 -14 80 -4t90 -6t100 4v6h-270z`} fill="#ffffff" />
      )}
      {room.plants > 2 && <Plant x={x + 42} y={y + h + 10} scale={0.42} frame={frame + 40} />}
      <path d={`M${x - 34} ${y - 26}h70c-6 90 -2 200 10 ${h + 40}h-80z`} fill={curtain} />
      <path d={`M${x + w + 34} ${y - 26}h-70c6 90 2 200 -10 ${h + 40}h80z`} fill={curtain} />
      <rect x={x - 50} y={y - 34} width={w + 100} height={10} rx={5} fill={mix(curtain, '#000000', 0.3)} />
    </g>
  );
}

function Cloud({ x, y, s, color = '#ffffff' }: { x: number; y: number; s: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={color}>
      <circle cx={0} cy={0} r={20} />
      <circle cx={26} cy={-12} r={26} />
      <circle cx={54} cy={0} r={20} />
      <rect x={0} y={0} width={54} height={20} />
    </g>
  );
}

function StringLights({ frame, palette }: { frame: number; palette: string[] }) {
  const pts: Pt[] = [];
  for (let x = 10; x <= W - 10; x += 8) pts.push({ x, y: 18 + 34 * (1 - ((x - W / 2) / (W / 2)) ** 2) });
  const bulbs = pts.filter((_, i) => i % 6 === 3);
  return (
    <g>
      <path d={line(...pts)} fill="none" stroke="#2b2b2b" strokeWidth={2.5} />
      {bulbs.map((b, i) => {
        const on = 0.55 + 0.45 * Math.sin(frame * 0.2 + i * 1.7);
        const c = palette[i % palette.length];
        return (
          <g key={i}>
            <circle cx={b.x} cy={b.y + 10} r={16} fill={c} opacity={0.25 * on} />
            <ellipse cx={b.x} cy={b.y + 10} rx={6} ry={8} fill={c} opacity={0.6 + 0.4 * on} />
          </g>
        );
      })}
    </g>
  );
}

function WallArt({ room, frame }: { room: RoomDecor; frame: number }) {
  const th = useTheme();
  const x = 336;
  const y = 92;
  const w = 150;
  const h = 132;
  const frameColor = mix(room.wall, '#000000', 0.55);
  if (room.wallArt === 'neon') {
    const flicker = frame % 97 < 3 || frame % 211 < 2 ? 0.35 : 1;
    const text = room.neon ?? 'RIDE';
    const size = text.length > 6 ? 54 : 70;
    const glow = th.accent;
    return (
      <g opacity={flicker}>
        <text
          x={x + 90}
          y={y + 92}
          textAnchor="middle"
          {...svgDisplay(th, 'bold', size)}
          fill="none"
          stroke={glow}
          strokeWidth={14}
          strokeOpacity={0.18}
          strokeLinejoin="round"
        >
          {text}
        </text>
        <text
          x={x + 90}
          y={y + 92}
          textAnchor="middle"
          {...svgDisplay(th, 'bold', size)}
          fill="none"
          stroke={glow}
          strokeWidth={6}
          strokeOpacity={0.5}
          strokeLinejoin="round"
        >
          {text}
        </text>
        <text
          x={x + 90}
          y={y + 92}
          textAnchor="middle"
          {...svgDisplay(th, 'bold', size)}
          fill={mix(glow, '#ffffff', 0.7)}
        >
          {text}
        </text>
      </g>
    );
  }
  if (room.wallArt === 'pegboard') {
    const holes: Pt[] = [];
    for (let hy = y + 10; hy < y + h + 40; hy += 18)
      for (let hx = x + 10; hx < x + w + 30; hx += 18) holes.push({ x: hx, y: hy });
    return (
      <g>
        <rect x={x - 10} y={y - 10} width={w + 40} height={h + 50} rx={4} fill="#c9a27c" />
        {holes.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.6} fill="#7a5a3c" />
        ))}
        <circle cx={x + 50} cy={y + 70} r={42} fill="none" stroke="#222222" strokeWidth={11} />
        <circle cx={x + 50} cy={y + 70} r={34} fill="none" stroke="#555555" strokeWidth={2} />
        <path d={`M${x + 120} ${y + 20}l14 0l0 90l-14 0z`} fill="#9ca3af" />
        <circle cx={x + 127} cy={y + 18} r={14} fill="#9ca3af" />
        <circle cx={x + 127} cy={y + 14} r={6} fill="#c9a27c" />
        <rect x={x + 150} y={y + 30} width={18} height={84} rx={6} fill={th.accent} />
      </g>
    );
  }
  return (
    <g>
      <rect x={x - 10} y={y - 10} width={w + 20} height={h + 20} rx={4} fill={frameColor} />
      <rect x={x} y={y} width={w} height={h} fill="#fdfbf6" />
      {room.wallArt === 'peak' && (
        <>
          <rect x={x} y={y} width={w} height={h} fill="#cfe8ff" />
          <circle cx={x + 110} cy={y + 36} r={14} fill="#ffb703" />
          <path
            d={`M${x} ${y + h}L${x + 52} ${y + 46}L${x + 86} ${y + 84}L${x + 108} ${y + 62}L${x + w} ${y + h}Z`}
            fill="#4a6fa5"
          />
          <path
            d={`M${x + 52} ${y + 46}L${x + 38} ${y + 61}L${x + 52} ${y + 56}L${x + 63} ${y + 64}L${x + 70} ${y + 64}Z`}
            fill="#ffffff"
          />
          <path
            d={`M${x} ${y + h}L${x + 40} ${y + 100}L${x + 90} ${y + 118}L${x + w} ${y + 96}V${y + h}Z`}
            fill="#2f855a"
          />
        </>
      )}
      {room.wallArt === 'stripes' &&
        ['#3b82f6', '#ef4444', '#111111', '#facc15', '#22c55e'].map((c, i) => (
          <rect key={c} x={x} y={y + 30 + i * 16} width={w} height={16} fill={c} />
        ))}
      {room.wallArt === 'sun' && (
        <g transform={`rotate(${frame * 0.4} ${x + w / 2} ${y + h / 2})`}>
          {Array.from({ length: 12 }, (_, i) => (
            <rect
              key={i}
              x={x + w / 2 - 4}
              y={y + 10}
              width={8}
              height={30}
              rx={4}
              fill="#f59e0b"
              transform={`rotate(${i * 30} ${x + w / 2} ${y + h / 2})`}
            />
          ))}
          <circle cx={x + w / 2} cy={y + h / 2} r={30} fill="#fbbf24" />
        </g>
      )}
    </g>
  );
}

/** The wall TV plays the ride's own graph, like a training app would. */
function Tv({
  frame,
  series,
  t,
  metric,
  accent,
}: {
  frame: number;
  series: Series;
  t: number;
  metric: RideMetric | null;
  accent: string;
}) {
  const th = useTheme();
  const x = 600;
  const y = 66;
  const w = 290;
  const h = 176;
  const pad = 22;
  const sx = x + pad;
  const sy = y + pad + 22;
  const sw = w - pad * 2;
  const sh = h - pad * 2 - 26;
  const t0 = series[0]?.t ?? 0;
  const t1 = series[series.length - 1]?.t ?? 1;
  const top = Math.max(1, ...series.map((s) => s.v)) * 1.1;
  const px = (ts: number) => sx + ((ts - t0) / (t1 - t0 || 1)) * sw;
  const py = (v: number) => sy + sh - (v / top) * sh;
  const all = series.map((s, i) => `${i ? 'L' : 'M'}${px(s.t).toFixed(1)} ${py(s.v).toFixed(1)}`).join('');
  const done = series.filter((s) => s.t <= t);
  const now = seriesAt(series, t);
  const shown =
    done.map((s, i) => `${i ? 'L' : 'M'}${px(s.t).toFixed(1)} ${py(s.v).toFixed(1)}`).join('') +
    (now !== null && done.length ? `L${px(t).toFixed(1)} ${py(now).toFixed(1)}` : '');
  const live = frame % 30 < 18;
  return (
    <g>
      <rect x={x + w / 2 - 30} y={y + h} width={60} height={10} fill="#2b2b2b" />
      <rect x={x} y={y} width={w} height={h} rx={14} fill="#15171c" />
      <rect x={x + 8} y={y + 8} width={w - 16} height={h - 16} rx={8} fill="#0b1020" />
      <circle cx={x + 26} cy={y + 30} r={6} fill="#ef4444" opacity={live ? 1 : 0.25} />
      <text
        x={x + 40}
        y={y + 37}
        fontFamily={bodyFamily(th)}
        fontWeight={600}
        fontSize={18}
        letterSpacing="0.12em"
        fill="#94a3b8"
      >
        LIVE {metric ? `· ${METRIC_UNIT[metric].toUpperCase()}` : ''}
      </text>
      {all && <path d={all} fill="none" stroke="#ffffff" strokeOpacity={0.12} strokeWidth={3} />}
      {shown && (
        <path
          d={`${shown}L${px(t).toFixed(1)} ${sy + sh}L${px(t0).toFixed(1)} ${sy + sh}Z`}
          fill={accent}
          opacity={0.18}
        />
      )}
      {shown && (
        <path d={shown} fill="none" stroke={accent} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
      )}
      {now !== null && <circle cx={px(t)} cy={py(now)} r={7} fill={accent} stroke="#ffffff" strokeWidth={3} />}
    </g>
  );
}

function Disco({ frame, palette }: { frame: number; palette: string[] }) {
  const cx = 540;
  const cy = 34;
  const spots = useMemo(() => {
    const r = seeded(3);
    return Array.from({ length: 26 }, (_, i) => ({ a: r() * 6.28, rx: 120 + r() * 360, ry: 60 + r() * 200, c: i }));
  }, []);
  return (
    <g>
      {spots.map((s, i) => {
        const a = s.a + frame * 0.035;
        return (
          <circle
            key={i}
            cx={W / 2 + Math.cos(a) * s.rx}
            cy={300 + Math.sin(a) * s.ry * 0.7}
            r={9}
            fill={palette[s.c % palette.length]}
            opacity={0.5}
          />
        );
      })}
      <line x1={cx} y1={0} x2={cx} y2={cy - 26} stroke="#d4d4d8" strokeWidth={2} />
      <circle cx={cx} cy={cy} r={28} fill="#cbd5e1" />
      {Array.from({ length: 5 }, (_, i) => (
        <ellipse
          key={i}
          cx={cx}
          cy={cy}
          rx={28}
          ry={6 + i * 6}
          fill="none"
          stroke="#64748b"
          strokeWidth={1.2}
          opacity={0.6}
        />
      ))}
      {Array.from({ length: 4 }, (_, i) => {
        const a = frame * 0.05 + i * 1.6;
        return (
          <circle
            key={`g${i}`}
            cx={cx + Math.cos(a) * 16}
            cy={cy + Math.sin(a * 1.3) * 14}
            r={4}
            fill="#ffffff"
            opacity={0.9}
          />
        );
      })}
    </g>
  );
}

function Lamp({ frame }: { frame: number }) {
  const x = 860;
  const flick = 0.92 + 0.08 * Math.sin(frame * 0.3);
  return (
    <g>
      <defs>
        <radialGradient id="room-lamp" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd58a" stopOpacity={0.55 * flick} />
          <stop offset="100%" stopColor="#ffd58a" stopOpacity={0} />
        </radialGradient>
      </defs>
      <ellipse cx={x} cy={330} rx={170} ry={150} fill="url(#room-lamp)" />
      <rect x={x - 4} y={300} width={8} height={GROUND - 300} fill="#3f3f46" />
      <ellipse cx={x} cy={GROUND} rx={34} ry={8} fill="#3f3f46" />
      <path d={`M${x - 44} ${300}L${x - 28} ${252}H${x + 28}L${x + 44} ${300}Z`} fill="#fde68a" />
    </g>
  );
}

function Plant({ x, y, scale, frame }: { x: number; y: number; scale: number; frame: number }) {
  const leaves = [-70, -40, -12, 14, 42, 70, -90, 90];
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {leaves.map((a, i) => {
        const sway = Math.sin(frame * 0.05 + i) * 4;
        const len = i > 5 ? 70 : 96 - Math.abs(a) * 0.3;
        return (
          <g key={i} transform={`translate(0 -78) rotate(${a - 90 + sway})`}>
            <path
              d={`M0 0C${len * 0.3} -${len * 0.22} ${len * 0.75} -${len * 0.2} ${len} 0C${len * 0.75} ${len * 0.2} ${len * 0.3} ${len * 0.22} 0 0Z`}
              fill={i % 2 ? '#2f7a45' : '#3f9b5a'}
            />
            <path d={`M4 0H${len * 0.9}`} stroke="#205c33" strokeWidth={2} />
          </g>
        );
      })}
      <path d="M-40 -80H40L30 0H-30Z" fill="#c8693f" />
      <rect x={-46} y={-90} width={92} height={16} rx={4} fill="#d97a4d" />
    </g>
  );
}

function Rug({ color }: { color: string }) {
  return (
    <g>
      <ellipse cx={450} cy={GROUND + 6} rx={330} ry={34} fill={color} />
      <ellipse
        cx={450}
        cy={GROUND + 6}
        rx={300}
        ry={26}
        fill="none"
        stroke={mix(color, '#ffffff', 0.4)}
        strokeWidth={4}
        strokeDasharray="14 10"
      />
    </g>
  );
}

function Fan({ crankTurns, effort, frame }: { crankTurns: number; effort: number; frame: number }) {
  const x = 780;
  const y = 468;
  const angle = crankTurns * 520;
  const gust = (k: number) => ((frame * (2 + effort * 4) + k * 40) % 120) / 120;
  return (
    <g>
      {[0, 1, 2].map((k) => {
        const p = gust(k);
        const gx = x - 70 - p * 150;
        return (
          <path
            key={k}
            d={`M${gx} ${y - 30 + k * 30}q-20 -10 -40 0t-40 0`}
            fill="none"
            stroke="#ffffff"
            strokeOpacity={(1 - p) * 0.6 * (0.3 + effort)}
            strokeWidth={4}
            strokeLinecap="round"
          />
        );
      })}
      <rect x={x - 5} y={y} width={10} height={GROUND - y} fill="#9ca3af" />
      <ellipse cx={x} cy={GROUND} rx={40} ry={9} fill="#6b7280" />
      <circle cx={x} cy={y} r={62} fill="#e5e7eb" opacity={0.35} />
      <g transform={`rotate(${angle % 360} ${x} ${y})`}>
        {[0, 120, 240].map((a) => (
          <ellipse
            key={a}
            cx={x}
            cy={y - 30}
            rx={16}
            ry={30}
            fill="#93c5fd"
            opacity={0.9}
            transform={`rotate(${a} ${x} ${y})`}
          />
        ))}
      </g>
      <circle cx={x} cy={y} r={62} fill="none" stroke="#9ca3af" strokeWidth={4} />
      <circle cx={x} cy={y} r={10} fill="#6b7280" />
    </g>
  );
}

function Wheel({ c, angle, blur, room }: { c: Pt; angle: number; blur: number; room: RoomDecor }) {
  return (
    <g>
      <circle cx={c.x} cy={c.y} r={WHEEL} fill="none" stroke="#1f2937" strokeWidth={13} />
      <circle cx={c.x} cy={c.y} r={WHEEL - 9} fill="none" stroke={mix(room.bike, '#ffffff', 0.55)} strokeWidth={4} />
      <g transform={`rotate(${angle % 360} ${c.x} ${c.y})`} opacity={1 - blur * 0.6}>
        {Array.from({ length: 8 }, (_, i) => (
          <line
            key={i}
            x1={c.x}
            y1={c.y}
            x2={c.x + Math.cos((i * Math.PI) / 4) * (WHEEL - 10)}
            y2={c.y + Math.sin((i * Math.PI) / 4) * (WHEEL - 10)}
            stroke="#cbd5e1"
            strokeWidth={2}
          />
        ))}
      </g>
      {blur > 0.05 && (
        <circle
          cx={c.x}
          cy={c.y}
          r={WHEEL * 0.55}
          fill="none"
          stroke="#cbd5e1"
          strokeWidth={WHEEL * 0.8}
          strokeOpacity={blur * 0.25}
        />
      )}
      <circle cx={c.x} cy={c.y} r={9} fill="#374151" />
    </g>
  );
}

function Rider({
  room,
  crank,
  turns,
  effort,
  frame,
  resting,
  accent,
}: {
  room: RoomDecor;
  crank: number;
  turns: number;
  effort: number;
  frame: number;
  resting: boolean;
  accent: string;
}) {
  const th = useTheme();
  const pedal = (a: number): Pt => ({ x: BB.x + Math.cos(a) * CRANK, y: BB.y + Math.sin(a) * CRANK });
  const near = pedal(crank);
  const far = pedal(crank + Math.PI);
  const kneeNear = joint(HIP, near, THIGH, SHIN, 1);
  const kneeFar = joint(HIP, far, THIGH, SHIN, 1);
  const rock = Math.sin(crank) * 3 * (0.4 + effort);
  const shoulder = { x: HIP.x + 132, y: HIP.y - 88 + rock * 0.4 };
  const head = { x: shoulder.x + 50, y: shoulder.y - 44 };
  const elbow = joint(shoulder, HANDS, 78, 80, -1);
  const shorts = '#1f2937';
  const shade = (c: string) => mix(c, '#000000', 0.3);
  const limb = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  /** Cartoon outline, so skin and kit never melt into a wall of the same colour. */
  const OUTLINE = '#2a1d17';
  const stroke = (d: string, color: string, width: number) => (
    <>
      <path d={d} {...limb} stroke={OUTLINE} strokeWidth={width + 7} />
      <path d={d} {...limb} stroke={color} strokeWidth={width} />
    </>
  );
  const wheelAngle = turns * 2.6 * 360;
  const blur = Math.max(0, effort - 0.45) * 1.6;
  const sweat = effort > 0.6 && !resting;
  const panting = effort > 0.75 && !resting;

  return (
    <g>
      {/* Trainer under the back wheel, riser under the front. */}
      <path
        d={line({ x: REAR.x - 60, y: GROUND }, REAR, { x: REAR.x + 60, y: GROUND })}
        {...limb}
        stroke="#4b5563"
        strokeWidth={12}
      />
      <rect x={REAR.x - 76} y={GROUND - 6} width={152} height={12} rx={6} fill="#374151" />
      <circle cx={REAR.x + 12} cy={AXLE_Y + WHEEL + 4} r={12} fill="#6b7280" />
      <rect
        x={FRONT.x - 46}
        y={AXLE_Y + WHEEL - 2}
        width={92}
        height={GROUND - (AXLE_Y + WHEEL - 2) + 6}
        rx={8}
        fill="#374151"
      />

      {/* Far leg and pedal, behind the bike. */}
      {stroke(line(HIP, kneeFar, far), shade(room.skin), 26)}
      <path
        d={line(HIP, { x: (HIP.x + kneeFar.x) / 2, y: (HIP.y + kneeFar.y) / 2 })}
        {...limb}
        stroke={shade(shorts)}
        strokeWidth={34}
      />
      <rect x={far.x - 22} y={far.y - 8} width={40} height={16} rx={8} fill={shade(room.kit)} />
      <line x1={BB.x} y1={BB.y} x2={far.x} y2={far.y} stroke="#4b5563" strokeWidth={8} strokeLinecap="round" />

      <Wheel c={REAR} angle={wheelAngle} blur={blur} room={room} />
      <Wheel c={FRONT} angle={0} blur={0} room={room} />

      {/* Drivetrain and frame. */}
      <path
        d={`M${BB.x} ${BB.y - 30}L${REAR.x} ${REAR.y - 12}M${BB.x} ${BB.y + 30}L${REAR.x} ${REAR.y + 12}`}
        stroke="#6b7280"
        strokeWidth={3}
      />
      <circle
        cx={BB.x}
        cy={BB.y}
        r={30}
        fill="none"
        stroke="#9ca3af"
        strokeWidth={5}
        strokeDasharray="5 4"
        transform={`rotate(${(crank * 180) / Math.PI} ${BB.x} ${BB.y})`}
      />
      <path d={line(REAR, BB, SEAT, REAR)} {...limb} stroke={room.bike} strokeWidth={13} />
      <path d={line(SEAT, HEAD_TOP, HEAD_LOW, BB)} {...limb} stroke={room.bike} strokeWidth={15} />
      <path
        d={`M${HEAD_LOW.x} ${HEAD_LOW.y}Q${FRONT.x - 10} ${HEAD_LOW.y + 40} ${FRONT.x} ${FRONT.y}`}
        {...limb}
        stroke={room.bike}
        strokeWidth={10}
      />
      <rect
        x={BB.x + 30}
        y={BB.y - 70}
        width={18}
        height={44}
        rx={8}
        fill={accent}
        transform={`rotate(35 ${BB.x + 39} ${BB.y - 48})`}
      />
      <path
        d={`M${HEAD_TOP.x} ${HEAD_TOP.y}L${HANDS.x} ${HANDS.y}q22 2 18 30q-4 18 -22 14`}
        {...limb}
        stroke="#1f2937"
        strokeWidth={9}
      />
      <path
        d={`M${SEAT.x - 44} ${SEAT.y - 12}q40 -12 74 0q-30 12 -74 0z`}
        fill="#1f2937"
        stroke="#1f2937"
        strokeWidth={8}
        strokeLinejoin="round"
      />

      {/* Rider. */}
      {stroke(line(HIP, shoulder), room.kit, 58)}
      <path
        d={line({ x: HIP.x + 30, y: HIP.y - 18 }, { x: shoulder.x - 18, y: shoulder.y + 10 })}
        {...limb}
        stroke={mix(room.kit, '#ffffff', 0.35)}
        strokeWidth={8}
      />
      {stroke(line(HIP, kneeNear, near), room.skin, 28)}
      {stroke(line(HIP, { x: HIP.x * 0.45 + kneeNear.x * 0.55, y: HIP.y * 0.45 + kneeNear.y * 0.55 }), shorts, 36)}
      <rect
        x={near.x - 22}
        y={near.y - 9}
        width={42}
        height={18}
        rx={9}
        fill={room.kit}
        stroke="#1f2937"
        strokeWidth={3}
      />
      <line x1={BB.x} y1={BB.y} x2={near.x} y2={near.y} stroke="#374151" strokeWidth={9} strokeLinecap="round" />
      <circle cx={BB.x} cy={BB.y} r={8} fill="#111827" />
      {stroke(line(shoulder, elbow, HANDS), room.skin, 20)}
      <path
        d={line(shoulder, { x: (shoulder.x + elbow.x) / 2, y: (shoulder.y + elbow.y) / 2 })}
        {...limb}
        stroke={room.kit}
        strokeWidth={26}
      />
      <circle cx={HANDS.x} cy={HANDS.y} r={12} fill="#1f2937" />

      <circle cx={head.x} cy={head.y} r={42} fill={room.skin} stroke={OUTLINE} strokeWidth={4} />
      <path
        d={`M${head.x - 46} ${head.y - 4}A46 46 0 0 1 ${head.x + 44} ${head.y - 14}Q${head.x + 10} ${head.y - 10} ${head.x - 46} ${head.y - 4}Z`}
        fill={room.helmet}
        stroke={OUTLINE}
        strokeWidth={4}
        strokeLinejoin="round"
      />
      <path
        d={`M${head.x - 30} ${head.y - 36}Q${head.x + 4} ${head.y - 50} ${head.x + 30} ${head.y - 34}`}
        fill="none"
        stroke={mix(room.helmet, '#ffffff', 0.5)}
        strokeWidth={6}
        strokeLinecap="round"
      />
      <path d={`M${head.x + 6} ${head.y - 12}h40`} stroke="#1f2937" strokeWidth={7} strokeLinecap="round" />
      <circle cx={head.x + 24} cy={head.y + 6} r={5.5} fill="#1f2937" />
      <circle cx={head.x + 14} cy={head.y + 22} r={9} fill="#fb7185" opacity={0.45} />
      {panting ? (
        <ellipse cx={head.x + 30} cy={head.y + 26} rx={6} ry={8 + Math.sin(frame * 0.6) * 2} fill="#7f1d1d" />
      ) : (
        <path
          d={`M${head.x + 22} ${head.y + 24}q8 7 16 0`}
          fill="none"
          stroke="#1f2937"
          strokeWidth={3.5}
          strokeLinecap="round"
        />
      )}

      {sweat &&
        [0, 1, 2].map((k) => {
          const p = ((frame + k * 11) % 33) / 33;
          const sx = head.x - 30 - p * 70;
          const sy = head.y - 20 - 34 * p + 140 * p * p;
          return <path key={k} d={`M${sx} ${sy - 9}q7 9 0 14q-7 -5 0 -14z`} fill="#60a5fa" opacity={1 - p} />;
        })}
      {resting && (
        <g>
          <path
            d={`M${head.x + 40} ${head.y - 70}h120a18 18 0 0 1 18 18v28a18 18 0 0 1 -18 18h-90l-24 18l6 -18h-12a18 18 0 0 1 -18 -18v-28a18 18 0 0 1 18 -18z`}
            fill="#ffffff"
            stroke="#1f2937"
            strokeWidth={4}
          />
          <text x={head.x + 108} y={head.y - 30} textAnchor="middle" {...svgDisplay(th, 'heavy', 34)} fill="#1f2937">
            PHEW
          </text>
        </g>
      )}
    </g>
  );
}
