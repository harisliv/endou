// The tolerance a story frame is held to against its reference, and the numbers it is judged by. The reference is
// the golden set (lab/matrix/golden/: Remotion's frames from before the switch), checked by golden.mjs; summary.mjs
// uses the same blocks to show how far a browser drifts from the reference browser.
//
// The tolerance. The two engines lay text out differently on purpose (ours in fixed boxes from the font files'
// metrics, the golden set's Remotion stories with flexbox and the browser's shaping), so glyph edges land a pixel or so apart and the
// pixel count alone says little. What must never happen is an element that moved or vanished. So the frames
// are compared in 8×8 blocks (averaged, as an eye sees them): a block differs when a channel's average differs
// by more than 16 of 255. Antialiasing and subpixel shifts stay under that or make lone blocks; a moved or
// missing shape makes a cluster of touching blocks as big as the shape. A frame passes when
//   - its largest cluster of touching differing blocks is under CLUSTER (8 blocks), and
//   - under AREAS (1%) of all its blocks differ.
// Measured on the track lap story (all 14 minimal themes, every length, weather on, every totals effect): the
// largest cluster was 2 blocks. Edits to a real still that must fail do: the device credit erased makes 23
// blocks, the closing credit 57, the moving time 2 px lower 21, 4 px to the right 35, 8 px lower 101.
import { downscale } from './png.mjs';

export const BLOCK = 8;
export const TOLERANCE = 16;
export const CLUSTER = 8;
export const AREAS = 0.01;

/** The differing 8×8 blocks and the biggest group of touching ones (4-neighbour), with its box in px. */
export function clusters(a, b) {
  const A = downscale(a, BLOCK);
  const B = downscale(b, BLOCK);
  const w = A.width;
  const h = A.height;
  const mask = new Uint8Array(w * h);
  let differing = 0;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const d = Math.max(
      Math.abs(A.data[o] - B.data[o]),
      Math.abs(A.data[o + 1] - B.data[o + 1]),
      Math.abs(A.data[o + 2] - B.data[o + 2]),
    );
    if (d > TOLERANCE) {
      mask[i] = 1;
      differing++;
    }
  }
  let best = { size: 0, box: null };
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let size = 0;
    let x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop();
      size++;
      const x = j % w;
      const y = (j - x) / w;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) {
        if (k >= 0 && mask[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    if (size > best.size) best = { size, box: [x0 * BLOCK, y0 * BLOCK, (x1 + 1) * BLOCK, (y1 + 1) * BLOCK] };
  }
  return { blocks: differing / (w * h), largest: best.size, box: best.box };
}

export const formatRow = (r) =>
  r.error
    ? `frame ${String(r.frame).padStart(3)}: ${r.error}`
    : `frame ${String(r.frame).padStart(3)}: ${r.ok ? 'ok  ' : 'FAIL'}  differ ${(r.pixels * 100).toFixed(2)}% of pixels, ${(r.areas * 100).toFixed(2)}% of 8×8 areas, largest cluster ${r.largest} blocks${r.box ? ` at ${r.box.join(',')}` : ''}, mean ${r.mean}`;
