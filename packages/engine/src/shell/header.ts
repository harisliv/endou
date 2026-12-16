// The header every journey story shares (LapStory and SplitsStory): a fade from the background colour, the
// small caps line with the date across from it, the big label and clock on one baseline, and the credit row.
//
// Every piece has a fixed box, so a long label shrinks and then gets an ellipsis instead of pushing the clock.

import type { Activity } from '@endou/core/model';
import type { Node, Paint } from '../drawlist';
import { fadePanel } from './backdrop';
import { creditRow, type CreditSlot } from './credits';
import { baseline, LEFT, RIGHT } from './css';
import type { Kit } from './kit';
import { caps, displayText } from './type';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEPT', 'OCT', 'NOV', 'DEC'];

/** "14 OCT 2026": the start date as toLocaleDateString('en-GB', day, short month, year) prints it, upper case. */
export function headerDate(activity: Activity): string {
  const d = new Date(activity.startTime);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Where the header's rows are (LapStory, SplitsStory). */
export const HEADER = {
  capsTop: 210,
  capsSize: 28,
  capsTracking: 0.18,
  rowTop: 262,
  rowLine: 120,
  labelPx: 112,
  clockPx: 132,
  creditTop: 392,
} as const;

export type HeaderOptions = {
  /** The small caps on the left: "TRACK SESSION · 8 × 400 M". */
  caption: string;
  /** Defaults to the activity's start date. */
  date?: string;
  /** The fade behind the header: its height and where it is 92% and clear (percent); null for none. */
  fade?: { height: number; stops: [number, number] } | null;
  /** Fixed boxes: the caption ends at `captionRight`, the date starts 20 px later; likewise label and clock. */
  captionRight?: number;
  labelRight?: number;
};

/**
 * The header, laid out once. `draw(frame)` takes what changes per frame: the label (with its colour and how
 * far it has come in, 0..1) and the clock text. It returns the nodes and the device credit's slot.
 */
export function storyHeader(kit: Kit, activity: Activity, o: HeaderOptions) {
  const t = kit.t;
  const captionRight = o.captionRight ?? 760;
  const labelRight = o.labelRight ?? 560;
  const date = o.date ?? headerDate(activity);
  const fade = o.fade === undefined ? { height: 560, stops: [55, 100] as [number, number] } : o.fade;
  const capsY = HEADER.capsTop + baseline(kit.body('strong'), HEADER.capsSize);
  // CSS: two spans of line height 120 px aligned on their baselines; the deeper baseline wins.
  const rowBase =
    HEADER.rowTop +
    Math.max(
      baseline(kit.display('heavy'), kit.fs(HEADER.labelPx), HEADER.rowLine),
      baseline(kit.display('bold'), kit.fs(HEADER.clockPx), HEADER.rowLine),
    );
  const row = creditRow(kit, activity);
  const capsStyle = { size: HEADER.capsSize, tracking: HEADER.capsTracking, y: capsY };
  const still: Node[] = [
    caps(kit, o.caption, { ...capsStyle, left: LEFT, right: captionRight }),
    caps(kit, date, { ...capsStyle, left: captionRight + 20, right: RIGHT, align: 'right' }),
  ];
  if (fade) still.unshift(fadePanel(t, { top: 0, height: fade.height, direction: 'down', stops: fade.stops }));

  return {
    /** Bottom of the credit row: chips and panels go under it. */
    bottom: HEADER.creditTop + row.height,
    draw({
      label,
      labelFill = t.ink,
      labelIn = 1,
      clock,
    }: {
      label: string;
      labelFill?: Paint;
      labelIn?: number;
      clock: string;
    }): { nodes: Node[]; credit: CreditSlot } {
      const nodes: Node[] = [
        ...still,
        {
          type: 'group',
          y: (1 - labelIn) * 18,
          opacity: labelIn,
          children: [
            displayText(kit, label, {
              weight: 'heavy',
              px: HEADER.labelPx,
              fill: labelFill,
              left: LEFT,
              right: labelRight,
              y: rowBase,
            }),
          ],
        },
        displayText(kit, clock, {
          weight: 'bold',
          px: HEADER.clockPx,
          left: labelRight + 20,
          right: RIGHT,
          y: rowBase,
          align: 'right',
        }),
      ];
      const credit = row.draw(HEADER.creditTop);
      nodes.push(...credit.nodes);
      return { nodes, credit: credit.credit };
    },
  };
}

