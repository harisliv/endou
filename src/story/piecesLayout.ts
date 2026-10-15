// Geometry for the pieces story: each split's slice of the route, where it flies in from,
// and where its pace callout sits. All in route space, which is screen space for this story.

import type { StoryMap } from '../map/buildMap';
import type { Split } from '../splits';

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
/** A piece starts this far out from its place, or less when that would leave the screen. */
const FLY_DISTANCE = 300;
const MIN_FLY = 90;
/** Keeps flying pieces off the header and the live stats. */
const FLY_BOUNDS = { x0: 24, x1: 1056, y0: 470, y1: 1410 };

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
  /** Middle of the piece's bounding box; it spins around this. */
  center: [number, number];
  /** Where the piece starts, as an offset from its place. */
  from: [number, number];
  /** Degrees it is turned when it starts. */
  spin: number;
  callout: Callout | null;
};

export type PiecesLayout = {
  pieces: Piece[];
  /** Pace number size, smaller when many callouts share a column. */
  labelSize: number;
};

export function layoutPieces(map: StoryMap, splits: Split[]): PiecesLayout {
  const [[bx0, by0], [bx1, by1]] = PIECES_ROUTE_BOX;
  const routeCenter: [number, number] = [(bx0 + bx1) / 2, (by0 + by1) / 2];

  const pieces: Piece[] = splits.map((s, k) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const visiblePts: number[] = [];
    for (let p = s.firstPoint; p < s.lastPoint; p++) {
      const x = map.xs[p];
      const y = map.ys[p];
      if (x === null || y === null) continue;
      visiblePts.push(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const visible = visiblePts.length >= 2;
    if (!visible) return { firstPoint: s.firstPoint, lastPoint: s.lastPoint, visible, center: routeCenter, from: [0, 0], spin: 0, callout: null };

    const center: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2];
    let dx = center[0] - routeCenter[0];
    let dy = center[1] - routeCenter[1];
    const len = Math.hypot(dx, dy);
    if (len < 1) [dx, dy] = [k % 2 ? 1 : -1, -0.4];
    const n = Math.hypot(dx, dy);
    dx /= n;
    dy /= n;
    // Farthest the piece can travel along (dx, dy) and still be on screen.
    const room = Math.min(
      dx > 0 ? (FLY_BOUNDS.x1 - x1) / dx : dx < 0 ? (FLY_BOUNDS.x0 - x0) / dx : Infinity,
      dy > 0 ? (FLY_BOUNDS.y1 - y1) / dy : dy < 0 ? (FLY_BOUNDS.y0 - y0) / dy : Infinity,
    );
    const dist = Math.max(MIN_FLY, Math.min(FLY_DISTANCE, room));
    const spin = (k % 2 ? 1 : -1) * (12 + ((k * 7) % 10));

    const mid = visiblePts[Math.floor(visiblePts.length / 2)];
    const anchor: [number, number] = [map.xs[mid]!, map.ys[mid]!];
    return {
      firstPoint: s.firstPoint,
      lastPoint: s.lastPoint,
      visible,
      center,
      from: [dx * dist, dy * dist],
      spin,
      callout: s.rest ? null : { side: 'left', anchor, y: anchor[1] },
    };
  });

  // Each callout goes to the column on its side of the route; when one column is full,
  // the anchors nearest the middle move over.
  const labelled = pieces.filter((p) => p.callout !== null).sort((a, b) => a.callout!.anchor[0] - b.callout!.anchor[0]);
  const midX = (Math.min(...labelled.map((p) => p.callout!.anchor[0])) + Math.max(...labelled.map((p) => p.callout!.anchor[0]))) / 2;
  const leftCount = Math.min(
    labelled.length,
    Math.max(labelled.length - COLUMN_CAPACITY, Math.min(COLUMN_CAPACITY, labelled.filter((p) => p.callout!.anchor[0] < midX).length)),
  );
  labelled.forEach((p, i) => (p.callout!.side = i < leftCount ? 'left' : 'right'));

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
