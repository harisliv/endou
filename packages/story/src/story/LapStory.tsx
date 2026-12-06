// The lap story: instead of a map, the session plays out on a track, in a
// pool or as a power chart, one lap at a time, ending on a table of laps.

import { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { movingAt, type Activity, type Lap } from '@endou/core/model';
import type { StoryEffects } from '@endou/core/story/effects';
import type { Weather } from '@endou/core/weather';
import { MAX_PHOTOS, PHOTO_IN_FRAMES, type StoryPhoto } from '@endou/core/story/photos';
import { alpha, dim, onColor, type Theme } from '@endou/core/story/themes';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import {
  buildLapTimeline,
  lapFrameState,
  type LapFrame,
  type LapScene,
  type LapTimeline,
} from '@endou/core/story/lapTimeline';
import {
  IndoorScene,
  lapMetric,
  METRIC_UNIT,
  rideMetric,
  rideSeries,
  seriesAt,
  type RideMetric,
  type Series,
} from './scenes/Indoor';
import { PoolScene } from './scenes/Pool';
import { CartoonPool } from './scenes/CartoonPool';
import { RoomScene } from './scenes/Room';
import { MinimalRide, MinimalRun, MinimalSwim, MinimalTreadmill } from './scenes/Minimal';
import { TrackScene, type SceneBox } from './scenes/Track';
import { FPS, pacing, pointAt, WIDTH, HEIGHT, type Beat, type StoryLength } from '@endou/core/story/timeline';
import {
  Backdrop,
  useCardEntrances,
  CreditRow,
  display,
  fade,
  Heart,
  SIDE,
  smallCaps,
  SourceCredits,
  Stat,
  storyRoot,
  StoryProviders,
  useHrColor,
  useStoryWeather,
  useTheme,
} from './ui';
import { PhotoLayer, type Scrim } from './photos';

export type LapStoryProps = {
  activity: Activity;
  scene: LapScene;
  /** Metres; only used by the pool. */
  poolLength: number;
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

/** There is no route to set aside, so the picture stays clear all the way from the title to the totals. */
const LAP_SCRIM: Scrim = [
  [0, 0.74],
  [430, 0.64],
  [600, 0],
  [780, 0],
  [1000, 0.7],
  [1240, 0.86],
  [HEIGHT, 0.96],
];

/** Frames the venue takes to fade in. */
const SCENE_FADE = FPS;

const TITLE: Record<LapScene, string> = {
  track: 'TRACK SESSION',
  treadmill: 'TREADMILL RUN',
  pool: 'POOL SWIM',
  indoor: 'INDOOR RIDE',
};
const BOX: Record<LapScene, SceneBox> = {
  track: { x: 50, y: 590, w: 980, h: 620 },
  treadmill: { x: 50, y: 590, w: 980, h: 620 },
  pool: { x: 50, y: 590, w: 980, h: 620 },
  indoor: { x: SIDE, y: 560, w: WIDTH - SIDE * 2, h: 660 },
};

const effortColor = (t: Theme, lap: Lap) =>
  lap.role === 'main' ? t.accent : lap.role === 'rest' ? dim(t, 0.42) : dim(t, 0.75);
const lapName = (tl: LapTimeline, i: number) => (tl.numbers[i] === null ? 'REST' : `LAP ${tl.numbers[i]}`);

export const LapStory: React.FC<LapStoryProps> = ({ theme, maxHr, effects, weather, ...props }) => (
  <StoryProviders theme={theme} maxHr={maxHr} effects={effects} weather={weather}>
    <Laps {...props} />
  </StoryProviders>
);

function Laps({
  activity,
  scene,
  poolLength,
  showHr,
  length,
  photos,
}: Omit<LapStoryProps, 'theme' | 'maxHr' | 'effects'>) {
  const frame = useCurrentFrame();
  const t = useTheme();
  const p = pacing(length);

  const tl = useMemo(() => buildLapTimeline(activity, p), [activity, p]);
  const metric = useMemo(() => (scene === 'indoor' ? rideMetric(activity) : null), [activity, scene]);
  const series = useMemo(
    () => (metric ? rideSeries(activity, metric, tl.laps[0].start, tl.laps[tl.laps.length - 1].end) : []),
    [activity, metric, tl],
  );
  const state = lapFrameState(frame, tl);
  const lap = tl.laps[state.lap];
  const color = effortColor(t, lap);
  const box = BOX[scene];

  const sceneIn = interpolate(frame, [0, SCENE_FADE], [0, 1], {
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const resting = lap.role === 'rest' && state.phase === 'draw';
  /** The shortest stories are the totals card alone. */
  const cardOnly = p.beat === 'totals' || p.beat === 'card';
  const shots = photos?.length ? photos.slice(0, MAX_PHOTOS) : null;
  const endingStart = Math.max(0, p.outroEnd);
  // How far the photo ending has taken over from the venue.
  const outro = !shots
    ? 0
    : cardOnly
      ? 1
      : interpolate(frame, [endingStart, endingStart + PHOTO_IN_FRAMES], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.cubic),
        });
  const Card = shots ? PhotoLapTotals : LapTotals;
  const totals = state.phase === 'totals' && (
    <Card
      activity={activity}
      scene={scene}
      tl={tl}
      metric={metric}
      showHr={showHr}
      beat={p.beat}
      frame={frame - p.outroEnd}
    />
  );
  const header = (
    <Header
      activity={activity}
      scene={scene}
      tl={tl}
      state={state}
      frame={frame}
      titled={p.beat === 'reveal'}
      outro={outro}
      endingStart={endingStart}
    />
  );
  if (cardOnly) {
    if (!shots) return <AbsoluteFill style={storyRoot(t)}>{totals}</AbsoluteFill>;
    return (
      <AbsoluteFill style={storyRoot(t)}>
        <PhotoLayer photos={shots} start={0} length={length} scrim={LAP_SCRIM} />
        {header}
        {totals}
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={storyRoot(t)}>
      <Backdrop frame={frame} />
      <AbsoluteFill style={{ opacity: sceneIn, transform: `translateY(${(1 - sceneIn) * 40}px)` }}>
        {scene === 'track' && t.scene === 'minimal' && <MinimalRun frame={frame} tl={tl} />}
        {scene === 'track' && t.scene !== 'minimal' && (
          <TrackScene
            box={box}
            frame={frame}
            dist={state.dist}
            lapStartDist={tl.startDist[state.lap]}
            color={color}
            resting={resting}
          />
        )}
        {scene === 'treadmill' && <MinimalTreadmill frame={frame} tl={tl} />}
        {scene === 'pool' && t.scene === 'minimal' && <MinimalSwim frame={frame} tl={tl} />}
        {scene === 'pool' && t.scene === 'cartoon' && (
          <CartoonPool frame={frame} length={poolLength} dist={state.dist} resting={resting} />
        )}
        {scene === 'pool' && t.scene === 'classic' && (
          <PoolScene box={box} frame={frame} length={poolLength} dist={state.dist} color={color} resting={resting} />
        )}
        {scene === 'indoor' && t.scene === 'minimal' && (
          <MinimalRide frame={frame} tl={tl} series={series} resting={resting} />
        )}
        {scene === 'indoor' && t.scene === 'cartoon' && (
          <RoomScene frame={frame} tl={tl} series={series} metric={metric} t={state.t} resting={resting} />
        )}
        {scene === 'indoor' && t.scene === 'classic' && (
          <IndoorScene
            box={box}
            frame={frame}
            laps={tl.laps}
            lapFrames={tl.frames}
            metric={metric}
            series={series}
            t={state.t}
            current={state.lap}
            color={t.accent}
          />
        )}
      </AbsoluteFill>

      {shots && <PhotoLayer photos={shots} start={endingStart} length={length} scrim={LAP_SCRIM} />}
      {header}
      <SplitChips tl={tl} scene={scene} metric={metric} state={state} frame={frame} />
      {outro < 1 && (
        <AbsoluteFill style={{ opacity: shots ? 1 - outro : undefined }}>
          <LapPanel
            activity={activity}
            scene={scene}
            tl={tl}
            state={state}
            frame={frame}
            showHr={showHr}
            metric={metric}
            series={series}
            poolLength={poolLength}
          />
        </AbsoluteFill>
      )}

      {totals}
    </AbsoluteFill>
  );
}

function Header({
  activity,
  scene,
  tl,
  state,
  frame,
  titled,
  outro,
  endingStart,
}: {
  activity: Activity;
  scene: LapScene;
  tl: LapTimeline;
  state: LapFrame;
  frame: number;
  /** Keep the session title up instead of naming the lap. */
  titled: boolean;
  /** How far a photo ending has taken over: the header's backing and clock leave, the title stays. */
  outro: number;
  endingStart: number;
}) {
  const t = useTheme();
  const lap = tl.laps[state.lap];
  const ending = outro > 0;
  const intro = state.phase === 'intro' || titled || ending;
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const since = ending ? endingStart : intro ? 0 : tl.frames[state.lap];
  const labelIn = interpolate(frame - since, [0, 8], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const lapsText = sessionSummary(tl, scene);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: WIDTH,
        height: 560,
        backgroundImage: ending ? undefined : fade(t, '180deg', [55, 100]),
      }}
    >
      {ending && outro < 1 && (
        <AbsoluteFill style={{ backgroundImage: fade(t, '180deg', [55, 100]), opacity: 1 - outro }} />
      )}
      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 210,
          display: 'flex',
          justifyContent: 'space-between',
          ...smallCaps(t),
          fontSize: 28,
          letterSpacing: '0.18em',
        }}
      >
        <span>{[TITLE[scene], lapsText].filter(Boolean).join(' · ')}</span>
        <span>{date.toUpperCase()}</span>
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
            color: intro ? t.ink : effortColor(t, lap),
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {intro ? TITLE[scene].split(' ')[0] : lapName(tl, state.lap)}
        </span>
        <span style={{ ...display(t, 'bold', 132, 120), opacity: ending ? 1 - outro : undefined }}>
          {formatClock(movingAt(activity, state.t), activity.moving >= 3600)}
        </span>
      </div>
      <CreditRow activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </div>
  );
}

/** "8 × 400 M" when the work laps share a distance, else "8 LAPS". */
function sessionSummary(tl: LapTimeline, scene: LapScene): string | null {
  const work = tl.laps.filter((l) => l.role === 'main');
  if (work.length < 2) return null;
  const d = work[0].distance;
  const same = scene !== 'indoor' && d > 0 && work.every((l) => Math.abs(l.distance - d) <= Math.max(5, d * 0.03));
  if (!same) return `${work.length} LAPS`;
  const dist = formatDistance(Math.round(d / 25) * 25);
  return `${work.length} × ${dist.value} ${dist.unit.toUpperCase()}`;
}

/** The last few finished work laps, newest on the right. */
function SplitChips({
  tl,
  scene,
  metric,
  state,
  frame,
}: {
  tl: LapTimeline;
  scene: LapScene;
  metric: RideMetric | null;
  state: LapFrame;
  frame: number;
}) {
  const t = useTheme();
  // The weather line sits across from the Garmin credit, where the chips would be; they move down under it.
  const weather = useStoryWeather();
  const done = tl.laps
    .map((lap, i) => ({ lap, i }))
    .filter(({ lap, i }) => frame >= tl.frames[i + 1] && lap.role === 'main');
  if (state.phase === 'totals' || done.length === 0) return null;
  const shown = done.slice(-3);

  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        right: SIDE,
        top: weather ? 476 : 420,
        display: 'flex',
        justifyContent: 'flex-end',
        gap: 14,
      }}
    >
      {shown.map(({ lap, i }) => {
        const v = interpolate(frame, [tl.frames[i + 1], tl.frames[i + 1] + 8], [0, 1], {
          extrapolateRight: 'clamp',
          easing: Easing.out(Easing.cubic),
        });
        const extra = scene === 'indoor' ? lapMetric(lap, metric) : null;
        return (
          <div
            key={i}
            style={{
              opacity: v,
              transform: `translateY(${(1 - v) * 16}px)`,
              display: 'flex',
              alignItems: 'baseline',
              gap: 12,
              padding: '10px 20px',
              borderRadius: 999,
              backgroundColor: alpha(t.bg, 0.72),
              border: `2px solid ${dim(t, 0.12)}`,
            }}
          >
            <span style={{ ...display(t, 'bold', 30), color: effortColor(t, lap) }}>L{tl.numbers[i]}</span>
            <span style={display(t, 'bold', 40)}>{formatClock(lap.end - lap.start)}</span>
            {extra !== null && metric && (
              <span style={{ fontSize: 24, color: dim(t, 0.65) }}>
                {formatMetric(extra, metric)} {METRIC_UNIT[metric]}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const formatMetric = (v: number, metric: RideMetric) => (metric === 'speed' ? v.toFixed(1) : String(Math.round(v)));

function LapPanel({
  activity,
  scene,
  tl,
  state,
  frame,
  showHr,
  metric,
  series,
  poolLength,
}: {
  activity: Activity;
  scene: LapScene;
  tl: LapTimeline;
  state: LapFrame;
  frame: number;
  showHr: boolean;
  metric: RideMetric | null;
  series: Series;
  poolLength: number;
}) {
  const t = useTheme();
  const hrColor = useHrColor();
  const lap = tl.laps[state.lap];
  const rest = lap.role === 'rest';
  const { i } = pointAt(activity, state.t);
  const p0 = activity.points[i];
  const p1 = activity.points[Math.min(i + 1, activity.points.length - 1)];
  const hr = showHr ? (p0.hr ?? p1.hr) : null;

  let main: { label: string; value: string; unit: string };
  if (scene === 'indoor') {
    const now = metric ? seriesAt(series, state.t) : null;
    main = {
      label: metric === 'watts' ? 'POWER' : metric === 'speed' ? 'SPEED' : 'HEART RATE',
      value: now === null || !metric ? '—' : formatMetric(now, metric),
      unit: metric ? METRIC_UNIT[metric] : '',
    };
  } else {
    const pace = formatPace(scene === 'pool' ? 'swim' : 'run', lap.avgSpeed);
    main = { label: 'LAP PACE', value: rest ? '—' : pace.value, unit: rest ? '' : pace.unit };
  }

  let second: { label: string; value: string; unit: string };
  if (scene === 'indoor') {
    const avg = lapMetric(lap, metric);
    second = {
      label: 'LAP AVERAGE',
      value: avg === null || !metric ? '—' : formatMetric(avg, metric),
      unit: [metric ? METRIC_UNIT[metric] : '', lap.avgCadence ? `· ${lap.avgCadence} rpm` : ''].join(' '),
    };
  } else {
    const lapDist = state.u * lap.distance;
    const lengths =
      scene === 'pool' && !rest
        ? ` · ${Math.min(Math.round(lap.distance / poolLength), Math.floor(lapDist / poolLength) + 1)}/${Math.round(lap.distance / poolLength)} lengths`
        : '';
    second = {
      label: 'DISTANCE',
      value: rest ? '—' : String(Math.round(lapDist)),
      unit: rest ? '' : `/ ${Math.round(lap.distance)} m${lengths}`,
    };
  }
  const showStrip = scene !== 'indoor' && tl.laps.length > 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 1230,
        width: WIDTH,
        height: HEIGHT - 1230,
        backgroundImage: fade(t, '0deg', [60, 100]),
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 110,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
        }}
      >
        <div>
          <div style={smallCaps(t)}>{rest ? 'RESTING' : 'LAP TIME'}</div>
          <div style={display(t, 'bold', 112, 112)}>{formatClock(state.t - lap.start)}</div>
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={smallCaps(t)}>{main.label}</div>
          <div style={display(t, 'bold', 112, 112)}>
            {main.value}
            <span style={{ ...display(t, 'medium', 40), color: dim(t, 0.6), marginLeft: 10 }}>{main.unit}</span>
          </div>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          left: SIDE,
          right: SIDE,
          top: 296,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
        }}
      >
        <div>
          <div style={smallCaps(t)}>{second.label}</div>
          <div style={display(t, 'bold', 64, 72)}>
            {second.value}
            <span style={{ ...display(t, 'medium', 32), color: dim(t, 0.6), marginLeft: 8 }}>{second.unit}</span>
          </div>
        </div>
        {showHr && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Heart hr={hr} frame={frame} size={40} />
            <span style={{ ...display(t, 'bold', 64, 72), color: hr ? hrColor(hr) : undefined }}>
              {hr ?? '—'}
              <span style={{ ...display(t, 'medium', 32), color: dim(t, 0.6), marginLeft: 8 }}>bpm</span>
            </span>
          </div>
        )}
      </div>

      {showStrip && <LapStrip tl={tl} state={state} frame={frame} />}
    </div>
  );
}

/** One bar per lap, as wide as its screen time and as tall as its speed. */
function LapStrip({ tl, state, frame }: { tl: LapTimeline; state: LapFrame; frame: number }) {
  const t = useTheme();
  const width = WIDTH - SIDE * 2;
  const height = 76;
  const gap = tl.laps.length > 30 ? 3 : 6;
  const span = tl.frames[tl.frames.length - 1] - tl.frames[0];
  const usable = width - gap * (tl.laps.length - 1);
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));

  return (
    <div
      style={{
        position: 'absolute',
        left: SIDE,
        top: 420,
        width,
        height,
        display: 'flex',
        alignItems: 'flex-end',
        gap,
      }}
    >
      {tl.laps.map((l, i) => {
        const w = Math.max(3, ((tl.frames[i + 1] - tl.frames[i]) / span) * usable);
        const h = l.role === 'rest' ? 8 : Math.max(12, (l.avgSpeed / top) * height);
        const done = state.phase !== 'intro' && (i < state.lap || frame >= tl.frames[i + 1]);
        const current = i === state.lap && state.phase === 'draw';
        return (
          <div
            key={i}
            style={{
              width: w,
              height: h,
              borderRadius: 4,
              backgroundColor: dim(t, 0.14),
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            {(done || current) && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  bottom: 0,
                  width: current ? w * state.u : w,
                  height: h,
                  backgroundColor: effortColor(t, l),
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The average power over the whole session, when the ride recorded it. */
const averageWatts = (activity: Activity) => {
  const ws = activity.points.map((p) => p.watts).filter((w): w is number => w !== null);
  return ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : null;
};

/** The number of the best work lap, when there is more than one to compare. */
const bestLap = (tl: LapTimeline, scene: LapScene, metric: RideMetric | null) => {
  const score = (l: Lap) => (scene === 'indoor' ? (lapMetric(l, metric) ?? 0) : l.avgSpeed);
  const work = tl.laps
    .map((lap, i) => ({ lap, n: tl.numbers[i] }))
    .filter((r): r is { lap: Lap; n: number } => r.n !== null && r.lap.role === 'main');
  return work.length > 1 ? work.reduce((a, b) => (score(b.lap) > score(a.lap) ? b : a)) : null;
};

/** A lap's distance and pace, or a ride lap's power and cadence. */
const lapDetail = (l: Lap, scene: LapScene, metric: RideMetric | null) => {
  if (scene === 'indoor') {
    const v = lapMetric(l, metric);
    return [
      v !== null && metric ? `${formatMetric(v, metric)} ${METRIC_UNIT[metric]}` : null,
      l.avgCadence ? `${l.avgCadence} rpm` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const p = formatPace(scene === 'pool' ? 'swim' : 'run', l.avgSpeed);
  return `${Math.round(l.distance)} m · ${p.value}${p.unit}`;
};

/**
 * The closing card over a photo: the totals in the lower part, with one bar per lap and the best one named
 * in place of the table, so the picture shows.
 */
function PhotoLapTotals({ activity, scene, tl, metric, showHr, beat, frame }: Parameters<typeof LapTotals>[0]) {
  const t = useTheme();
  const hrColor = useHrColor();
  const { countUp, appear } = useCardEntrances(frame, beat);
  const best = bestLap(tl, scene, metric);
  const avgWatts = scene === 'indoor' ? averageWatts(activity) : null;
  const dist = formatDistance(activity.distance * countUp(16));
  const score = (l: Lap) => (scene === 'indoor' ? (lapMetric(l, metric) ?? 0) : l.avgSpeed);
  const top = Math.max(0.1, ...tl.laps.map(score));
  const width = WIDTH - SIDE * 2;
  const height = 90;
  const gap = tl.laps.length > 30 ? 3 : 6;
  const total = tl.laps.reduce((sum, l) => sum + (l.end - l.start), 0) || 1;
  const usable = width - gap * (tl.laps.length - 1);

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 1010 }}>
        <div style={{ ...appear(10), ...smallCaps(t), fontSize: 28 }}>MOVING TIME</div>
        <div style={{ ...appear(10), ...display(t, 'heavy', 168, 172) }}>
          {formatClock(activity.moving * countUp(10), activity.moving >= 3600)}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 40, marginTop: 8 }}>
          {activity.distance > 0 && <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(16)} />}
          {avgWatts !== null && (
            <Stat
              label="AVG POWER"
              value={String(Math.round(avgWatts * countUp(18)))}
              unit="W"
              color={t.accent}
              style={appear(18)}
            />
          )}
          {showHr && activity.avgHr !== null && (
            <Stat
              label="AVG HR"
              value={String(Math.round(activity.avgHr * countUp(20)))}
              unit="bpm"
              color={hrColor(activity.avgHr)}
              style={appear(20)}
            />
          )}
        </div>
        {tl.laps.length > 1 && (
          <svg width={width} height={height} style={{ display: 'block', marginTop: 28, opacity: appear(24).opacity }}>
            {tl.laps.map((l, i) => {
              const w = Math.max(3, ((l.end - l.start) / total) * usable);
              const x =
                tl.laps.slice(0, i).reduce((sum, m) => sum + Math.max(3, ((m.end - m.start) / total) * usable), 0) +
                i * gap;
              const h = l.role === 'rest' ? 8 : Math.max(12, (score(l) / top) * height);
              return (
                <rect
                  key={i}
                  x={x}
                  y={height - h}
                  width={w}
                  height={h}
                  rx={Math.min(4, w / 3)}
                  fill={effortColor(t, l)}
                />
              );
            })}
          </svg>
        )}
        {best && (
          <div style={{ ...appear(26), ...smallCaps(t), marginTop: 24, whiteSpace: 'nowrap' }}>
            BEST <span style={{ color: t.accent }}>LAP {best.n}</span> · {formatClock(best.lap.end - best.lap.start)} ·{' '}
            {lapDetail(best.lap, scene, metric)}
          </div>
        )}
      </div>
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}

function LapTotals({
  activity,
  scene,
  tl,
  metric,
  showHr,
  beat,
  frame,
}: {
  activity: Activity;
  scene: LapScene;
  tl: LapTimeline;
  metric: RideMetric | null;
  showHr: boolean;
  beat: Beat;
  frame: number;
}) {
  const t = useTheme();
  const hrColor = useHrColor();
  const { cover: bg, countUp, appear } = useCardEntrances(frame, beat);

  const color = t.accent;
  const numbered = tl.laps
    .map((lap, i) => ({ lap, n: tl.numbers[i] }))
    .filter((r): r is { lap: Lap; n: number } => r.n !== null);
  let rows = numbered.length > 14 ? numbered.filter((r) => r.lap.role === 'main') : numbered;
  const hidden = rows.length > 14 ? rows.length - 13 : 0;
  if (hidden) rows = rows.slice(0, 13);
  const best = bestLap(tl, scene, metric)?.n ?? null;
  const rowH = Math.min(64, Math.floor(800 / (rows.length + (hidden ? 1 : 0))));
  const font = Math.round(rowH * 0.72);

  const avgWatts = averageWatts(activity);
  const dist = formatDistance(activity.distance * countUp(12));

  return (
    <AbsoluteFill style={{ backgroundColor: alpha(t.bg, bg), padding: `250px ${SIDE}px 0` }}>
      <div style={{ ...appear(6), ...smallCaps(t), fontSize: 28 }}>{TITLE[scene]} · MOVING TIME</div>
      <div style={{ ...appear(6), ...display(t, 'heavy', 200, 210) }}>
        {formatClock(activity.moving * countUp(6), activity.moving >= 3600)}
      </div>
      <CreditRow activity={activity} weatherStyle={appear(8)} />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 72, marginTop: 8 }}>
        {activity.distance > 0 && <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(12)} />}
        {scene === 'indoor' && avgWatts !== null && (
          <Stat
            label="AVG POWER"
            value={String(Math.round(avgWatts * countUp(14)))}
            unit="W"
            color={color}
            style={appear(14)}
          />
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

      <div style={{ marginTop: 40, display: 'flex', flexDirection: 'column' }}>
        {rows.map(({ lap, n }, k) => {
          const delay = 20 + Math.min(k * 3, 30);
          const isBest = n === best;
          return (
            <div
              key={n}
              style={{
                ...appear(delay),
                height: rowH,
                display: 'flex',
                alignItems: 'center',
                gap: 20,
                borderBottom: `2px solid ${dim(t, 0.1)}`,
                opacity: appear(delay).opacity * (lap.role === 'main' ? 1 : 0.55),
              }}
            >
              <span style={{ ...display(t, 'bold', font), width: font * 2.4, color: effortColor(t, lap) }}>L{n}</span>
              <span style={{ ...display(t, 'bold', font), width: font * 3.2 }}>{formatClock(lap.end - lap.start)}</span>
              <span style={{ flex: 1, fontSize: Math.max(18, font * 0.55), color: dim(t, 0.72), whiteSpace: 'nowrap' }}>
                {lapDetail(lap, scene, metric)}
              </span>
              {isBest && (
                <span
                  style={{
                    fontSize: Math.max(16, font * 0.42),
                    fontWeight: 600,
                    letterSpacing: '0.15em',
                    color: onColor(color),
                    backgroundColor: color,
                    borderRadius: 999,
                    padding: '2px 12px',
                  }}
                >
                  BEST
                </span>
              )}
              {showHr && lap.avgHr !== null && (
                <span
                  style={{
                    fontSize: Math.max(18, font * 0.55),
                    fontWeight: 700,
                    color: hrColor(lap.avgHr),
                    width: font * 2,
                    textAlign: 'right',
                  }}
                >
                  {lap.avgHr}
                </span>
              )}
            </div>
          );
        })}
        {hidden > 0 && (
          <div
            style={{
              ...appear(50),
              height: rowH,
              display: 'flex',
              alignItems: 'center',
              fontSize: 26,
              color: dim(t, 0.5),
            }}
          >
            +{hidden} more laps
          </div>
        )}
      </div>
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}
