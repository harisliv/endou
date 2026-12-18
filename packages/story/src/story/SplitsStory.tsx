import { useMemo } from 'react';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame } from 'remotion';
import { movingAt, type Activity } from '@endou/core/model';
import type { StoryEffects } from '@endou/core/story/effects';
import { alpha, casing, dim, ramp, type Theme } from '@endou/core/story/themes';
import type { StoryMap } from '../map/buildMap';
import type { Weather } from '@endou/core/weather';
import { MAX_PHOTOS, PHOTO_IN_FRAMES, type StoryPhoto } from '@endou/core/story/photos';
import {
  computeSplits,
  elevationProfile,
  relativeSpeeds,
  type ElevationProfile,
  type Split,
  type SplitBy,
} from '@endou/core/splits';
import { layerOpacities, layerTransform, routeToScreen } from '@endou/core/story/camera';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { dotXY, pathBetween } from '@endou/core/story/route';
import { buildSplitSegments, ROW_DROP_FRAMES, splitFrame, type SplitFrame } from '@endou/core/story/splitsTimeline';
import { activityTitle, HEIGHT, pacing, pointAt, WIDTH, type Beat, type StoryLength } from '@endou/core/story/timeline';
import {
  useCardEntrances,
  CreditRow,
  display,
  fade,
  Heart,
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
import { Totals as PhotoTotals } from './PiecesStory';
import { cornerFit, PhotoLayer } from './photos';

export type SplitsStoryProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
  theme: Theme;
  /** Max heart rate the Garmin zone colours are drawn from. */
  maxHr: number;
  /** Animation effects per section; the defaults when left out. */
  effects?: StoryEffects;
  /** The weather during the activity, shown under the title; outdoor stories only. */
  weather?: Weather | null;
  length: StoryLength;
  /** Pictures the story ends on, behind the totals; none when left out. */
  photos?: StoryPhoto[];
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
/** The map creeps in this much over the draw phase so the frame never sits still. */
const PUSH_IN = 0.05;

export const SplitsStory: React.FC<SplitsStoryProps> = ({ theme, maxHr, effects, weather, ...props }) => (
  <StoryProviders theme={theme} maxHr={maxHr} effects={effects} weather={weather}>
    <Splits {...props} />
  </StoryProviders>
);

function Splits({
  activity,
  map,
  splitBy,
  showHr,
  length,
  photos,
}: Omit<SplitsStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);
  const splits = useMemo(() => computeSplits(activity, splitBy), [activity, splitBy]);
  // Split colours run along the theme's palette, slow to fast.
  const colors = useMemo(
    () => relativeSpeeds(splits).map((rel) => (rel === null ? dim(t, 0.45) : ramp(t, rel))),
    [splits, t],
  );
  const elev = useMemo(() => elevationProfile(activity.points), [activity]);
  const segments = useMemo(() => buildSplitSegments(splits, p), [splits, p]);
  const state = splitFrame(frame, segments, splits, p);
  const { i, frac } = pointAt(activity, state.t);
  /** Whether the splits play out on screen, rather than the route arriving finished. */
  const journey = p.beat === 'full' || p.beat === 'steps';
  /** The shortest stories are the totals card alone. */
  const cardOnly = p.beat === 'totals' || p.beat === 'card';
  const shots = photos?.length ? photos.slice(0, MAX_PHOTOS) : null;
  const endingStart = Math.max(0, p.outroEnd);
  // How far the photo ending has taken over: the map gives way and the route moves to the corner.
  const outro = !shots
    ? 0
    : cardOnly
      ? 1
      : interpolate(frame, [endingStart, endingStart + PHOTO_IN_FRAMES], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.cubic),
        });
  // Over a photo the totals are the short block at the bottom; the chart of splits would hide the picture.
  const totals =
    state.phase === 'totals' &&
    (shots ? (
      <PhotoTotals
        activity={activity}
        splits={splits}
        colors={colors}
        showHr={showHr}
        beat={p.beat}
        frame={frame - p.outroEnd}
      />
    ) : (
      <Totals
        activity={activity}
        splits={splits}
        colors={colors}
        elev={elev}
        relSpeeds={relativeSpeeds(splits)}
        showHr={showHr}
        beat={p.beat}
        frame={frame - p.outroEnd}
      />
    ));
  const cam = {
    ...map.full,
    s: 1 + PUSH_IN * interpolate(frame, [Math.min(0, p.introEnd), p.drawEnd], [0, 1], { extrapolateRight: 'clamp' }),
  };
  const view = routeToScreen(cam, map.focus);
  const opacities = layerOpacities(map.layers, cam);
  const mapIn = interpolate(frame, [0, 18], [0, 1], { extrapolateRight: 'clamp' });
  const started = state.phase !== 'intro';
  const finished = state.phase === 'outro' || state.phase === 'totals';

  const basePath = useMemo(
    () => pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint),
    [map, splits],
  );
  const dotRoute = dotXY(map, i, frac);
  const splitPaths = splits.map((s, k) => {
    if (!started || k > state.index) return '';
    if (k < state.index || finished) return pathBetween(map, s.firstPoint, s.lastPoint);
    return pathBetween(map, s.firstPoint, Math.min(i + 1, s.lastPoint), dotRoute);
  });
  const dot = dotRoute ? [dotRoute[0] * view.s + view.tx, dotRoute[1] * view.s + view.ty] : null;
  const markers = useMemo(() => splitMarkers(activity, map, splits), [activity, map, splits]);
  const routeStroke = {
    fill: 'none',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    vectorEffect: 'non-scaling-stroke',
  } as const;
  const corner = useMemo(
    () => (shots ? cornerFit(map.xs, map.ys, splits[0].firstPoint, splits[splits.length - 1].lastPoint) : null),
    [map, splits, !!shots],
  );
  /** Where the route is drawn: on the map, or on its way into the corner over a photo. */
  const art = corner
    ? {
        s: view.s + (corner.s - view.s) * outro,
        tx: view.tx + (corner.tx - view.tx) * outro,
        ty: view.ty + (corner.ty - view.ty) * outro,
      }
    : view;
  const badge = casing(t);
  const climbedTo = finished ? splits[splits.length - 1].lastPoint - 1 : started ? i : splits[0].firstPoint;

  const topPanel = (
    <TopPanel
      activity={activity}
      map={map}
      splits={splits}
      colors={colors}
      state={state}
      frame={frame}
      segmentsStart={segments[state.index].f0}
      titled={!journey}
      outro={outro}
      endingStart={endingStart}
    />
  );
  const routeLines = (
    <g transform={`translate(${art.tx} ${art.ty}) scale(${art.s})`}>
      <path d={basePath} {...routeStroke} stroke={badge} strokeOpacity={0.85} strokeWidth={14} />
      <path d={basePath} {...routeStroke} stroke={t.ink} strokeOpacity={0.2} strokeWidth={5} />
      {splitPaths.map((d, k) => {
        if (!d) return null;
        // In a steps story each split flashes as it lands.
        const landing = p.beat === 'steps' && k === state.index && state.phase === 'draw';
        const flash = landing
          ? interpolate(state.sinceStart, [6, 18], [0.7, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            })
          : 0;
        return <RouteStroke key={`c${k}`} d={d} color={colors[k]} width={9} flash={flash} scaleFree />;
      })}
    </g>
  );

  if (cardOnly) {
    if (!shots) return <AbsoluteFill style={storyRoot(t)}>{totals}</AbsoluteFill>;
    // With a photo the card keeps its picture of the route, finished and in the corner.
    return (
      <AbsoluteFill style={storyRoot(t)}>
        <PhotoLayer photos={shots} start={0} length={length} />
        <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0, opacity: mapIn }}>
          {routeLines}
        </svg>
        {topPanel}
        {totals}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={storyRoot(t)}>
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
      {shots && <PhotoLayer photos={shots} start={endingStart} length={length} />}

      <svg width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0, opacity: mapIn }}>
        {routeLines}
        {markers.map((m) =>
          outro < 1 && started && (m.split < state.index || finished) ? (
            <g key={m.split} opacity={shots ? 1 - outro : undefined}>
              <circle
                cx={m.x * view.s + view.tx}
                cy={m.y * view.s + view.ty}
                r={m.label.length > 2 ? 15 : 13}
                fill={t.ink}
                stroke={badge}
                strokeWidth={2}
              />
              <text
                x={m.x * view.s + view.tx}
                y={m.y * view.s + view.ty + 6}
                textAnchor="middle"
                {...svgDisplay(t, 'bold', 17)}
                fill={t.bg}
              >
                {m.label}
              </text>
            </g>
          ) : null,
        )}
        {dot && started && !finished && p.beat === 'full' && (
          <g>
            <circle cx={dot[0]} cy={dot[1]} r={36} fill={colors[state.index]} opacity={0.18} />
            <circle cx={dot[0]} cy={dot[1]} r={12} fill={colors[state.index]} stroke={t.ink} strokeWidth={4} />
          </g>
        )}
      </svg>

      {topPanel}

      {outro < 1 && (
        <AbsoluteFill style={{ opacity: shots ? 1 - outro : undefined }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 1000,
              width: WIDTH,
              height: HEIGHT - 1000,
              backgroundImage: fade(t, '0deg', [70, 100]),
            }}
          />
          {elev.has && <Climb meters={elev.gain[climbedTo] - elev.gain[splits[0].firstPoint]} />}
          {started && journey && (
            <SplitRows
              activity={activity}
              splits={splits}
              colors={colors}
              elev={elev}
              state={state}
              point={i}
              showHr={showHr}
              frame={frame}
            />
          )}
        </AbsoluteFill>
      )}

      {totals}
    </AbsoluteFill>
  );
}

function TopPanel({
  activity,
  map,
  splits,
  colors,
  state,
  frame,
  segmentsStart,
  titled,
  outro,
  endingStart,
}: {
  activity: Activity;
  map: StoryMap;
  splits: Split[];
  colors: string[];
  state: SplitFrame;
  frame: number;
  segmentsStart: number;
  /** Keep the activity title up instead of naming the split being drawn. */
  titled: boolean;
  /** How far a photo ending has taken over: the panel's backing and clock leave, the title stays. */
  outro: number;
  endingStart: number;
}) {
  const t = useTheme();
  const title = activityTitle(activity);
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const ending = outro > 0;
  const intro = state.phase === 'intro' || titled || ending;
  const label = intro ? title : splits[state.index].label;
  // A card that opens on a photo has had its title from the start.
  const since = ending ? endingStart : intro ? 0 : segmentsStart;
  const labelIn = interpolate(frame - since, [0, 8], [0, 1], {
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
        backgroundImage: outro > 0 ? undefined : fade(t, '180deg', [45, 100]),
      }}
    >
      {outro > 0 && outro < 1 && (
        <AbsoluteFill style={{ backgroundImage: fade(t, '180deg', [45, 100]), opacity: 1 - outro }} />
      )}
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
        }}
      >
        <span
          style={{
            ...display(t, 'heavy', 112, 120),
            color: intro ? t.ink : colors[state.index],
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {label}
        </span>
        <span style={{ ...display(t, 'bold', 132, 120), opacity: ending ? 1 - outro : undefined }}>
          {formatClock(movingAt(activity, state.t - splits[0].start), activity.moving >= 3600)}
        </span>
      </div>
      <CreditRow activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </div>
  );
}

function Climb({ meters }: { meters: number }) {
  const t = useTheme();
  return (
    <div
      style={{
        ...smallCaps(t),
        position: 'absolute',
        right: SIDE,
        top: CLIMB_TOP,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}
    >
      ELEVATION
      <span
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          ...display(t, 'bold', 40),
          letterSpacing: 0,
          color: t.ink,
        }}
      >
        <Triangle up size={18} color={t.ink} />
        {Math.round(meters)}
        <span style={{ ...display(t, 'medium', 26), color: dim(t, 0.6) }}>m</span>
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
        pace={
          s.rest ? { value: formatClock(s.end - s.start), unit: 'rest' } : formatPace(activity.legs[0].kind, s.speed)
        }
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
  const t = useTheme();
  const hrColor = useHrColor();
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
        borderBottom: `2px solid ${dim(t, 0.1)}`,
      }}
    >
      <span style={{ width: 12, height: 50, borderRadius: 6, backgroundColor: color, marginRight: 22 }} />
      <span style={{ ...display(t, 'bold', 44), width: 180, color }}>{split.label}</span>
      <span style={{ ...display(t, 'bold', 62), width: 250, whiteSpace: 'nowrap' }}>
        {pace.value}
        <span style={{ ...display(t, 'medium', 28), color: dim(t, 0.6), marginLeft: 8 }}>{pace.unit}</span>
      </span>
      {gain !== null && loss !== null && (
        // Without the heart-rate column, elevation moves to the right edge so the row stays full width.
        <span
          style={{
            marginLeft: hr === undefined ? 'auto' : 0,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            ...display(t, 'bold', 44),
          }}
        >
          <Triangle up size={20} color={t.ink} />
          {Math.round(gain)}
          <span style={{ width: 14 }} />
          <Triangle up={false} size={20} color={dim(t, 0.55)} />
          <span style={{ color: dim(t, 0.6) }}>{Math.round(loss)}</span>
          <span style={{ ...display(t, 'medium', 28), color: dim(t, 0.6) }}>m</span>
        </span>
      )}
      {hr !== undefined && (
        <span
          style={{
            marginLeft: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            ...display(t, 'bold', 44),
            color: hr ? hrColor(hr) : undefined,
          }}
        >
          <Heart hr={hr} frame={frame} size={32} />
          {hr === null ? '—' : Math.round(hr)}
          <span style={{ ...display(t, 'medium', 28), color: dim(t, 0.6) }}>bpm</span>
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
  beat,
  frame,
}: {
  activity: Activity;
  splits: Split[];
  colors: string[];
  elev: ElevationProfile;
  relSpeeds: (number | null)[];
  showHr: boolean;
  beat: Beat;
  frame: number;
}) {
  const t = useTheme();
  const hrColor = useHrColor();
  const { cover: bg, countUp, appear } = useCardEntrances(frame, beat);
  const kind = activity.legs[0].kind;
  const duration = activity.moving;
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
  // Room above the tallest bar for its pace number and unit.
  const head = paceLabels === 'flat' ? (splits.length <= UNIT_INLINE_MAX ? 64 : 76) : 128;

  return (
    <AbsoluteFill style={{ backgroundColor: alpha(t.bg, bg), padding: `250px ${SIDE}px 0` }}>
      <div style={{ ...appear(6), ...smallCaps(t), fontSize: 28 }}>{activityTitle(activity)} · MOVING TIME</div>
      <div style={{ ...appear(6), ...display(t, 'heavy', 210, 210) }}>
        {formatClock(duration * countUp(6), duration >= 3600)}
      </div>
      <CreditRow activity={activity} weatherStyle={appear(8)} />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 64, marginTop: 20 }}>
        <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(12)} />
        {gain !== null && (
          <Stat label="ELEVATION" value={String(Math.round(gain * countUp(14)))} unit="m" style={appear(14)} />
        )}
        {showHr && activity.avgHr !== null && (
          <Stat
            label="AVG HR"
            value={String(Math.round(activity.avgHr * countUp(16)))}
            unit="bpm"
            color={hrColor(activity.avgHr)}
            style={appear(16)}
          />
        )}
      </div>

      <div style={{ ...appear(20), ...smallCaps(t), marginTop: 52, display: 'flex', justifyContent: 'space-between' }}>
        <span>SPLITS</span>
        <span>
          FASTEST <span style={{ color: colors[fastest] }}>{splits[fastest].label}</span> · {fastestPace.value}{' '}
          {fastestPace.unit}
        </span>
      </div>
      <svg width={chartW} height={head + chartH + 40} style={{ marginTop: 16, opacity: appear(22).opacity }}>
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
                  unitInline={splits.length <= UNIT_INLINE_MAX}
                  sidewaysSize={sidewaysSize}
                  x={bx}
                  width={barW}
                  top={top}
                  opacity={labelIn}
                />
              )}
              {(k + 1) % labelEvery === 0 && (
                <text
                  x={bx + barW / 2}
                  y={head + chartH + 32}
                  textAnchor="middle"
                  {...svgDisplay(t, 'medium', 24)}
                  fill={dim(t, 0.55)}
                >
                  {s.rest ? 'R' : s.label.replace(/^(KM|LAP) /, '')}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* End title crediting the map data and the tile schema, as the OpenStreetMap (ODbL) and OpenMapTiles (CC-BY) licences require. */}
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
          color: dim(t, 0.6),
        }}
      >
        Map data from OpenStreetMap · © OpenMapTiles
        <br />
        <span style={{ fontSize: 22, color: dim(t, 0.45) }}>openstreetmap.org/copyright · openmaptiles.org</span>
      </div>
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}

/** Flat numbers while they fit, then turned sideways. */
type PaceLabelMode = 'flat' | 'sideways';
const FLAT_MAX = 12;
/** Up to this many splits the unit follows each flat number; past it the bars are too narrow and it sits above. */
const UNIT_INLINE_MAX = 6;

function PaceLabel({
  mode,
  pace,
  unitInline,
  sidewaysSize,
  x,
  width,
  top,
  opacity,
}: {
  mode: PaceLabelMode;
  pace: { value: string; unit: string };
  unitInline: boolean;
  sidewaysSize: number;
  x: number;
  width: number;
  top: number;
  opacity: number;
}) {
  const t = useTheme();
  const cx = x + width / 2;
  if (mode === 'sideways') {
    // Digits stand about 0.7em tall; shift the baseline so they centre on the bar.
    return (
      <text
        transform={`translate(${cx + sidewaysSize * 0.35} ${top - 12}) rotate(-90)`}
        {...svgDisplay(t, 'bold', sidewaysSize)}
        fill={t.ink}
        opacity={opacity}
      >
        {pace.value}
        <tspan dx={sidewaysSize * 0.15} {...svgDisplay(t, 'medium', sidewaysSize * 0.6)} fill={dim(t, 0.55)}>
          {pace.unit}
        </tspan>
      </text>
    );
  }
  if (!unitInline) {
    return (
      <g opacity={opacity}>
        <text x={cx} y={top - 46} textAnchor="middle" {...svgDisplay(t, 'medium', 18)} fill={dim(t, 0.55)}>
          {pace.unit}
        </text>
        <text x={cx} y={top - 14} textAnchor="middle" {...svgDisplay(t, 'bold', 32)} fill={t.ink}>
          {pace.value}
        </text>
      </g>
    );
  }
  return (
    <text x={cx} y={top - 14} textAnchor="middle" {...svgDisplay(t, 'bold', 44)} fill={t.ink} opacity={opacity}>
      {pace.value}
      <tspan dx={6} {...svgDisplay(t, 'medium', 24)} fill={dim(t, 0.55)}>
        {pace.unit}
      </tspan>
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
