import { useMemo } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { COLORS, type Activity } from '../model';
import type { StoryMap } from '../map/buildMap';
import { computeSplits, elevationProfile, relativeSpeeds, type ElevationProfile, type Split, type SplitBy } from '../splits';
import { layerOpacities, layerTransform, routeToScreen } from './camera';
import { formatClock, formatDistance, formatPace } from './format';
import { dotXY, pathBetween } from './route';
import { buildSplitSegments, ROW_DROP_FRAMES, splitFrame, type SplitFrame } from './splitsTimeline';
import { activityTitle, DRAW_END, HEIGHT, OUTRO_END, pointAt, WIDTH } from './timeline';
import { body, DeviceCredit, display, Heart, SIDE, smallCaps, SourceCredits, Stat } from './ui';

export type SplitsStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
};

/** The route sits between the title and the elevation strip. */
export const SPLITS_ROUTE_BOX: [[number, number], [number, number]] = [
  [110, 500],
  [970, 1090],
];
export const SPLITS_LABEL_BOX: [[number, number], [number, number]] = [
  [40, 460],
  [1040, 1110],
];

/** Total climb so far, at the bottom right of the map. */
const CLIMB_TOP = 1130;
const ROWS_TOP = 1200;
const ROW_H = 80;
/** Rows on screen at once; Instagram's reply bar covers anything lower. */
const VISIBLE_ROWS = 4;
/** Slow-to-fast ramp for split colors, readable on the dark map. */
const RAMP = ['#4f7cff', '#9b5cff', '#ff4fa0', '#ff8a3d', '#ffd84d'];
/** The map creeps in this much over the draw phase so the frame never sits still. */
const PUSH_IN = 0.05;

export function splitColor(rel: number | null): string {
  if (rel === null) return COLORS.transition;
  const x = Math.min(1, Math.max(0, rel)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  return mix(RAMP[i], RAMP[i + 1], x - i);
}

export const SplitsStory: React.FC<SplitsStoryProps> = ({ activity, map, splitBy, showHr }) => {
  const frame = useCurrentFrame();
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  const colors = useMemo(() => relativeSpeeds(splits).map(splitColor), [splits]);
  const elev = useMemo(() => elevationProfile(activity.points), [activity]);
  const segments = useMemo(() => buildSplitSegments(splits), [splits]);
  const state = splitFrame(frame, segments, splits, OUTRO_END);
  const { i, frac } = pointAt(activity, state.t);

  const cam = { ...map.full, s: 1 + PUSH_IN * interpolate(frame, [0, DRAW_END], [0, 1], { extrapolateRight: 'clamp' }) };
  const view = routeToScreen(cam, map.focus);
  const opacities = layerOpacities(map.layers, cam);
  const mapIn = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const started = state.phase !== 'intro';
  const finished = state.phase === 'outro' || state.phase === 'totals';

  const basePath = useMemo(() => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint), [map, splits]);
  const dotRoute = dotXY(map, i, frac);
  const splitPaths = splits.map((s, k) => {
    if (!started || k > state.index) return '';
    if (k < state.index || finished) return pathBetween(map, s.firstPoint, s.lastPoint);
    return pathBetween(map, s.firstPoint, Math.min(i + 1, s.lastPoint), dotRoute);
  });
  const dot = dotRoute ? [dotRoute[0] * view.s + view.tx, dotRoute[1] * view.s + view.ty] : null;
  const markers = useMemo(() => splitMarkers(activity, map, splits), [activity, map, splits]);
  const routeStroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' } as const;
  const climbedTo = finished ? splits[splits.length - 1].lastPoint - 1 : started ? i : splits[0].firstPoint;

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
            </div>
          );
        })}
      </AbsoluteFill>

      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0, opacity: mapIn }}>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          <path d={basePath} {...routeStroke} stroke="#05070c" strokeOpacity={0.85} strokeWidth={14} />
          <path d={basePath} {...routeStroke} stroke="#ffffff" strokeOpacity={0.2} strokeWidth={5} />
          {splitPaths.map((d, k) => (d ? <path key={`o${k}`} d={d} {...routeStroke} stroke="#05070c" strokeWidth={18} /> : null))}
          {splitPaths.map((d, k) => (d ? <path key={`c${k}`} d={d} {...routeStroke} stroke={colors[k]} strokeWidth={9} /> : null))}
        </g>
        {markers.map((m) =>
          started && (m.split < state.index || finished) ? (
            <g key={m.split}>
              <circle cx={m.x * view.s + view.tx} cy={m.y * view.s + view.ty} r={m.label.length > 2 ? 15 : 13} fill="#ffffff" stroke="#05070c" strokeWidth={2} />
              <text x={m.x * view.s + view.tx} y={m.y * view.s + view.ty + 6} textAnchor="middle" fontFamily={display} fontWeight={700} fontSize={17} fill="#0b0f17">
                {m.label}
              </text>
            </g>
          ) : null,
        )}
        {dot && started && !finished && (
          <g>
            <circle cx={dot[0]} cy={dot[1]} r={36} fill={colors[state.index]} opacity={0.18} />
            <circle cx={dot[0]} cy={dot[1]} r={12} fill={colors[state.index]} stroke="#ffffff" strokeWidth={4} />
          </g>
        )}
      </svg>

      <TopPanel activity={activity} map={map} splits={splits} colors={colors} state={state} frame={frame} segmentsStart={segments[state.index].f0} />

      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 1000,
          width: WIDTH,
          height: HEIGHT - 1000,
          backgroundImage: `linear-gradient(0deg, ${COLORS.bg} 0%, rgba(11,15,23,0.95) 70%, rgba(11,15,23,0) 100%)`,
        }}
      />
      {elev.has && (
        <Climb meters={elev.gain[climbedTo] - elev.gain[splits[0].firstPoint]} />
      )}
      {started && <SplitRows activity={activity} splits={splits} colors={colors} elev={elev} state={state} point={i} showHr={showHr} frame={frame} />}

      {state.phase === 'totals' && (
        <Totals activity={activity} splits={splits} colors={colors} elev={elev} relSpeeds={relativeSpeeds(splits)} showHr={showHr} frame={frame - OUTRO_END} />
      )}
    </AbsoluteFill>
  );
};

function TopPanel({
  activity,
  map,
  splits,
  colors,
  state,
  frame,
  segmentsStart,
}: {
  activity: Activity;
  map: StoryMap;
  splits: Split[];
  colors: string[];
  state: SplitFrame;
  frame: number;
  segmentsStart: number;
}) {
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const intro = state.phase === 'intro';
  const label = intro ? title : splits[state.index].label;
  const labelIn = interpolate(frame - (intro ? 0 : segmentsStart), [0, 8], [0, 1], {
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
        height: 540,
        backgroundImage: `linear-gradient(180deg, ${COLORS.bg} 0%, rgba(11,15,23,0.92) 45%, rgba(11,15,23,0) 100%)`,
      }}
    >
      <div style={{ ...smallCaps, fontSize: 28, letterSpacing: '0.18em', position: 'absolute', left: SIDE, right: SIDE, top: 210, display: 'flex', justifyContent: 'space-between' }}>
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
            color: intro ? '#ffffff' : colors[state.index],
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {label}
        </span>
        <span style={{ fontFamily: display, fontWeight: 700, fontSize: 132, lineHeight: '120px' }}>
          {formatClock(state.t - splits[0].start, activity.duration >= 3600)}
        </span>
      </div>
      <DeviceCredit activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </div>
  );
}

function Climb({ meters }: { meters: number }) {
  return (
    <div style={{ ...smallCaps, position: 'absolute', right: SIDE, top: CLIMB_TOP, display: 'flex', alignItems: 'center', gap: 12 }}>
      ELEVATION
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: display, fontWeight: 700, fontSize: 40, letterSpacing: 0, color: '#ffffff' }}>
        <Triangle up size={18} color="#ffffff" />
        {Math.round(meters)}
        <span style={{ fontSize: 26, fontWeight: 500, color: 'rgba(255,255,255,0.6)' }}>m</span>
      </span>
    </div>
  );
}

/** The current split drops in on top and pushes the finished ones down. */
function SplitRows({
  activity,
  splits,
  colors,
  elev,
  state,
  point,
  showHr,
  frame,
}: {
  activity: Activity;
  splits: Split[];
  colors: string[];
  elev: ElevationProfile;
  state: SplitFrame;
  point: number;
  showHr: boolean;
  frame: number;
}) {
  const drop = Easing.out(Easing.cubic)(Math.min(1, state.sinceStart / ROW_DROP_FRAMES));
  const rows: React.ReactNode[] = [];
  for (let slot = 0; slot <= VISIBLE_ROWS; slot++) {
    const k = state.index - slot;
    if (k < 0) break;
    const pos = slot - 1 + drop;
    const opacity = slot === 0 ? drop : Math.max(0, 1 - pos * 0.22 - Math.max(0, pos - (VISIBLE_ROWS - 1)));
    if (opacity <= 0) continue;
    const s = splits[k];
    const live = slot === 0 && state.phase === 'draw';
    const p = activity.points[point];
    const gain = elev.has ? (live ? elev.gain[point] - elev.gain[s.firstPoint] : s.gain!) : null;
    const loss = elev.has ? (live ? elev.loss[point] - elev.loss[s.firstPoint] : s.loss!) : null;
    const hr = live ? p.hr : s.avgHr;
    rows.push(
      <Row
        key={k}
        split={s}
        color={colors[k]}
        y={ROWS_TOP + pos * ROW_H}
        opacity={opacity}
        pace={s.rest ? { value: formatClock(s.end - s.start), unit: 'rest' } : formatPace(activity.legs[0].kind, s.speed)}
        gain={gain}
        loss={loss}
        hr={showHr ? hr : undefined}
        frame={live ? frame : 0}
      />,
    );
  }
  return <>{rows}</>;
}

function Row({
  split,
  color,
  y,
  opacity,
  pace,
  gain,
  loss,
  hr,
  frame,
}: {
  split: Split;
  color: string;
  y: number;
  opacity: number;
  pace: { value: string; unit: string };
  gain: number | null;
  loss: number | null;
  hr: number | null | undefined;
  frame: number;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        top: y,
        height: ROW_H,
        display: 'flex',
        alignItems: 'center',
        opacity,
        borderBottom: '2px solid rgba(255,255,255,0.08)',
      }}
    >
      <span style={{ width: 12, height: 50, borderRadius: 6, backgroundColor: color, marginRight: 22 }} />
      <span style={{ fontFamily: display, fontWeight: 700, fontSize: 44, width: 180, color }}>{split.label}</span>
      <span style={{ fontFamily: display, fontWeight: 700, fontSize: 62, width: 250 }}>
        {pace.value}
        <span style={{ fontSize: 28, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 8 }}>{pace.unit}</span>
      </span>
      {gain !== null && loss !== null && (
        // Without the heart-rate column, elevation moves to the right edge so the row stays full width.
        <span style={{ marginLeft: hr === undefined ? 'auto' : 0, display: 'flex', alignItems: 'center', gap: 8, fontFamily: display, fontWeight: 700, fontSize: 44 }}>
          <Triangle up size={20} color="#ffffff" />
          {Math.round(gain)}
          <span style={{ width: 14 }} />
          <Triangle up={false} size={20} color="rgba(255,255,255,0.55)" />
          <span style={{ color: 'rgba(255,255,255,0.6)' }}>{Math.round(loss)}</span>
          <span style={{ fontSize: 28, fontWeight: 500, color: 'rgba(255,255,255,0.6)' }}>m</span>
        </span>
      )}
      {hr !== undefined && (
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10, fontFamily: display, fontWeight: 700, fontSize: 44 }}>
          <Heart hr={hr} frame={frame} size={32} />
          {hr === null ? '—' : Math.round(hr)}
        </span>
      )}
    </div>
  );
}

function Totals({
  activity,
  splits,
  colors,
  elev,
  relSpeeds,
  showHr,
  frame,
}: {
  activity: Activity;
  splits: Split[];
  colors: string[];
  elev: ElevationProfile;
  relSpeeds: (number | null)[];
  showHr: boolean;
  frame: number;
}) {
  const bg = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const countUp = (delay: number) =>
    interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const appear = (delay: number) => {
    const v = interpolate(frame, [delay, delay + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity: v, transform: `translateY(${(1 - v) * 24}px)` };
  };
  const kind = activity.legs[0].kind;
  const duration = splits[splits.length - 1].end - splits[0].start;
  const dist = formatDistance(activity.distance * countUp(12));
  const gain = elev.has ? elev.gain[splits[splits.length - 1].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);

  const chartW = WIDTH - SIDE * 2;
  const chartH = 260;
  const gap = splits.length > 30 ? 3 : 6;
  const barW = (chartW - gap * (splits.length - 1)) / splits.length;
  const labelEvery = splits.length <= LABEL_ALL_MAX ? 1 : 5;
  const stagger = Math.min(2, 36 / splits.length);
  const paceLabels: PaceLabelMode = splits.length <= FLAT_MAX ? 'flat' : 'sideways';
  // Sideways numbers shrink with the bars, so a marathon's 42 still sit side by side.
  const sidewaysSize = Math.min(28, Math.max(14, (barW + gap) * 1.05));
  // Room above the tallest bar for its pace number.
  const head = paceLabels === 'flat' ? (splits.length <= UNIT_ABOVE_MAX ? 64 : 52) : 104;

  return (
    <AbsoluteFill style={{ backgroundColor: `rgba(11,15,23,${bg})`, padding: `250px ${SIDE}px 0` }}>
      <div style={{ ...appear(6), ...smallCaps, fontSize: 28 }}>{activityTitle(activity)} · TOTAL TIME</div>
      <div style={{ ...appear(6), fontFamily: display, fontWeight: 800, fontSize: 210, lineHeight: '210px' }}>
        {formatClock(duration * countUp(6), duration >= 3600)}
      </div>
      <DeviceCredit activity={activity} />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 64, marginTop: 20 }}>
        <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(12)} />
        {gain !== null && <Stat label="ELEVATION" value={String(Math.round(gain * countUp(14)))} unit="m" style={appear(14)} />}
        {showHr && activity.avgHr !== null && (
          <Stat label="AVG HR" value={String(Math.round(activity.avgHr * countUp(16)))} unit="bpm" color={COLORS.hr} style={appear(16)} />
        )}
      </div>

      <div style={{ ...appear(20), ...smallCaps, marginTop: 52, display: 'flex', justifyContent: 'space-between' }}>
        <span>SPLITS</span>
        <span>
          FASTEST <span style={{ color: colors[fastest] }}>{splits[fastest].label}</span> · {fastestPace.value} {fastestPace.unit}
        </span>
      </div>
      <svg width={chartW} height={head + chartH + 40} style={{ marginTop: 16 }}>
        {splits.map((s, k) => {
          const grow = countUp(22 + k * stagger);
          const h = (relSpeeds[k] === null ? 0.12 : 0.3 + 0.7 * relSpeeds[k]!) * chartH * grow;
          const bx = k * (barW + gap);
          const top = head + chartH - h;
          const pace = formatPace(kind, s.speed);
          const labelIn = interpolate(grow, [0.6, 1], [0, 1], { extrapolateLeft: 'clamp' });
          return (
            <g key={k}>
              <rect x={bx} y={top} width={barW} height={h} rx={Math.min(6, barW / 3)} fill={colors[k]} />
              {!s.rest && (
                <PaceLabel
                  mode={paceLabels}
                  pace={pace}
                  showUnit={splits.length <= UNIT_ABOVE_MAX}
                  sidewaysSize={sidewaysSize}
                  x={bx}
                  width={barW}
                  top={top}
                  opacity={labelIn}
                />
              )}
              {(k + 1) % labelEvery === 0 && (
                <text x={bx + barW / 2} y={head + chartH + 32} textAnchor="middle" fontFamily={display} fontWeight={500} fontSize={24} fill="rgba(255,255,255,0.55)">
                  {s.rest ? 'R' : s.label.replace(/^(KM|LAP) /, '')}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* End title crediting the map data, as the OpenStreetMap licence (ODbL) requires. */}
      <div style={{ ...appear(40), position: 'absolute', left: SIDE, right: SIDE, bottom: 380, textAlign: 'center', fontSize: 26, lineHeight: '40px', color: 'rgba(255,255,255,0.55)' }}>
        Map data from OpenStreetMap
        <br />
        <span style={{ fontSize: 22, color: 'rgba(255,255,255,0.4)' }}>openstreetmap.org/copyright</span>
      </div>
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}

/** Flat numbers while they fit, then turned sideways. */
type PaceLabelMode = 'flat' | 'sideways';
const FLAT_MAX = 12;
/** Up to this many splits the unit sits above each number. */
const UNIT_ABOVE_MAX = 6;

function PaceLabel({
  mode,
  pace,
  showUnit,
  sidewaysSize,
  x,
  width,
  top,
  opacity,
}: {
  mode: PaceLabelMode;
  pace: { value: string; unit: string };
  showUnit: boolean;
  sidewaysSize: number;
  x: number;
  width: number;
  top: number;
  opacity: number;
}) {
  const cx = x + width / 2;
  if (mode === 'sideways') {
    // Digits stand about 0.7em tall; shift the baseline so they centre on the bar.
    return (
      <text
        transform={`translate(${cx + sidewaysSize * 0.35} ${top - 12}) rotate(-90)`}
        fontFamily={display}
        fontWeight={700}
        fontSize={sidewaysSize}
        fill="#ffffff"
        opacity={opacity}
      >
        {pace.value}
      </text>
    );
  }
  const size = showUnit ? 44 : 32;
  return (
    <text x={cx} y={top - 14} textAnchor="middle" fontFamily={display} fontWeight={700} fontSize={size} fill="#ffffff" opacity={opacity}>
      {pace.value}
      {showUnit && (
        <tspan dx={6} fontWeight={500} fontSize={24} fill="rgba(255,255,255,0.55)">
          {pace.unit}
        </tspan>
      )}
    </text>
  );
}

function Triangle({ up, size, color }: { up: boolean; size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10">
      <path d={up ? 'M5 1L9.5 9H0.5Z' : 'M5 9L9.5 1H0.5Z'} fill={color} />
    </svg>
  );
}

// ---- helpers ----

type Marker = { x: number; y: number; label: string; split: number };

/** Most splits on screen before only every 5th gets a marker and an axis label. */
const LABEL_ALL_MAX = 21;

/** A small numbered badge where each split ends (every 5th one when there are many); none after rest. */
function splitMarkers(activity: Activity, map: StoryMap, splits: Split[]): Marker[] {
  const every = splits.length <= LABEL_ALL_MAX ? 1 : 5;
  return splits.slice(0, -1).flatMap((s, k) => {
    if (s.rest || (k + 1) % every !== 0) return [];
    const { i, frac } = pointAt(activity, s.end);
    const xy = dotXY(map, i, frac);
    if (!xy) return [];
    return [{ x: xy[0], y: xy[1], label: s.label.replace(/^(KM|LAP) /, ''), split: k }];
  });
}

function mix(a: string, b: string, u: number) {
  const pa = [1, 3, 5].map((o) => parseInt(a.slice(o, o + 2), 16));
  const pb = [1, 3, 5].map((o) => parseInt(b.slice(o, o + 2), 16));
  return `#${pa.map((v, k) => Math.round(v + (pb[k] - v) * u).toString(16).padStart(2, '0')).join('')}`;
}
