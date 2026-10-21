// Pool swim, cartoon edition: the pool from above with a little swimmer doing
// freestyle up and down the middle lane and flip-turning at each wall.

import { useMemo } from 'react';
import { mix, type PoolDecor } from '@endou/core/story/themes';
import { WIDTH } from '@endou/core/story/timeline';
import { svgDisplay, useTheme } from '../ui';

const X0 = 72;
const Y0 = 490;
const W = WIDTH - X0 * 2;
const H = 760;
/** Pool water inside the coping. */
const PX0 = 170;
const PX1 = 766;
const PY0 = 62;
const PY1 = 698;
const COPING = 22;
const LANES = 5;
const LANE_W = (PX1 - PX0) / LANES;
const SWIM_LANE = 2;
/** Head-to-wall gap at a turn, in pixels. */
const WALL_GAP = 46;
/** Metres either side of the wall the flip turn takes. */
const TURN_M = 0.9;
const STROKE_FRAMES = 22;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const smooth = (u: number) => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

/** Where the swimmer is and which way they face after `dist` metres; 0° faces up the screen. */
function swimmer(dist: number, length: number) {
  const along = ((dist % (2 * length)) + 2 * length) % (2 * length);
  const run = PY1 - PY0 - WALL_GAP * 2;
  const y =
    along <= length ? PY1 - WALL_GAP - (along / length) * run : PY0 + WALL_GAP + ((along - length) / length) * run;
  // The turn starts a little before each wall and finishes a little after.
  const a = along < TURN_M ? along + 2 * length : along;
  let rot = 0;
  if (a >= length - TURN_M && a <= length + TURN_M) rot = 180 * smooth((a - (length - TURN_M)) / (2 * TURN_M));
  else if (a > length + TURN_M && a < 2 * length - TURN_M) rot = 180;
  else if (a >= 2 * length - TURN_M) rot = 180 + 180 * smooth((a - (2 * length - TURN_M)) / (2 * TURN_M));
  // 0 swimming straight, 1 mid-tumble.
  const turning = Math.sin(((rot % 180) * Math.PI) / 180);
  return { y, rot, turning };
}

export function CartoonPool({
  frame,
  length,
  dist,
  resting,
}: {
  frame: number;
  length: number;
  dist: number;
  resting: boolean;
}) {
  const th = useTheme();
  const pool = th.pool!;
  const R = 44;
  const corners = `M0 0H${W}V${H}H0Z M${R} 0H${W - R}A${R} ${R} 0 0 1 ${W} ${R}V${H - R}A${R} ${R} 0 0 1 ${W - R} ${H}H${R}A${R} ${R} 0 0 1 0 ${H - R}V${R}A${R} ${R} 0 0 1 ${R} 0Z`;
  const s = swimmer(dist, length);
  const sx = PX0 + LANE_W * (SWIM_LANE + 0.5);

  return (
    <svg width={WIDTH} height={Y0 + H + 40} style={{ position: 'absolute', left: 0, top: 0 }}>
      <svg x={X0} y={Y0} width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <Deck pool={pool} />
        {pool.props.includes('lounger') && <Lounger x={74} y={500} accent={th.accent} />}
        {pool.props.includes('umbrella') && <Umbrella x={76} y={170} frame={frame} accent={th.accent} />}
        <Coping pool={pool} />
        <Water pool={pool} frame={frame} length={length} />
        {pool.props.includes('lights') && <PoolLights />}
        {pool.props.includes('ring') && <Ring x={PX0 + LANE_W * 0.5} y={250} frame={frame} accent={th.accent} />}
        {pool.props.includes('duck') && (
          <Duck
            x={PX0 + LANE_W * 4.5}
            y={420 + Math.sin(frame * 0.03) * 60}
            rot={Math.sin(frame * 0.05) * 14 - 10}
            scale={1}
            frame={frame}
          />
        )}
        {pool.props.includes('ducks') && <DuckParade frame={frame} />}
        {pool.props.includes('flamingo') && <Flamingo x={PX0 + LANE_W * 4.4} y={300} frame={frame} />}
        <Swimmer
          x={sx}
          y={s.y}
          rot={s.rot}
          turning={s.turning}
          frame={frame}
          resting={resting}
          cap={pool.cap}
          accent={th.accent}
        />
        {pool.props.includes('ladder') && <Ladder />}
        {pool.props.includes('palm') && <Palm x={866} y={610} frame={frame} />}
        {pool.props.includes('leaves') && <Leaves frame={frame} />}
        {pool.props.includes('snow') && <Snow frame={frame} />}
      </svg>
      <path d={corners} transform={`translate(${X0} ${Y0})`} fill={th.bg} fillRule="evenodd" />
    </svg>
  );
}

function Deck({ pool }: { pool: PoolDecor }) {
  const line = mix(pool.deck, '#000000', 0.08);
  const marks = useMemo(() => {
    const r = seeded(5);
    return Array.from({ length: 160 }, () => [r() * W, r() * H, 1 + r() * 2] as const);
  }, []);
  let d = '';
  if (pool.deckKind === 'tile') {
    for (let x = 0; x <= W; x += 38) d += `M${x} 0V${H}`;
    for (let y = 0; y <= H; y += 38) d += `M0 ${y}H${W}`;
  } else if (pool.deckKind === 'wood') {
    for (let y = 0; y <= H; y += 30) d += `M0 ${y}H${W}`;
    for (let y = 0, k = 0; y <= H; y += 30, k++)
      for (let x = (k * 97) % 180; x < W; x += 180) d += `M${x} ${y}V${y + 30}`;
  } else if (pool.deckKind === 'concrete') {
    for (let x = 0; x <= W; x += 160) d += `M${x} 0V${H}`;
    for (let y = 0; y <= H; y += 160) d += `M0 ${y}H${W}`;
  }
  return (
    <g>
      <rect width={W} height={H} fill={pool.deck} />
      {pool.deckKind === 'grass' &&
        Array.from({ length: Math.ceil(W / 60) }, (_, i) => (
          <rect key={i} x={i * 60} width={30} height={H} fill="#ffffff" opacity={0.06} />
        ))}
      {(pool.deckKind === 'sand' || pool.deckKind === 'concrete') &&
        marks.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill={mix(pool.deck, '#000000', 0.18)} opacity={0.5} />
        ))}
      {d && <path d={d} stroke={line} strokeWidth={2} />}
    </g>
  );
}

function Coping({ pool }: { pool: PoolDecor }) {
  const tiles: React.ReactNode[] = [];
  const size = COPING;
  let k = 0;
  const x0 = PX0 - size;
  const y0 = PY0 - size;
  for (let x = x0; x < PX1 + size; x += size) {
    tiles.push(<rect key={k} x={x} y={y0} width={size} height={size} fill={pool.edge[k++ % 2]} />);
    tiles.push(<rect key={k} x={x} y={PY1} width={size} height={size} fill={pool.edge[k++ % 2]} />);
  }
  for (let y = PY0; y < PY1; y += size) {
    tiles.push(<rect key={k} x={x0} y={y} width={size} height={Math.min(size, PY1 - y)} fill={pool.edge[k++ % 2]} />);
    tiles.push(<rect key={k} x={PX1} y={y} width={size} height={Math.min(size, PY1 - y)} fill={pool.edge[k++ % 2]} />);
  }
  return (
    <g>
      <rect
        x={x0 + 8}
        y={y0 + 10}
        width={PX1 - PX0 + size * 2}
        height={PY1 - PY0 + size * 2}
        rx={6}
        fill="#000000"
        opacity={0.12}
      />
      {tiles}
    </g>
  );
}

function Water({ pool, frame, length }: { pool: PoolDecor; frame: number; length: number }) {
  const sparkles = useMemo(() => {
    const r = seeded(9);
    return Array.from(
      { length: 16 },
      () => [PX0 + r() * (PX1 - PX0), PY0 + r() * (PY1 - PY0), r() * 6.28, 6 + r() * 8] as const,
    );
  }, []);
  const caustics: string[] = [];
  for (let j = 0; j < 16; j++) {
    const y0 = PY0 + (j + 0.5) * ((PY1 - PY0) / 16);
    let d = '';
    for (let x = PX0; x <= PX1; x += 20)
      d += `${x === PX0 ? 'M' : 'L'}${x} ${(y0 + 7 * Math.sin(x * 0.035 + frame * 0.09 + j * 1.9)).toFixed(1)}`;
    caustics.push(d);
  }
  const floor = mix(pool.water[1], '#001a33', 0.35);
  const ends = (PY1 - PY0) * (5 / Math.max(10, length));
  return (
    <g>
      <defs>
        <linearGradient id="cp-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pool.water[0]} />
          <stop offset="100%" stopColor={pool.water[1]} />
        </linearGradient>
      </defs>
      <rect x={PX0} y={PY0} width={PX1 - PX0} height={PY1 - PY0} fill="url(#cp-water)" />
      {Array.from({ length: LANES }, (_, i) => {
        const cx = PX0 + LANE_W * (i + 0.5);
        return (
          <g key={i} fill={floor} opacity={0.45}>
            <rect x={cx - 6} y={PY0 + 50} width={12} height={PY1 - PY0 - 100} rx={6} />
            <rect x={cx - 26} y={PY0 + 44} width={52} height={10} rx={5} />
            <rect x={cx - 26} y={PY1 - 54} width={52} height={10} rx={5} />
          </g>
        );
      })}
      {caustics.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#ffffff" strokeOpacity={pool.night ? 0.06 : 0.14} strokeWidth={3} />
      ))}
      {Array.from({ length: LANES - 1 }, (_, k) => {
        const x = PX0 + LANE_W * (k + 1);
        const floats: React.ReactNode[] = [];
        for (let y = PY0 + 8, i = 0; y < PY1 - 4; y += 15, i++) {
          const nearWall = y - PY0 < ends || PY1 - y < ends;
          const color = nearWall ? (i % 2 ? '#ef4444' : '#ffffff') : pool.ropes[i % 2];
          floats.push(<circle key={i} cx={x + Math.sin(y * 0.05 + frame * 0.08 + k) * 2} cy={y} r={7} fill={color} />);
        }
        return <g key={k}>{floats}</g>;
      })}
      {!pool.night &&
        sparkles.map(([x, y, ph, size], i) => {
          const v = Math.max(0, Math.sin(frame * 0.12 + ph));
          if (v < 0.1) return null;
          const r = size * v;
          return (
            <path
              key={i}
              d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`}
              fill="#ffffff"
              opacity={0.85}
            />
          );
        })}
    </g>
  );
}

function PoolLights() {
  const spots: [number, number][] = [];
  for (let y = PY0 + 110; y < PY1; y += 170) spots.push([PX0 + 6, y], [PX1 - 6, y]);
  return (
    <g>
      <defs>
        <radialGradient id="cp-light" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#e0fbff" stopOpacity={0.75} />
          <stop offset="100%" stopColor="#7dd3fc" stopOpacity={0} />
        </radialGradient>
      </defs>
      {spots.map(([x, y], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx={120} ry={90} fill="url(#cp-light)" />
          <circle cx={x} cy={y} r={9} fill="#f0fdff" />
        </g>
      ))}
    </g>
  );
}

function Swimmer({
  x,
  y,
  rot,
  turning,
  frame,
  resting,
  cap,
  accent,
}: {
  x: number;
  y: number;
  rot: number;
  turning: number;
  frame: number;
  resting: boolean;
  cap: string;
  accent: string;
}) {
  const th = useTheme();
  const skin = '#f1c7a5';
  const under = mix(skin, '#1aa3d9', 0.4);
  const phase = resting ? 0.25 : (frame % STROKE_FRAMES) / STROKE_FRAMES;
  const curl = 1 - 0.45 * turning;
  const bob = resting ? Math.sin(frame * 0.1) * 4 : 0;

  /** Hand position for one arm at stroke phase p; side -1 left, 1 right. */
  const hand = (p: number, side: number) => {
    if (resting) return { x: side * 34, y: 20, above: false };
    if (p < 0.5) {
      const u = p / 0.5;
      return { x: side * (16 + 12 * Math.sin(u * Math.PI)), y: -96 + u * 128, above: false };
    }
    const u = (p - 0.5) / 0.5;
    return { x: side * (30 + 26 * Math.sin(u * Math.PI)), y: 32 - u * 128, above: true };
  };
  const arms = [
    { side: -1, h: hand(phase, -1) },
    { side: 1, h: hand((phase + 0.5) % 1, 1) },
  ];
  const kick = resting ? 0 : Math.sin(frame * 0.7) * 6;

  return (
    <g transform={`translate(${x} ${y + bob}) rotate(${rot}) scale(1 ${curl})`}>
      {!resting && (
        <g opacity={0.5}>
          <path
            d="M-26 -10L-90 150M26 -10L90 150"
            stroke="#ffffff"
            strokeWidth={5}
            strokeLinecap="round"
            strokeOpacity={0.35}
          />
          {[0, 1, 2, 3, 4].map((k) => {
            const p = ((frame * 0.9 + k * 9) % 45) / 45;
            return (
              <circle
                key={k}
                cx={Math.sin(k * 2.3 + frame * 0.1) * 14}
                cy={96 + p * 90}
                r={8 - p * 5}
                fill="#ffffff"
                opacity={0.8 * (1 - p)}
              />
            );
          })}
        </g>
      )}
      {arms
        .filter((a) => !a.h.above)
        .map((a) => (
          <path
            key={a.side}
            d={`M${a.side * 24} -10L${a.h.x} ${a.h.y}`}
            stroke={under}
            strokeWidth={14}
            strokeLinecap="round"
          />
        ))}
      <path d={`M-9 42L${-12 - kick} 96M9 42L${12 + kick} 96`} stroke={skin} strokeWidth={15} strokeLinecap="round" />
      {!resting && (
        <>
          <circle cx={-12 - kick} cy={104} r={9 + Math.max(0, kick)} fill="#ffffff" opacity={0.6} />
          <circle cx={12 + kick} cy={104} r={9 + Math.max(0, -kick)} fill="#ffffff" opacity={0.6} />
        </>
      )}
      <ellipse cx={0} cy={10} rx={27} ry={40} fill={skin} />
      <path d="M-22 22Q0 30 22 22L18 50Q0 60 -18 50Z" fill={accent} />
      <ellipse cx={0} cy={-34} rx={20} ry={22} fill={cap} />
      <path
        d="M-16 -46Q0 -56 16 -46"
        fill="none"
        stroke={mix(cap, '#ffffff', 0.5)}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <path d="M-20 -40L20 -40" stroke="#1f2937" strokeWidth={4} />
      <ellipse cx={-8} cy={-44} rx={6} ry={4} fill="#1f2937" />
      <ellipse cx={8} cy={-44} rx={6} ry={4} fill="#1f2937" />
      {arms
        .filter((a) => a.h.above)
        .map((a) => (
          <g key={a.side}>
            <path d={`M${a.side * 24} -10L${a.h.x} ${a.h.y}`} stroke={skin} strokeWidth={16} strokeLinecap="round" />
            <circle cx={a.h.x} cy={a.h.y + 18} r={4} fill="#ffffff" opacity={0.8} />
          </g>
        ))}
      {resting && (
        <g transform={`scale(1 ${1 / curl}) rotate(${-rot})`}>
          <path
            d="M40 -120h110a18 18 0 0 1 18 18v26a18 18 0 0 1 -18 18h-80l-22 16l5 -16h-13a18 18 0 0 1 -18 -18v-26a18 18 0 0 1 18 -18z"
            fill="#ffffff"
            stroke="#1f2937"
            strokeWidth={4}
          />
          <text x={104} y={-80} textAnchor="middle" {...svgDisplay(th, 'heavy', 32)} fill="#1f2937">
            REST
          </text>
        </g>
      )}
    </g>
  );
}

function Ladder() {
  const x = PX1 - 4;
  return (
    <g stroke="#e5e7eb" strokeLinecap="round" fill="none">
      {[150, 206].map((y) => (
        <path key={y} d={`M${x + 52} ${y}H${x + 18}Q${x} ${y} ${x} ${y + 18}V${y + 40}`} strokeWidth={9} />
      ))}
      <path d={`M${x - 2} 176H${x - 26}M${x - 2} 196H${x - 26}`} strokeWidth={5} opacity={0.6} />
    </g>
  );
}

function Umbrella({ x, y, frame, accent }: { x: number; y: number; frame: number; accent: string }) {
  const r = 64;
  const spin = Math.sin(frame * 0.03) * 4;
  const wedges = Array.from({ length: 8 }, (_, i) => {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    return `M0 0L${r * Math.cos(a0)} ${r * Math.sin(a0)}A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)}Z`;
  });
  return (
    <g>
      <circle cx={x + 16} cy={y + 18} r={r} fill="#000000" opacity={0.14} />
      <g transform={`translate(${x} ${y}) rotate(${spin})`}>
        {wedges.map((d, i) => (
          <path key={i} d={d} fill={i % 2 ? '#ffffff' : accent} />
        ))}
        <circle r={r} fill="none" stroke={mix(accent, '#000000', 0.2)} strokeWidth={3} />
        <circle r={7} fill="#ffffff" stroke="#1f2937" strokeWidth={2} />
      </g>
    </g>
  );
}

function Lounger({ x, y, accent }: { x: number; y: number; accent: string }) {
  return (
    <g>
      <rect x={x - 34} y={y - 70} width={72} height={160} rx={14} fill="#000000" opacity={0.12} />
      <rect x={x - 38} y={y - 76} width={72} height={160} rx={14} fill="#ffffff" />
      {Array.from({ length: 9 }, (_, i) => (
        <line
          key={i}
          x1={x - 30}
          x2={x + 26}
          y1={y - 60 + i * 16}
          y2={y - 60 + i * 16}
          stroke="#d1d5db"
          strokeWidth={3}
        />
      ))}
      <rect x={x - 30} y={y - 20} width={56} height={84} rx={6} fill={accent} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={x - 30} y={y - 8 + i * 26} width={56} height={8} fill="#ffffff" opacity={0.7} />
      ))}
    </g>
  );
}

function Ring({ x, y, frame, accent }: { x: number; y: number; frame: number; accent: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <g transform={`translate(${x} ${y + Math.sin(frame * 0.04) * 18}) rotate(${frame * 0.6})`}>
      <circle r={r + 4} cx={6} cy={8} fill="none" stroke="#000000" strokeOpacity={0.12} strokeWidth={22} />
      <circle r={r} fill="none" stroke="#ffffff" strokeWidth={22} />
      <circle r={r} fill="none" stroke={accent} strokeWidth={22} strokeDasharray={`${c / 8} ${c / 8}`} />
      <path
        d={`M${-r + 6} -8a12 8 -30 0 1 16 -14`}
        stroke="#ffffff"
        strokeOpacity={0.7}
        strokeWidth={5}
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
}

function Duck({ x, y, rot, scale, frame }: { x: number; y: number; rot: number; scale: number; frame: number }) {
  const wobble = Math.sin(frame * 0.2 + x) * 3;
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot + wobble}) scale(${scale})`}>
      <ellipse cx={4} cy={6} rx={28} ry={22} fill="#000000" opacity={0.12} />
      <ellipse cx={0} cy={6} rx={22} ry={28} fill="#fde047" />
      <path d="M-14 8q-8 10 0 18M14 8q8 10 0 18" stroke="#eab308" strokeWidth={4} fill="none" strokeLinecap="round" />
      <circle cx={0} cy={-20} r={15} fill="#facc15" />
      <ellipse cx={0} cy={-36} rx={8} ry={6} fill="#f97316" />
      <circle cx={-6} cy={-24} r={3} fill="#1f2937" />
      <circle cx={6} cy={-24} r={3} fill="#1f2937" />
    </g>
  );
}

/** A mother duck and four ducklings paddling up the outer lane. */
function DuckParade({ frame }: { frame: number }) {
  const x = PX0 + LANE_W * 4.5;
  const span = PY1 - PY0 + 260;
  return (
    <g>
      {[0, 1, 2, 3, 4].map((k) => {
        const y = PY1 + 60 - ((frame * 1.3 + span - k * 48) % span) + (k ? 0 : -14);
        const sway = Math.sin(frame * 0.08 + k * 0.9) * 10;
        return <Duck key={k} x={x + sway} y={y + k * 0} rot={sway * 0.6} scale={k ? 0.62 : 1} frame={frame} />;
      })}
    </g>
  );
}

function Flamingo({ x, y, frame }: { x: number; y: number; frame: number }) {
  const drift = Math.sin(frame * 0.025) * 70;
  return (
    <g transform={`translate(${x} ${y + drift}) rotate(${Math.sin(frame * 0.04) * 10})`}>
      <ellipse cx={8} cy={12} rx={40} ry={52} fill="#000000" opacity={0.12} />
      <ellipse cx={0} cy={10} rx={36} ry={48} fill="#ff8fab" />
      <ellipse cx={0} cy={18} rx={22} ry={30} fill="#ffb3c6" />
      <path d="M0 -30C-30 -50 26 -70 6 -92" stroke="#ff8fab" strokeWidth={16} fill="none" strokeLinecap="round" />
      <circle cx={6} cy={-96} r={13} fill="#ff8fab" />
      <path d="M12 -104l14 -6l-4 12z" fill="#1f2937" />
      <circle cx={2} cy={-100} r={2.5} fill="#1f2937" />
    </g>
  );
}

function Palm({ x, y, frame }: { x: number; y: number; frame: number }) {
  const fronds = Array.from({ length: 9 }, (_, i) => (i / 9) * 360);
  const frond = (len: number) =>
    `M0 0C${len * 0.3} -${len * 0.18} ${len * 0.7} -${len * 0.16} ${len} 0C${len * 0.7} ${len * 0.12} ${len * 0.3} ${len * 0.14} 0 0Z`;
  return (
    <g>
      <g transform={`translate(${x + 30} ${y + 34})`} opacity={0.14}>
        {fronds.map((a) => (
          <path key={a} d={frond(130)} fill="#000000" transform={`rotate(${a})`} />
        ))}
      </g>
      <g transform={`translate(${x} ${y}) rotate(${Math.sin(frame * 0.03) * 5})`}>
        {fronds.map((a, i) => (
          <g key={a} transform={`rotate(${a + Math.sin(frame * 0.06 + i) * 3})`}>
            <path d={frond(130)} fill={i % 2 ? '#2f9e44' : '#3fb950'} />
            <path d="M6 0H118" stroke="#1f6f30" strokeWidth={2.5} />
          </g>
        ))}
        <circle cx={-8} cy={-6} r={10} fill="#7c4a1e" />
        <circle cx={8} cy={-4} r={10} fill="#8b5a2b" />
        <circle cx={0} cy={8} r={10} fill="#6b3f17" />
      </g>
    </g>
  );
}

function Leaves({ frame }: { frame: number }) {
  const leaf = (len: number) =>
    `M0 0C${len * 0.2} -${len * 0.45} ${len * 0.8} -${len * 0.45} ${len} 0C${len * 0.8} ${len * 0.45} ${len * 0.2} ${len * 0.45} 0 0Z`;
  const spots: [number, number, number][] = [
    [0, 0, 30],
    [W, 0, 150],
    [0, H, -40],
    [W, H, 200],
    [0, H * 0.45, 0],
  ];
  return (
    <g>
      {spots.map(([x, y, a], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${a + Math.sin(frame * 0.05 + i) * 4})`}>
          <path d={leaf(170)} fill="#2d6a4f" />
          <path d={leaf(130)} fill="#40916c" transform="rotate(28)" />
          <path d={leaf(120)} fill="#1b4332" transform="rotate(-30)" />
          <path d="M6 0H160" stroke="#95d5b2" strokeWidth={3} opacity={0.6} />
        </g>
      ))}
    </g>
  );
}

function Snow({ frame }: { frame: number }) {
  const flakes = useMemo(() => {
    const r = seeded(21);
    return Array.from({ length: 60 }, () => [r() * W, r() * H, 2.5 + r() * 4, r() * 6.28] as const);
  }, []);
  return (
    <g>
      {[0, 1, 2].map((k) => {
        const p = ((frame * 0.6 + k * 60) % 180) / 180;
        const y = PY1 - 40 - p * (PY1 - PY0);
        return (
          <path
            key={k}
            d={`M${PX0 + 80 + k * 180} ${y}q20 -30 0 -60t0 -60`}
            fill="none"
            stroke="#ffffff"
            strokeWidth={14}
            strokeLinecap="round"
            opacity={0.25 * Math.sin(p * Math.PI)}
          />
        );
      })}
      {flakes.map(([x, y, r, ph], i) => (
        <circle
          key={i}
          cx={(x + Math.sin(frame * 0.05 + ph) * 14 + W) % W}
          cy={(y + frame * (0.9 + r * 0.2)) % H}
          r={r}
          fill="#ffffff"
          opacity={0.9}
        />
      ))}
    </g>
  );
}
