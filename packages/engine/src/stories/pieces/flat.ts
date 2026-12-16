// The route pieces (PiecesStory.tsx Pieces): the route cut into one piece per split, each in its own palette
// colour, landing in the story's laps effect; each draws a leader line out to its km badge and pace once it
// has landed. The finished route holds, then shrinks up to make room for the totals.

import { movingAt, type Activity } from '@endou/core/model';
import type { StoryMap } from '@endou/core/map/types';
import { computeSplits, type SplitBy } from '@endou/core/splits';
import { lapStarts, type LapEffect } from '@endou/core/story/effects';
import { formatPace } from '@endou/core/story/format';
import { layoutPieces, LEFT_BADGE_X, partialPolyline, RIGHT_BADGE_X } from '@endou/core/story/piecesLayout';
import { pathBetween } from '@endou/core/story/route';
import { alpha, casing } from '@endou/core/story/themes';
import { pacing, type StoryLength } from '@endou/core/story/timeline';
import { circlePath, type Node } from '../../drawlist';
import { backdrop, routeStroke, storyScene, withAlpha, type Kit, type StoryFrame } from '../../shell';
import {
  ART_CENTER,
  badgeText,
  easeOutCubic,
  LEADER_FRAMES,
  liveStats,
  outroAt,
  paceTag,
  ramp,
  routeHeader,
  routeTotals,
  splitColors,
  STEP_SPREAD_FRAMES,
  STEP_STAGGER_FRAMES,
  totalsStartOf,
} from './parts';

/** Frames between one piece setting off and the next, so they arrive almost together. */
const STAGGER_FRAMES = 4;
/** However many pieces there are, the last one sets off within this many frames of the first. */
const MAX_SPREAD_FRAMES = 48;
/** A chained lap effect (relay) lands every piece end to end within this many frames: the route in about 3 s. */
export const CHAIN_SPREAD_FRAMES = 90;

/** Centre of the points of these index ranges that are on the map, which pop and zoom scale about. */
export function rangesCenter(map: StoryMap, ranges: [number, number][]): [number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [a, b] of ranges)
    for (let k = a; k < b; k++) {
      const x = map.xs[k];
      const y = map.ys[k];
      if (x === null || y === null) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return x0 <= x1 ? [(x0 + x1) / 2, (y0 + y1) / 2] : ART_CENTER;
}

/** The part of a point range drawn so far: its first `draw` share. */
export const drawnEnd = (a: number, b: number, draw: number) =>
  draw >= 1 ? b : a + Math.max(2, Math.ceil((b - a) * draw));

/**
 * A piece (or a workout group) `frame` frames into the story, in the picked lap effect, as a group: its opacity,
 * the transform SVG gives it about its own centre (translate, then rotate and scale about the centre), and how
 * much of its line is drawn (trace and relay draw it from its start).
 */
export function landing(
  effect: LapEffect,
  frame: number,
  start: number,
  frames: number,
  from: number,
  [cx, cy]: [number, number],
) {
  const pose = effect.pose(ramp(frame, start, start + frames));
  const sx = pose.scale;
  const sy = pose.scale * pose.scaleY;
  const tx = from * pose.slide + pose.x;
  const ty = pose.y;
  const still = sx === 1 && sy === 1 && pose.rotate === 0;
  const group = (children: Node[]): Node =>
    still
      ? { type: 'group', x: tx, y: ty, opacity: pose.opacity, children }
      : {
          type: 'group',
          x: tx + cx,
          y: ty + cy,
          rotate: pose.rotate,
          scale: sx,
          scaleY: sx === 0 ? 1 : sy / sx,
          opacity: pose.opacity,
          children: [{ type: 'group', x: -cx, y: -cy, children }],
        };
  return { opacity: pose.opacity, draw: pose.draw, group };
}

/** The white flash as a piece lands. */
export const landFlash = (frame: number, landed: number) => 0.8 * (1 - ramp(frame, landed - 2, landed + 8));

export type FlatProps = {
  activity: Activity;
  map: StoryMap;
  splitBy: SplitBy;
  showHr: boolean;
  length: StoryLength;
  /** The scene has the street map as its 'map' image, for the layer `map.layers[0]` places. */
  mapImage: boolean;
};

export function flatPieces(kit: Kit, { activity, map, splitBy, showHr, length, mapImage }: FlatProps) {
  const t = kit.t;
  const p = pacing(length);
  const steps = p.beat === 'steps';
  const totalsStart = totalsStartOf(length);
  const effect = kit.effects.laps;
  const splits = computeSplits(activity, splitBy);
  const colors = splitColors(kit, splits);
  const layout = layoutPieces(map, splits);
  const paths = layout.pieces.map((pc) => (pc.visible ? pathBetween(map, pc.firstPoint, pc.lastPoint) : ''));
  const centers = layout.pieces.map((pc) => rangesCenter(map, [[pc.firstPoint, pc.lastPoint]]));
  // Frame each piece sets off, and frames it takes to land; pieces hidden by trimming keep the previous one's slot.
  const visible = layout.pieces.map((pc) => pc.visible);
  const shown = visible.filter(Boolean).length;
  const gap = steps
    ? Math.min(STEP_STAGGER_FRAMES, STEP_SPREAD_FRAMES / Math.max(1, shown - 1))
    : Math.min(STAGGER_FRAMES, MAX_SPREAD_FRAMES / Math.max(1, shown - 1));
  const { starts, frames: landFrames } = lapStarts(
    p.introEnd,
    visible,
    effect,
    gap,
    steps ? STEP_SPREAD_FRAMES : CHAIN_SPREAD_FRAMES,
  );
  const lastLanding = Math.max(...starts) + landFrames;
  const ghost: Node = {
    type: 'path',
    d: pathBetween(map, splits[0].firstPoint, splits[splits.length - 1].lastPoint),
    stroke: alpha(t.ink, 0.08),
    width: 10,
    cap: 'round',
    join: 'round',
  };
  const kind = activity.legs[0].kind;
  const header = routeHeader(kit, activity, map);
  const live = liveStats(kit, activity, splits);
  const totals = routeTotals(kit, activity, splits, showHr, p.beat);
  const under = alpha(casing(t), 0.85);
  // The street map moves and shrinks with the artwork; its edges are already faded into the background.
  const layer = mapImage ? map.layers[0] : undefined;
  const basemap: Node | null = layer
    ? { type: 'image', id: 'map', x: layer.rect.x, y: layer.rect.y, w: layer.rect.w, h: layer.rect.h }
    : null;

  /** A thin line from the piece out to its column, ending in the km badge and the split's pace (CalloutMark). */
  function callout(k: number, since: number): Node[] {
    const c = layout.pieces[k].callout!;
    const color = colors[k];
    const left = c.side === 'left';
    const r = layout.labelSize * 0.5;
    const bx = left ? LEFT_BADGE_X : RIGHT_BADGE_X;
    const elbow = left ? bx + r + 28 : bx - r - 28;
    const edge = left ? bx + r : bx - r;
    const line = partialPolyline(
      [c.anchor, [elbow, c.y], [edge, c.y]],
      easeOutCubic(Math.min(1, since / LEADER_FRAMES)),
    );
    const labelIn = ramp(since, LEADER_FRAMES * 0.6, LEADER_FRAMES + 6);
    const nodes: Node[] = [
      { type: 'path', d: circlePath(c.anchor[0], c.anchor[1], 5), fill: color },
      { type: 'path', d: line, stroke: withAlpha(color, 0.9), width: 3, cap: 'round', join: 'round' },
    ];
    if (labelIn > 0)
      nodes.push({
        type: 'group',
        x: (1 - labelIn) * (left ? 16 : -16),
        opacity: labelIn,
        children: paceTag(kit, {
          x: bx,
          y: c.y,
          size: layout.labelSize,
          color,
          km: badgeText(splits[k]),
          pace: formatPace(kind, splits[k].speed),
          side: c.side,
        }),
      });
    return nodes;
  }

  return storyScene(kit, activity, {
    frames: p.durationFrames,
    frame(frame): StoryFrame {
      // Clock and distance count up while the pieces come in.
      const progress = easeOutCubic(ramp(frame, p.introEnd, lastLanding));
      const started = frame >= p.introEnd;
      const { fadeIn, outro, cy, art } = outroAt(frame, p.beat, totalsStart);
      const nodes: Node[] = [
        ...backdrop(t, frame, { opacity: fadeIn * (1 - outro * 0.6), glowAt: [ART_CENTER[0], cy] }),
      ];

      if (basemap && fadeIn > 0) nodes.push(art([basemap]));
      const artwork: Node[] = [ghost];
      layout.pieces.forEach((piece, k) => {
        const landed = starts[k] + landFrames;
        if (piece.callout && frame >= landed) artwork.push(...callout(k, frame - landed));
      });
      layout.pieces.forEach((piece, k) => {
        if (!piece.visible || frame < starts[k]) return;
        const landed = starts[k] + landFrames;
        const e = landing(effect, frame, starts[k], landFrames, piece.from, centers[k]);
        if (e.opacity <= 0) return;
        const d =
          e.draw >= 1
            ? paths[k]
            : pathBetween(map, piece.firstPoint, drawnEnd(piece.firstPoint, piece.lastPoint, e.draw));
        artwork.push(
          e.group([
            // A casing lifts the piece off the street map.
            { type: 'path', d, stroke: under, width: 16, cap: 'round', join: 'round' },
            ...routeStroke(t, d, { color: colors[k], width: 10, flash: landFlash(frame, landed) }),
          ]),
        );
      });
      if (fadeIn > 0) nodes.push(art(artwork));

      const head = header(
        movingAt(activity, (splits[splits.length - 1].end - splits[0].start) * progress),
        1 - outro,
        p.beat === 'card' ? fadeIn : 1,
      );
      nodes.push(...head.nodes);
      if (outro < 1) nodes.push(...live(progress, (started ? 1 : 0) * (1 - outro)));
      const closing = frame >= totalsStart;
      if (closing) nodes.push(...totals(frame - totalsStart, colors));
      return { nodes, credit: head.credit, closing };
    },
  });
}
