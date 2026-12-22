import { useLayoutEffect, useMemo, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import type { LegKind } from '@endou/core/model';
import { riderLine, runnerPose, sportGlyph, swimmerPose } from '@endou/core/sportIcons';
import { formatClock, formatDistance, formatPace } from '@endou/core/story/format';
import { nameCaps } from '@endou/core/story/mapNames';
import { PHOTO_IN_FRAMES } from '@endou/core/story/photos';
import { clamp, prismBeat, prismModel, type PrismModel } from '@endou/core/story/prism';
import { alpha, dim, mix, type Theme } from '@endou/core/story/themes';
import { activityTitle, endFrame, FPS, HEIGHT, pacing, WIDTH } from '@endou/core/story/timeline';
import type { PiecesStoryProps } from './PiecesStory';
import { PhotoLayer } from './photos';
import { paintPrism, prismColor } from './prismArt';
import {
  CreditRow,
  display,
  SIDE,
  smallCaps,
  SourceCredits,
  storyRoot,
  useCardEntrances,
  useHrColor,
  useTheme,
} from './ui';

const row = {
  position: 'absolute',
  left: SIDE,
  right: SIDE,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
} as const;
const caps = (t: Theme) => ({ ...smallCaps(t), fontSize: 26, letterSpacing: '0.13em', color: dim(t, 0.78) });
const figure = (t: Theme, px: number) => ({
  ...display(t, 'heavy', px, px),
  letterSpacing: '0.005em',
  whiteSpace: 'nowrap' as const,
});

function Athlete({ kind, frame, color }: { kind: LegKind; frame: number; color: string }) {
  const t = useTheme();
  const turns = frame / FPS;
  const phase = turns * 3 * Math.PI + Math.PI / 2;
  const run = runnerPose(phase, 0.94, 224);
  const swim = swimmerPose(turns, 126);
  if (kind === 'other') return null;
  return (
    <svg
      width={315}
      height={180}
      viewBox="-180 0 455 260"
      stroke={color}
      fill="none"
      strokeWidth={14}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ position: 'absolute', right: SIDE, top: 318 }}
    >
      {[0, 1, 2].map((i) => {
        const u = (((turns * 2 + i / 3) % 1) + 1) % 1;
        return <path key={i} d={`M${10 - u * 110} ${91 + i * 32}h-60`} opacity={0.75 * (1 - u)} strokeWidth={8} />;
      })}
      {kind === 'bike' ? (
        sportGlyph('bike').marks.map((m, i) => <path key={i} d={i === 0 ? riderLine(phase) : m.d} />)
      ) : kind === 'swim' ? (
        <g>
          {swim.under.map((d, i) => (
            <path key={i} d={d} opacity={0.54} />
          ))}
          <path d={swim.body} />
          {swim.over.map((d, i) => (
            <path key={i} d={d} />
          ))}
          <circle cx={swim.head.x} cy={swim.head.y} r={swim.head.r} fill={t.bg} />
        </g>
      ) : (
        <g>
          {run.lines.map((d, i) => (
            <path key={i} d={d} />
          ))}
          <circle cx={run.head.x} cy={run.head.y} r={run.head.r} />
        </g>
      )}
    </svg>
  );
}

function Disciplines({ model, progress }: { model: PrismModel; progress: number }) {
  const t = useTheme();
  return model.tracks.map(({ leg, vertices }, i) => {
    const color = prismColor(t, i);
    const distance = formatDistance(leg.distance);
    const u = clamp(progress * model.tracks.length - i);
    const clock = formatClock(leg.moving);
    return (
      <div key={leg.kind} style={{ position: 'absolute', top: 610 + i * 256, left: SIDE, width: 298 }}>
        <div style={{ ...caps(t), color, fontSize: 30, fontWeight: 700 }}>{leg.label}</div>
        <div style={{ ...figure(t, clock.length > 6 ? 67 : 88) }}>{clock}</div>
        <div style={{ ...display(t, 'bold', 42, 54), color: dim(t, 0.84) }}>
          {distance.value} {distance.unit}
        </div>
        <div style={{ marginTop: 10, height: 4, width: 245, backgroundColor: dim(t, 0.18) }}>
          <div style={{ height: 4, width: 245 * u, backgroundColor: color }} />
        </div>
        {!vertices.length && (
          <div style={{ ...caps(t), position: 'absolute', left: 410, top: 80, width: 400 }}>ROUTE HIDDEN</div>
        )}
      </div>
    );
  });
}

function PaceStrip({ model, index, part, done }: { model: PrismModel; index: number; part: number; done: boolean }) {
  const t = useTheme();
  const { speeds, splits } = model;
  const w = WIDTH - 2 * SIDE;
  const dx = w / speeds.length;
  const gap = Math.min(8, dx * 0.2);
  const a = prismColor(t, 0),
    b = prismColor(t, 1),
    c = prismColor(t, 2);
  return (
    <svg style={{ position: 'absolute', left: SIDE, top: 1305 }} width={w} height={90}>
      {speeds.map((speed, k) => {
        const x = k / Math.max(1, speeds.length - 1);
        const color = x < 0.5 ? mix(a, b, x * 2) : mix(b, c, 2 * x - 1);
        const height = speed === null ? 5 : 21 + speed * 55;
        const active = done || k < index ? 1 : k === index ? part : 0;
        const width = dx - gap;
        return (
          <g key={k}>
            <rect x={dx * k} y={80 - height} width={width} height={height} fill={color} opacity={0.24} />
            <rect x={dx * k} y={80 - height} width={width * active} height={height} fill={color} />
            {k === index && !done && <rect x={dx * k} y={76 - height} width={width} height={5} fill={t.ink} />}
          </g>
        );
      })}
      {!done && <rect x={clamp((index + part) / splits.length) * (w - 3)} width={3} height={88} fill={t.ink} />}
    </svg>
  );
}

type Props = Pick<PiecesStoryProps, 'activity' | 'map' | 'length' | 'splitBy' | 'photos' | 'showHr'>;

export function PrismStory({ activity, map, length, splitBy, photos, showHr }: Props) {
  const t = useTheme();
  const frame = useCurrentFrame();
  const p = pacing(length);
  const model = useMemo(() => prismModel(activity, map, splitBy), [activity, map, splitBy]);
  const { race, tracks, splits } = model;
  const { progress, index, yaw, ending, part, journey } = prismBeat(model, frame, length);
  const photo = photos?.length ? (p.outroEnd === 0 ? 1 : clamp((frame - p.outroEnd) / PHOTO_IN_FRAMES)) : 0;
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (ctx) paintPrism(ctx, t, model, yaw, progress, photo);
  }, [t, model, yaw, progress, photo]);
  const { appear } = useCardEntrances(frame - p.outroEnd, p.beat);
  const hrColor = useHrColor();
  const leg = tracks[0].leg;
  const title = !race && leg.kind === 'run' && activity.distance >= 15000 ? 'LONG RUN' : activityTitle(activity);
  const distance = formatDistance(activity.distance);
  const date = new Date(activity.startTime)
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
  const place = map.areaName && nameCaps(map.areaName);
  const done = ending || !journey;
  const current = splits[index];
  const pace = formatPace(leg.kind, done ? activity.distance / Math.max(1, activity.moving) : (current?.speed ?? 0));
  const hr = done ? activity.avgHr : race ? tracks[index].leg.avgHr : current.avgHr;
  const sport = race ? tracks[index].leg.kind : leg.kind;
  const time = formatClock(
    done
      ? activity.moving
      : model.race
        ? tracks[index].before + tracks[index].leg.moving * part
        : activity.moving * progress,
  );
  const stats = [{ label: 'MOVING TIME', value: time, unit: '' }];
  if (race) {
    const transitions = activity.legs.filter((l) => l.kind === 'transition');
    if (transitions.length)
      stats.push({ label: 'TRANSITIONS', value: formatClock(transitions.reduce((s, l) => s + l.moving, 0)), unit: '' });
  } else {
    stats.push({
      label: done ? (leg.kind === 'bike' ? 'AVG SPEED' : 'AVG PACE') : current.label,
      value: pace.value,
      unit: pace.unit,
    });
  }
  if (showHr && hr)
    stats.push({
      label: done ? 'AVG HR' : race ? tracks[index].leg.label + ' HR' : 'SPLIT HR',
      value: String(Math.round(hr)),
      unit: 'bpm',
    });
  return (
    <AbsoluteFill style={storyRoot(t)}>
      {photos?.length ? (
        <PhotoLayer
          photos={photos}
          start={p.outroEnd}
          length={length}
          scrim={[
            [0, 0.93],
            [570, 0.84],
            [750, 0.36],
            [1030, 0.29],
            [1300, 0.86],
            [HEIGHT, 0.96],
          ]}
        />
      ) : null}
      {race && photo > 0 && (
        <AbsoluteFill
          style={{
            opacity: photo,
            backgroundImage: `linear-gradient(90deg, ${alpha(t.bg, 0.86)}, ${alpha(t.bg, 0)} 55%)`,
          }}
        />
      )}
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} style={{ position: 'absolute', inset: 0 }} />
      <div style={{ ...row, top: 235 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <svg width={86} height={46} viewBox="0 0 86 46">
            {[0, 1, 2].map((i) => (
              <path key={i} d={`M${i * 24} 46l18 -46h18l-18 46Z`} fill={prismColor(t, i)} />
            ))}
          </svg>
          <div style={{ ...display(t, 'heavy', Math.min(64, 790 / title.length), 76), letterSpacing: '0.025em' }}>
            {title}
          </div>
        </div>
        <div
          style={{
            ...caps(t),
            textAlign: 'right',
            maxWidth: 400,
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            overflow: 'hidden',
          }}
        >
          {place || date}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          left: SIDE - 4,
          right: SIDE,
          top: 293,
          display: 'flex',
          alignItems: 'baseline',
          gap: 26,
          transform: 'skewX(-7deg)',
        }}
      >
        <div
          style={{
            ...figure(t, Math.min(238, 1460 / distance.value.length)),
            lineHeight: '220px',
          }}
        >
          {distance.value}
        </div>
        <div style={{ ...figure(t, 118), color: prismColor(t, 1) }}>{distance.unit.toUpperCase()}</div>
      </div>
      {distance.value.length <= 4 && (
        <Athlete kind={sport} frame={frame - endFrame(length)} color={race ? prismColor(t, index) : t.accent} />
      )}
      <CreditRow activity={activity} style={{ position: 'absolute', left: SIDE, right: SIDE, top: 527 }} />
      {race ? (
        <Disciplines model={model} progress={progress} />
      ) : (
        <>
          {!tracks[0].vertices.length && (
            <div style={{ ...caps(t), position: 'absolute', top: 935, width: WIDTH, textAlign: 'center' }}>
              ROUTE HIDDEN
            </div>
          )}
          <PaceStrip model={model} index={index} part={part} done={done} />
        </>
      )}
      <div style={{ ...row, top: 1440, alignItems: 'flex-start' }}>
        {stats.map(({ label, value, unit }, i) => (
          <div key={i} style={ending && (!journey || i > 0) ? appear(i * 4) : undefined}>
            <div style={caps(t)}>{label}</div>
            <div
              style={{
                ...figure(t, value.length > 7 ? 75 : 88),
                lineHeight: '105px',
                color: unit === 'bpm' ? hrColor(hr) : t.ink,
              }}
            >
              {value}
              <span style={{ ...display(t, 'medium', 39), marginLeft: 8, color: dim(t, 0.76) }}>{unit}</span>
            </div>
          </div>
        ))}
      </div>
      {(place || map.atlas?.some(Boolean)) && (
        <div
          style={{
            position: 'absolute',
            top: 1612,
            width: WIDTH,
            textAlign: 'center',
            fontSize: 20,
            color: dim(t, 0.55),
          }}
        >
          © OpenMapTiles · Map data © OpenStreetMap contributors
        </div>
      )}
      <SourceCredits activity={activity} bottom={235} />
    </AbsoluteFill>
  );
}
