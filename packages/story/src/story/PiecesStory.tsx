import { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { Activity } from '@endou/core/model';
import { dim, onColor, type Theme } from '@endou/core/story/themes';
import type { StoryMap } from '../map/buildMap';
import { computeSplits, elevationProfile, type Split, type SplitBy } from '@endou/core/splits';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { LEFT_BADGE_X, layoutPieces, partialPolyline, RIGHT_BADGE_X, type Piece } from '@endou/core/story/piecesLayout';
import { pathBetween } from '@endou/core/story/route';
import { activityTitle, FPS, HEIGHT, pacing, WIDTH, type Beat, type StoryLength } from '@endou/core/story/timeline';
import {
  Backdrop,
  CARD_FADE,
  cardEntrances,
  DeviceCredit,
  display,
  RouteStroke,
  SIDE,
  smallCaps,
  SourceCredits,
  Stat,
  storyRoot,
  svgDisplay,
  StoryProviders,
  useHrColor,
  useTheme,
} from './ui';

export type PiecesStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  length: StoryLength;
};
/** Frames a piece takes to slide into place. */
const SLIDE_FRAMES = 22;
/** Frames between one piece setting off and the next, so they arrive almost together. */
const STAGGER_FRAMES = 4;
/** However many pieces there are, the last one sets off within this many frames of the first. */
const MAX_SPREAD_FRAMES = 48;
/** Frames it takes to fade in as it starts sliding. */
const FADE_FRAMES = 10;
/** In a steps story the pieces fade in where they belong, one after another, this many frames apart. */
const STEP_STAGGER_FRAMES = 8;
/** However many pieces a steps story has, the last one starts within this many frames of the first. */
const STEP_SPREAD_FRAMES = 150;
/** Frames its callout line takes to draw once it has landed. */
const LEADER_FRAMES = 10;
const LIVE_TOP = 1440;
/** The finished route holds until here (or the story's own totals frame, if sooner), then makes room for the totals. */
const TOTALS_START = Math.round(10 * FPS);
/** The finished artwork shrinks to this and moves up to make room for the totals. */
const OUTRO_SCALE = 0.56;
const OUTRO_CENTER_Y = 730;
const ART_CENTER: [number, number] = [WIDTH / 2, 960];

const slide = Easing.out(Easing.cubic);

export const PiecesStory: React.FC<PiecesStoryProps> = ({ theme, maxHr, ...props }) => (
  <StoryProviders theme={theme} maxHr={maxHr}>
    <Pieces {...props} />
  </StoryProviders>
);

function Pieces({ activity, map, splitBy, showHr, length }: Omit<PiecesStoryProps, 'theme' | 'maxHr'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const steps = p.beat === 'steps';
  const totalsStart = Math.min(TOTALS_START, p.outroEnd);
  /** Frames a piece takes to land: sliding in, or in a steps story fading in place. */
  const landFrames = steps ? FADE_FRAMES : SLIDE_FRAMES;
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  // One colour per split, cycled, so neighbouring pieces always contrast.
  const colors = useMemo(() => {
    let n = 0;
    return splits.map((s) => (s.rest ? dim(t, 0.4) : t.palette[n++ % t.palette.length]));
  }, [splits, t]);
  const layout = useMemo(() => layoutPieces(map, splits), [map, splits]);
  const paths = useMemo(
    () => layout.pieces.map((p) => (p.visible ? pathBetween(map, p.firstPoint, p.lastPoint) : '')),
    [layout, map],
  );
  /** Frame each piece sets off; pieces hidden by trimming keep the previous one's slot. */
  const starts = useMemo(() => {
    const shown = layout.pieces.filter((piece) => piece.visible).length;
    const stagger = steps
      ? Math.min(STEP_STAGGER_FRAMES, STEP_SPREAD_FRAMES / Math.max(1, shown - 1))
      : Math.min(STAGGER_FRAMES, MAX_SPREAD_FRAMES / Math.max(1, shown - 1));
    let j = 0;
    return layout.pieces.map((piece) => p.introEnd + (piece.visible ? j++ : Math.max(0, j - 1)) * stagger);
  }, [layout, p, steps]);
  const lastLanding = Math.max(...starts) + landFrames;
  const ghost = useMemo(
    () => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint),
    [map, splits],
  );
  /** Clock and distance count up while the pieces come in. */
  const progress = Easing.out(Easing.cubic)(
    interpolate(frame, [p.introEnd, lastLanding], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
  const started = frame >= p.introEnd;

  // The 5-second card fades in slowly, all at once.
  const fadeIn = interpolate(frame, [0, p.beat === 'card' ? CARD_FADE : 18], [0, 1], { extrapolateRight: 'clamp' });
  // Without a journey the totals arrive with the artwork already in its place above them.
  const outro =
    totalsStart <= 0
      ? 1
      : interpolate(frame, [totalsStart, totalsStart + 20], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.cubic),
        });
  const scale = 1 - (1 - OUTRO_SCALE) * outro;
  const cy = ART_CENTER[1] + (OUTRO_CENTER_Y - ART_CENTER[1]) * outro;
  const artTransform = `translate(${ART_CENTER[0]} ${cy}) scale(${scale}) translate(${-ART_CENTER[0]} ${-ART_CENTER[1]})`;
  const stroke = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} opacity={fadeIn * (1 - outro * 0.6)} glowAt={[ART_CENTER[0], cy]} />
      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }}>
        <g transform={artTransform} opacity={fadeIn}>
          <path d={ghost} {...stroke} stroke={t.ink} strokeOpacity={0.08} strokeWidth={10} />

          {layout.pieces.map((piece, k) => {
            const landed = starts[k] + landFrames;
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
            const landed = f0 + landFrames;
            const u = steps
              ? 1
              : slide(
                  interpolate(frame, [f0, landed], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                );
            const fade = interpolate(frame, [f0, f0 + FADE_FRAMES], [0, 1], { extrapolateRight: 'clamp' });
            const flash = interpolate(frame, [landed - 2, landed + 8], [0.8, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
            return (
              <g key={`p${k}`} opacity={fade} transform={`translate(${piece.from * (1 - u)} 0)`}>
                <RouteStroke d={paths[k]} color={colors[k]} width={10} flash={flash} />
              </g>
            );
          })}
        </g>
      </svg>

      <Header
        activity={activity}
        map={map}
        seconds={(splits[splits.length - 1].end - splits[0].start) * progress}
        fade={1 - outro}
        labelIn={p.beat === 'card' ? fadeIn : 1}
      />

      {outro < 1 && (
        <LiveStats activity={activity} splits={splits} progress={progress} opacity={(started ? 1 : 0) * (1 - outro)} />
      )}
      {frame >= totalsStart && (
        <Totals
          activity={activity}
          areaName={map.areaName}
          splits={splits}
          colors={colors}
          showHr={showHr}
          beat={p.beat}
          frame={frame - totalsStart}
        />
      )}
    </AbsoluteFill>
  );
}

/** A thin line from the piece out to its column, ending in the km badge and the split's pace with its unit. */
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
  const t = useTheme();
  const c = piece.callout!;
  const left = c.side === 'left';
  const r = size * 0.5;
  const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
  const elbow = left ? bx + r + 28 : bx - r - 28;
  const edge = left ? bx + r : bx - r;
  const line = partialPolyline(
    [c.anchor, [elbow, c.y], [edge, c.y]],
    Easing.out(Easing.cubic)(Math.min(1, since / LEADER_FRAMES)),
  );
  const labelIn = interpolate(since, [LEADER_FRAMES * 0.6, LEADER_FRAMES + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const km = split.label.replace(/^(KM|LAP) /, '');
  const pace = formatPace(kind, split.speed);
  return (
    <g>
      <circle cx={c.anchor[0]} cy={c.anchor[1]} r={5} fill={color} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
      <g opacity={labelIn} transform={`translate(${(1 - labelIn) * (left ? 16 : -16)} 0)`}>
        <circle cx={bx} cy={c.y} r={r} fill={color} />
        <text
          x={bx}
          y={c.y + r * (km.length > 2 ? 0.28 : 0.36)}
          textAnchor="middle"
          {...svgDisplay(t, 'heavy', km.length > 2 ? r * 0.8 : r * 1.05)}
          fill={onColor(color)}
        >
          {km}
        </text>
        <text
          x={left ? bx - r - 10 : bx + r + 10}
          y={c.y + size * 0.36}
          textAnchor={left ? 'end' : 'start'}
          {...svgDisplay(t, 'bold', size)}
          fill={t.ink}
        >
          {pace.value}
          <tspan dx={size * 0.12} {...svgDisplay(t, 'medium', size * 0.5)} fill={dim(t, 0.6)}>
            {pace.unit}
          </tspan>
        </text>
      </g>
    </g>
  );
}

function Header({
  activity,
  map,
  seconds,
  fade,
  labelIn,
}: {
  activity: Activity;
  map: StoryMap;
  seconds: number;
  fade: number;
  labelIn: number;
}) {
  const t = useTheme();
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <>
      <div
        style={{
          ...smallCaps(t),
          fontSize: 28,
          letterSpacing: '0.18em',
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 210,
          display: 'flex',
          justifyContent: 'space-between',
          opacity: labelIn,
        }}
      >
        <span>{[title, map.areaName].filter(Boolean).join(' · ')}</span>
        <span>{date}</span>
      </div>
      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 262,
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          opacity: fade,
        }}
      >
        <span style={display(t, 'heavy', 112, 120)}>{title}</span>
        <span style={display(t, 'bold', 132, 120)}>{formatClock(seconds, activity.duration >= 3600)}</span>
      </div>
      <DeviceCredit activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </>
  );
}

/** Distance counting up and the average pace, under the artwork while it comes together. */
function LiveStats({
  activity,
  splits,
  progress,
  opacity,
}: {
  activity: Activity;
  splits: Split[];
  progress: number;
  opacity: number;
}) {
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const duration = splits[splits.length - 1].end - splits[0].start;
  const dist = formatDistance(distance * progress);
  const kind = activity.legs[0].kind;
  const pace = formatPace(kind, duration > 0 ? distance / duration : 0);
  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        top: LIVE_TOP,
        display: 'flex',
        justifyContent: 'space-between',
        opacity,
      }}
    >
      <Live label="DISTANCE" value={dist.value} unit={dist.unit} />
      <Live label={kind === 'bike' ? 'AVG SPEED' : 'AVG PACE'} value={pace.value} unit={pace.unit} align="right" />
    </div>
  );
}

function Live({ label, value, unit, align }: { label: string; value: string; unit: string; align?: 'right' }) {
  const t = useTheme();
  return (
    <div style={{ textAlign: align ?? 'left' }}>
      <div style={smallCaps(t)}>{label}</div>
      <div style={display(t, 'bold', 72, 84)}>
        {value}
        <span style={{ ...display(t, 'medium', 32), color: dim(t, 0.6), marginLeft: 8 }}>{unit}</span>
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
  beat,
  frame,
}: {
  activity: Activity;
  areaName: string | null;
  splits: Split[];
  colors: string[];
  showHr: boolean;
  beat: Beat;
  frame: number;
}) {
  const t = useTheme();
  const elev = useMemo(() => elevationProfile(activity.points), [activity]);
  const { countUp, appear } = cardEntrances(frame, beat);
  const kind = activity.legs[0].kind;
  const duration = splits[splits.length - 1].end - splits[0].start;
  const distance = splits[splits.length - 1].distEnd - splits[0].distStart;
  const dist = formatDistance(distance * countUp(16));
  const avg = formatPace(kind, duration > 0 ? distance / duration : 0);
  const gain = elev.has ? elev.gain[splits[splits.length - 1].lastPoint - 1] - elev.gain[splits[0].firstPoint] : null;
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const fastestPace = formatPace(kind, splits[fastest].speed);
  const hr = showHr ? activity.avgHr : null;
  const hrColor = useHrColor();

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 1010 }}>
        <div style={{ ...appear(10), ...smallCaps(t), fontSize: 28 }}>TOTAL TIME</div>
        <div style={{ ...appear(10), ...display(t, 'heavy', 168, 172) }}>
          {formatClock(duration * countUp(10), duration >= 3600)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 8 }}>
          <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(16)} />
          <Stat
            label={kind === 'bike' ? 'AVG SPEED' : 'AVG PACE'}
            value={avg.value}
            unit={avg.unit}
            style={appear(18)}
          />
          {hr !== null ? (
            <Stat
              label="AVG HR"
              value={String(Math.round(hr * countUp(20)))}
              unit="bpm"
              color={hrColor(hr)}
              style={appear(20)}
            />
          ) : gain !== null ? (
            <Stat label="ELEVATION" value={String(Math.round(gain * countUp(20)))} unit="m" style={appear(20)} />
          ) : null}
        </div>
        <div style={{ ...appear(26), ...smallCaps(t), marginTop: 28 }}>
          FASTEST <span style={{ color: colors[fastest] }}>{splits[fastest].label}</span> · {fastestPace.value}{' '}
          {fastestPace.unit}
        </div>
      </div>
      {/* The place name comes from OpenStreetMap, so its ODbL credit stays even without a street map. */}
      {areaName && (
        <div
          style={{
            ...appear(40),
            position: 'absolute',
            left: SIDE,
            right: SIDE,
            bottom: 370,
            textAlign: 'center',
            fontSize: 22,
            color: dim(t, 0.45),
          }}
        >
          Place name © OpenStreetMap contributors
        </div>
      )}
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}
