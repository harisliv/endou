// Our engine against Remotion, frame by frame: how much differs, whether anything moved or vanished, and a
// side-by-side image of each frame (Remotion | ours | where they differ, in red).
//
//   node lab/matrix/compare.mjs <frames dir> <out dir> [--json <file>]
//
// <frames dir> holds the bench's stills: remotion-still-NNN.png and ours-still-NNN.png (lab/matrix/compare.sh
// writes them). Exits 1 when a frame fails the tolerance below.
//
// The tolerance. The two engines lay text out differently on purpose (ours in fixed boxes from the font files'
// metrics, Remotion with flexbox and the browser's shaping), so glyph edges land a pixel or so apart and the
// pixel count alone says little. What must never happen is an element that moved or vanished. So the frames
// are compared in 8×8 blocks (averaged, as an eye sees them): a block differs when a channel's average differs
// by more than 16 of 255. Antialiasing and subpixel shifts stay under that or make lone blocks; a moved or
// missing shape makes a cluster of touching blocks as big as the shape. A frame passes when
//   - its largest cluster of touching differing blocks is under CLUSTER (8 blocks), and
//   - under AREAS (1%) of all its blocks differ.
// Measured on the track lap story (all 14 minimal themes, every length, weather on, every totals effect): the
// largest cluster was 2 blocks. Edits to a real still that must fail do: the device credit erased makes 23
// blocks, the closing credit 57, the moving time 2 px lower 21, 4 px to the right 35, 8 px lower 101.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng, difference, downscale, encodePng, sideBySide } from './png.mjs';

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

/** Compares every pair in `dir`, writes side-by-side PNGs to `out`; returns one row per frame. */
export function compareDir(dir, out) {
  mkdirSync(out, { recursive: true });
  const rows = [];
  for (const file of readdirSync(dir)
    .filter((f) => /^remotion-still-\d+\.png$/.test(f))
    .sort()) {
    const frame = Number(/(\d+)\.png$/.exec(file)[1]);
    const ours = file.replace('remotion-', 'ours-');
    try {
      const a = decodePng(readFileSync(join(dir, file)));
      const b = decodePng(readFileSync(join(dir, ours)));
      const d = difference(a, b, TOLERANCE);
      const c = clusters(a, b);
      const side = join(out, `side-${String(frame).padStart(3, '0')}.png`);
      writeFileSync(side, encodePng(sideBySide(a, b)));
      const ok = c.largest < CLUSTER && c.blocks < AREAS;
      rows.push({
        frame,
        ok,
        pixels: d.pixels,
        areas: +c.blocks.toFixed(5),
        largest: c.largest,
        box: c.box,
        mean: d.mean,
        side,
      });
    } catch (e) {
      rows.push({ frame, ok: false, error: e.message });
    }
  }
  return rows;
}

export const formatRow = (r) =>
  r.error
    ? `frame ${String(r.frame).padStart(3)}: ${r.error}`
    : `frame ${String(r.frame).padStart(3)}: ${r.ok ? 'ok  ' : 'FAIL'}  differ ${(r.pixels * 100).toFixed(2)}% of pixels, ${(r.areas * 100).toFixed(2)}% of 8×8 areas, largest cluster ${r.largest} blocks${r.box ? ` at ${r.box.join(',')}` : ''}, mean ${r.mean}`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, out] = process.argv.slice(2);
  const jsonAt = process.argv.indexOf('--json');
  if (!dir || !out) {
    console.error('usage: node lab/matrix/compare.mjs <frames dir> <out dir> [--json <file>]');
    process.exit(2);
  }
  const rows = compareDir(dir, out);
  if (!rows.length) {
    console.log(`No remotion-still-*.png in ${dir}`);
    process.exit(1);
  }
  for (const r of rows) console.log(formatRow(r));
  if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(rows, null, 2));
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}
