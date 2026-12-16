// A small PNG reader and writer (8-bit RGB or RGBA, not interlaced), so frame comparison needs no packages.
import { deflateSync, inflateSync } from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** → { width, height, data: Uint8Array of RGBA } */
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG');
  let pos = 8;
  let width = 0,
    height = 0,
    type = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const tag = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (tag === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      type = data[9];
      if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0)
        throw new Error(`unsupported PNG (depth ${data[8]}, type ${type}, interlace ${data[12]})`);
    } else if (tag === 'IDAT') idat.push(data);
    else if (tag === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = new Uint8Array(width * height * 4);
  const cur = new Uint8Array(stride);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      out[o] = cur[x * bpp];
      out[o + 1] = cur[x * bpp + 1];
      out[o + 2] = cur[x * bpp + 2];
      out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    prev = Uint8Array.from(cur);
  }
  return { width, height, data: out };
}

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(tag, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(tag, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** RGBA → PNG (RGB, alpha dropped). */
export function encodePng({ width, height, data }) {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      raw[row + 1 + x * 3] = data[i];
      raw[row + 2 + x * 3] = data[i + 1];
      raw[row + 3 + x * 3] = data[i + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Box-downscales RGBA by an integer factor. */
export function downscale(img, f) {
  const w = Math.floor(img.width / f);
  const h = Math.floor(img.height / f);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let dy = 0; dy < f; dy++) {
        for (let dx = 0; dx < f; dx++) {
          const i = ((y * f + dy) * img.width + x * f + dx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
        }
      }
      const o = (y * w + x) * 4;
      const n = f * f;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * How different two frames are:
 *   pixels   share of pixels where any channel differs by more than `tolerance` (edges and antialiasing count)
 *   areas    the same after averaging 8×8 blocks: what an eye sees as a shifted or missing shape
 *   mean     mean absolute difference per channel, 0–255
 */
export function difference(a, b, tolerance = 16) {
  if (a.width !== b.width || a.height !== b.height)
    return { pixels: 1, areas: 1, mean: 255, size: `${a.width}×${a.height} vs ${b.width}×${b.height}` };
  const count = (p, q, tol) => {
    let n = 0,
      sum = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      const d0 = Math.abs(p.data[i] - q.data[i]),
        d1 = Math.abs(p.data[i + 1] - q.data[i + 1]),
        d2 = Math.abs(p.data[i + 2] - q.data[i + 2]);
      sum += d0 + d1 + d2;
      if (d0 > tol || d1 > tol || d2 > tol) n++;
    }
    return { share: n / (p.width * p.height), mean: sum / (p.width * p.height * 3) };
  };
  const full = count(a, b, tolerance);
  const coarse = count(downscale(a, 8), downscale(b, 8), tolerance);
  return { pixels: +full.share.toFixed(5), areas: +coarse.share.toFixed(5), mean: +full.mean.toFixed(3) };
}

/** a | b | where they differ (red on grey), each scaled down by `f`, as one image. */
export function sideBySide(a, b, f = 2, tolerance = 16) {
  const A = downscale(a, f);
  const B = a.width === b.width && a.height === b.height ? downscale(b, f) : A;
  const w = A.width,
    h = A.height;
  const out = new Uint8Array(w * 3 * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const put = (col, r, g, bl) => {
        const o = (y * w * 3 + col * w + x) * 4;
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = bl;
        out[o + 3] = 255;
      };
      put(0, A.data[i], A.data[i + 1], A.data[i + 2]);
      put(1, B.data[i], B.data[i + 1], B.data[i + 2]);
      const d = Math.max(
        Math.abs(A.data[i] - B.data[i]),
        Math.abs(A.data[i + 1] - B.data[i + 1]),
        Math.abs(A.data[i + 2] - B.data[i + 2]),
      );
      const grey = 255 - ((255 - (A.data[i] + A.data[i + 1] + A.data[i + 2]) / 3) >> 2);
      if (d > tolerance) put(2, 255, 0, 0);
      else put(2, grey, grey, grey);
    }
  }
  return { width: w * 3, height: h, data: out };
}
