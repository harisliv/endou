// The stories' text styles as engine text: small caps labels, display numbers with their units, titles in a
// fixed box. Each returns positioned text nodes laid out from the font metrics (text.ts): never wider than its
// box, never pushing anything else around.

import { nameCaps } from '@endou/core/story/mapNames';
import type { Paint, Text } from '../drawlist';
import { face, fitBlock, lineOfRuns, measure, textBox, type Run } from '../text';
import { baseline, LINE } from './css';
import type { Kit, Weight } from './kit';

export type Box = { left: number; right: number };

/**
 * Text in capitals, the way a story sets a title or a place name in caps: Greek capitals drop their accents, as
 * Greek typesetting does ("Πρωινό τρέξιμο" → "ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ"; core nameCaps). Use it instead of toUpperCase().
 */
export const upper = (text: string) => nameCaps(text);
export type Align = 'left' | 'right' | 'center';

/**
 * ui.tsx smallCaps: the body's strong weight, tracked out, dimmed. `y` is the baseline; `top` instead places
 * it in its 1.5 line box from the top.
 */
export function caps(
  kit: Kit,
  text: string,
  o: Box & { y?: number; top?: number; size?: number; tracking?: number; fill?: Paint; align?: Align },
): Text & { width: number } {
  const size = o.size ?? 24;
  const faceId = kit.body('strong');
  const y = o.y ?? (o.top ?? 0) + baseline(faceId, size);
  return textBox(text, {
    face: faceId,
    size,
    tracking: o.tracking ?? 0.2,
    fill: o.fill ?? kit.soft,
    left: o.left,
    right: o.right,
    y,
    align: o.align,
  });
}

/** Width of a small caps label, for laying out rows by their content. */
export const capsWidth = (kit: Kit, text: string, size = 24, tracking = 0.2) =>
  measure(face(kit.body('strong')), text, size, tracking);

/** ui.tsx display(): the display face at one of the theme's weights, at its themed size. */
export function displayText(
  kit: Kit,
  text: string,
  o: Box & { weight: Weight; px: number; y: number; fill?: Paint; align?: Align; minSize?: number },
): Text & { width: number } {
  return textBox(text, {
    face: kit.display(o.weight),
    size: kit.fs(o.px),
    fill: o.fill ?? kit.t.ink,
    left: o.left,
    right: o.right,
    y: o.y,
    align: o.align,
    minSize: o.minSize,
  });
}

/** Width of display text at a themed size. */
export const displayWidth = (kit: Kit, text: string, weight: Weight, px: number) =>
  measure(face(kit.display(weight)), text, kit.fs(px));

/**
 * A value with its unit on one baseline (ui.tsx Stat's value line): the display face's bold weight, then
 * the medium weight smaller and dimmed after `gap` px. Shrinks as a whole, then cuts the unit, to fit its box.
 */
export function valueUnit(
  kit: Kit,
  o: Box & {
    value: string;
    unit: string;
    px: number;
    unitPx: number;
    y: number;
    gap?: number;
    fill?: Paint;
    unitFill?: Paint;
    align?: Align;
  },
) {
  const runs: Run[] = [
    { text: o.value, face: kit.display('bold'), size: kit.fs(o.px), fill: o.fill ?? kit.t.ink },
    {
      text: o.unit,
      face: kit.display('medium'),
      size: kit.fs(o.unitPx),
      fill: o.unitFill ?? kit.soft,
      gap: o.gap ?? 10,
    },
  ];
  return lineOfRuns(runs, { left: o.left, right: o.right, y: o.y, align: o.align });
}

/** Natural width of a value and its unit (no shrinking), for spreading a row of stats. */
export const valueUnitWidth = (kit: Kit, value: string, unit: string, px: number, unitPx: number, gap = 10) =>
  measure(face(kit.display('bold')), value, kit.fs(px)) +
  gap +
  measure(face(kit.display('medium')), unit, kit.fs(unitPx));

/**
 * A title in a fixed box: one line at its size when it fits; else up to `maxLines` lines broken at spaces
 * (only when they fit `height`); else smaller, step by step, down to `minScale` of its size; then an ellipsis.
 * `top` is the box's top; the first line sits where a single CSS line of `lineHeight` would.
 */
export function titleBlock(
  kit: Kit,
  text: string,
  o: Box & {
    top: number;
    height: number;
    faceId: string;
    size: number;
    lineHeight: number;
    fill?: Paint;
    align?: Align;
    maxLines?: 1 | 2;
    minScale?: number;
    tracking?: number;
  },
): Text[] {
  const f = face(o.faceId);
  const leading = o.lineHeight / o.size;
  const block = fitBlock(f, text, o.size, o.right - o.left, {
    minSize: o.size * (o.minScale ?? 0.6),
    maxLines: o.maxLines ?? 2,
    leading,
    height: o.height,
    tracking: o.tracking,
  });
  const lh = block.size * leading;
  return block.lines.map((line, i) => {
    const x =
      o.align === 'right' ? o.right - line.width : o.align === 'center' ? (o.left + o.right - line.width) / 2 : o.left;
    return {
      type: 'text' as const,
      text: line.text,
      x,
      y: o.top + i * lh + baseline(o.faceId, block.size, lh),
      size: block.size,
      face: o.faceId,
      fill: o.fill ?? kit.t.ink,
      tracking: o.tracking,
      box: [o.left, o.right] as [number, number],
    };
  });
}

export { LINE };
