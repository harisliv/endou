import { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { COLORS, type Activity } from '../model';
import type { StoryMap } from '../map/buildMap';
import { computeSplits, elevationProfile, type Split, type SplitBy } from '../splits';
import { formatClock, formatDistance, formatPace } from './format';
import { LEFT_BADGE_X, layoutPieces, partialPolyline, RIGHT_BADGE_X, type Piece } from './piecesLayout';
import { dotXY, pathBetween } from './route';
import { buildSplitSegments, splitFrame } from './splitsTimeline';
import { activityTitle, HEIGHT, OUTRO_END, pointAt, WIDTH } from './timeline';
import { body, DeviceCredit, display, SIDE, smallCaps, SourceCredits, Stat } from './ui';

export type PiecesStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
};

/** One color per split, cycled, so neighbouring pieces always contrast. */
const PALETTE = ['#ff5d73', '#ffb547', '#c6f432', '#2ee6a6', '#4cc9f0', '#6c8cff', '#b47cff', '#ff7ad9'];
/** Frames a finished piece takes to fly into place. */
const FLY_FRAMES = 16;
/** Frames its callout line takes to draw once it has landed. */
const LEADER_FRAMES = 10;
const LIVE_TOP = 1440;
/** The finished artwork shrinks to this and moves up to make room for the totals. */
const OUTRO_SCALE = 0.56;
const OUTRO_CENTER_Y = 730;
const ART_CENTER: [number, number] = [WIDTH / 2, 960];

const snap = Easing.out(Easing.back(1.4));

export const PiecesStory: React.FC<PiecesStoryProps> = ({ activity, map, splitBy, showHr }) => {
  const frame = useCurrentFrame();
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  const colors = useMemo(() => {
    let n = 0;
    return splits.map((s) => (s.rest ? COLORS.transition : PALETTE[n++ % PALETTE.length]));
  }, [splits]);
  const segments = useMemo(() => buildSplitSegments(splits), [splits]);
  const layout = useMemo(() => layoutPieces(map, splits), [map, splits]);
  const ghost = useMemo(() => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint), [map, splits]);
  const state = splitFrame(frame, segments, splits, OUTRO_END);
  const { i, frac } = pointAt(activity, state.t);
  const started = state.phase !== 'intro';

  const fadeIn = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const outro = interpolate(frame, [OUTRO_END, OUTRO_END + 20], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
  const scale = 1 - (1 - OUTRO_SCALE) * outro;
  const cy = ART_CENTER[1] + (OUTRO_CENTER_Y - ART_CENTER[1]) * outro;
  const artTransform = `translate(${ART_CENTER[0]} ${cy}) scale(${scale}) translate(${-ART_CENTER[0]} ${-ART_CENTER[1]})`;
  const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, fontFamily: body, color: 'white', overflow: 'hidden' }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <DotGrid opacity={fadeIn * (1 - outro * 0.6)} />
        <g transform={artTransform} opacity={fadeIn}>
          <path d={ghost} {...stroke} stroke="#ffffff" strokeOpacity={0.07} strokeWidth={10} />

          {layout.pieces.map((piece, k) => {
            const landed = segments[k].f1 + FLY_FRAMES;
            if (!piece.callout || frame < landed) return null;
            return (
              <CalloutMark
                key={`c${k}`}
                piece={piece}
                split={splits[k]}
                kind={activity.legs[0].kind}
                color={colors[k]}
                size={layout.labelSize}
                since={frame - landed}
              />
            );
          })}

          {layout.pieces.map((piece, k) => {
            if (!started || !piece.visible || k > state.index) return null;
            const { f1 } = segments[k];
            const drawing = k === state.index && state.phase === 'draw';
            const fly = snap(interpolate(frame, [f1, f1 + FLY_FRAMES], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
            const appear = interpolate(frame, [segments[k].f0, segments[k].f0 + 6], [0, 1], { extrapolateRight: 'clamp' });
            const tip = drawing ? dotXY(map, i, frac) : null;
            const d = drawing ? pathBetween(map, piece.firstPoint, Math.min(i + 1, piece.lastPoint), tip) : pathBetween(map, piece.firstPoint, piece.lastPoint);
            const flash = interpolate(frame, [f1 + FLY_FRAMES - 2, f1 + FLY_FRAMES + 8], [0.8, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            const [cx, cyP] = piece.center;
            const ox = piece.from[0] * (1 - fly);
            const oy = piece.from[1] * (1 - fly);
            return (
              <g
                key={`p${k}`}
                opacity={appear}
                transform={`translate(${cx + ox} ${cyP + oy}) rotate(${piece.spin * (1 - fly)}) translate(${-cx} ${-cyP})`}
              >
                <path d={d} {...stroke} stroke="#05070c" strokeWidth={20} />
                <path d={d} {...stroke} stroke={colors[k]} strokeWidth={10} />
                {flash > 0 && <path d={d} {...stroke} stroke="#ffffff" strokeOpacity={flash} strokeWidth={10} />}
                {tip && (
                  <>
                    <circle cx={tip[0]} cy={tip[1]} r={30} fill={colors[k]} opacity={0.2} />
                    <circle cx={tip[0]} cy={tip[1]} r={11} fill={colors[k]} stroke="#ffffff" strokeWidth={4} />
                  </>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <Header activity={activity} map={map} splits={splits} colors={colors} index={state.index} intro={!started} frame={frame} segmentStart={segments[state.index].f0} t={state.t} fade={1 - outro} />

      {outro < 1 && <LiveStats activity={activity} splits={splits} point={i} t={state.t} opacity={(started ? 1 : 0) * (1 - outro)} />}
      {frame >= OUTRO_END && <Totals activity={activity} areaName={map.areaName} splits={splits} colors={colors} showHr={showHr} frame={frame - OUTRO_END} />}
    </AbsoluteFill>
  );
};

/** A faint dot grid, so the empty background still reads as a surface. */
function DotGrid({ opacity }: { opacity: number }) {
  const dots = useMemo(() => {
    const out: [number, number][] = [];
    for (let y = 30; y < HEIGHT; y += 60) for (let x = 30; x < WIDTH; x += 60) out.push([x, y]);
    return out;
  }, []);
  return (
    <g opacity={opacity}>
      {dots.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={2} fill="#ffffff" opacity={0.07} />
      ))}
    </g>
  );
}

/** A thin line from the piece out to its column, ending in the km badge and the split's pace. */
function CalloutMark({
  piece,
  split,
  kind,
  color,
  size,
  since,
}: {
  piece: Piece;
  split: Split;
  kind: Activity['legs'][number]['kind'];
  color: string;
  size: number;
  since: number;
}) {
  const c = piece.callout!;
  const left = c.side === 'left';
  const r = size * 0.5;
  const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
  const elbow = left ? bx + r + 28 : bx - r - 28;
  const edge = left ? bx + r : bx - r;
  const line = partialPolyline(
    [
      c.anchor,
      [elbow, c.y],
      [edge, c.y],
    ],
    Easing.out(Easing.cubic)(Math.min(1, since / LEADER_FRAMES)),
  );
  const labelIn = interpolate(since, [LEADER_FRAMES * 0.6, LEADER_FRAMES + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const km = split.label.replace(/^(KM|LAP) /, '');
  const pace = formatPace(kind, split.speed);
  return (
    <g>
      <circle cx={c.anchor[0]} cy={c.anchor[1]} r={5} fill={color} />
      <path d={line} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
      <g opacity={labelIn} transform={`translate(${(1 - labelIn) * (left ? 16 : -16)} 0)`}>
        <circle cx={bx} cy={c.y} r={r} fill={color} />
        <text x={bx} y={c.y + r * (km.length > 2 ? 0.28 : 0.36)} textAnchor="middle" fontFamily={display} fontWeight={800} fontSize={km.length > 2 ? r * 0.8 : r * 1.05} fill={COLORS.bg}>
          {km}
        </text>
        <text
          x={left ? bx - r - 10 : bx + r + 10}
          y={c.y + size * 0.36}
          textAnchor={left ? 'end' : 'start'}
          fontFamily={display}
          fontWeight={700}
          fontSize={size}
          fill="#ffffff"
        >
          {pace.value}
        </text>
      </g>
    </g>
  );
}

function Header({
  activity,
  map,
  splits,
  colors,
  index,
  intro,
  frame,
  segmentStart,
  t,
  fade,
}: {
  activity: Activity;
  map: StoryMap;
  splits: Split[];
  colors: string[];
  index: number;
  intro: boolean;
  frame: number;
  segmentStart: number;
  t: number;
  fade: number;
}) {
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const labelIn = interpolate(frame - (intro ? 0 : segmentStart), [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  return (
    <>
      <div style={{ ...smallCaps, fontSize: 28, letterSpacing: '0.18em', position: 'absolute', left: SIDE, right: SIDE, top: 210, display: 'flex', justifyContent: 'space-between' }}>
        <span>{[title, map.areaName].filter(Boolean).join(' · ')}</span>
        <span>{date}</span>
      </div>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 262, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', opacity: fade }}>
        <span
          style={{
            fontFamily: display,
            fontWeight: 800,
            fontSize: 112,
            lineHeight: '120px',
            color: intro ? '#ffffff' : colors[index],
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {intro ? title : splits[index].label}
        </span>
        <span style={{ fontFamily: display, fontWeight: 700, fontSize: 132, lineHeight: '120px' }}>
          {formatClock(t - splits[0].start, activity.duration >= 3600)}
        </span>
      </div>
      <DeviceCredit activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </>
  );
}

/** Distance and average pace so far, under the artwork while it builds. */
function LiveStats({ activity, splits, point, t, opacity }: { activity: Activity; splits: Split[]; point: number; t: number; opacity: number }) {
  const covered = Math.max(0, activity.points[point].dist - splits[0].distStart);
  const elapsed = t - splits[0].start;
  const dist = formatDistance(covered);
  const pace = formatPace(activity.legs[0].kind, elapsed > 0 ? covered / elapsed : 0);
  return (
    <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: LIVE_TOP, display: 'flex', justifyContent: 'space-between', opacity }}>
      <Live label="DISTANCE" value={dist.value} unit={dist.unit} />
      <Live label="AVG PACE" value={pace.value} unit={pace.unit} align="right" />
    </div>
  );
}

function Live({ label, value, unit, align }: { label: string; value: string; unit: string; align?: 'right' }) {
  return (
    <div style={{ textAlign: align ?? 'left' }}>
      <div style={smallCaps}>{label}</div>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: 72, lineHeight: '84px' }}>
        {value}
        <span style={{ fontSize: 32, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 8 }}>{unit}</span>
      </div>
    </div>
  );
}

function Totals({
  activity,
  areaName,
  splits,
  colors,
  showHr,
  frame,
}: {
  activity: Activity;
  areaName: string | null;
  splits: Split[];
  colors: string[];
  showHr: boolean;
  frame: number;
}) {
  const elev = useMemo(() => elevationProfile(activity.points), [activity]);
  const countUp = (delay: number) =>
    interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const appear = (delay: number) => {
    const v = interpolate(frame, [delay, delay + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity: v, transform: `translateY(${(1 - v) * 24}px)` };
  };
  const kind = activity.legs[0].kind;
  const duration = splits[splits.length - 1].end - splits[0].start;
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const dist = formatDistance(distance * countUp(16));
  const avg = formatPace(kind, duration > 0 ? distance / duration : 0);
  const gain = elev.has ? elev.gain[splits[splits.length - 1].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);
  const hr = showHr ? activity.avgHr : null;

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 1010 }}>
        <div style={{ ...appear(10), ...smallCaps, fontSize: 28 }}>TOTAL TIME</div>
        <div style={{ ...appear(10), fontFamily: display, fontWeight: 800, fontSize: 168, lineHeight: '172px' }}>
          {formatClock(duration * countUp(10), duration >= 3600)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 8 }}>
          <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(16)} />
          <Stat label="AVG PACE" value={avg.value} unit={avg.unit} style={appear(18)} />
          {hr !== null ? (
            <Stat label="AVG HR" value={String(Math.round(hr * countUp(20)))} unit="bpm" color={COLORS.hr} style={appear(20)} />
          ) : gain !== null ? (
            <Stat label="ELEVATION" value={String(Math.round(gain * countUp(20)))} unit="m" style={appear(20)} />
          ) : null}
        </div>
        <div style={{ ...appear(26), ...smallCaps, marginTop: 28 }}>
          FASTEST <span style={{ color: colors[fastest] }}>{splits[fastest].label}</span> · {fastestPace.value} {fastestPace.unit}
        </div>
      </div>
      {/* The place name comes from OpenStreetMap, so its ODbL credit stays even without a street map. */}
      {areaName && (
        <div style={{ ...appear(40), position: 'absolute', left: SIDE, right: SIDE, bottom: 370, textAlign: 'center', fontSize: 22, color: 'rgba(255,255,255,0.4)' }}>
          Place name © OpenStreetMap contributors
        </div>
      )}
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}
