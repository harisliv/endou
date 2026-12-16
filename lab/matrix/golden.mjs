// The golden set: Remotion's frames from before the switch to our engine, kept small so the repository can hold
// them, and the check of our engine against them (lab/matrix/compare.sh).
//
//   node lab/matrix/golden.mjs frames <length>                 the frames a golden label keeps, comma-separated
//   node lab/matrix/golden.mjs pack <frames dir> <golden dir> [engine]
//                                                              an engine's stills (<engine>-still-NNN.png, default
//                                                              remotion) → golden
//   node lab/matrix/golden.mjs check <golden dir> <frames dir> <out dir> [--json <file>]
//                                                              our stills (ours-still-NNN.png) against the golden
//
// A golden frame is the 1080×1920 still box-averaged in 4×4 blocks (270×480 PNG). The compare tolerance works on
// 8×8 block averages (compare.mjs), so averaging a golden frame once more in 2×2 gives the blocks the live compare
// used, to within one level of 255 (each average is cut to a whole level), against a threshold of 16. The check is
// the live compare's, with the same CLUSTER and AREAS. The side-by-side images show the golden frame at 4× blocks.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AREAS, BLOCK, CLUSTER, formatRow, TOLERANCE } from './compare.mjs';
import { decodePng, downscale, encodePng, sideBySide } from './png.mjs';

export const GOLDEN_SCALE = 4;

/** Frames per length: the scene coming in, the journey, the totals card arriving, and the closing card. */
export const GOLDEN_FRAMES = {
  30: [20, 150, 400, 760, 899],
  20: [20, 200, 430, 599],
  15: [20, 160, 449],
  10: [20, 299],
  5: [20, 149],
};

/** Nearest-neighbour upscale by an integer factor. */
function upscale(img, f) {
  const w = img.width * f;
  const h = img.height * f;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (((y / f) | 0) * img.width + ((x / f) | 0)) * 4;
      out.set(img.data.subarray(i, i + 4), (y * w + x) * 4);
    }
  return { width: w, height: h, data: out };
}

/** The differing blocks of two block-averaged images and the biggest group of touching ones (4-neighbour). */
function blockClusters(A, B) {
  const w = A.width;
  const h = A.height;
  if (B.width !== w || B.height !== h) throw new Error(`sizes differ: ${w}×${h} and ${B.width}×${B.height}`);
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
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let size = 0;
    let [x0, y0, x1, y1] = [w, h, 0, 0];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop();
      size++;
      const x = j % w;
      const y = (j - x) / w;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1])
        if (k >= 0 && mask[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
    }
    if (size > best.size) best = { size, box: [x0 * BLOCK, y0 * BLOCK, (x1 + 1) * BLOCK, (y1 + 1) * BLOCK] };
  }
  return { blocks: differing / (w * h), largest: best.size, box: best.box };
}

/** An engine's stills in `dir` (Remotion's, or ours after an approved look change) → golden frames in `out`. */
export function pack(dir, out, engine = 'remotion') {
  mkdirSync(out, { recursive: true });
  let count = 0;
  let bytes = 0;
  for (const file of readdirSync(dir).filter((f) => f.startsWith(`${engine}-still-`) && /-\d+\.png$/.test(f))) {
    const frame = /(\d+)\.png$/.exec(file)[1];
    const png = encodePng(downscale(decodePng(readFileSync(join(dir, file))), GOLDEN_SCALE));
    writeFileSync(join(out, `${frame}.png`), png);
    count++;
    bytes += png.length;
  }
  return { count, bytes };
}

/** Our stills in `dir` against the golden frames in `golden`; side-by-side PNGs to `out`. One row per frame. */
export function check(golden, dir, out) {
  mkdirSync(out, { recursive: true });
  const rows = [];
  for (const file of readdirSync(golden)
    .filter((f) => /^\d+\.png$/.test(f))
    .sort()) {
    const frame = Number(/(\d+)\.png$/.exec(file)[1]);
    const ours = join(dir, `ours-still-${file}`);
    try {
      if (!existsSync(ours)) throw new Error(`no ${ours}`);
      const g = decodePng(readFileSync(join(golden, file)));
      const b = decodePng(readFileSync(ours));
      const c = blockClusters(downscale(g, BLOCK / GOLDEN_SCALE), downscale(b, BLOCK));
      const side = join(out, `side-${String(frame).padStart(3, '0')}.png`);
      writeFileSync(side, encodePng(sideBySide(upscale(g, GOLDEN_SCALE / 2), downscale(b, 2), 1, TOLERANCE)));
      rows.push({
        frame,
        ok: c.largest < CLUSTER && c.blocks < AREAS,
        pixels: 0,
        areas: +c.blocks.toFixed(5),
        largest: c.largest,
        box: c.box,
        mean: 0,
        side,
      });
    } catch (e) {
      rows.push({ frame, ok: false, error: e.message });
    }
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === 'frames') {
    const frames = GOLDEN_FRAMES[a];
    if (!frames) throw new Error(`no golden frames for length ${a}`);
    console.log(frames.join(','));
  } else if (cmd === 'pack') {
    const r = pack(a, b, c);
    console.log(`${r.count} golden frames, ${(r.bytes / 1e3).toFixed(0)} kB → ${b}`);
    if (!r.count) process.exit(1);
  } else if (cmd === 'check') {
    const rows = check(a, b, c);
    if (!rows.length) {
      console.log(`No golden frames in ${a}`);
      process.exit(1);
    }
    for (const r of rows)
      console.log(
        r.error
          ? formatRow(r)
          : `frame ${String(r.frame).padStart(3)}: ${r.ok ? 'ok  ' : 'FAIL'}  ${(r.areas * 100).toFixed(2)}% of 8×8 areas, largest cluster ${r.largest} blocks${r.box ? ` at ${r.box.join(',')}` : ''}`,
      );
    const jsonAt = process.argv.indexOf('--json');
    if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(rows, null, 2));
    process.exit(rows.every((r) => r.ok) ? 0 : 1);
  } else {
    console.error(
      'usage: node lab/matrix/golden.mjs frames <length> | pack <frames> <golden> [engine] | check <golden> <frames> <out>',
    );
    process.exit(2);
  }
}
