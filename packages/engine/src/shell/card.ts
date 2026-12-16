// The totals card's pieces: its head (title, moving time, credit row) and ui.tsx Stat in a spread row.

import type { Activity } from '@endou/core/model';
import type { Node, Paint } from '../drawlist';
import { creditRow, type CreditSlot } from './credits';
import { entrance, type CardEntrances, type Pose } from './entrance';
import { baseline, LEFT, LINE, RIGHT, valueLine } from './css';
import type { Kit } from './kit';
import { caps, capsWidth, displayText, valueUnit, valueUnitWidth } from './type';

/** Line box sizes of ui.tsx Stat: a small caps label over a 96 px value with its 40 px unit (line 100). */
export function statLayout(kit: Kit, { px = 96, unitPx = 40, lineHeight = 100 } = {}) {
  const capsH = 24 * LINE;
  const value = valueLine(kit.display('bold'), kit.fs(px), kit.display('medium'), kit.fs(unitPx), lineHeight);
  return {
    px,
    unitPx,
    capsH,
    capsBase: baseline(kit.body('strong'), 24),
    valueBase: capsH + value.baseline,
    height: capsH + value.height,
  };
}

export type StatItem = { label: string; value: string; unit: string; color?: Paint; delay: number };

/**
 * A row of stats spread across the card (CSS: flex, justify-content space-between, gap `gap`), each a label
 * over a value and unit coming in with `appear(delay)`. Returns the nodes and the row's height.
 */
export function statsRow(
  kit: Kit,
  stats: StatItem[],
  {
    top,
    appear,
    left = LEFT,
    right = RIGHT,
    gap = 72,
    px,
    unitPx,
    lineHeight,
  }: {
    top: number;
    appear: (delay: number) => Pose;
    left?: number;
    right?: number;
    gap?: number;
    px?: number;
    unitPx?: number;
    lineHeight?: number;
  },
): { nodes: Node[]; height: number } {
  const L = statLayout(kit, { px, unitPx, lineHeight });
  const widths = stats.map((s) =>
    Math.max(capsWidth(kit, s.label), valueUnitWidth(kit, s.value, s.unit, L.px, L.unitPx)),
  );
  const free = right - left - widths.reduce((a, w) => a + w, 0);
  // space-between with a minimum gap: what is left over goes between the items, never less than `gap`.
  const between = stats.length > 1 ? Math.max(gap, free / (stats.length - 1)) : 0;
  const nodes: Node[] = [];
  let x = left;
  stats.forEach((s, k) => {
    // Each stat may run to the card's edge (and a little past, as its unit's side bearing can); the row's own
    // spacing keeps them apart.
    const box = { left: x, right: right + 40 };
    nodes.push(
      entrance(
        appear(s.delay),
        [
          caps(kit, s.label, { ...box, y: top + L.capsBase }),
          ...valueUnit(kit, {
            ...box,
            value: s.value,
            unit: s.unit,
            px: L.px,
            unitPx: L.unitPx,
            y: top + L.valueBase,
            fill: s.color,
          }).nodes,
        ],
        { left: x, top, height: L.height },
      ),
    );
    x += widths[k] + between;
  });
  return { nodes, height: L.height };
}

/**
 * The top of every totals card (LapStory and SplitsStory): "TRACK SESSION · MOVING TIME" in small caps, the
 * moving time huge, then the credit row with the weather coming in at `appear(8)`. Returns the nodes, the
 * frame's credit slot and where the next block starts.
 */
export function cardHead(
  kit: Kit,
  activity: Activity,
  {
    caption,
    clock,
    entrances,
    top = 250,
    px = 200,
    lineHeight = 210,
    left = LEFT,
    right = RIGHT,
  }: {
    /** The small caps over the time. */
    caption: string;
    /** The moving time as it reads on this frame (count it up with `entrances.countUp(6)`). */
    clock: string;
    entrances: CardEntrances;
    top?: number;
    px?: number;
    lineHeight?: number;
    left?: number;
    right?: number;
  },
): { nodes: Node[]; credit: CreditSlot; bottom: number } {
  const { appear } = entrances;
  const capsH = 28 * LINE;
  let y = top;
  const nodes: Node[] = [
    entrance(appear(6), [caps(kit, caption, { left, right, top: y, size: 28 })], { left, top: y, height: capsH }),
  ];
  y += capsH;
  const faceId = kit.display('heavy');
  nodes.push(
    entrance(
      appear(6),
      [displayText(kit, clock, { weight: 'heavy', px, left, right, y: y + baseline(faceId, kit.fs(px), lineHeight) })],
      { left, top: y, height: lineHeight },
    ),
  );
  y += lineHeight;
  const row = creditRow(kit, activity, { left, right });
  const drawn = row.draw(y, appear(8));
  nodes.push(...drawn.nodes);
  return { nodes, credit: drawn.credit, bottom: y + row.height };
}
