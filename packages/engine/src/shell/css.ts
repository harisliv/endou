// Where CSS would put a line of text, written down as numbers, so an engine story lands its text where the
// Remotion stories did (their ui.tsx and inline styles, at commit 5296159684; the golden set holds their frames).
//
// The numbers follow Chrome, where today's look was designed: it rounds a font's ascent and descent to whole
// pixels and rounds the space above them down. Other browsers round differently, which is one of the ways an
// HTML story moves by a pixel between them; here the result is the same everywhere.

import { HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { face } from '../text';

export { HEIGHT, WIDTH };

/** Left and right margin of every panel (ui.tsx SIDE). */
export const SIDE = 72;
export const LEFT = SIDE;
export const RIGHT = WIDTH - SIDE;
/** The app's body sets line-height 1.5, which every text without its own line height inherits. */
export const LINE = 1.5;

/** From the top of a line box to its baseline, as Chrome places it. No line height means the body's 1.5. */
export function baseline(faceId: string, size: number, lineHeight = size * LINE): number {
  const f = face(faceId);
  const ascent = Math.round(f.ascent * size);
  return Math.floor((lineHeight - ascent - Math.round(f.descent * size)) / 2) + ascent;
}

/**
 * A line box holding a big value and a smaller unit that inherits the same line height (a span inside a div).
 * The smaller text hangs lower in its share of the line, so the line grows past the line height. Returns the
 * baseline from the top, and the line's real height.
 */
export function valueLine(
  valueFace: string,
  valueSize: number,
  unitFace: string,
  unitSize: number,
  lineHeight: number,
) {
  const above = baseline(valueFace, valueSize, lineHeight);
  const unitAbove = baseline(unitFace, unitSize, lineHeight);
  return {
    baseline: Math.max(above, unitAbove),
    height: Math.max(above, unitAbove) + Math.max(lineHeight - above, lineHeight - unitAbove),
  };
}

/**
 * Two spans on one baseline inside a flex row (`align-items: baseline`), each with its own line height:
 * the deeper baseline wins. Returns the shared baseline from the row's top.
 */
export const sharedBaseline = (...lines: [faceId: string, size: number, lineHeight?: number][]) =>
  Math.max(...lines.map(([f, s, lh]) => baseline(f, s, lh)));

/** Top of a line box `height` tall centred in a row `rowHeight` tall (`align-items: center`). */
export const centred = (rowHeight: number, height: number) => (rowHeight - height) / 2;

/** A vertical column of blocks, each under the last (CSS block flow): `col.take(h)` returns its top. */
export function column(top: number) {
  let y = top;
  return {
    get y() {
      return y;
    },
    /** Reserves `height` and returns where it starts. */
    take(height: number) {
      const at = y;
      y += height;
      return at;
    },
    /** Empty space (a margin). */
    gap(height: number) {
      y += height;
    },
  };
}
