// Indoor ride: each lap is a block as wide as it lasted and as tall as its
// average power, with the power line drawn over them as the ride plays.

import { useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import type { Activity, Lap } from '@endou/core/model';
import { dim } from '@endou/core/story/themes';
import { display, useTheme } from '../ui';
import type { SceneBox } from './Track';

export type RideMetric = 'watts' | 'speed' | 'hr';

/** Power when a meter recorded it, else speed, else heart rate. */
export function rideMetric(activity: Activity): RideMetric | null {
  if (activity.points.some((p) => (p.watts ?? 0) > 0)) return 'watts';
  if (activity.points.some((p) => p.speed > 0.5)) return 'speed';
  if (activity.points.some((p) => p.hr !== null)) return 'hr';
  return null;
}

export const METRIC_UNIT: Record<RideMetric, string> = { watts: 'W', speed: 'km/h', hr: 'bpm' };

export function lapMetric(lap: Lap, metric: RideMetric | null): number | null {
  if (metric === 'watts') return lap.avgWatts;
  if (metric === 'speed') return lap.avgSpeed > 0 ? lap.avgSpeed * 3.6 : null;
  if (metric === 'hr') return lap.avgHr;
  return null;
}

function pointMetric(p: Activity['points'][number], metric: RideMetric): number | null {
  if (metric === 'watts') return p.watts;
  if (metric === 'speed') return p.speed * 3.6;
  return p.hr;
}

export type Series = { t: number; v: number }[];

/** The metric resampled evenly over [t0, t1], each sample averaged over its neighbourhood. */
export function rideSeries(activity: Activity, metric: RideMetric, t0: number, t1: number, n = 260): Series {
  const pts = activity.points;
  const half = Math.max(8, (t1 - t0) / n);
  const out: Series = [];
  let k = 0;
  for (let s = 0; s <= n; s++) {
    const t = t0 + ((t1 - t0) * s) / n;
    while (k < pts.length && pts[k].t < t - half) k++;
    let sum = 0;
    let cnt = 0;
    for (let j = k; j < pts.length && pts[j].t <= t + half; j++) {
      const v = pointMetric(pts[j], metric);
      if (v !== null) {
        sum += v;
        cnt++;
      }
    }
    if (cnt) out.push({ t, v: sum / cnt });
  }
  return out;
}

export function seriesAt(series: Series, t: number): number | null {
  if (!series.length) return null;
  let i = 0;
  while (i < series.length - 1 && series[i + 1].t <= t) i++;
  const a = series[i];
  const b = series[Math.min(i + 1, series.length - 1)];
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return a.v + (b.v - a.v) * f;
}

function niceStep(max: number) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

export function IndoorScene({
  box,
  frame,
  laps,
  lapFrames,
  metric,
  series,
  t,
  current,
  color,
}: {
  box: SceneBox;
  frame: number;
  laps: Lap[];
  /** First frame of each lap, then the end frame. */
  lapFrames: number[];
  metric: RideMetric | null;
  series: Series;
  t: number;
  current: number;
  color: string;
}) {
  const th = useTheme();
  const t0 = laps[0].start;
  const t1 = laps[laps.length - 1].end;
  const values = useMemo(() => laps.map((l) => lapMetric(l, metric)), [laps, metric]);
  const max = useMemo(() => {
    const m = Math.max(1, ...series.map((s) => s.v), ...values.map((v) => v ?? 0));
    const step = niceStep(m * 1.08);
    return { top: Math.ceil((m * 1.08) / step) * step, step };
  }, [series, values]);

  const padTop = 60;
  const plotH = box.h - padTop - 40;
  const x = (ts: number) => box.x + ((ts - t0) / (t1 - t0 || 1)) * box.w;
  const y = (v: number) => box.y + padTop + plotH - (v / max.top) * plotH;
  const base = y(0);
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.v).toFixed(1)}`).join('');
  const shown = series.filter((s) => s.t <= t);
  const now = seriesAt(series, t);
  const shownLine =
    shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.v).toFixed(1)}`).join('') +
    (now !== null && shown.length ? `L${x(t).toFixed(1)} ${y(now).toFixed(1)}` : '');
  const area = shownLine ? `${shownLine}L${x(t).toFixed(1)} ${base}L${x(shown[0]?.t ?? t0).toFixed(1)} ${base}Z` : '';
  const ticks = Array.from({ length: Math.floor(max.top / max.step) + 1 }, (_, i) => i * max.step);
  const unit = metric ? METRIC_UNIT[metric] : '';

  return (
    <>
      <svg width={box.x * 2 + box.w} height={box.y + box.h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          <linearGradient id="ride-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.45} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="ride-bar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.55} />
            <stop offset="100%" stopColor={color} stopOpacity={0.12} />
          </linearGradient>
        </defs>

        {ticks.map((v) => (
          <line
            key={v}
            x1={box.x}
            x2={box.x + box.w}
            y1={y(v)}
            y2={y(v)}
            stroke={th.ink}
            strokeOpacity={v === 0 ? 0.3 : 0.08}
            strokeWidth={2}
          />
        ))}

        {laps.map((l, i) => {
          const v = values[i];
          const x0 = x(l.start) + 2;
          const x1 = Math.max(x0 + 2, x(l.end) - 2);
          const done = i < current || (i === current && frame >= lapFrames[i + 1]);
          const grow =
            i > current
              ? 0
              : interpolate(frame, [lapFrames[i], lapFrames[i] + 12], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                  easing: Easing.out(Easing.cubic),
                });
          const top = v === null ? base : base - (base - y(v)) * grow;
          const fill = l.effort === 'work' ? 'url(#ride-bar)' : th.ink;
          const opacity = l.effort === 'work' ? 1 : l.effort === 'easy' ? 0.1 : 0.05;
          return (
            <g key={i}>
              {v !== null && i > current && (
                <rect
                  x={x0}
                  y={y(v)}
                  width={x1 - x0}
                  height={base - y(v)}
                  fill="none"
                  stroke={th.ink}
                  strokeOpacity={0.12}
                  strokeDasharray="6 6"
                  strokeWidth={2}
                />
              )}
              {i <= current && v !== null && (
                <rect x={x0} y={top} width={x1 - x0} height={base - top} fill={fill} opacity={opacity} rx={4} />
              )}
              {i === current && !done && (
                <rect
                  x={x0}
                  y={box.y + padTop}
                  width={x1 - x0}
                  height={base - box.y - padTop}
                  fill={th.ink}
                  opacity={0.04}
                />
              )}
              {i <= current && v !== null && l.effort === 'work' && (
                <line x1={x0} x2={x1} y1={top} y2={top} stroke={color} strokeWidth={4} />
              )}
            </g>
          );
        })}

        <path d={line} fill="none" stroke={th.ink} strokeOpacity={0.1} strokeWidth={3} />
        {area && <path d={area} fill="url(#ride-area)" />}
        {shownLine && (
          <path d={shownLine} fill="none" stroke={color} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
        )}
        <line
          x1={x(t)}
          x2={x(t)}
          y1={box.y + padTop - 10}
          y2={base}
          stroke={th.ink}
          strokeOpacity={0.5}
          strokeWidth={2}
        />
        {now !== null && (
          <>
            <circle cx={x(t)} cy={y(now)} r={22} fill={color} opacity={0.25} />
            <circle cx={x(t)} cy={y(now)} r={11} fill={color} stroke={th.ink} strokeWidth={4} />
          </>
        )}
      </svg>

      {ticks.slice(1).map((v) => (
        <div
          key={v}
          style={{
            position: 'absolute',
            left: box.x,
            top: y(v) - 34,
            fontSize: 22,
            fontWeight: 600,
            color: dim(th, 0.45),
          }}
        >
          {Math.round(v)} {unit}
        </div>
      ))}
      {laps.map((l, i) => {
        const v = values[i];
        const w = x(l.end) - x(l.start);
        if (v === null || l.effort !== 'work' || w < 56 || i > current) return null;
        const show = interpolate(frame, [lapFrames[i + 1], lapFrames[i + 1] + 8], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x(l.start),
              width: w,
              top: y(v) - 44,
              textAlign: 'center',
              ...display(th, 'bold', w > 90 ? 34 : 26),
              color: th.ink,
              opacity: show,
              whiteSpace: 'nowrap',
            }}
          >
            {Math.round(v)}
            <span style={{ ...display(th, 'medium', w > 90 ? 18 : 14), color: dim(th, 0.6), marginLeft: 4 }}>
              {unit}
            </span>
          </div>
        );
      })}
    </>
  );
}
