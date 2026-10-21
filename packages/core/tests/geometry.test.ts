// Route space, camera, perspective and the pieces' partial lines.

import { expect, test } from 'vite-plus/test';
import type { MapLayer, StoryMap } from '../src/map/types';
import { layerOpacities, layerTransform, routeToScreen } from '../src/story/camera';
import { partialPolyline } from '../src/story/piecesLayout';
import { dotXY, pathBetween } from '../src/story/route';
import { fitView, pathOf, project } from '../src/story/scenes/perspective';

const map: StoryMap = {
  layers: [],
  focus: [540, 960],
  full: { cx: 0, cy: 0, s: 1 },
  xs: [0, 10, null, 30, 40],
  ys: [0, 0, null, 10, 10],
  areaName: null,
};

test('pathBetween lifts the pen over hidden points', () => {
  expect(pathBetween(map, 0, 5)).toBe('M0 0L10 0M30 10L40 10');
  expect(pathBetween(map, 0, 2, [15, 2])).toBe('M0 0L10 0L15.0 2.0');
});

test('dotXY interpolates and stops at hidden points', () => {
  expect(dotXY(map, 0, 0.5)).toEqual([5, 0]);
  expect(dotXY(map, 1, 0.5)).toEqual([10, 0]);
  expect(dotXY(map, 2, 0.5)).toBeNull();
});

test('camera transforms', () => {
  expect(routeToScreen({ cx: 100, cy: 50, s: 2 }, [540, 960])).toEqual({ s: 2, tx: 340, ty: 860 });
  const layer: MapLayer = { s: 2, rect: { x: 10, y: 20, w: 100, h: 100 }, image: '', waterLabel: null };
  expect(layerTransform(layer, { cx: 0, cy: 0, s: 4 }, [0, 0])).toEqual({ r: 2, tx: 40, ty: 80 });
  const layers = [{ ...layer, s: 1 }, layer];
  expect(layerOpacities(layers, { cx: 0, cy: 0, s: 1 })).toEqual([1, 0]);
  expect(layerOpacities(layers, { cx: 0, cy: 0, s: Math.SQRT2 })[1]).toBeCloseTo(0.5);
  expect(layerOpacities(layers, { cx: 0, cy: 0, s: 3 })).toEqual([1, 1]);
});

test('perspective puts the venue centre at the screen centre it was fitted to', () => {
  const outline: [number, number][] = [
    [-50, -25],
    [50, -25],
    [50, 25],
    [-50, 25],
  ];
  const view = fitView(outline, { x: 0, y: 0, w: 1000, h: 800 }, { pitch: 0.6, dist: 200 }, [0])(0);
  const xs = outline.map(([x, y]) => project(view, x, y)[0]);
  expect(Math.min(...xs)).toBeCloseTo(1000 / 2 - (Math.max(...xs) - 1000 / 2));
  // Further away looks smaller: the far edge is narrower than the near one.
  const [nl, nr] = [project(view, -50, -25)[0], project(view, 50, -25)[0]];
  const [fl, fr] = [project(view, -50, 25)[0], project(view, 50, 25)[0]];
  expect(fr - fl).toBeLessThan(nr - nl);
  expect(pathOf(view, outline, true).endsWith('Z')).toBe(true);
});

test('partialPolyline draws the first part of a line by length', () => {
  const pts: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
  ];
  expect(partialPolyline(pts, 0)).toBe('M0 0');
  expect(partialPolyline(pts, 0.25)).toBe('M0 0L5.0 0.0');
  expect(partialPolyline(pts, 1)).toBe('M0 0L10.0 0.0L10.0 10.0');
});
