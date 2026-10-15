// The lap story: instead of a map, the session plays out on a track, in a
// pool or as a power chart, one lap at a time, ending on a table of laps.

import { useMemo } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { COLORS, type Activity, type Lap } from '../model';
import { formatClock, formatDistance, formatPace } from './format';
import { buildLapTimeline, lapFrameState, type LapFrame, type LapScene, type LapTimeline } from './lapTimeline';
import { IndoorScene, lapMetric, METRIC_UNIT, rideMetric, rideSeries, seriesAt, type RideMetric, type Series } from './scenes/Indoor';
import { PoolScene } from './scenes/Pool';
import { TrackScene, type SceneBox } from './scenes/Track';
import { INTRO_END, OUTRO_END, pointAt, WIDTH, HEIGHT } from './timeline';
import { body, DeviceCredit, display, Heart, SIDE, smallCaps, SourceCredits, Stat } from './ui';

export type LapStoryProps = {
  activity: Activity;
  scene: LapScene;
  /** Metres; only used by the pool. */
  poolLength: number;
  showHr: boolean;
};

const TITLE: Record<LapScene, string> = { track: 'TRACK SESSION', pool: 'POOL SWIM', indoor: 'INDOOR RIDE' };
const SCENE_COLOR: Record<LapScene, string> = { track: COLORS.run, pool: COLORS.swim, indoor: COLORS.bike };
const BOX: Record<LapScene, SceneBox> = {
  track: { x: 50, y: 590, w: 980, h: 620 },
  pool: { x: 50, y: 590, w: 980, h: 620 },
  indoor: { x: SIDE, y: 560, w: WIDTH - SIDE * 2, h: 660 },
};

const effortColor = (lap: Lap, scene: LapScene) => (lap.effort === 'work' ? SCENE_COLOR[scene] : lap.effort === 'easy' ? '#cbd5e1' : '#64748b');
const lapName = (tl: LapTimeline, i: number) => (tl.numbers[i] === null ? 'REST' : `LAP ${tl.numbers[i]}`);

export const LapStory: React.FC<LapStoryProps> = ({ activity, scene, poolLength, showHr }) => {
  const frame = useCurrentFrame();
  const tl = useMemo(() => buildLapTimeline(activity), [activity]);
  const metric = useMemo(() => (scene === 'indoor' ? rideMetric(activity) : null), [activity, scene]);
  const series = useMemo(
    () => (metric ? rideSeries(activity, metric, tl.laps[0].start, tl.laps[tl.laps.length - 1].end) : []),
    [activity, metric, tl],
  );
  const state = lapFrameState(frame, tl);
  const lap = tl.laps[state.lap];
  const color = effortColor(lap, scene);
  const box = BOX[scene];

  const sceneIn = interpolate(frame, [0, INTRO_END], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const resting = lap.effort === 'rest' && state.phase === 'draw';

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, fontFamily: body, color: 'white', overflow: 'hidden' }}>
      <AbsoluteFill style={{ opacity: sceneIn, transform: `translateY(${(1 - sceneIn) * 40}px)` }}>
        {scene === 'track' && (
          <TrackScene box={box} frame={frame} dist={state.dist} lapStartDist={tl.startDist[state.lap]} color={color} resting={resting} />
        )}
        {scene === 'pool' && <PoolScene box={box} frame={frame} length={poolLength} dist={state.dist} color={color} resting={resting} />}
        {scene === 'indoor' && (
          <IndoorScene
            box={box}
            frame={frame}
            laps={tl.laps}
            lapFrames={tl.frames}
            metric={metric}
            series={series}
            t={state.t}
            current={state.lap}
            color={SCENE_COLOR.indoor}
          />
        )}
      </AbsoluteFill>

      <Header activity={activity} scene={scene} tl={tl} state={state} frame={frame} />
      <SplitChips tl={tl} scene={scene} metric={metric} state={state} frame={frame} />
      <LapPanel activity={activity} scene={scene} tl={tl} state={state} frame={frame} showHr={showHr} metric={metric} series={series} poolLength={poolLength} />

      {state.phase === 'totals' && <LapTotals activity={activity} scene={scene} tl={tl} metric={metric} showHr={showHr} frame={frame - OUTRO_END} />}
    </AbsoluteFill>
  );
};

function Header({ activity, scene, tl, state, frame }: { activity: Activity; scene: LapScene; tl: LapTimeline; state: LapFrame; frame: number }) {
  const lap = tl.laps[state.lap];
  const intro = state.phase === 'intro';
  const date = new Date(activity.startTime).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const labelIn = interpolate(frame - (intro ? 0 : tl.frames[state.lap]), [0, 8], [0, 1], {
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
        backgroundImage: `linear-gradient(180deg, ${COLORS.bg} 0%, rgba(11,15,23,0.92) 55%, rgba(11,15,23,0) 100%)`,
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
        }}
      >
        <span>{[TITLE[scene], lapsText].filter(Boolean).join(' · ')}</span>
        <span>{date.toUpperCase()}</span>
      </div>
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 262, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <span
          style={{
            fontFamily: display,
            fontWeight: 800,
            fontSize: 112,
            lineHeight: '120px',
            color: intro ? '#ffffff' : effortColor(lap, scene),
            opacity: labelIn,
            transform: `translateY(${(1 - labelIn) * 18}px)`,
          }}
        >
          {intro ? TITLE[scene].split(' ')[0] : lapName(tl, state.lap)}
        </span>
        <span style={{ fontFamily: display, fontWeight: 700, fontSize: 132, lineHeight: '120px' }}>{formatClock(state.t, activity.duration >= 3600)}</span>
      </div>
      <DeviceCredit activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 392 }} />
    </div>
  );
}

/** "8 × 400 M" when the work laps share a distance, else "8 LAPS". */
function sessionSummary(tl: LapTimeline, scene: LapScene): string | null {
  const work = tl.laps.filter((l) => l.effort === 'work');
  if (work.length < 2) return null;
  const d = work[0].distance;
  const same = scene !== 'indoor' && d > 0 && work.every((l) => Math.abs(l.distance - d) <= Math.max(5, d * 0.03));
  if (!same) return `${work.length} LAPS`;
  const dist = formatDistance(Math.round(d / 25) * 25);
  return `${work.length} × ${dist.value} ${dist.unit.toUpperCase()}`;
}

/** The last few finished work laps, newest on the right. */
function SplitChips({ tl, scene, metric, state, frame }: { tl: LapTimeline; scene: LapScene; metric: RideMetric | null; state: LapFrame; frame: number }) {
  const done = tl.laps
    .map((lap, i) => ({ lap, i }))
    .filter(({ lap, i }) => frame >= tl.frames[i + 1] && lap.effort === 'work');
  if (state.phase === 'totals' || done.length === 0) return null;
  const shown = done.slice(-3);

  return (
    <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 420, display: 'flex', justifyContent: 'flex-end', gap: 14 }}>
      {shown.map(({ lap, i }) => {
        const v = interpolate(frame, [tl.frames[i + 1], tl.frames[i + 1] + 8], [0, 1], { extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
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
              backgroundColor: 'rgba(255,255,255,0.08)',
              border: '2px solid rgba(255,255,255,0.08)',
            }}
          >
            <span style={{ fontFamily: display, fontWeight: 700, fontSize: 30, color: effortColor(lap, scene) }}>L{tl.numbers[i]}</span>
            <span style={{ fontFamily: display, fontWeight: 700, fontSize: 40 }}>{formatClock(lap.end - lap.start)}</span>
            {extra !== null && metric && (
              <span style={{ fontSize: 24, color: 'rgba(255,255,255,0.65)' }}>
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
  const lap = tl.laps[state.lap];
  const rest = lap.effort === 'rest';
  const { i } = pointAt(activity, state.t);
  const p0 = activity.points[i];
  const p1 = activity.points[Math.min(i + 1, activity.points.length - 1)];
  const hr = showHr ? (p0.hr ?? p1.hr) : null;

  let main: { label: string; value: string; unit: string };
  if (scene === 'indoor') {
    const now = metric ? seriesAt(series, state.t) : null;
    main = { label: metric === 'watts' ? 'POWER' : metric === 'speed' ? 'SPEED' : 'HEART RATE', value: now === null || !metric ? '—' : formatMetric(now, metric), unit: metric ? METRIC_UNIT[metric] : '' };
  } else {
    const pace = formatPace(scene === 'pool' ? 'swim' : 'run', lap.avgSpeed);
    main = { label: 'LAP PACE', value: rest ? '—' : pace.value, unit: rest ? '' : pace.unit };
  }

  let second: { label: string; value: string; unit: string };
  if (scene === 'indoor') {
    const avg = lapMetric(lap, metric);
    second = { label: 'LAP AVERAGE', value: avg === null || !metric ? '—' : formatMetric(avg, metric), unit: [metric ? METRIC_UNIT[metric] : '', lap.avgCadence ? `· ${lap.avgCadence} rpm` : ''].join(' ') };
  } else {
    const lapDist = state.u * lap.distance;
    const lengths = scene === 'pool' && !rest ? ` · ${Math.min(Math.round(lap.distance / poolLength), Math.floor(lapDist / poolLength) + 1)}/${Math.round(lap.distance / poolLength)} lengths` : '';
    second = { label: 'DISTANCE', value: rest ? '—' : String(Math.round(lapDist)), unit: rest ? '' : `/ ${Math.round(lap.distance)} m${lengths}` };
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
        backgroundImage: `linear-gradient(0deg, ${COLORS.bg} 0%, rgba(11,15,23,0.94) 60%, rgba(11,15,23,0) 100%)`,
      }}
    >
      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 110, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={smallCaps}>{rest ? 'RESTING' : 'LAP TIME'}</div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 112, lineHeight: '112px' }}>{formatClock(state.t - lap.start)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={smallCaps}>{main.label}</div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 112, lineHeight: '112px' }}>
            {main.value}
            <span style={{ fontSize: 40, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 10 }}>{main.unit}</span>
          </div>
        </div>
      </div>

      <div style={{ position: 'absolute', left: SIDE, right: SIDE, top: 296, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={smallCaps}>{second.label}</div>
          <div style={{ fontFamily: display, fontWeight: 700, fontSize: 64, lineHeight: '72px' }}>
            {second.value}
            <span style={{ fontSize: 32, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 8 }}>{second.unit}</span>
          </div>
        </div>
        {showHr && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Heart hr={hr} frame={frame} size={40} />
            <span style={{ fontFamily: display, fontWeight: 700, fontSize: 64, lineHeight: '72px' }}>{hr ?? '—'}</span>
          </div>
        )}
      </div>

      {showStrip && <LapStrip tl={tl} scene={scene} state={state} frame={frame} />}
    </div>
  );
}

/** One bar per lap, as wide as its screen time and as tall as its speed. */
function LapStrip({ tl, scene, state, frame }: { tl: LapTimeline; scene: LapScene; state: LapFrame; frame: number }) {
  const width = WIDTH - SIDE * 2;
  const height = 76;
  const gap = tl.laps.length > 30 ? 3 : 6;
  const span = tl.frames[tl.frames.length - 1] - tl.frames[0];
  const usable = width - gap * (tl.laps.length - 1);
  const top = Math.max(0.1, ...tl.laps.map((l) => l.avgSpeed));

  return (
    <div style={{ position: 'absolute', left: SIDE, top: 420, width, height, display: 'flex', alignItems: 'flex-end', gap }}>
      {tl.laps.map((l, i) => {
        const w = Math.max(3, ((tl.frames[i + 1] - tl.frames[i]) / span) * usable);
        const h = l.effort === 'rest' ? 8 : Math.max(12, (l.avgSpeed / top) * height);
        const done = state.phase !== 'intro' && (i < state.lap || frame >= tl.frames[i + 1]);
        const current = i === state.lap && state.phase === 'draw';
        return (
          <div key={i} style={{ width: w, height: h, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden', position: 'relative' }}>
            {(done || current) && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  bottom: 0,
                  width: current ? w * state.u : w,
                  height: h,
                  backgroundColor: effortColor(l, scene),
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function LapTotals({ activity, scene, tl, metric, showHr, frame }: { activity: Activity; scene: LapScene; tl: LapTimeline; metric: RideMetric | null; showHr: boolean; frame: number }) {
  const bg = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  const countUp = (delay: number) =>
    interpolate(frame, [delay, delay + 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const appear = (delay: number) => {
    const v = interpolate(frame, [delay, delay + 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    return { opacity: v, transform: `translateY(${(1 - v) * 24}px)` };
  };

  const color = SCENE_COLOR[scene];
  const numbered = tl.laps.map((lap, i) => ({ lap, n: tl.numbers[i] })).filter((r): r is { lap: Lap; n: number } => r.n !== null);
  let rows = numbered.length > 14 ? numbered.filter((r) => r.lap.effort === 'work') : numbered;
  const hidden = rows.length > 14 ? rows.length - 13 : 0;
  if (hidden) rows = rows.slice(0, 13);
  const score = (l: Lap) => (scene === 'indoor' ? (lapMetric(l, metric) ?? 0) : l.avgSpeed);
  const work = numbered.filter((r) => r.lap.effort === 'work');
  const best = work.length > 1 ? work.reduce((a, b) => (score(b.lap) > score(a.lap) ? b : a)).n : null;
  const rowH = Math.min(64, Math.floor(800 / (rows.length + (hidden ? 1 : 0))));
  const font = Math.round(rowH * 0.72);

  const avgWatts = (() => {
    const ws = activity.points.map((p) => p.watts).filter((w): w is number => w !== null);
    return ws.length ? Math.round(ws.reduce((a, b) => a + b, 0) / ws.length) : null;
  })();
  const dist = formatDistance(activity.distance * countUp(12));

  const detail = (l: Lap) => {
    if (scene === 'indoor') {
      const v = lapMetric(l, metric);
      return [v !== null && metric ? `${formatMetric(v, metric)} ${METRIC_UNIT[metric]}` : null, l.avgCadence ? `${l.avgCadence} rpm` : null].filter(Boolean).join(' · ');
    }
    const p = formatPace(scene === 'pool' ? 'swim' : 'run', l.avgSpeed);
    return `${Math.round(l.distance)} m · ${p.value}${p.unit}`;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: `rgba(11,15,23,${bg})`, padding: `250px ${SIDE}px 0` }}>
      <div style={{ ...appear(6), ...smallCaps, fontSize: 28 }}>{TITLE[scene]} · TOTAL TIME</div>
      <div style={{ ...appear(6), fontFamily: display, fontWeight: 800, fontSize: 200, lineHeight: '210px' }}>
        {formatClock(activity.duration * countUp(6), activity.duration >= 3600)}
      </div>
      <DeviceCredit activity={activity} />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 72, marginTop: 8 }}>
        {activity.distance > 0 && <Stat label="DISTANCE" value={dist.value} unit={dist.unit} style={appear(12)} />}
        {scene === 'indoor' && avgWatts !== null && <Stat label="AVG POWER" value={String(Math.round(avgWatts * countUp(14)))} unit="W" color={color} style={appear(14)} />}
        {showHr && activity.avgHr !== null && (
          <Stat label="AVG HR" value={String(Math.round(activity.avgHr * countUp(16)))} unit="bpm" color={COLORS.hr} style={appear(16)} />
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
                borderBottom: '2px solid rgba(255,255,255,0.08)',
                opacity: (appear(delay).opacity as number) * (lap.effort === 'work' ? 1 : 0.55),
              }}
            >
              <span style={{ fontFamily: display, fontWeight: 700, fontSize: font, width: font * 2.4, color: effortColor(lap, scene) }}>L{n}</span>
              <span style={{ fontFamily: display, fontWeight: 700, fontSize: font, width: font * 3.2 }}>{formatClock(lap.end - lap.start)}</span>
              <span style={{ flex: 1, fontSize: Math.max(18, font * 0.55), color: 'rgba(255,255,255,0.7)', whiteSpace: 'nowrap' }}>{detail(lap)}</span>
              {isBest && (
                <span style={{ fontSize: Math.max(16, font * 0.42), fontWeight: 600, letterSpacing: '0.15em', color: '#0b0f17', backgroundColor: color, borderRadius: 999, padding: '2px 12px' }}>
                  BEST
                </span>
              )}
              {showHr && lap.avgHr !== null && (
                <span style={{ fontSize: Math.max(18, font * 0.55), color: COLORS.hr, width: font * 2, textAlign: 'right' }}>{lap.avgHr}</span>
              )}
            </div>
          );
        })}
        {hidden > 0 && <div style={{ ...appear(50), height: rowH, display: 'flex', alignItems: 'center', fontSize: 26, color: 'rgba(255,255,255,0.5)' }}>+{hidden} more laps</div>}
      </div>
      <SourceCredits activity={activity} bottom={300} />
    </AbsoluteFill>
  );
}
