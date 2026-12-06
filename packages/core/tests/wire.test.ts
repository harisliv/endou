import { describe, expect, test } from 'vite-plus/test';
import { project, unproject } from '../src/story/scenes/perspective';
import { endFrame } from '../src/story/timeline';
import type { SketchLabel, SketchLine } from '../src/map/types';
import {
  clipPolyline,
  clipRing,
  clipRingToBand,
  splitPolyline,
  wireCardFit,
  wireCover,
  wireCurtain,
  wireEdgeRect,
  wireFarRect,
  wireFlagBox,
  wireFlagRoom,
  wireFlags,
  wireGrid,
  wireLabels,
  wireNameChoices,
  wirePickedLabels,
  wireFlagSpots,
  wireModel,
  wireRoute,
  wireSketch,
  wireSketchPaths,
  wireView,
  wireYaw,
} from '../src/story/wire';
import { DEFAULT_MAP_NAMES, nameCaps, nameId, nameMatches, validMapNames, type MapNames } from '../src/story/mapNames';
import { run } from './fixtures';

/**
 * A 2 km out-and-back square loop in route space, 1 px per metre, climbing `climb` metres to the far side,
 * or with its altitude per sample from a function.
 */
function loop(climb: number | null | ((i: number) => number)) {
  const alt =
    climb === null
      ? undefined
      : typeof climb === 'function'
        ? climb
        : (i: number) => 100 + climb * Math.sin((i / 800) * Math.PI);
  const a = run(2000, 2.5, alt);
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

  test("the watch's altitude noise on a flat run stays on the ground", () => {
    // ±1.5 m from one sample to the next: 3 m of range, all noise.
    const { a, xs, ys } = loop((i) => 100 + (i % 2 ? 1.5 : -1.5));
    expect(wireModel(a.points, xs, ys).height).toBe(0);
  });

  test('a small climb stands as tall as it is, never lifted to look bigger', () => {
    const low = loop(3.2);
    const high = loop(6.4);
    const h1 = wireModel(low.a.points, low.xs, low.ys).height;
    const h2 = wireModel(high.a.points, high.xs, high.ys).height;
    expect(h1).toBeGreaterThan(0);
    expect(h2 / h1).toBeCloseTo(2, 1);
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

  test('the route and its shadow stay inside the box all the way round, at one zoom', () => {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    const at = wireView(m, BOX);
    const focal = at(0).focal;
    for (let frame = 0; frame <= endFrame(30); frame += 60) {
      const v = at(wireYaw(frame, 30));
      expect(v.focal).toBe(focal);
      const d = [wireRoute(m, v, 0, a.points.length - 1), wireRoute(m, v, 0, a.points.length - 1, true)].join('');
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      for (let k = 0; k < nums.length; k += 2) {
        expect(nums[k]).toBeGreaterThanOrEqual(BOX.x - 1);
        expect(nums[k]).toBeLessThanOrEqual(BOX.x + BOX.w + 1);
        expect(nums[k + 1]).toBeGreaterThanOrEqual(BOX.y - 1);
        expect(nums[k + 1]).toBeLessThanOrEqual(BOX.y + BOX.h + 1);
      }
    }
  });

  test('unproject finds the ground point a screen point shows', () => {
    const { a, xs, ys } = loop(40);
    const v = wireView(wireModel(a.points, xs, ys), BOX)(0.3);
    for (const [x, y] of [
      [0, 0],
      [-900, 400],
      [1200, -700],
    ]) {
      const [sx, sy] = project(v, x, y, 0);
      const back = unproject(v, sx, sy)!;
      expect(back[0]).toBeCloseTo(x, 6);
      expect(back[1]).toBeCloseTo(y, 6);
    }
    // At and above the horizon there is no ground.
    expect(unproject(v, v.cx, v.cy - v.focal * Math.tan(v.pitch) - 1)).toBeNull();
  });

  test('the map covers the whole screen at every angle, and reaches past the grid', () => {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    const at = wireView(m, BOX);
    const screen = { x: -400, y: -350, w: 1930, h: 3430 };
    const cover = wireCover(at, screen);
    for (let frame = 0; frame <= endFrame(30); frame += 30) {
      const v = at(wireYaw(frame, 30));
      for (const [sx, sy] of [
        [screen.x, screen.y],
        [screen.x + screen.w, screen.y],
        [screen.x, screen.y + screen.h],
        [screen.x + screen.w, screen.y + screen.h],
      ]) {
        const [x, y] = unproject(v, sx, sy)!;
        expect(x).toBeGreaterThan(cover.x0);
        expect(x).toBeLessThan(cover.x1);
        expect(y).toBeGreaterThan(cover.y0);
        expect(y).toBeLessThan(cover.y1);
      }
    }
    expect(cover.x0).toBeLessThan(m.ground.x0);
    expect(cover.y1).toBeGreaterThan(m.ground.y1);
    const edge = wireEdgeRect(m, cover);
    expect(edge.x0).toBeLessThanOrEqual(cover.x0);
    expect(edge.y1).toBeGreaterThanOrEqual(cover.y1);
  });

  test('the closing card fits the route, as it ends, to the room above the totals, never past full size', () => {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    const at = wireView(m, BOX);
    const card = { x: 90, y: 480, w: 900, h: 500 };
    const fit = wireCardFit(m, at, card);
    expect(fit.scale).toBeLessThanOrEqual(1);
    const v = at(wireYaw(endFrame(30), 30));
    const d = [wireRoute(m, v, 0, a.points.length - 1), wireRoute(m, v, 0, a.points.length - 1, true)].join('');
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < nums.length; k += 2) {
      const x = fit.x + fit.scale * nums[k];
      const y = fit.y + fit.scale * nums[k + 1];
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
    expect(x0).toBeGreaterThanOrEqual(card.x - 1);
    expect(x1).toBeLessThanOrEqual(card.x + card.w + 1);
    expect(y0).toBeGreaterThanOrEqual(card.y - 1);
    expect(y1).toBeLessThanOrEqual(card.y + card.h + 1);
    // It fills the box one way or the other.
    expect(Math.max((x1 - x0) / card.w, (y1 - y0) / card.h)).toBeGreaterThan(0.97);
  });

  test('far grid lines are deeper than near ones', () => {
    const { a, xs, ys } = loop(0);
    const m = wireModel(a.points, xs, ys);
    const depths = wireGrid(m, wireView(m, BOX)(0)).map((l) => l.depth);
    expect(Math.min(...depths)).toBe(0);
    expect(Math.max(...depths)).toBe(1);
  });
});

/** A sketch of just these lines. */
const lines = (ls: SketchLine[]) => ({ lines: ls, areas: [], labels: [] });

describe('wire flags', () => {
  const FRAME = { x: 24, y: 470, w: 1032, h: 930 };
  /** The loop cut into `n` equal splits, one tag each. */
  function setup(n: number, size = 44) {
    const { a, xs, ys } = loop(40);
    const m = wireModel(a.points, xs, ys);
    const at = wireView(m, { x: 90, y: 560, w: 900, h: 820 }, wireFlagRoom(m));
    const N = a.points.length;
    const tags = Array.from({ length: n }, (_, k) => ({
      at: wireFlagSpots(m, Math.floor((k * N) / n), Math.floor(((k + 1) * N) / n)),
      size,
      text: 120,
    }));
    return { m, at, tags };
  }
  const apart = (p: { x0: number; y0: number; x1: number; y1: number }, q: typeof p) =>
    p.x1 <= q.x0 || q.x1 <= p.x0 || p.y1 <= q.y0 || q.y1 <= p.y0;

  test("a split's flag would rather stand on the drawn point nearest its middle, else out toward its ends", () => {
    const { m } = setup(1);
    const spots = wireFlagSpots(m, 100, 300);
    expect(spots.length).toBeGreaterThan(2);
    for (const i of spots) {
      expect(m.kept).toContain(i);
      expect(i).toBeGreaterThanOrEqual(100);
      expect(i).toBeLessThan(300);
    }
    expect(Math.abs(spots[0] - 199.5)).toBeLessThan(5);
    expect(new Set(spots).size).toBe(spots.length);
    expect(wireFlagSpots(m, 10, 10)).toEqual([]);
  });

  test('the camera keeps the lowest flag tops in its box all the way round', () => {
    const { m, at } = setup(1);
    const room = wireFlagRoom(m);
    expect(room).toBeGreaterThan(m.height);
    for (let frame = 0; frame <= endFrame(30); frame += 60) {
      const v = at(wireYaw(frame, 30));
      for (const i of m.kept) {
        const p = m.pts[i]!;
        const [x, y] = project(v, p[0], p[1], room);
        expect(x).toBeGreaterThanOrEqual(89);
        expect(y).toBeGreaterThanOrEqual(559);
      }
    }
  });

  test('flags stand above the route, their tags on screen and apart at every angle', () => {
    const { m, at, tags } = setup(8);
    const flags = wireFlags(m, at, tags, FRAME);
    expect(flags.every(Boolean)).toBe(true);
    for (const f of flags) if (f) expect(f.top).toBeGreaterThan(m.pts[f.at]![2]);
    // Placed against a dozen angles, the tags still hold between them.
    for (let frame = 0; frame <= endFrame(30); frame += 15) {
      const v = at(wireYaw(frame, 30));
      const boxes = flags.map((f, i) => wireFlagBox(v, m, f!, tags[i]));
      for (const b of boxes) {
        expect(b.x0).toBeGreaterThanOrEqual(FRAME.x - 2);
        expect(b.x1).toBeLessThanOrEqual(FRAME.x + FRAME.w + 2);
        expect(b.y0).toBeGreaterThanOrEqual(FRAME.y - 2);
        expect(b.y1).toBeLessThanOrEqual(FRAME.y + FRAME.h + 2);
      }
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) expect(apart(boxes[i], boxes[j])).toBe(true);
      // No post runs through another flag's tag.
      for (const [i, f] of flags.entries()) {
        const p = m.pts[f!.at]!;
        const [ax, ay] = project(v, p[0], p[1], p[2]);
        const [bx, by] = project(v, p[0], p[1], f!.top);
        for (let s = 0; s <= 40; s++) {
          const x = ax + ((bx - ax) * s) / 40;
          const y = ay + ((by - ay) * s) / 40;
          for (const [j, b] of boxes.entries())
            if (j !== i) expect(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1).toBe(false);
        }
      }
    }
  });

  test('too many to fit: the first ones asked for get flags, the rest none', () => {
    const { m, at, tags } = setup(60);
    const flags = wireFlags(m, at, tags, FRAME);
    expect(flags[0]).not.toBeNull();
    expect(flags.filter(Boolean).length).toBeGreaterThan(4);
    expect(flags.some((f) => f === null)).toBe(true);
  });

  test('on the closing card, tags stay in its box', () => {
    const { m, at, tags } = setup(8);
    const card = { fit: wireCardFit(m, at, { x: 90, y: 480, w: 900, h: 500 }, wireFlagRoom(m)), box: FRAME };
    const tight = { ...card, box: { x: 24, y: 452, w: 1032, h: 548 } };
    const flags = wireFlags(m, at, tags, FRAME, tight);
    const end = at(wireYaw(endFrame(30), 30));
    for (const [i, f] of flags.entries()) {
      if (!f) continue;
      const b = wireFlagBox(end, m, f, tags[i]);
      const { x, y, scale } = card.fit;
      expect(y + scale * b.y0).toBeGreaterThanOrEqual(452 - 0.5);
      expect(x + scale * b.x1).toBeLessThanOrEqual(24 + 1032 + 0.5);
    }
  });

  test('names keep off the tags', () => {
    const { m, at } = setup(1);
    const end = at(wireYaw(endFrame(30), 30));
    const sketch = {
      lines: [],
      areas: [],
      labels: [{ kind: 'peak' as const, text: 'Agriliki', x: -45, y: 545, ele: 557 }],
    };
    const everywhere = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };
    const [name] = wireLabels(m, sketch, null, end, everywhere);
    expect(name.text).toBe('Agriliki');
    const [sx, sy] = project(end, name.at[0], name.at[1], 0);
    // A tag just beside the name, touching its end, pushes it off; one well clear of it doesn't.
    const touching = { x0: sx + 60, y0: sy - 20, x1: sx + 200, y1: sy + 20 };
    const clear = { x0: sx + 300, y0: sy - 20, x1: sx + 440, y1: sy + 20 };
    expect(wireLabels(m, sketch, null, end, everywhere, [touching])).toEqual([]);
    expect(wireLabels(m, sketch, null, end, everywhere, [clear]).map((l) => l.text)).toEqual(['Agriliki']);
  });
});

describe('map sketch', () => {
  const rect = { x0: 0, y0: 0, x1: 10, y1: 10 };

  test('a line is cut to the rectangle, and leaving and re-entering makes two lines', () => {
    expect(clipPolyline([-5, 5, 5, 5], rect)).toEqual([[0, 5, 5, 5]]);
    expect(clipPolyline([2, 2, 8, 2], rect)).toEqual([[2, 2, 8, 2]]);
    expect(clipPolyline([-5, -5, -1, -1], rect)).toEqual([]);
    expect(clipPolyline([5, 5, 15, 5, 15, 8, 5, 8], rect)).toEqual([
      [5, 5, 10, 5],
      [10, 8, 5, 8],
    ]);
  });

  test('a line splits into its parts inside and outside a rectangle', () => {
    expect(splitPolyline([-5, 5, 15, 5], rect)).toEqual({
      inside: [[0, 5, 10, 5]],
      outside: [
        [-5, 5, 0, 5],
        [10, 5, 15, 5],
      ],
    });
    expect(splitPolyline([2, 2, 8, 2, 8, 8], rect)).toEqual({ inside: [[2, 2, 8, 2, 8, 8]], outside: [] });
  });

  test('near streets land on the grid; far ones fill the two rings around it, never the grid', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const far = wireFarRect(m);
    // The same street, from both sets of tiles, through the loop and far past it on both sides (route space).
    const street = [-5000, 250, 5500, 250];
    const sketch = wireSketch(
      m,
      lines([
        { kind: 'street', zone: 'near', xy: street },
        { kind: 'street', zone: 'far', xy: street },
        { kind: 'water', zone: 'far', xy: [50000, 50000, 60000, 60000] },
      ]),
    );
    expect(sketch.near.street).toHaveLength(1);
    const [x0, y0, x1, y1] = sketch.near.street[0];
    expect(x0).toBeCloseTo(m.ground.x0);
    expect(x1).toBeCloseTo(m.ground.x1);
    expect(y0).toBeCloseTo(0);
    expect(y1).toBeCloseTo(0);
    // Far: the two stretches between the grid and the first ring's edge; edge: the two beyond, to the map's end.
    const edge = wireEdgeRect(m);
    const ends = (ls: number[][]) => ls.map((l) => [l[0], l[2]]);
    expect(ends(sketch.far.street)).toEqual([
      [far.x0, m.ground.x0],
      [m.ground.x1, far.x1],
    ]);
    expect(ends(sketch.edge.street)).toEqual([
      [edge.x0, far.x0],
      [far.x1, edge.x1],
    ]);
    expect(sketch.far.water).toEqual([]);
    expect(sketch.edge.water).toEqual([]);
    expect(wireSketchPaths(wireView(m, BOX)(0), sketch.near).street).toMatch(/^M-?[\d.]+ -?[\d.]+L-?[\d.]+ -?[\d.]+$/);
  });

  test('over budget, the faint ring goes first, then the grid streets; water stays', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    // Lines 25 points long across the loop (route space 0..500), or in the ring south of the grid.
    const busy = (kind: SketchLine['kind'], zone: SketchLine['zone'], n: number, y0: number) =>
      Array.from({ length: n }, (_, k) => ({
        kind,
        zone,
        xy: Array.from({ length: 50 }, (_, j) => (j % 2 ? y0 + (k % 400) : 10 + j * 5)),
      }));
    const sketch = wireSketch(
      m,
      lines([
        ...busy('street', 'near', 900, 10),
        ...busy('major', 'near', 40, 10),
        ...busy('water', 'near', 10, 10),
        ...busy('major', 'far', 100, 900),
      ]),
    );
    expect(sketch.edge.major).toEqual([]);
    expect(sketch.near.street).toEqual([]);
    expect(sketch.near.major.length).toBeGreaterThan(0);
    expect(sketch.near.water.length).toBeGreaterThan(0);
  });

  test('over budget, the smallest buildings give way before the main roads out to the screen edge', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const building = (k: number): SketchLine => ({
      kind: 'building',
      zone: 'near',
      xy: [100, 100 + (k % 300), 101, 100 + (k % 300), 101, 101 + (k % 300), 100, 100 + (k % 300)],
    });
    // A main road through the loop and out across both rings, and buildings enough to push the sketch over budget.
    const road: SketchLine = { kind: 'major', zone: 'far', xy: [-5000, 250, 5500, 250] };
    const sketch = wireSketch(m, lines([...Array.from({ length: 5600 }, (_, k) => building(k)), road]));
    expect(sketch.edge.major.length).toBeGreaterThan(0);
    expect(sketch.near.building.length).toBeLessThan(5600);
  });

  test('over budget, the smallest buildings give way before the streets around the grid', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const building = (k: number): SketchLine => ({
      kind: 'building',
      zone: 'near',
      xy: [100, 100 + (k % 300), 101, 100 + (k % 300), 101, 101 + (k % 300), 100, 100 + (k % 300)],
    });
    // A street across both rings south of the grid, and buildings enough to push the sketch over budget.
    const street: SketchLine = { kind: 'street', zone: 'far', xy: [-5000, 900, 5500, 900] };
    const sketch = wireSketch(m, lines([...Array.from({ length: 5600 }, (_, k) => building(k)), street]));
    expect(sketch.far.street.length + sketch.edge.street.length).toBeGreaterThan(0);
    expect(sketch.near.building.length).toBeLessThan(5600);
  });

  test('over budget, the smallest buildings give way first and the streets stay', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    // 22,000 points of small buildings, one big one, and a street: 50 points over.
    const small = Array.from({ length: 4400 }, (_, k) => ({
      kind: 'building' as const,
      zone: 'near' as const,
      xy: [
        100,
        100 + (k % 300),
        101,
        100 + (k % 300),
        101,
        101 + (k % 300),
        100,
        100 + (k % 300),
        100,
        100 + (k % 300),
      ],
    }));
    const big: SketchLine = { kind: 'building', zone: 'near', xy: [200, 200, 300, 200, 300, 300, 200, 300, 200, 200] };
    const street: SketchLine = {
      kind: 'street',
      zone: 'near',
      xy: Array.from({ length: 90 }, (_, j) => (j % 2 ? 50 : 10 + j)),
    };
    const sketch = wireSketch(m, lines([...small, big, street]));
    expect(sketch.near.street).toHaveLength(1);
    expect(sketch.near.building.length).toBe(4400 - 10 + 1);
    expect(sketch.near.building.at(-1)![2]).toBeCloseTo(big.xy[2] - m.origin[0]);
  });

  test('a ring is cut to a rectangle and stays closed; a band cuts it into strips around the hole', () => {
    // A square from 5 to 15 over the 0..10 rectangle keeps its corner from 5 to 10.
    const square = [5, 5, 15, 5, 15, 15, 5, 15];
    const cut = clipRing(square, rect);
    const xs = cut.filter((_, k) => k % 2 === 0);
    const ys = cut.filter((_, k) => k % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([5, 10, 5, 10]);
    expect(clipRing([20, 20, 30, 20, 30, 30], rect)).toEqual([]);
    // A square over the whole band between -10..20 and 0..10 is cut to four strips, none in the hole.
    const strips = clipRingToBand([-10, -10, 20, -10, 20, 20, -10, 20], { x0: -10, y0: -10, x1: 20, y1: 20 }, rect);
    expect(strips).toHaveLength(4);
    for (const ring of strips)
      for (let k = 0; k < ring.length; k += 2) {
        const inHole = ring[k] > 0 && ring[k] < 10 && ring[k + 1] > 0 && ring[k + 1] < 10;
        expect(inHole).toBe(false);
      }
  });

  test('parks are tinted on the grid and in the rings, and their paths come closed', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const park = [100, 100, 400, 100, 400, 400, 100, 400, 100, 100];
    const sketch = wireSketch(m, {
      lines: [],
      areas: [
        { zone: 'near', xy: park },
        { zone: 'far', xy: [-3000, -3000, 3000, -3000, 3000, 3000, -3000, 3000] },
      ],
      labels: [],
    });
    expect(sketch.near.area).toHaveLength(1);
    expect(sketch.far.area).toHaveLength(4);
    expect(sketch.edge.area).toHaveLength(4);
    expect(wireSketchPaths(wireView(m, BOX)(0), sketch.near).area).toMatch(/Z$/);
  });

  test('names: only near the route, closest first, streets last, once each, spaced apart, off the route, never the header area', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const road = (text: string, x: number, y: number) => ({ kind: 'road' as const, text, x, y });
    // The loop is 500 across, so names reach 75 from it.
    const labels = wireLabels(
      m,
      {
        lines: [],
        areas: [],
        labels: [
          { kind: 'peak', text: 'Agriliki', x: -45, y: 545, ele: 557 },
          { kind: 'water', text: 'Athens', x: 250, y: 545 },
          road('Attiki Odos', 250, 540),
          road('Attiki Odos', 250, 570),
          road('On the route', 250, 0),
          { kind: 'water', text: 'Marathon Bay', x: 250, y: 620 },
          road('Athens - Thessaloniki - Evzonoi', 250, -2000),
          { kind: 'park', text: 'National Garden', x: 250, y: 250 },
          { kind: 'street', text: 'Lofou', x: 545, y: 545 },
        ],
      },
      'athens',
      wireView(m, BOX)(0),
      { x: -1e5, y: -1e5, w: 2e5, h: 2e5 },
    );
    // Attiki Odos once, at its spot nearest the route; Athens is the header's name. The bay, the far motorway
    // and the garden in the middle of the loop are too far off, and the street waits for the rest.
    expect(labels.map((l) => l.text)).toEqual(['Attiki Odos', 'Agriliki', 'Lofou']);
    expect(labels.map((l) => l.kind)).toEqual(['road', 'peak', 'street']);
  });

  test('names: the reach and how many are up to the athlete', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const everywhere = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };
    const end = wireView(m, BOX)(0);
    // The loop is 500 across: near reaches 75 from it, close 40, wide 150.
    const sketch = {
      lines: [],
      areas: [],
      labels: [
        { kind: 'water' as const, text: 'Lake', x: 250, y: 530 },
        { kind: 'park' as const, text: 'Grove', x: -50, y: -50 },
        { kind: 'road' as const, text: 'Ring Road', x: 250, y: -120 },
        { kind: 'water' as const, text: 'Bay', x: 900, y: 250 },
      ],
    };
    const names = (o: Partial<MapNames>) =>
      wireLabels(m, sketch, null, end, everywhere, [], { ...DEFAULT_MAP_NAMES, ...o }).map((l) => l.text);
    expect(names({})).toEqual(['Lake', 'Grove']);
    expect(names({ reach: 'close' })).toEqual(['Lake']);
    expect(names({ reach: 'wide' })).toEqual(['Lake', 'Grove', 'Ring Road']);
    expect(names({ reach: 'screen' })).toEqual(['Lake', 'Grove', 'Ring Road', 'Bay']);
    expect(names({ reach: 'screen', count: 2 })).toEqual(['Lake', 'Grove']);
    expect(names({ reach: 'screen', count: 0 })).toEqual([]);
  });

  test('names: small hills, names in other scripts and names on the route only when asked', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const everywhere = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };
    const end = wireView(m, BOX)(0);
    const sketch = {
      lines: [],
      areas: [],
      labels: [
        { kind: 'peak' as const, text: 'Lycabettus', x: 250, y: 545, ele: 277 },
        { kind: 'peak' as const, text: 'Unknown Hill', x: -45, y: 545 },
        { kind: 'water' as const, text: 'Ιλισσός', x: 550, y: 550 },
        { kind: 'road' as const, text: 'Main Street', x: 250, y: 0 },
      ],
    };
    const names = (o: Partial<MapNames>) =>
      wireLabels(m, sketch, null, end, everywhere, [], { ...DEFAULT_MAP_NAMES, count: 8, ...o }).map((l) => l.text);
    expect(names({})).toEqual([]);
    expect(names({ hills: true })).toEqual(['Lycabettus', 'Unknown Hill']);
    expect(names({ localScript: true })).toEqual(['Ιλισσός']);
    expect(names({ overRoute: true })).toEqual(['Main Street']);
  });

  test('names in capitals: Greek drops its accents, Latin keeps them', () => {
    expect(nameCaps('Ιλισσός')).toBe('ΙΛΙΣΣΟΣ');
    expect(nameCaps('Café du Lac')).toBe('CAFÉ DU LAC');
  });

  test('map names from storage: unknown values fall back to the defaults', () => {
    expect(validMapNames(null)).toEqual(DEFAULT_MAP_NAMES);
    expect(validMapNames({ reach: 'wide', count: 6, hills: true, localScript: 'yes', overRoute: true })).toEqual({
      ...DEFAULT_MAP_NAMES,
      reach: 'wide',
      count: 6,
      hills: true,
      overRoute: true,
    });
    expect(validMapNames({ reach: 'far', count: 5 })).toEqual(DEFAULT_MAP_NAMES);
  });

  test('the route alone sets the zoom, so it fills the box', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const v = wireView(m, BOX);
    const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    let wide = 0;
    for (let frame = 0; frame <= endFrame(30); frame += 90) {
      const p = nums(wireRoute(m, v(wireYaw(frame, 30)), 0, a.points.length - 1));
      const x = p.filter((_, k) => k % 2 === 0);
      wide = Math.max(wide, Math.max(...x) - Math.min(...x));
    }
    expect(wide).toBeGreaterThan(BOX.w * 0.85);
  });

  test('no sketch, nothing to draw', () => {
    const { a, xs, ys } = loop(20);
    const m = wireModel(a.points, xs, ys);
    const none = { street: [], major: [], water: [], green: [], building: [], area: [] };
    expect(wireSketch(m, undefined)).toEqual({ near: none, far: none, edge: none });
    expect(wireLabels(m, undefined, null, wireView(m, BOX)(0), BOX)).toEqual([]);
  });
});

describe('names picked by hand', () => {
  const { a, xs, ys } = loop(20);
  const m = wireModel(a.points, xs, ys);
  const everywhere = { x: -1e5, y: -1e5, w: 2e5, h: 2e5 };
  const end = wireView(m, BOX)(0);
  const sketch = {
    lines: [],
    areas: [],
    labels: [
      { kind: 'peak' as const, text: 'Low Hill', x: 250, y: 545, ele: 120 },
      { kind: 'water' as const, text: 'Ιλισσός', x: 550, y: 550 },
      { kind: 'water' as const, text: 'Far Bay', x: 900, y: 250 },
      { kind: 'park' as const, text: 'Athens', x: -50, y: -50 },
      { kind: 'road' as const, text: 'On Route', x: 250, y: 0 },
      // One road, a main road on one stretch and a street on another, each spot listed by two rings of tiles.
      { kind: 'street' as const, text: 'Kifisias', x: 250, y: -120 },
      { kind: 'road' as const, text: 'Kifisias', x: -120, y: 250 },
      { kind: 'road' as const, text: 'KIFISIAS', x: -120, y: 260 },
    ],
  };
  const id = (kind: SketchLabel['kind'], text: string) => nameId(kind, text);
  const all = [
    id('peak', 'Low Hill'),
    id('water', 'Ιλισσός'),
    id('water', 'Far Bay'),
    id('park', 'Athens'),
    id('road', 'On Route'),
    id('street', 'Kifisias'),
  ];

  test('every name is offered once, nearest the route first, a road of two classes as one main road', () => {
    const choices = wireNameChoices(m, sketch, end, everywhere);
    expect(choices.map((c) => c.id).sort()).toEqual([...all].sort());
    expect(choices[0].text).toBe('On Route');
    expect(choices.find((c) => c.text === 'Kifisias')?.kind).toBe('road');
    expect(choices.every((c) => c.inView)).toBe(true);
  });

  test('a pick ignores reach, count and filters, and may sit on the route when it has nowhere else', () => {
    const { labels, missed } = wirePickedLabels(m, sketch, all, end, everywhere);
    expect(missed).toEqual([]);
    expect(labels.map((l) => l.text).sort()).toEqual(
      ['Athens', 'Far Bay', 'Kifisias', 'Low Hill', 'On Route', 'Ιλισσός'].sort(),
    );
  });

  test('only the ticked names show, and none at all when none is ticked', () => {
    expect(wirePickedLabels(m, sketch, [id('park', 'Athens')], end, everywhere).labels.map((l) => l.text)).toEqual([
      'Athens',
    ]);
    expect(wirePickedLabels(m, sketch, [], end, everywhere)).toEqual({ labels: [], missed: [] });
  });

  test('a pick that cannot be placed comes back with why', () => {
    const [sx, sy] = project(end, -300, 300, 0); // the park's spot: world space is centred, y north
    const onlyPark = { x: sx - 5, y: sy - 5, w: 10, h: 10 };
    const picks = [id('water', 'Far Bay'), 'peak:GONE'];
    expect(wirePickedLabels(m, sketch, picks, end, onlyPark).missed).toEqual([
      { id: 'water:FAR BAY', text: 'Far Bay', reason: 'off-screen' },
      { id: 'peak:GONE', text: 'GONE', reason: 'not-found' },
    ]);
    expect(
      wireNameChoices(m, sketch, end, onlyPark)
        .filter((c) => c.inView)
        .map((c) => c.text),
    ).toEqual(['Athens']);
    const under = [{ x0: sx - 1, y0: sy - 1, x1: sx + 1, y1: sy + 1 }];
    expect(wirePickedLabels(m, sketch, [id('park', 'Athens')], end, onlyPark, under).missed).toEqual([
      { id: 'park:ATHENS', text: 'Athens', reason: 'no-room' },
    ]);
  });

  test('two picks never write over each other', () => {
    const twins = {
      lines: [],
      areas: [],
      labels: [
        { kind: 'peak' as const, text: 'Twin', x: 250, y: 545 },
        { kind: 'park' as const, text: 'Twin', x: 252, y: 545 },
      ],
    };
    const { labels, missed } = wirePickedLabels(m, twins, ['peak:TWIN', 'park:TWIN'], end, everywhere);
    expect(labels.map((l) => l.kind)).toEqual(['peak']);
    expect(missed).toEqual([{ id: 'park:TWIN', text: 'Twin', reason: 'no-room' }]);
  });

  test('search ignores case and accents', () => {
    expect(nameMatches('Ιλισσός', 'ιλισσοσ'.slice(0, 5))).toBe(true);
    expect(nameMatches('Café du Lac', ' cafe ')).toBe(true);
    expect(nameMatches('Café du Lac', 'bar')).toBe(false);
  });
});
