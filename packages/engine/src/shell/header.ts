// The header every journey story shares (LapStory and SplitsStory): a fade from the background colour, the
// small caps line with the date across from it, the big label and clock on one baseline, and the credit row.
//
// Every piece has a fixed box, so a long label shrinks and then gets an ellipsis instead of pushing the clock.
// The date and the clock get the room their own text takes (as flexbox would give them); the caption and the
// label get what is left, less a 20 px gap.

import type { Activity } from '@endou/core/model';
import type { Node, Paint } from '../drawlist';
import { fadePanel } from './backdrop';
import { BOX_MARGIN, face, measure } from '../text';
import { creditRow, type CreditSlot } from './credits';
import type { Pose } from './entrance';
import { baseline, LEFT, RIGHT } from './css';
import type { Kit } from './kit';
import { caps, capsWidth, displayText } from './type';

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
  /**
   * The longest clock the story shows, e.g. formatClock(activity.moving, hours): the clock's box is as wide as
   * it is with every digit at the face's widest, and the label gets the rest.
   */
  clockSample: string;
};

/** A pose that is not moving: only its opacity changes. */
const STILL: Pose = { opacity: 1, x: 0, y: 0, scale: 1, scaleY: 1, rotate: 0 };

/** A box wide enough for `width` px of text, from text.ts's point of view (it keeps BOX_MARGIN free). */
const room = (width: number) => width / (1 - BOX_MARGIN) + 1;

/**
 * The header, laid out once. `draw(frame)` takes what changes per frame: the label (with its colour and how
 * far it has come in, 0..1) and the clock text. It returns the nodes and the device credit's slot.
 */
export function storyHeader(kit: Kit, activity: Activity, o: HeaderOptions) {
  const t = kit.t;
  const date = o.date ?? headerDate(activity);
  const dateLeft = RIGHT - room(capsWidth(kit, date, HEADER.capsSize, HEADER.capsTracking));
  const captionRight = dateLeft - 20;
  const clockFace = face(kit.display('bold'));
  const widest = [...'0123456789'].reduce((a, d) =>
    (clockFace.advance.get(d) ?? 0) > (clockFace.advance.get(a) ?? 0) ? d : a,
  );
  const clockLeft = RIGHT - room(measure(clockFace, o.clockSample.replace(/\d/g, widest), kit.fs(HEADER.clockPx)));
  const labelRight = clockLeft - 20;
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
    caps(kit, date, { ...capsStyle, left: dateLeft, right: RIGHT, align: 'right' }),
  ];
  if (fade) still.unshift(fadePanel(t, { top: 0, height: fade.height, direction: 'down', stops: fade.stops }));

  return {
    /** Bottom of the credit row: chips and panels go under it. */
    bottom: HEADER.creditTop + row.height,
    draw({
      label,
      labelFill = t.ink,
      labelIn = 1,
      labelRise = 18,
      clock,
      clockIn = 1,
      captionIn = 1,
      weatherIn = 1,
    }: {
      label: string;
      labelFill?: Paint;
      /** How far the label has come in, 0..1: its opacity, and it rises `labelRise` px as it does. */
      labelIn?: number;
      labelRise?: number;
      clock: string;
      /** The clock's opacity. */
      clockIn?: number;
      /** The caption and date's opacity. */
      captionIn?: number;
      /** The weather's opacity; the credit beside it never fades. */
      weatherIn?: number;
    }): { nodes: Node[]; credit: CreditSlot } {
      const fadeIn = (n: Node, a: number): Node[] =>
        a >= 1 ? [n] : a > 0 ? [{ type: 'group', opacity: a, children: [n] }] : [];
      const nodes: Node[] = [
        ...still.flatMap((n) => (n.type === 'text' ? fadeIn(n, captionIn) : [n])),
        {
          type: 'group',
          y: (1 - labelIn) * labelRise,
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
        ...fadeIn(
          displayText(kit, clock, {
            weight: 'bold',
            px: HEADER.clockPx,
            left: clockLeft,
            right: RIGHT,
            y: rowBase,
            align: 'right',
          }),
          clockIn,
        ),
      ];
      const credit = row.draw(HEADER.creditTop, weatherIn < 1 ? { ...STILL, opacity: weatherIn } : undefined);
      nodes.push(...credit.nodes);
      return { nodes, credit: credit.credit };
    },
  };
}
