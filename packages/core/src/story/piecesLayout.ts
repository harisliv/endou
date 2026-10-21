// Geometry for the pieces story: each split's slice of the route, which side it slides in from,
// and where its pace callout sits. All in route space, which is screen space for this story.

import type { StoryMap } from '../map/types';
import type { Split } from '../splits';
import { WIDTH } from './timeline';

/** The route is fitted between the two callout columns. */
export const PIECES_ROUTE_BOX: [[number, number], [number, number]] = [
  [250, 540],
  [830, 1380],
];
/** Centres of the km badges in the left and right callout columns. */
export const LEFT_BADGE_X = 196;
export const RIGHT_BADGE_X = 884;
/** Callouts stay between these heights. */
const LABEL_TOP = 520;
const LABEL_BOTTOM = 1380;
const MAX_LABEL_GAP = 76;
/** Labels a column holds before the rest go to the other side. */
const COLUMN_CAPACITY = Math.floor((LABEL_BOTTOM - LABEL_TOP) / 40) + 1;
/** A piece starts against the screen edge it comes from, and at least this far from its place. */
const MIN_SLIDE = 160;

export type Callout = {
  side: 'left' | 'right';
  /** Where the leader line starts, on the piece. */
  anchor: [number, number];
  /** Height of the label. */
  y: number;
};

export type Piece = {
  /** Point index range, end exclusive; empty when the whole split is hidden by trimming. */
  firstPoint: number;
  lastPoint: number;
  visible: boolean;
  /** Horizontal offset the piece starts at: positive comes in from the right, negative from the left. */
  from: number;
  callout: Callout | null;
};

export type PiecesLayout = {
  pieces: Piece[];
  /** Pace number size, smaller when many callouts share a column. */
  labelSize: number;
};

export function layoutPieces(map: StoryMap, splits: Split[]): PiecesLayout {
  const bounds: { x0: number; x1: number }[] = [];
  const pieces: Piece[] = splits.map((s) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    const visiblePts: number[] = [];
    for (let p = s.firstPoint; p < s.lastPoint; p++) {
      const x = map.xs[p];
      if (x === null || map.ys[p] === null) continue;
      visiblePts.push(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
    }
    bounds.push({ x0, x1 });
    const visible = visiblePts.length >= 2;
    const mid = visiblePts[Math.floor(visiblePts.length / 2)];
    const anchor: [number, number] | null = visible ? [map.xs[mid]!, map.ys[mid]!] : null;
    return {
      firstPoint: s.firstPoint,
      lastPoint: s.lastPoint,
      visible,
      from: 0,
      callout: anchor && !s.rest ? { side: 'left', anchor, y: anchor[1] } : null,
    };
  });

  // Each callout goes to the column on its side of the route; when one column is full,
  // the anchors nearest the middle move over.
  const labelled = pieces.filter((p) => p.callout !== null).sort((a, b) => a.callout!.anchor[0] - b.callout!.anchor[0]);
  const [[bx0], [bx1]] = PIECES_ROUTE_BOX;
  const midX = labelled.length
    ? (labelled[0].callout!.anchor[0] + labelled[labelled.length - 1].callout!.anchor[0]) / 2
    : (bx0 + bx1) / 2;
  const leftCount = Math.min(
    labelled.length,
    Math.max(
      labelled.length - COLUMN_CAPACITY,
      Math.min(COLUMN_CAPACITY, labelled.filter((p) => p.callout!.anchor[0] < midX).length),
    ),
  );
  labelled.forEach((p, i) => (p.callout!.side = i < leftCount ? 'left' : 'right'));

  // Pieces take turns: the first comes in from the right, the next from the left, and so on.
  let turn = 0;
  pieces.forEach((p, k) => {
    if (!p.visible) return;
    const { x0, x1 } = bounds[k];
    p.from = turn++ % 2 === 0 ? Math.max(MIN_SLIDE, WIDTH - x1) : -Math.max(MIN_SLIDE, x0);
  });

  let gap = MAX_LABEL_GAP;
  for (const side of ['left', 'right'] as const) {
    const column = labelled.filter((p) => p.callout!.side === side).map((p) => p.callout!);
    gap = Math.min(gap, spreadColumn(column));
  }
  return { pieces, labelSize: Math.max(24, Math.min(48, gap * 0.66)) };
}

/** Moves labels in one column apart so none overlap, staying close to their anchors. Returns the gap used. */
function spreadColumn(column: Callout[]): number {
  column.sort((a, b) => a.anchor[1] - b.anchor[1]);
  const n = column.length;
  if (n === 0) return MAX_LABEL_GAP;
  const gap = Math.min(MAX_LABEL_GAP, (LABEL_BOTTOM - LABEL_TOP) / Math.max(1, n - 1));
  for (let i = 0; i < n; i++) {
    const want = Math.min(LABEL_BOTTOM, Math.max(LABEL_TOP, column[i].anchor[1]));
    column[i].y = i === 0 ? want : Math.max(want, column[i - 1].y + gap);
  }
  column[n - 1].y = Math.min(column[n - 1].y, LABEL_BOTTOM);
  for (let i = n - 2; i >= 0; i--) column[i].y = Math.min(column[i].y, column[i + 1].y - gap);
  return gap;
}

/** The first `p` (0..1) of a polyline's length, as an SVG path. */
export function partialPolyline(points: [number, number][], p: number): string {
  const lens = points.slice(1).map((q, i) => Math.hypot(q[0] - points[i][0], q[1] - points[i][1]));
  let left = lens.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, p));
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < lens.length && left > 0; i++) {
    const u = Math.min(1, left / (lens[i] || 1));
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    d += `L${(ax + (bx - ax) * u).toFixed(1)} ${(ay + (by - ay) * u).toFixed(1)}`;
    left -= lens[i];
  }
  return d;
}
