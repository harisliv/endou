import { useMemo } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { loadFont as loadBarlow } from '@remotion/google-fonts/BarlowCondensed';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { COLORS, type Activity } from '../model';
import type { StoryMap, WaterLabel } from '../map/buildMap';
import { cameraAt, layerOpacities, layerTransform, routeToScreen } from './camera';
import { formatClock, formatDistance, formatPace } from './format';
import { activityTitle, buildSegments, frameState, HEIGHT, legAvgSpeed, OUTRO_END, pointAt, WIDTH } from './timeline';

const { fontFamily: display } = loadBarlow('normal', { weights: ['500', '700', '800'], subsets: ['latin'] });
const { fontFamily: body } = loadInter('normal', { weights: ['400', '600'], subsets: ['latin'] });

export type StoryProps = {
  activity: Activity;
  map: StoryMap;
  showHr: boolean;
};

/** Where the route is fitted, and where a water label may go (between the panels). */
export const FULL_BLEED_ROUTE_BOX: [[number, number], [number, number]] = [
  [110, 540],
  [970, 1290],
];
export const FULL_BLEED_LABEL_BOX: [[number, number], [number, number]] = [
  [40, 470],
  [1040, 1330],
];

const SIDE = 72;
const legColor = (kind: Activity['legs'][number]['kind']) => COLORS[kind];

export const FullBleed: React.FC<StoryProps> = ({ activity, map, showHr }) => {
  const frame = useCurrentFrame();
  const segments = useMemo(() => buildSegments(activity), [activity]);
  const state = frameState(frame, segments, activity);
  const leg = activity.legs[state.legIndex];
  const { i, frac } = pointAt(activity, state.t);
  const p0 = activity.points[i];
  const p1 = activity.points[Math.min(i + 1, activity.points.length - 1)];

  const basePath = useMemo(() => pathBetween(map, 0, activity.points.length), [map, activity]);
  const finished = state.phase === 'outro' || state.phase === 'totals';
  const legPaths = activity.legs.map((l, li) => {
    if (li > state.legIndex || state.phase === 'intro') return '';
    if (li < state.legIndex || finished) return pathBetween(map, l.firstPoint, l.lastPoint);
    return pathBetween(map, l.firstPoint, Math.min(i + 1, l.lastPoint), dotXY(map, i, frac));
  });
  const dotRoute = state.phase === 'intro' ? firstVisible(map) : dotXY(map, i, frac);

  const cam = cameraAt(frame, segments, map, activity);
  const view = routeToScreen(cam, map.focus);
  const dot = dotRoute ? [dotRoute[0] * view.s + view.tx, dotRoute[1] * view.s + view.ty] : null;
  const opacities = layerOpacities(map.layers, cam);

  const mapIn = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const isTransition = leg.kind === 'transition';
  const speed = p0.speed + (p1.speed - p0.speed) * frac;
  const pace = formatPace(leg.kind, speed);
  const hr = p0.hr ?? p1.hr;
  const routeStroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, fontFamily: body, color: 'white', overflow: 'hidden' }}>
      <AbsoluteFill style={{ opacity: mapIn }}>
        {map.layers.map((layer, li) => {
          if (opacities[li] <= 0) return null;
          const t = layerTransform(layer, cam, map.focus);
          const width = Math.round(layer.rect.w * layer.s);
          const height = Math.round(layer.rect.h * layer.s);
          return (
            <div
              key={li}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width,
                height,
                transformOrigin: '0 0',
                transform: `translate(${t.tx}px, ${t.ty}px) scale(${t.r})`,
                opacity: opacities[li],
              }}
            >
              <Img src={layer.image} style={{ position: 'absolute', left: 0, top: 0, width, height }} />
              {layer.waterLabel && <WaterName label={layer.waterLabel} />}
            </div>
          );
        })}
      </AbsoluteFill>

      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0, opacity: mapIn }}>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          <path d={basePath} {...routeStroke} stroke="#05070c" strokeOpacity={0.85} strokeWidth={14} />
          <path d={basePath} {...routeStroke} stroke="#ffffff" strokeOpacity={0.2} strokeWidth={5} />
          {legPaths.map((d, li) =>
            d ? (
              <g key={li}>
                <path d={d} {...routeStroke} stroke="#05070c" strokeWidth={17} />
                <path d={d} {...routeStroke} stroke={legColor(activity.legs[li].kind)} strokeWidth={8} />
              </g>
            ) : null,
          )}
        </g>
        {dot && <Dot x={dot[0]} y={dot[1]} color={legColor(leg.kind)} frame={frame} pulse={isTransition && state.phase === 'draw'} />}
      </svg>

      <TopPanel activity={activity} map={map} frame={frame} state={state} />
      <BottomPanel
        activity={activity}
        state={state}
        pace={pace}
        isTransition={isTransition}
        hr={showHr ? hr : null}
        showHr={showHr}
        frame={frame}
      />

      {state.phase === 'totals' && <Totals activity={activity} showHr={showHr} frame={frame - OUTRO_END} />}
    </AbsoluteFill>
  );
};

function WaterName({ label }: { label: WaterLabel }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: label.x - 500,
        top: label.y - label.fontSize,
        width: 1000,
        textAlign: 'center',
        fontFamily: display,
        fontStyle: 'italic',
        fontWeight: 500,
        fontSize: label.fontSize,
        lineHeight: `${label.fontSize * 2}px`,
        letterSpacing: '0.3em',
        color: '#3d6a92',
      }}
    >
      {label.text}
    </div>
  );
}

function TopPanel({ activity, map, frame, state }: { activity: Activity; map: StoryMap; frame: number; state: ReturnType<typeof frameState> }) {
  const leg = activity.legs[state.legIndex];
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const label = state.phase === 'intro' ? title : leg.label;
  const color = state.phase === 'intro' ? '#ffffff' : legColor(leg.kind);
  const labelIn = interpolate(frame - (state.phase === 'intro' ? 0 : segmentStartFrame(activity, state.legIndex)), [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: WIDTH,
        height: 560,
        backgroundImage: `linear-gradient(180deg, ${COLORS.bg} 0%, rgba(11,15,23,0.92) 45%, rgba(11,15,23,0) 100%)`,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 210,
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 28,
          fontWeight: 600,
          letterSpacing: '0.18em',
          color: 'rgba(255,255,255,0.6)',
          textTransform: 'uppercase',
        }}
      >
        <span>{[title, map.areaName].filter(Boolean).join(' · ')}</span>
        <span>{date}</span>
      </div>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 262, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span
          style={{
            fontFamily: display,
            fontWeight: 800,
            fontSize: 112,
            lineHeight: '120px',
            color,
            letterSpacing: '0.02em',
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {label}
        </span>
        <span style={{ fontFamily: display, fontWeight: 700, fontSize: 132, lineHeight: '120px' }}>
          {formatClock(state.t, activity.duration >= 3600)}
        </span>
      </div>
    </div>
  );
}

function segmentStartFrame(activity: Activity, legIndex: number) {
  return buildSegments(activity)[legIndex]?.f0 ?? 0;
}

function BottomPanel({
  activity,
  state,
  pace,
  isTransition,
  hr,
  showHr,
  frame,
}: {
  activity: Activity;
  state: ReturnType<typeof frameState>;
  pace: { value: string; unit: string };
  isTransition: boolean;
  hr: number | null;
  showHr: boolean;
  frame: number;
}) {
  const leg = activity.legs[state.legIndex];
  const legElapsed = Math.max(0, state.t - leg.start);
  const barWidth = WIDTH - SIDE * 2;
  const gap = 8;
  const totalTime = activity.legs.reduce((a, l) => a + (l.end - l.start), 0) || 1;
  const usable = barWidth - gap * (activity.legs.length - 1);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 1250,
        width: WIDTH,
        height: HEIGHT - 1250,
        backgroundImage: `linear-gradient(0deg, ${COLORS.bg} 0%, rgba(11,15,23,0.94) 55%, rgba(11,15,23,0) 100%)`,
      }}
    >
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 120, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '0.2em', color: 'rgba(255,255,255,0.55)' }}>
            {isTransition ? 'IN TRANSITION' : leg.kind === 'bike' ? 'SPEED' : 'PACE'}
          </div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 112, lineHeight: '112px' }}>
            {isTransition ? formatClock(legElapsed) : pace.value}
            <span style={{ fontSize: 40, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 10 }}>{isTransition ? '' : pace.unit}</span>
          </div>
        </div>
        {showHr && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '0.2em', color: 'rgba(255,255,255,0.55)' }}>HEART RATE</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 16 }}>
              <Heart hr={hr} frame={frame} size={58} />
              <span style={{ fontFamily: display, fontWeight: 700, fontSize: 112, lineHeight: '112px' }}>
                {hr ?? '—'}
              </span>
            </div>
          </div>
        )}
      </div>

      {showHr && <HrLine activity={activity} t={state.t} top={270} width={barWidth} />}

      <div style={{ position: 'absolute', left: SIDE, top: showHr ? 400 : 290, width: barWidth, height: 14, display: 'flex', gap }}>
        {activity.legs.map((l, li) => {
          const w = Math.max(10, ((l.end - l.start) / totalTime) * usable);
          const fill = Math.min(1, Math.max(0, (state.t - l.start) / (l.end - l.start || 1)));
          return (
            <div key={li} style={{ width: w, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
              <div style={{ width: w * fill, height: 14, backgroundColor: legColor(l.kind) }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HrLine({ activity, t, top, width }: { activity: Activity; t: number; top: number; width: number }) {
  const height = 90;
  const series = useMemo(() => {
    const n = 240;
    const pts = activity.points;
    const out: { t: number; hr: number }[] = [];
    let k = 0;
    for (let s = 0; s <= n; s++) {
      const ts = (s / n) * activity.duration;
      while (k < pts.length - 1 && pts[k].t < ts) k++;
      // Average a small neighbourhood to keep the line calm.
      let sum = 0;
      let cnt = 0;
      for (let j = Math.max(0, k - 4); j <= Math.min(pts.length - 1, k + 4); j++) {
        const h = pts[j].hr;
        if (h !== null) {
          sum += h;
          cnt++;
        }
      }
      if (cnt) out.push({ t: ts, hr: sum / cnt });
    }
    return out;
  }, [activity]);
  if (series.length < 2) return null;
  const min = Math.min(...series.map((s) => s.hr)) - 4;
  const max = Math.max(...series.map((s) => s.hr)) + 4;
  const x = (ts: number) => (ts / activity.duration) * width;
  const y = (h: number) => height - ((h - min) / (max - min)) * height;
  const shown = series.filter((s) => s.t <= t);
  const d = shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.hr).toFixed(1)}`).join('');
  const last = shown[shown.length - 1];

  return (
    <svg width={width} height={height + 12} style={{ position: 'absolute', left: SIDE, top }}>
      <path
        d={series.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.hr).toFixed(1)}`).join('')}
        fill="none"
        stroke="rgba(255,255,255,0.1)"
        strokeWidth={3}
      />
      {d && <path d={d} fill="none" stroke={COLORS.hr} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />}
      {last && <circle cx={x(last.t)} cy={y(last.hr)} r={7} fill={COLORS.hr} />}
    </svg>
  );
}

function Heart({ hr, frame, size }: { hr: number | null; frame: number; size: number }) {
  // Beat at the actual heart rate.
  const phase = ((frame / 30) * ((hr ?? 60) / 60)) % 1;
  const beat = 1 + 0.16 * Math.max(0, Math.sin(phase * Math.PI * 2)) ** 3;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `scale(${beat})` }}>
      <path
        d="M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z"
        fill={COLORS.hr}
      />
    </svg>
  );
}

function Dot({ x, y, color, frame, pulse }: { x: number; y: number; color: string; frame: number; pulse: boolean }) {
  const ring = pulse ? (frame % 24) / 24 : 0;
  return (
    <g>
      <circle cx={x} cy={y} r={40} fill={color} opacity={0.12} />
      <circle cx={x} cy={y} r={24} fill={color} opacity={0.22} />
      {pulse && <circle cx={x} cy={y} r={14 + ring * 46} fill="none" stroke={color} strokeWidth={4} opacity={1 - ring} />}
      <circle cx={x} cy={y} r={12} fill={color} stroke="#ffffff" strokeWidth={4} />
    </g>
  );
}

function Totals({ activity, showHr, frame }: { activity: Activity; showHr: boolean; frame: number }) {
  const bg = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const countUp = (delay: number) =>
    interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const appear = (delay: number) => {
    const v = interpolate(frame, [delay, delay + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity: v, transform: `translateY(${(1 - v) * 24}px)` };
  };
  const dist = formatDistance(activity.distance * countUp(12));
  const rows = activity.legs;

  return (
    <AbsoluteFill style={{ backgroundColor: `rgba(11,15,23,${bg})`, padding: `250px ${SIDE}px 0` }}>
      <div style={{ ...appear(6), fontSize: 28, fontWeight: 600, letterSpacing: '0.2em', color: 'rgba(255,255,255,0.55)' }}>
        {activityTitle(activity)} · TOTAL TIME
      </div>
      <div style={{ ...appear(6), fontFamily: display, fontWeight: 800, fontSize: 230, lineHeight: '230px' }}>
        {formatClock(activity.duration * countUp(6), activity.duration >= 3600)}
      </div>

      <div style={{ display: 'flex', gap: 80, marginTop: 24 }}>
        <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(12)} />
        {showHr && activity.avgHr !== null && (
          <Stat label="AVG HEART RATE" value={String(Math.round(activity.avgHr * countUp(16)))} unit="bpm" color={COLORS.hr} style={appear(16)} />
        )}
      </div>

      <div style={{ marginTop: 56, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {rows.map((l, li) => {
          const delay = 22 + li * 5;
          const isT = l.kind === 'transition';
          const pace = formatPace(l.kind, legAvgSpeed(l));
          const d = formatDistance(l.distance);
          return (
            <div
              key={li}
              style={{
                ...appear(delay),
                display: 'flex',
                alignItems: 'baseline',
                gap: 24,
                paddingBottom: 16,
                borderBottom: '2px solid rgba(255,255,255,0.08)',
              }}
            >
              <span style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: legColor(l.kind), alignSelf: 'center' }} />
              <span style={{ fontFamily: display, fontWeight: 700, fontSize: isT ? 44 : 60, width: 170, color: legColor(l.kind) }}>{l.label}</span>
              <span style={{ fontFamily: display, fontWeight: 700, fontSize: isT ? 44 : 60, width: 240 }}>
                {formatClock((l.end - l.start) * countUp(delay))}
              </span>
              {!isT && (
                <span style={{ fontSize: 30, color: 'rgba(255,255,255,0.7)' }}>
                  {d.value} {d.unit} · {pace.value} {pace.unit}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* End title crediting the map data, as the OpenStreetMap licence (ODbL) requires. */}
      <div
        style={{
          ...appear(40),
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          bottom: 380,
          textAlign: 'center',
          fontSize: 26,
          lineHeight: '40px',
          color: 'rgba(255,255,255,0.55)',
        }}
      >
        Map data from OpenStreetMap
        <br />
        <span style={{ fontSize: 22, color: 'rgba(255,255,255,0.4)' }}>openstreetmap.org/copyright</span>
      </div>
    </AbsoluteFill>
  );
}

function Stat({ label, value, unit, color, style }: { label: string; value: string; unit: string; color?: string; style: React.CSSProperties }) {
  return (
    <div style={style}>
      <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '0.2em', color: 'rgba(255,255,255,0.55)' }}>{label}</div>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: 96, lineHeight: '100px', color: color ?? 'white' }}>
        {value}
        <span style={{ fontSize: 40, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 10 }}>{unit}</span>
      </div>
    </div>
  );
}

// ---- route geometry helpers ----

function pathBetween(map: StoryMap, from: number, to: number, tail?: [number, number] | null): string {
  let d = '';
  let pen = false;
  for (let k = from; k < to; k++) {
    const x = map.xs[k];
    const y = map.ys[k];
    if (x === null || y === null) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x} ${y}`;
    pen = true;
  }
  if (tail && pen) d += `L${tail[0].toFixed(1)} ${tail[1].toFixed(1)}`;
  return d;
}

function dotXY(map: StoryMap, i: number, frac: number): [number, number] | null {
  const x0 = map.xs[i];
  const y0 = map.ys[i];
  const x1 = map.xs[i + 1] ?? x0;
  const y1 = map.ys[i + 1] ?? y0;
  if (x0 === null || y0 === null) return null;
  if (x1 === null || y1 === null) return [x0, y0];
  return [x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac];
}

function firstVisible(map: StoryMap): [number, number] | null {
  const k = map.xs.findIndex((x) => x !== null);
  return k >= 0 ? [map.xs[k]!, map.ys[k]!] : null;
}
