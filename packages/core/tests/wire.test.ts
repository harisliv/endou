import { describe, expect, test } from 'vite-plus/test';
import { endFrame } from '../src/story/timeline';
import { wireCurtain, wireGrid, wireModel, wireRoute, wireView, wireYaw } from '../src/story/wire';
import { run } from './fixtures';

/** A 2 km out-and-back square loop in route space, 1 px per metre, climbing `climb` metres to the far side. */
function loop(climb: number | null) {
  const a = run(2000, 2.5, climb === null ? undefined : (i) => 100 + climb * Math.sin((i / 800) * Math.PI));
  const xs: (number | null)[] = [];
  const ys: (number | null)[] = [];
  for (const p of a.points) {
    const d = p.dist % 2000;
    const side = Math.floor(d / 500);
    const u = d % 500;
    const [x, y] = [
      [u, 0],
      [500, u],
      [500 - u, 500],
      [0, 500 - u],
    ][side];
    xs.push(x);
    ys.push(y);
  }
  return { a, xs, ys };
}

const BOX = { x: 70, y: 500, w: 940, h: 880 };

describe('wire model', () => {
  test('a flat route lies on the ground', () => {
    const { a, xs, ys } = loop(null);
    const m = wireModel(a.points, xs, ys);
    expect(m.height).toBe(0);
    expect(m.pts.every((p) => p === null || p[2] === 0)).toBe(true);
    expect(wireCurtain(m, wireView(m, BOX)(0), 0, a.points.length - 1, 14)).toBe('');
  });

  test('a hilly route rises by its altitude, capped to its footprint', () => {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    expect(m.height).toBeGreaterThan(0);
    expect(m.height).toBeLessThanOrEqual(500 * 0.26 + 1e-6);
    // Centred on the footprint, with north (route-space up) away from the camera.
    expect(m.pts[0]).toEqual([-250, 250, 0]);
  });

  test('long routes keep only a few points per pixel', () => {
    // Samples 2.5 m apart, drawn at 0.3 px a metre.
    const { a, xs, ys } = loop(10);
    const m = wireModel(
      a.points,
      xs.map((x) => x! * 0.3),
      ys.map((y) => y! * 0.3),
    );
    expect(m.kept.length).toBeLessThan(a.points.length / 2);
    expect(m.kept[0]).toBe(0);
    expect(m.kept.at(-1)).toBe(a.points.length - 1);
  });

  test('a GPS gap lifts the pen', () => {
    const { a, xs, ys } = loop(10);
    xs[300] = null;
    ys[300] = null;
    const m = wireModel(a.points, xs, ys);
    const d = wireRoute(m, wireView(m, BOX)(0), 0, a.points.length - 1);
    expect(d.match(/M/g)).toHaveLength(2);
  });
});

describe('wire camera', () => {
  test('the turntable ends at the same angle at every length', () => {
    expect(wireYaw(endFrame(30), 30)).toBeCloseTo(wireYaw(endFrame(5), 5));
    expect(wireYaw(0, 30)).toBeLessThan(wireYaw(0, 5));
  });

  test('the route and grid stay inside the box all the way round, at one zoom', () => {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    const at = wireView(m, BOX);
    const focal = at(0).focal;
    for (let frame = 0; frame <= endFrame(30); frame += 60) {
      const v = at(wireYaw(frame, 30));
      expect(v.focal).toBe(focal);
      const d = [wireRoute(m, v, 0, a.points.length - 1), ...wireGrid(m, v).map((l) => l.d)].join('');
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      for (let k = 0; k < nums.length; k += 2) {
        expect(nums[k]).toBeGreaterThanOrEqual(BOX.x - 1);
        expect(nums[k]).toBeLessThanOrEqual(BOX.x + BOX.w + 1);
        expect(nums[k + 1]).toBeGreaterThanOrEqual(BOX.y - 1);
        expect(nums[k + 1]).toBeLessThanOrEqual(BOX.y + BOX.h + 1);
      }
    }
  });

  test('far grid lines are deeper than near ones', () => {
    const { a, xs, ys } = loop(0);
    const m = wireModel(a.points, xs, ys);
    const depths = wireGrid(m, wireView(m, BOX)(0)).map((l) => l.depth);
    expect(Math.min(...depths)).toBe(0);
    expect(Math.max(...depths)).toBe(1);
  });
});
