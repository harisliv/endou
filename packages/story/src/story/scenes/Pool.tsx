// An eight-lane pool seen from the side, with the swimmer turning at each wall
// in lane 4.

import { useMemo } from 'react';
import { MAX_FRAMES, HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { mix } from '@endou/core/story/themes';
import { useTheme } from '../ui';
import { fitView, pathOf, project, rectPath, type View } from '@endou/core/story/scenes/perspective';
import type { SceneBox } from './Track';

const LANES = 8;
const LANE = 2.5;
const WIDTH_M = LANES * LANE;
const DECK = 3;
const SWIM_LANE = 3;
const FLAG_HEIGHT = 1.8;
/** Ropes are red this close to each wall. */
const ROPE_END = 5;
const YAW = 0.12;
/** A long pool is turned diagonally so it fills the frame instead of a thin strip. */
const LONG_POOL_YAW = 0.5;

/** Where along the pool the swimmer is after `dist` metres, and which way they swim. */
function swimmerX(dist: number, length: number): { x: number; dir: 1 | -1 } {
  const along = ((dist % (2 * length)) + 2 * length) % (2 * length);
  return along <= length ? { x: -length / 2 + along, dir: 1 } : { x: length / 2 - (along - length), dir: -1 };
}

export function PoolScene({
  box,
  frame,
  length,
  dist,
  color,
  resting,
}: {
  box: SceneBox;
  frame: number;
  /** Pool length in metres. */
  length: number;
  /** Metres since the activity start. */
  dist: number;
  color: string;
  resting: boolean;
}) {
  const t = useTheme();
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const base = length > 30 ? LONG_POOL_YAW : 0;
  const viewAt = useMemo(() => {
    const outline: [number, number][] = [
      [-half - DECK, -hw - DECK],
      [half + DECK, -hw - DECK],
      [half + DECK, hw + DECK],
      [-half - DECK, hw + DECK],
    ];
    return fitView(outline, box, { pitch: 0.82, dist: Math.max(40, length * 1.9) }, [base - YAW, base, base + YAW]);
  }, [box, half, hw, length, base]);
  const view = viewAt(base + YAW - (2 * YAW * frame) / MAX_FRAMES);
  const ropes = buildRopes(view, length);

  const laneY = -hw + LANE / 2 + SWIM_LANE * LANE;
  const { x, dir } = swimmerX(dist, length);
  const sx = Math.min(half - 0.4, Math.max(-half + 0.4, x));
  const [px, py] = project(view, sx, laneY);
  const [qx, qy] = project(view, sx, laneY + 0.5);
  const scale = Math.hypot(px - qx, py - qy) * 2;
  const dotR = Math.max(14, scale * 0.6);
  const wallX = dir === 1 ? -half : half;
  const lengthDone = (((dist % length) + length) % length) / length;
  const pulse = resting ? (frame % 30) / 30 : 0;

  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
      <defs>
        <radialGradient id="pool-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={mix(t.bg, t.accent, 0.25)} stopOpacity={0.9} />
          <stop offset="100%" stopColor={t.bg} stopOpacity={0} />
        </radialGradient>
        <linearGradient id="pool-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a5480" />
          <stop offset="100%" stopColor="#1ba6dc" />
        </linearGradient>
        <linearGradient id="pool-deck" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1c2433" />
          <stop offset="100%" stopColor="#2c3647" />
        </linearGradient>
        <clipPath id="pool-clip">
          <path d={rectPath(view, -half, -hw, half, hw)} />
        </clipPath>
      </defs>

      <ellipse
        cx={box.x + box.w / 2}
        cy={box.y + box.h / 2}
        rx={box.w * 0.65}
        ry={box.h * 0.6}
        fill="url(#pool-glow)"
      />
      <path d={rectPath(view, -half - DECK, -hw - DECK, half + DECK, hw + DECK)} fill="url(#pool-deck)" />
      <path d={rectPath(view, -half - 0.35, -hw - 0.35, half + 0.35, hw + 0.35)} fill="#dfe6ee" opacity={0.85} />
      <path d={rectPath(view, -half, -hw, half, hw)} fill="url(#pool-water)" />

      <g clipPath="url(#pool-clip)">
        {Array.from({ length: LANES }, (_, i) => (
          <LaneMarking key={i} view={view} y={-hw + LANE / 2 + i * LANE} length={length} />
        ))}
        {caustics(view, length, frame).map((d, i) => (
          <path key={i} d={d} fill="none" stroke="#ffffff" strokeOpacity={0.09} strokeWidth={2.5} />
        ))}
      </g>

      {/* Starting blocks at the near-left end. */}
      {Array.from({ length: LANES }, (_, i) => {
        const y = -hw + LANE / 2 + i * LANE;
        return (
          <path key={i} d={rectPath(view, -half - 0.9, y - 0.3, -half - 0.25, y + 0.3)} fill="#eef2f6" opacity={0.9} />
        );
      })}

      {ropes.map((r, i) => (
        <path key={i} d={r.d} stroke={r.color} strokeWidth={r.w} strokeLinecap="round" />
      ))}

      {/* This length so far, and the swimmer's wake. */}
      {!resting && (
        <path
          d={pathOf(view, [
            [wallX, laneY],
            [sx, laneY],
          ])}
          stroke={color}
          strokeOpacity={0.55}
          strokeWidth={dotR * 0.9}
          strokeLinecap="round"
        />
      )}
      {!resting &&
        [1, 2, 3, 4, 5].map((k) => {
          const [wx, wy] = project(view, sx - dir * k * 0.55, laneY + (k % 2 ? 0.18 : -0.18));
          return (
            <circle key={k} cx={wx} cy={wy} r={dotR * (0.75 - k * 0.09)} fill="#ffffff" opacity={0.42 - k * 0.07} />
          );
        })}
      {resting && (
        <circle
          cx={px}
          cy={py}
          r={dotR + pulse * dotR * 3}
          fill="none"
          stroke={color}
          strokeWidth={4}
          opacity={1 - pulse}
        />
      )}
      <circle cx={px} cy={py} r={dotR * 2.4} fill={color} opacity={0.2} />
      <circle cx={px} cy={py} r={dotR} fill={color} stroke="#ffffff" strokeWidth={4} />

      <BackstrokeFlags view={view} x={-half + 5} hw={hw} />
      <BackstrokeFlags view={view} x={half - 5} hw={hw} />

      {/* Turn marker: a light that fills as the length nears the wall. */}
      <circle
        cx={project(view, dir === 1 ? half : -half, laneY)[0]}
        cy={project(view, dir === 1 ? half : -half, laneY)[1]}
        r={dotR * 0.8}
        fill={color}
        opacity={resting ? 0 : 0.15 + 0.6 * lengthDone ** 4}
      />
    </svg>
  );
}

/** Dark stripe along the lane floor with a T at each end. */
function LaneMarking({ view, y, length }: { view: View; y: number; length: number }) {
  const half = length / 2;
  const w = 0.13;
  return (
    <g fill="#06324d" opacity={0.75}>
      <path d={rectPath(view, -half + 2, y - w, half - 2, y + w)} />
      <path d={rectPath(view, -half + 2 - w, y - 0.5, -half + 2 + w, y + 0.5)} />
      <path d={rectPath(view, half - 2 - w, y - 0.5, half - 2 + w, y + 0.5)} />
    </g>
  );
}

function buildRopes(view: View, length: number) {
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const out: { d: string; color: string; w: number }[] = [];
  const seg = length > 30 ? 1 : 0.5;
  for (let k = 1; k < LANES; k++) {
    const y = -hw + k * LANE;
    const [ax, ay] = project(view, 0, y);
    const [bx, by] = project(view, 0, y + 0.2);
    const w = Math.max(3, Math.hypot(ax - bx, ay - by) * 1.1);
    for (let x = -half, i = 0; x < half - 1e-6; x += seg, i++) {
      const end = x < -half + ROPE_END || x >= half - ROPE_END;
      const color = end ? (i % 2 ? '#ef4444' : '#f8fafc') : i % 2 ? '#2563eb' : '#facc15';
      out.push({
        d: pathOf(view, [
          [x, y],
          [x + seg * 0.82, y],
        ]),
        color,
        w,
      });
    }
  }
  return out;
}

/** Light ripples on the pool floor, drifting slowly. */
function caustics(view: View, length: number, frame: number): string[] {
  const half = length / 2;
  const hw = WIDTH_M / 2;
  const out: string[] = [];
  for (let j = 0; j < 14; j++) {
    const y0 = -hw + (j + 0.5) * (WIDTH_M / 14);
    const pts: [number, number][] = [];
    for (let x = -half; x <= half; x += length / 60)
      pts.push([x, y0 + 0.28 * Math.sin(x * 0.9 + frame * 0.07 + j * 1.7)]);
    out.push(pathOf(view, pts));
  }
  return out;
}

function BackstrokeFlags({ view, x, hw }: { view: View; x: number; hw: number }) {
  const y0 = -hw - 1;
  const y1 = hw + 1;
  const flags: string[] = [];
  for (let y = y0; y < y1 - 0.3; y += 0.6) {
    const a = project(view, x, y, FLAG_HEIGHT);
    const b = project(view, x, y + 0.45, FLAG_HEIGHT);
    const c = project(view, x, y + 0.22, FLAG_HEIGHT - 0.4);
    flags.push(
      `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}Z`,
    );
  }
  const post = (y: number) => {
    const [ax, ay] = project(view, x, y, 0);
    const [bx, by] = project(view, x, y, FLAG_HEIGHT);
    return `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`;
  };
  const [lx, ly] = project(view, x, y0, FLAG_HEIGHT);
  const [rx, ry] = project(view, x, y1, FLAG_HEIGHT);
  return (
    <g>
      <path d={`${post(y0)}${post(y1)}`} stroke="#cbd5e1" strokeWidth={3} />
      <path d={`M${lx} ${ly}L${rx} ${ry}`} stroke="#e2e8f0" strokeWidth={1.5} strokeOpacity={0.8} />
      {flags.map((d, i) => (
        <path key={i} d={d} fill={i % 2 ? '#f8fafc' : '#ef4444'} opacity={0.9} />
      ))}
    </g>
  );
}
