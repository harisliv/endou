import { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { COLORS, type Activity } from '../model';
import type { StoryMap } from '../map/buildMap';
import { computeSplits, elevationProfile, type Split, type SplitBy } from '../splits';
import { formatClock, formatDistance, formatPace } from './format';
import { LEFT_BADGE_X, layoutPieces, partialPolyline, RIGHT_BADGE_X, type Piece } from './piecesLayout';
import { pathBetween } from './route';
import { activityTitle, FPS, HEIGHT, INTRO_END, WIDTH } from './timeline';
import { body, DeviceCredit, display, SIDE, smallCaps, SourceCredits, Stat } from './ui';

export type PiecesStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
};

/** One color per split, cycled, so neighbouring pieces always contrast. */
const PALETTE = ['#ff5d73', '#ffb547', '#c6f432', '#2ee6a6', '#4cc9f0', '#6c8cff', '#b47cff', '#ff7ad9'];
/** Frames a piece takes to slide into place. */
const SLIDE_FRAMES = 22;
/** Frames between one piece setting off and the next, so they arrive almost together. */
const STAGGER_FRAMES = 4;
/** However many pieces there are, the last one sets off within this many frames of the first. */
const MAX_SPREAD_FRAMES = 48;
/** Frames it takes to fade in as it starts sliding. */
const FADE_FRAMES = 10;
/** Frames its callout line takes to draw once it has landed. */
const LEADER_FRAMES = 10;
const LIVE_TOP = 1440;
/** The finished route holds until here, then makes room for the totals. */
const TOTALS_START = Math.round(10 * FPS);
/** The finished artwork shrinks to this and moves up to make room for the totals. */
const OUTRO_SCALE = 0.56;
const OUTRO_CENTER_Y = 730;
const ART_CENTER: [number, number] = [WIDTH / 2, 960];

const slide = Easing.out(Easing.cubic);

export const PiecesStory: React.FC<PiecesStoryProps> = ({ activity, map, splitBy, showHr }) => {
  const frame = useCurrentFrame();
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  const colors = useMemo(() => {
    let n = 0;
    return splits.map((s) => (s.rest ? COLORS.transition : PALETTE[n++ % PALETTE.length]));
  }, [splits]);
  const layout = useMemo(() => layoutPieces(map, splits), [map, splits]);
  const paths = useMemo(() => layout.pieces.map((p) => (p.visible ? pathBetween(map, p.firstPoint, p.lastPoint) : '')), [layout, map]);
  /** Frame each piece sets off; pieces hidden by trimming keep the previous one's slot. */
  const starts = useMemo(() => {
    const shown = layout.pieces.filter((p) => p.visible).length;
    const stagger = Math.min(STAGGER_FRAMES, MAX_SPREAD_FRAMES / Math.max(1, shown - 1));
    let j = 0;
    return layout.pieces.map((p) => INTRO_END + (p.visible ? j++ : Math.max(0, j - 1)) * stagger);
  }, [layout]);
  const lastLanding = Math.max(...starts) + SLIDE_FRAMES;
  const ghost = useMemo(() => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint), [map, splits]);
  /** Clock and distance count up while the pieces come in. */
  const progress = Easing.out(Easing.cubic)(interpolate(frame, [INTRO_END, lastLanding], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const started = frame >= INTRO_END;

  const fadeIn = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const outro = interpolate(frame, [TOTALS_START, TOTALS_START + 20], [0, 1], {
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
            const landed = starts[k] + SLIDE_FRAMES;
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
            if (!piece.visible || frame < starts[k]) return null;
            const f0 = starts[k];
            const landed = f0 + SLIDE_FRAMES;
            const u = slide(interpolate(frame, [f0, landed], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
            const fade = interpolate(frame, [f0, f0 + FADE_FRAMES], [0, 1], { extrapolateRight: 'clamp' });
            const flash = interpolate(frame, [landed - 2, landed + 8], [0.8, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
            const d = paths[k];
            return (
              <g key={`p${k}`} opacity={fade} transform={`translate(${piece.from * (1 - u)} 0)`}>
                <path d={d} {...stroke} stroke="#05070c" strokeWidth={20} />
                <path d={d} {...stroke} stroke={colors[k]} strokeWidth={10} />
                {flash > 0 && <path d={d} {...stroke} stroke="#ffffff" strokeOpacity={flash} strokeWidth={10} />}
              </g>
            );
          })}
        </g>
      </svg>

      <Header activity={activity} map={map} seconds={(splits[splits.length - 1].end - splits[0].start) * progress} fade={1 - outro} />

      {outro < 1 && <LiveStats activity={activity} splits={splits} progress={progress} opacity={(started ? 1 : 0) * (1 - outro)} />}
      {frame >= TOTALS_START && <Totals activity={activity} areaName={map.areaName} splits={splits} colors={colors} showHr={showHr} frame={frame - TOTALS_START} />}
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

function Header({ activity, map, seconds, fade }: { activity: Activity; map: StoryMap; seconds: number; fade: number }) {
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <>
      <div style={{ ...smallCaps, fontSize: 28, letterSpacing: '0.18em', position: 'absolute', left: SIDE, right: SIDE, top: 210, display: 'flex', justifyContent: 'space-between' }}>
        <span>{[title, map.areaName].filter(Boolean).join(' · ')}</span>
        <span>{date}</span>
      </div>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 262, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', opacity: fade }}>
        <span style={{ fontFamily: display, fontWeight: 800, fontSize: 112, lineHeight: '120px' }}>{title}</span>
        <span style={{ fontFamily: display, fontWeight: 700, fontSize: 132, lineHeight: '120px' }}>{formatClock(seconds, activity.duration >= 3600)}</span>
      </div>
      <DeviceCredit activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </>
  );
}

/** Distance counting up and the average pace, under the artwork while it comes together. */
function LiveStats({ activity, splits, progress, opacity }: { activity: Activity; splits: Split[]; progress: number; opacity: number }) {
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const duration = splits[splits.length - 1].end - splits[0].start;
  const dist = formatDistance(distance * progress);
  const pace = formatPace(activity.legs[0].kind, duration > 0 ? distance / duration : 0);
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
