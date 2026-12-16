// The route drawn whole (PiecesStory.tsx Whole): one line in the theme's accent, drawing in as it was covered,
// with nothing flying in to land on it, so a route that crosses itself stays readable. The splits are charted
// under it instead (SplitsChart), which the wireframe drawn whole shares.

import { movingAt, type LegKind } from '@endou/core/model';
import { computeSplits, relativeSpeeds, type Split } from '@endou/core/splits';
import { formatClock, formatPace } from '@endou/core/story/format';
import { WHOLE_ROUTE_BOX } from '@endou/core/story/piecesLayout';
import { dotXY, pathBetween } from '@endou/core/story/route';
import { alpha, ramp as paletteRamp } from '@endou/core/story/themes';
import { FPS, pacing, WIDTH } from '@endou/core/story/timeline';
import { circlePath, type Node } from '../../drawlist';
import { backdrop, LEFT, RIGHT, routeStroke, storyScene, type Kit, type StoryFrame } from '../../shell';
import { lineOfRuns, type Run } from '../../text';
import type { FlatProps } from './flat';
import {
  badgeText,
  liveStats,
  mixedLine,
  outroAt,
  routeDraw,
  routeHeader,
  routeTotals,
  svgRuns,
  totalsStartOf,
} from './parts';

/** Frames the route takes to draw in a full story when it is drawn whole, as one line. */
export const WHOLE_DRAW_FRAMES = Math.round(7 * FPS);
/** The route drawn whole is centred in its box, and on the closing card shrinks less than the pieces do. */
const WHOLE_OUTRO = {
  center: [WIDTH / 2, (WHOLE_ROUTE_BOX[0][1] + WHOLE_ROUTE_BOX[1][1]) / 2] as [number, number],
  to: 0.72,
  toY: 720,
};

/** The splits chart under a route drawn whole: its top, the readout line, and the bars' height. */
export const CHART_TOP = 1150;
const CHART_READOUT = 72;
const CHART_BARS = 150;
/** A bar is at least this share of a typical split's width, so a standing rest still shows. */
const CHART_MIN_SHARE = 0.3;
/** Past this many splits only every fifth bar is numbered. */
const CHART_LABEL_ALL = 21;
/** The readout's value size. */
const READOUT_PX = 56;

/** The splits chart's bars run along the palette from slow to fast; rests are dimmed. */
export const chartColors = (kit: Kit, splits: Split[]) =>
  relativeSpeeds(splits).map((rel) => (rel === null ? kit.dim(0.45) : paletteRamp(kit.t, rel)));

/**
 * One bar per split, as wide as it was long and as tall as it was fast (SplitsChart). Every bar waits as a faint
 * outline and fills from the left as the route runs through its split. The line above reads out the split being
 * run, and the fastest once the route is done. `ran(k)` is how much of split k is done, 0..1.
 */
export function splitsChart(kit: Kit, splits: Split[], kind: LegKind, colors: string[], showHr: boolean) {
  const t = kit.t;
  const rel = relativeSpeeds(splits);
  const gap = splits.length > 30 ? 3 : 6;
  const sorted = splits.map((s) => s.distance).sort((a, b) => a - b);
  const typical = sorted[Math.floor(sorted.length / 2)] || 1;
  const weights = splits.map((s) => Math.max(s.distance, typical * CHART_MIN_SHARE));
  const total = weights.reduce((a, b) => a + b, 0);
  const room = RIGHT - LEFT - gap * (splits.length - 1);
  let at = LEFT;
  const bars = weights.map((wt, k) => {
    const w = (wt / total) * room;
    const h = (rel[k] === null ? 0.12 : 0.3 + 0.7 * rel[k]!) * CHART_BARS;
    const bar = { x: at, w, h };
    at += w + gap;
    return bar;
  });
  const fastest = splits.reduce((best, s, k) => (!s.rest && s.speed > splits[best].speed ? k : best), 0);
  const labelEvery = splits.length <= CHART_LABEL_ALL ? 1 : 5;
  const capsFace = kit.body('strong');
  const bold = kit.display('bold');
  const medium = kit.display('medium');
  const valuePx = kit.fs(READOUT_PX);
  const unitPx = kit.fs(READOUT_PX * 0.46);
  // CSS: the readout is a 72 px flex row, its spans on one baseline: the small caps, the value with its unit,
  // and the heart rate across from them. The bars' svg follows it.
  const readY =
    CHART_TOP +
    mixedLine([
      { face: capsFace, size: 24 },
      { face: bold, size: valuePx },
      { face: medium, size: unitPx },
    ]).baseline;
  const barsTop = CHART_TOP + CHART_READOUT;
  const labelFace = kit.display('medium');
  const labelPx = kit.fs(24);

  return (ran: (k: number) => number, opacity: number): Node[] => {
    if (opacity <= 0) return [];
    const fills = splits.map((_, k) => ran(k));
    const done = fills.every((f) => f >= 1);
    let shown = 0;
    fills.forEach((f, k) => f > 0 && (shown = k));
    if (done) shown = fastest;
    const split = splits[shown];
    const nodes: Node[] = [];
    let right = RIGHT;
    const hr = showHr ? split.avgHr : null;
    if (hr !== null) {
      const line = lineOfRuns(
        [
          { text: String(hr), face: bold, size: valuePx, fill: kit.hrColor(hr) },
          { text: 'bpm', face: medium, size: unitPx, fill: kit.dim(0.6), gap: 6 },
        ],
        { left: (LEFT + RIGHT) / 2, right: RIGHT, y: readY, align: 'right' },
      );
      nodes.push(...line.nodes);
      right = line.left - 20;
    }
    const runs: Run[] = [
      {
        text: `${done ? 'FASTEST · ' : ''}${split.label}`,
        face: capsFace,
        size: 24,
        tracking: 0.2,
        fill: colors[shown],
      },
    ];
    if (split.rest)
      runs.push({ text: formatClock(split.end - split.start, false), face: bold, size: valuePx, fill: t.ink, gap: 20 });
    else {
      const pace = formatPace(kind, split.speed);
      runs.push(
        { text: pace.value, face: bold, size: valuePx, fill: t.ink, gap: 20 },
        { text: pace.unit, face: medium, size: unitPx, fill: kit.dim(0.6), gap: 6 },
      );
    }
    nodes.push(...lineOfRuns(runs, { left: LEFT, right, y: readY }).nodes);

    bars.forEach(({ x, w, h }, k) => {
      const s = splits[k];
      const top = barsTop + CHART_BARS - h;
      const r = Math.min(6, w / 3);
      const filled = w * fills[k];
      nodes.push({ type: 'rect', x, y: top, w, h, r, fill: kit.dim(0.1) });
      if (filled > 0)
        nodes.push({ type: 'rect', x, y: top, w: filled, h, r: Math.min(r, filled / 2), fill: colors[k] });
      if (k === shown && fills[k] > 0) nodes.push({ type: 'path', d: circlePath(x + w / 2, top - 14, 5), fill: t.ink });
      if ((k + 1) % labelEvery === 0 && w >= 14)
        nodes.push(
          ...svgRuns(
            [
              {
                text: s.rest ? 'R' : badgeText(s),
                face: labelFace,
                size: labelPx,
                fill: kit.dim(k === shown ? 0.9 : 0.5),
              },
            ],
            x + w / 2,
            barsTop + CHART_BARS + 34,
            'middle',
          ),
        );
    });
    // A filled bar lies over its outline, so the chart fades as one.
    return opacity >= 1 ? nodes : [{ type: 'group', opacity, children: nodes }];
  };
}

export function flatWhole(kit: Kit, { activity, map, splitBy, showHr, length, mapImage }: FlatProps) {
  const t = kit.t;
  const p = pacing(length);
  const totalsStart = totalsStartOf(length);
  const splits = computeSplits(activity, splitBy);
  const colors = chartColors(kit, splits);
  const draw = routeDraw(activity, splits, p, WHOLE_DRAW_FRAMES);
  const ghost: Node = {
    type: 'path',
    d: pathBetween(map, draw.first, draw.last),
    stroke: alpha(t.ink, 0.08),
    width: 10,
    cap: 'round',
    join: 'round',
  };
  const header = routeHeader(kit, activity, map);
  const live = liveStats(kit, activity, splits);
  const chart = splitsChart(kit, splits, activity.legs[0].kind, colors, showHr);
  const totals = routeTotals(kit, activity, splits, showHr, p.beat);
  const layer = mapImage ? map.layers[0] : undefined;
  const basemap: Node | null = layer
    ? { type: 'image', id: 'map', x: layer.rect.x, y: layer.rect.y, w: layer.rect.w, h: layer.rect.h }
    : null;

  return storyScene(kit, activity, {
    frames: p.durationFrames,
    frame(frame): StoryFrame {
      const d = draw.at(frame);
      const { fadeIn, outro, cy, art } = outroAt(frame, p.beat, totalsStart, WHOLE_OUTRO);
      const started = frame >= p.introEnd;
      const head = d.drawing ? dotXY(map, Math.floor(d.reach), d.reach % 1) : null;
      // The line as stretches: neighbouring splits of one colour that are fully in join into one path, so its
      // casing never cuts across the line where they meet. It is drawn up to the head.
      const stretches: { from: number; to: number; color: string; opacity: number }[] = [];
      splits.forEach((s, k) => {
        const opacity = d.stepIn(k);
        if (opacity <= 0 || d.reach <= s.firstPoint) return;
        const color = s.rest ? kit.dim(0.4) : t.accent;
        // Each stretch reaches into the next split, so the line has no gaps.
        const to = Math.min(map.xs.length, Math.min(s.lastPoint, Math.floor(d.reach)) + 1);
        const prev = stretches[stretches.length - 1];
        if (prev && prev.color === color && prev.opacity === 1 && opacity === 1 && prev.to > s.firstPoint) prev.to = to;
        else stretches.push({ from: s.firstPoint, to, color, opacity });
      });

      const nodes: Node[] = [
        ...backdrop(t, frame, { opacity: fadeIn * (1 - outro * 0.6), glowAt: [WHOLE_OUTRO.center[0], cy] }),
      ];
      if (basemap && fadeIn > 0) nodes.push(art([basemap]));
      if (fadeIn > 0) {
        const artwork: Node[] = [ghost];
        for (const s of stretches) {
          const line = routeStroke(t, pathBetween(map, s.from, s.to, s.to - 1 === Math.floor(d.reach) ? head : null), {
            color: s.color,
            width: 10,
          });
          artwork.push(
            s.opacity >= 1 ? { type: 'group', children: line } : { type: 'group', opacity: s.opacity, children: line },
          );
        }
        if (head)
          artwork.push(
            { type: 'path', d: circlePath(head[0], head[1], 18), fill: alpha(t.accent, 0.25) },
            { type: 'path', d: circlePath(head[0], head[1], 8), fill: t.ink },
          );
        nodes.push(art(artwork));
      }

      const h = header(movingAt(activity, draw.duration * d.progress), 1 - outro, p.beat === 'card' ? fadeIn : 1);
      nodes.push(...h.nodes);
      if (outro < 1) {
        const shown = (started ? 1 : 0) * (1 - outro);
        nodes.push(...chart(d.ran, shown), ...live(d.progress, shown));
      }
      const closing = frame >= totalsStart;
      if (closing) nodes.push(...totals(frame - totalsStart, colors));
      return { nodes, credit: h.credit, closing };
    },
  });
}
