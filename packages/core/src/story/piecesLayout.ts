// Geometry for the pieces story: each split's slice of the route, which side it slides in from,
// and where its pace callout sits. All in route space, which is screen space for this story.

import type { LapGroup } from '../laps';
import type { StoryMap } from '../map/types';
import type { Split } from '../splits';
import { WIDTH } from './timeline';

/** The route is fitted between the two callout columns. */
export const PIECES_ROUTE_BOX: [[number, number], [number, number]] = [
  [250, 540],
  [830, 1380],
];
/** A workout labels its groups on the map instead of in callout columns, so its laps fill the width. */
export const WORKOUT_ROUTE_BOX: [[number, number], [number, number]] = [
  [110, 540],
  [970, 1330],
];
/** A route drawn whole, as one line, fills the width above the splits chart. */
export const WHOLE_ROUTE_BOX: [[number, number], [number, number]] = [
  [110, 500],
  [970, 1110],
];
/** Group letter badges: their radius, and how far out from the route they sit. */
export const GROUP_BADGE_R = 36;
const BADGE_OFFSET = 78;
/** Groups sharing this much of their ground, counted in cells of this size, were run over the same place. */
const OVERLAP_CELL = 24;
const OVERLAP_SHARE = 0.2;
/** Centres of the km badges in the left and right callout columns. */
export const LEFT_BADGE_X = 196;
export const RIGHT_BADGE_X = 884;
/** Callouts stay between these heights. */
const LABEL_TOP = 520;
const LABEL_BOTTOM = 1380;
const MAX_LABEL_GAP = 76;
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

/**
 * Where each split's piece comes from and where its callout goes. `labels` keeps the callouts between other
 * heights than the pieces story's (Split by split keeps them clear of its readout).
 */
export function layoutPieces(
  map: StoryMap,
  splits: Split[],
  labels: { top: number; bottom: number } = { top: LABEL_TOP, bottom: LABEL_BOTTOM },
): PiecesLayout {
  const columnCapacity = Math.floor((labels.bottom - labels.top) / 40) + 1;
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
      labelled.length - columnCapacity,
      Math.min(columnCapacity, labelled.filter((p) => p.callout!.anchor[0] < midX).length),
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
    gap = Math.min(gap, spreadColumn(column, labels.top, labels.bottom));
  }
  return { pieces, labelSize: Math.max(24, Math.min(48, gap * 0.66)) };
}

/** Moves labels in one column apart so none overlap, staying close to their anchors. Returns the gap used. */
function spreadColumn(column: Callout[], top: number, bottom: number): number {
  column.sort((a, b) => a.anchor[1] - b.anchor[1]);
  const n = column.length;
  if (n === 0) return MAX_LABEL_GAP;
  const gap = Math.min(MAX_LABEL_GAP, (bottom - top) / Math.max(1, n - 1));
  for (let i = 0; i < n; i++) {
    const want = Math.min(bottom, Math.max(top, column[i].anchor[1]));
    column[i].y = i === 0 ? want : Math.max(want, column[i - 1].y + gap);
  }
  column[n - 1].y = Math.min(column[n - 1].y, bottom);
  for (let i = n - 2; i >= 0; i--) column[i].y = Math.min(column[i].y, column[i + 1].y - gap);
  return gap;
}

export type GroupPiece = {
  /** Point index range of each rep with at least two points on the map, end exclusive. */
  ranges: [number, number][];
  visible: boolean;
  /** Horizontal offset the group starts at, as for a piece. */
  from: number;
  /** Where the badge's line leaves the route, and the badge's centre. */
  anchor: [number, number];
  badge: [number, number];
  /** How many later groups were run over the same ground, so this one is drawn wider to show beneath them. */
  under: number;
};

/**
 * Where a workout's groups land: all reps of a group come in together, so a group run on the same loop lands
 * there once. Each group's letter badge sits just outside the route, at a different point of its first rep so
 * groups sharing a track don't share a spot.
 */
export function layoutGroups(map: StoryMap, groups: LapGroup[]): GroupPiece[] {
  const shown = (k: number) => map.xs[k] !== null && map.ys[k] !== null;
  const all: [number, number][] = [];
  const pieces = groups.map((g, gi) => {
    const ranges = g.ranges.filter(([a, b]) => {
      let n = 0;
      for (let k = a; k < b && n < 2; k++) if (shown(k)) n++;
      return n >= 2;
    });
    const pts: number[] = [];
    for (const [a, b] of ranges) for (let k = a; k < b; k++) if (shown(k)) pts.push(k);
    for (const k of pts) all.push([map.xs[k]!, map.ys[k]!]);
    const first = pts.filter((k) => k < (ranges[0]?.[1] ?? 0));
    const at = first[Math.min(first.length - 1, Math.floor(((gi + 0.5) / groups.length) * first.length))];
    const anchor: [number, number] = at === undefined ? [WIDTH / 2, 960] : [map.xs[at]!, map.ys[at]!];
    const x0 = Math.min(...pts.map((k) => map.xs[k]!));
    const x1 = Math.max(...pts.map((k) => map.xs[k]!));
    const cells = new Set(
      pts.map((k) => `${Math.floor(map.xs[k]! / OVERLAP_CELL)},${Math.floor(map.ys[k]! / OVERLAP_CELL)}`),
    );
    return { ranges, visible: ranges.length > 0, from: 0, anchor, badge: anchor, under: 0, x0, x1, cells };
  });
  // Reps run on the same loop (a track, a park lap) land on top of each other, so each group shows as a band
  // around the ones drawn after it.
  pieces.forEach((p, i) => {
    for (const q of pieces.slice(i + 1)) {
      if (p.cells.size === 0 || q.cells.size === 0) continue;
      let shared = 0;
      for (const c of p.cells) if (q.cells.has(c)) shared++;
      if (shared >= OVERLAP_SHARE * Math.min(p.cells.size, q.cells.size)) p.under++;
    }
  });

  const cx = all.reduce((a, p) => a + p[0], 0) / Math.max(1, all.length);
  const cy = all.reduce((a, p) => a + p[1], 0) / Math.max(1, all.length);
  const lo: [number, number] = [GROUP_BADGE_R + 24, LABEL_TOP];
  const hi: [number, number] = [WIDTH - GROUP_BADGE_R - 24, LABEL_BOTTOM];
  const clamp = (p: [number, number]): [number, number] => [
    Math.min(hi[0], Math.max(lo[0], p[0])),
    Math.min(hi[1], Math.max(lo[1], p[1])),
  ];
  for (const p of pieces) {
    const dx = p.anchor[0] - cx;
    const dy = p.anchor[1] - cy;
    const len = Math.hypot(dx, dy);
    const [ux, uy] = len > 1 ? [dx / len, dy / len] : [0, -1];
    p.badge = clamp([p.anchor[0] + ux * BADGE_OFFSET, p.anchor[1] + uy * BADGE_OFFSET]);
  }
  // Badges that would touch push each other apart.
  const minGap = GROUP_BADGE_R * 2 + 14;
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 0; i < pieces.length; i++)
      for (let j = i + 1; j < pieces.length; j++) {
        const a = pieces[i].badge;
        const b = pieces[j].badge;
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (d >= minGap) continue;
        const [ux, uy] = d > 0.5 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0];
        const push = (minGap - d) / 2;
        pieces[i].badge = clamp([a[0] - ux * push, a[1] - uy * push]);
        pieces[j].badge = clamp([b[0] + ux * push, b[1] + uy * push]);
      }
  }

  let turn = 0;
  return pieces.map(({ x0, x1, cells: _cells, ...p }) => ({
    ...p,
    from: !p.visible ? 0 : turn++ % 2 === 0 ? Math.max(MIN_SLIDE, WIDTH - x1) : -Math.max(MIN_SLIDE, x0),
  }));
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
