// Route-space geometry shared by the map stories.

import type { StoryMap } from '../map/buildMap';

export function pathBetween(map: StoryMap, from: number, to: number, tail?: [number, number] | null): string {
  let d = '';
  let pen = false;
  for (let k = from; k < to; k++) {
    const x = map.xs[k];
    const y = map.ys[k];
    if (x === null || y === null) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x} ${y}`;
    pen = true;
  }
  if (tail && pen) d += `L${tail[0].toFixed(1)} ${tail[1].toFixed(1)}`;
  return d;
}

export function dotXY(map: StoryMap, i: number, frac: number): [number, number] | null {
  const x0 = map.xs[i];
  const y0 = map.ys[i];
  const x1 = map.xs[i + 1] ?? x0;
  const y1 = map.ys[i + 1] ?? y0;
  if (x0 === null || y0 === null) return null;
  if (x1 === null || y1 === null) return [x0, y0];
  return [x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac];
}
