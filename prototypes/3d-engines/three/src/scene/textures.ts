// Textures made once in the browser: tileable value noise, and the map sketch painted flat.

import * as THREE from 'three/webgpu';
import { model, sketch } from '../data';
import { seeded } from '../random';

/** Tileable fractal noise; R and G hold two independent fields. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 2; c++) {
    const rnd = seeded(11 + c * 97);
    const out = new Float32Array(size * size);
    let amp = 0.5;
    for (let cells = 4; cells <= 64; cells *= 2) {
      const grid = Float32Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const gx = (x / size) * cells;
          const gy = (y / size) * cells;
          const x0 = Math.floor(gx);
          const y0 = Math.floor(gy);
          const fx = gx - x0;
          const fy = gy - y0;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const g = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
          const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
          const bottom = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
          out[y * size + x] += (top + (bottom - top) * sy) * amp;
        }
      }
      amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) data[i * 4 + c] = Math.round((out[i] / 0.97) * 255);
  }
  for (let i = 0; i < size * size; i++) data[i * 4 + 3] = 255;
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Half the side of the square of ground the sketch texture covers, in world units. */
export const SKETCH_HALF = 1600;

/**
 * The map sketch on one texture, a channel per kind: R streets and roads, G parks and woods, B water.
 * The shader colours them from the palette.
 */
export function sketchTexture(size = 4096): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = g.lineCap = 'round';
  const k = size / (SKETCH_HALF * 2);
  const [ox, oy] = model.origin;
  // Canvas x is east and canvas y is south, as route space is.
  const path = (xy: number[]) => {
    g.beginPath();
    for (let i = 0; i < xy.length; i += 2) {
      const x = (xy[i] - ox + SKETCH_HALF) * k;
      const y = (xy[i + 1] - oy + SKETCH_HALF) * k;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
  };
  for (const area of sketch.areas) {
    path(area.xy);
    g.closePath();
    g.fillStyle = 'rgb(0,52,0)';
    g.fill();
  }
  const style = { major: ['#d00000', 2.6], street: ['#800000', 1.6], building: ['#600000', 1.4], green: ['#00b000', 1.6], water: ['#0000ff', 3] } as const;
  for (const line of sketch.lines) {
    const [color, width] = style[line.kind];
    path(line.xy);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  // Row 0 is north, sampled at v = 0.
  tex.flipY = false;
  return tex;
}
