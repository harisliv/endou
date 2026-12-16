// The classic indoor ride (packages/story scenes/Indoor.tsx): each lap a block as wide as it lasted and as tall
// as its average power (or speed, or heart rate), growing in as the lap starts, with the ride's line drawn over
// them as it plays, a cursor at the moment, gridlines with their values and each finished work lap's average.

import { easeOutCubic } from '@endou/core/story/effects';
import { lapMetric, METRIC_UNIT, niceStep, seriesAt } from '@endou/core/story/ride';
import { circlePath, linePath, type Node } from '../../drawlist';
import { alpha, baseline } from '../../shell';
import { dashPath, rectPathD } from '../../shapes';
import { lineOfRuns, textBox } from '../../text';
import { clamp01, faded, pathBox, type SceneBox, type Venue, type VenueInput } from './venue';

export function powerGraph({ kit, tl, metric, series }: VenueInput, box: SceneBox): Venue {
  const th = kit.t;
  const color = th.accent;
  const laps = tl.laps;
  const lapFrames = tl.frames;
  const t0 = laps[0].start;
  const t1 = laps[laps.length - 1].end;
  const values = laps.map((l) => lapMetric(l, metric));
  const m = Math.max(1, ...series.map((s) => s.v), ...values.map((v) => v ?? 0));
  const step = niceStep(m * 1.08);
  const max = { top: Math.ceil((m * 1.08) / step) * step, step };

  const padTop = 60;
  const plotH = box.h - padTop - 40;
  const x = (ts: number) => box.x + ((ts - t0) / (t1 - t0 || 1)) * box.w;
  const y = (v: number) => box.y + padTop + plotH - (v / max.top) * plotH;
  const base = y(0);
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.v).toFixed(1)}`).join('');
  const ticks = Array.from({ length: Math.floor(max.top / max.step) + 1 }, (_, i) => i * max.step);
  const unit = metric ? METRIC_UNIT[metric] : '';

  // Everything that never moves: the gridlines and their values, and the faint whole-ride line.
  const grid: Node[] = ticks.map((v) => ({
    type: 'path',
    d: linePath(box.x, y(v), box.x + box.w, y(v)),
    stroke: alpha(th.ink, v === 0 ? 0.3 : 0.08),
    width: 2,
  }));
  const rideLine: Node = { type: 'path', d: line, stroke: alpha(th.ink, 0.1), width: 3 };
  // CSS: 22 px, weight 600 in the story's body face, from y(v) - 34 down in a 1.5 line box.
  const tickFace = kit.body(600);
  const tickLabels: Node[] = ticks.slice(1).map((v) =>
    textBox(`${Math.round(v)} ${unit}`, {
      face: tickFace,
      size: 22,
      fill: kit.dim(0.45),
      left: box.x,
      right: box.x + box.w,
      y: y(v) - 34 + baseline(tickFace, 22),
    }),
  );
  // Each future lap's outline, dashed "6 6".
  const outlines = laps.map((l, i) => {
    const v = values[i];
    if (v === null) return null;
    const x0 = x(l.start) + 2;
    const x1 = Math.max(x0 + 2, x(l.end) - 2);
    return dashPath(rectPathD(x0, y(v), x1 - x0, base - y(v)), [6, 6]);
  });
  // Each work lap's average over its block, centred, in the display face (CSS: value and unit each in a 1.5 line
  // box, on one baseline).
  const valueFace = kit.display('bold');
  const unitFace = kit.display('medium');
  const lapLabels = laps.map((l, i) => {
    const v = values[i];
    const w = x(l.end) - x(l.start);
    if (v === null || l.role !== 'main' || w < 56) return null;
    const size = kit.fs(w > 90 ? 34 : 26);
    const small = kit.fs(w > 90 ? 18 : 14);
    const top = y(v) - 44;
    return lineOfRuns(
      [
        { text: String(Math.round(v)), face: valueFace, size, fill: th.ink },
        { text: unit, face: unitFace, size: small, fill: kit.dim(0.6), gap: 4 },
      ],
      {
        left: x(l.start),
        right: x(l.start) + w,
        y: top + Math.max(baseline(valueFace, size), baseline(unitFace, small)),
        align: 'center',
      },
    ).nodes;
  });

  return ({ frame, state }) => {
    const t = state.t;
    const current = state.lap;
    const nodes: Node[] = [...grid];

    laps.forEach((l, i) => {
      const v = values[i];
      const x0 = x(l.start) + 2;
      const x1 = Math.max(x0 + 2, x(l.end) - 2);
      const done = i < current || (i === current && frame >= lapFrames[i + 1]);
      const grow = i > current ? 0 : easeOutCubic(clamp01((frame - lapFrames[i]) / 12));
      const top = v === null ? base : base - (base - y(v)) * grow;
      if (v !== null && i > current)
        nodes.push({ type: 'path', d: outlines[i]!, stroke: alpha(th.ink, 0.12), width: 2 });
      if (i <= current && v !== null && base - top > 0) {
        const fill =
          l.role === 'main'
            ? {
                linear: [x0, top, x0, base] as [number, number, number, number],
                stops: [
                  [0, alpha(color, 0.55)],
                  [1, alpha(color, 0.12)],
                ] as [number, string][],
              }
            : alpha(th.ink, l.role === 'rest' ? 0.05 : 0.1);
        nodes.push({ type: 'rect', x: x0, y: top, w: x1 - x0, h: base - top, r: 4, fill });
      }
      if (i === current && !done)
        nodes.push({
          type: 'rect',
          x: x0,
          y: box.y + padTop,
          w: x1 - x0,
          h: base - box.y - padTop,
          fill: alpha(th.ink, 0.04),
        });
      if (i <= current && v !== null && l.role === 'main')
        nodes.push({ type: 'path', d: linePath(x0, top, x1, top), stroke: color, width: 4 });
    });

    nodes.push(rideLine);
    const shown = series.filter((s) => s.t <= t);
    const now = seriesAt(series, t);
    const shownLine =
      shown.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.v).toFixed(1)}`).join('') +
      (now !== null && shown.length ? `L${x(t).toFixed(1)} ${y(now).toFixed(1)}` : '');
    if (shownLine) {
      const area = `${shownLine}L${x(t).toFixed(1)} ${base}L${x(shown[0]?.t ?? t0).toFixed(1)} ${base}Z`;
      const [ax0, ay0, , ay1] = pathBox(area);
      nodes.push(
        {
          type: 'path',
          d: area,
          fill: {
            linear: [ax0, ay0, ax0, ay1],
            stops: [
              [0, alpha(color, 0.45)],
              [1, alpha(color, 0)],
            ],
          },
        },
        { type: 'path', d: shownLine, stroke: color, width: 5, cap: 'round', join: 'round' },
      );
    }
    nodes.push({
      type: 'path',
      d: linePath(x(t), box.y + padTop - 10, x(t), base),
      stroke: alpha(th.ink, 0.5),
      width: 2,
    });
    if (now !== null)
      nodes.push(
        { type: 'path', d: circlePath(x(t), y(now), 22), fill: alpha(color, 0.25) },
        { type: 'path', d: circlePath(x(t), y(now), 11), fill: color, stroke: th.ink, width: 4 },
      );

    nodes.push(...tickLabels);
    laps.forEach((_, i) => {
      const label = lapLabels[i];
      if (!label || i > current) return;
      const show = clamp01((frame - lapFrames[i + 1]) / 8);
      if (show > 0) nodes.push(...label.map((n) => faded(show, n)));
    });
    return nodes;
  };
}
