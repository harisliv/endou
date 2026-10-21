// A standard 400 m athletics track seen from the stands, with the runner going
// round lane 1 counter-clockwise from the finish line.

import { useMemo } from 'react';
import { MAX_FRAMES, HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { mix } from '@endou/core/story/themes';
import { useTheme } from '../ui';
import { fitView, pathOf, project, rectPath, type View } from '@endou/core/story/scenes/perspective';

export type SceneBox = { x: number; y: number; w: number; h: number };

const STRAIGHT = 84.39;
/** Inner kerb radius; lane 1 is measured 0.3 m outside it, which makes the 400 m. */
const KERB = 36.5;
const LANE = 1.22;
const LANES = 8;
const OUTER = KERB + LANES * LANE;
const RUN_RADIUS = KERB + 0.3;
const LAP = 400;
const YAW = 0.15;

/** Point `a` metres along the oval of radius `r`, from the finish line, counter-clockwise. */
function ovalPoint(a: number, r: number): [number, number] {
  const half = STRAIGHT / 2;
  const bend = Math.PI * r;
  const perimeter = 2 * STRAIGHT + 2 * bend;
  a = ((a % perimeter) + perimeter) % perimeter;
  if (a < bend) {
    const th = -Math.PI / 2 + a / r;
    return [half + r * Math.cos(th), r * Math.sin(th)];
  }
  a -= bend;
  if (a < STRAIGHT) return [half - a, r];
  a -= STRAIGHT;
  if (a < bend) {
    const th = Math.PI / 2 + a / r;
    return [-half + r * Math.cos(th), r * Math.sin(th)];
  }
  return [-half + (a - bend), -r];
}

function ring(r: number, n = 180): [number, number][] {
  const perimeter = 2 * STRAIGHT + 2 * Math.PI * r;
  return Array.from({ length: n }, (_, i) => ovalPoint((i / n) * perimeter, r));
}

/** Where the runner is on the track after `dist` metres. */
function runnerPoint(dist: number): [number, number] {
  const perimeter = 2 * STRAIGHT + 2 * Math.PI * RUN_RADIUS;
  return ovalPoint(((dist % LAP) / LAP) * perimeter, RUN_RADIUS);
}

export function TrackScene({
  box,
  frame,
  dist,
  lapStartDist,
  color,
  resting,
}: {
  box: SceneBox;
  frame: number;
  /** Metres since the activity start. */
  dist: number;
  lapStartDist: number;
  color: string;
  resting: boolean;
}) {
  const t = useTheme();
  const viewAt = useMemo(() => fitView(ring(OUTER + 4, 90), box, { pitch: 1.1, dist: 260 }, [-YAW, 0, YAW]), [box]);
  const view = viewAt(-YAW + (2 * YAW * frame) / MAX_FRAMES);

  const outer = pathOf(view, ring(OUTER), true);
  const inner = pathOf(view, ring(KERB), true);
  const apron = pathOf(view, ring(OUTER + 4), true);
  const stripes = infieldStripes(view);

  // Trail: this lap so far, at most one full lap back.
  const from = Math.max(lapStartDist, dist - LAP + 2);
  const trail: [number, number][] = [];
  for (let d = from; d < dist; d += 2) trail.push(runnerPoint(d));
  trail.push(runnerPoint(dist));
  const trailPath = trail.length > 1 ? pathOf(view, trail) : '';
  const [rx, ry] = runnerPoint(dist);
  const [dx, dy] = project(view, rx, ry);
  const [sx, sy] = project(view, rx, ry - 2.2);
  const dotR = Math.max(15, Math.hypot(dx - sx, dy - sy) * 1.3);
  const ring_ = resting ? (frame % 30) / 30 : 0;

  return (
    <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
      <defs>
        <radialGradient id="trk-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={mix(t.bg, t.ink, 0.14)} stopOpacity={0.9} />
          <stop offset="100%" stopColor={t.bg} stopOpacity={0} />
        </radialGradient>
        <linearGradient id="trk-tartan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7d3324" />
          <stop offset="100%" stopColor="#cf5c3f" />
        </linearGradient>
        <linearGradient id="trk-grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#163d29" />
          <stop offset="100%" stopColor="#2a6b43" />
        </linearGradient>
        <clipPath id="trk-infield">
          <path d={inner} />
        </clipPath>
      </defs>

      <ellipse
        cx={box.x + box.w / 2}
        cy={box.y + box.h / 2}
        rx={box.w * 0.62}
        ry={box.h * 0.62}
        fill="url(#trk-glow)"
      />
      <path d={apron} fill={mix(t.bg, t.ink, 0.08)} />
      <path d={`${outer}${inner}`} fill="url(#trk-tartan)" fillRule="evenodd" />
      <path d={inner} fill="url(#trk-grass)" />
      <g clipPath="url(#trk-infield)">
        {stripes.map((d, i) => (
          <path key={i} d={d} fill="#ffffff" opacity={0.045} />
        ))}
      </g>

      {Array.from({ length: LANES + 1 }, (_, k) => (
        <path
          key={k}
          d={pathOf(view, ring(KERB + k * LANE), true)}
          fill="none"
          stroke="#ffffff"
          strokeOpacity={k === 0 ? 0.95 : 0.6}
          strokeWidth={k === 0 ? 4 : 2}
        />
      ))}
      <path d={pathOf(view, [ovalPoint(0, KERB), ovalPoint(0, OUTER)])} stroke="#ffffff" strokeWidth={6} />

      {trailPath && (
        <>
          <path
            d={trailPath}
            fill="none"
            stroke={color}
            strokeOpacity={0.35}
            strokeWidth={dotR * 1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={trailPath}
            fill="none"
            stroke={color}
            strokeWidth={dotR * 0.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      <ellipse cx={dx} cy={dy + dotR * 0.35} rx={dotR * 1.5} ry={dotR * 0.6} fill="#000000" opacity={0.35} />
      {resting && (
        <circle
          cx={dx}
          cy={dy}
          r={dotR + ring_ * dotR * 3}
          fill="none"
          stroke={color}
          strokeWidth={4}
          opacity={1 - ring_}
        />
      )}
      <circle cx={dx} cy={dy} r={dotR * 2.4} fill={color} opacity={0.18} />
      <circle cx={dx} cy={dy} r={dotR} fill={color} stroke="#ffffff" strokeWidth={4} />
    </svg>
  );
}

/** Mowing stripes across the infield. */
function infieldStripes(view: View): string[] {
  const out: string[] = [];
  const w = 9;
  const half = STRAIGHT / 2 + KERB;
  for (let x = -half, i = 0; x < half; x += w, i++)
    if (i % 2 === 0) out.push(rectPath(view, x, -KERB, Math.min(half, x + w), KERB));
  return out;
}
