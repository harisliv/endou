// shell/route.ts: every route style the themes use, as ui.tsx RouteStroke draws it, and dashes as SVG cuts them.

import { describe, expect, test } from 'vite-plus/test';
import { THEMES, type RouteStyle, type Theme } from '@endou/core/story/themes';
import type { Path } from '../src/drawlist';
import { dashPath, nonFinite, routeStroke, withAlpha } from '../src/shell';

const ROUTE_THEMES = [...THEMES.run, ...THEMES.bike, ...THEMES.swim];
const BY_STYLE = new Map<RouteStyle, Theme>(ROUTE_THEMES.map((t) => [t.route, t]));
const D = 'M100 100L400 100L400 500M600 600L700 700';

/** How many strokes each style draws, and their widths as multiples of the core width (ui.tsx RouteStroke). */
const WIDTHS: Record<RouteStyle, number[]> = {
  solid: [2, 1],
  glow: [4.4, 2.6, 1, 0.32],
  outline: [1.9, 1],
  dashed: [0.9, 1],
  double: [2.6, 1.8, 0.55],
  chunky: [2.8, 1.75],
  marker: [2],
};

describe('routeStroke', () => {
  test('the themes use every style', () => {
    expect([...BY_STYLE.keys()].sort()).toEqual(Object.keys(WIDTHS).sort());
  });

  test.each([...BY_STYLE].map(([style, t]) => [style, t] as [RouteStyle, Theme]))(
    'the %s style draws its strokes at ui.tsx widths, round and finite',
    (style, t) => {
      const nodes = routeStroke(t, D, { color: '#ff5d73', width: 10 }) as Path[];
      expect(nodes.map((n) => +(n.width! / 10).toFixed(2))).toEqual(WIDTHS[style]);
      for (const n of nodes) {
        expect(n.type).toBe('path');
        expect(n.cap).toBe('round');
        expect(n.join).toBe('round');
        expect(n.fill).toBeUndefined();
      }
      expect(nonFinite(nodes)).toBe(0);
    },
  );

  test('unit keeps strokes in screen pixels inside a scaled group, dashes too', () => {
    const t = BY_STYLE.get('dashed')!;
    const plain = routeStroke(t, D, { color: '#ff5d73', width: 10 }) as Path[];
    const half = routeStroke(t, D, { color: '#ff5d73', width: 10, unit: 0.5 }) as Path[];
    expect(half.map((n) => n.width)).toEqual(plain.map((n) => n.width! / 2));
    expect(half[1].d).toBe(dashPath(D, 8, 7.5));
  });

  test('the flash is white over the core, at its strength', () => {
    const t = BY_STYLE.get('solid')!;
    const nodes = routeStroke(t, D, { color: '#ff5d73', width: 10, flash: 0.4 }) as Path[];
    expect(nodes.at(-1)).toMatchObject({ stroke: 'rgba(255,255,255,0.4)', width: 10 });
    expect(routeStroke(t, D, { color: '#ff5d73', width: 10, flash: 0 })).toHaveLength(2);
  });

  test('a dimmed rgba colour multiplies its own alpha; glow draws no highlight for it, as SVG cannot paint it', () => {
    expect(withAlpha('rgba(255,255,255,0.4)', 0.5)).toBe('rgba(255,255,255,0.2)');
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255,0,0,0.5)');
    const glow = routeStroke(BY_STYLE.get('glow')!, D, { color: 'rgba(255,255,255,0.4)', width: 10 }) as Path[];
    expect(glow.map((n) => n.stroke)).toEqual([
      'rgba(255,255,255,0.04)',
      'rgba(255,255,255,0.088)',
      'rgba(255,255,255,0.4)',
    ]);
  });

  test('an empty path draws nothing', () => {
    expect(routeStroke(BY_STYLE.get('glow')!, '', { color: '#ff5d73', width: 10 })).toEqual([]);
  });
});

describe('dashPath', () => {
  test('cuts a straight line as stroke-dasharray does, a dash first', () => {
    expect(dashPath('M0 0L100 0', 16, 15)).toBe('M0 0L16 0M31 0L47 0M62 0L78 0M93 0L100 0');
  });

  test('a dash that runs round a corner keeps the corner', () => {
    expect(dashPath('M0 0L10 0L10 10', 16, 4)).toBe('M0 0L10 0L10 6');
  });

  test('each subpath starts the pattern again', () => {
    expect(dashPath('M0 0L20 0M0 10L20 10', 16, 15)).toBe('M0 0L16 0M0 10L16 10');
  });

  test('a closed path dashes its closing side', () => {
    expect(dashPath('M0 0L10 0L10 10Z', 25, 100)).toBe('M0 0L10 0L10 10L6.46 6.46');
  });
});
