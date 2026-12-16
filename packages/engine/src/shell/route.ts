// A route line in the theme's route style: the port of ui.tsx RouteStroke, as draw-list paths.
//
//   routeStroke(theme, d, { color, width })          every style: solid, glow, outline, dashed, double, chunky, marker
//   routeStroke(theme, d, { color, width, flash })   the white flash as a piece lands, 0..1, over the core
//   routeStroke(theme, d, { color, width, unit })    widths and dashes × unit: inside a group scaled by s, pass
//                                                    unit 1 / s for SVG's non-scaling-stroke (ui.tsx scaleFree)
//
// It returns plain path nodes, bottom to top, with no group: put them in a group of your own for an opacity or a
// transform (pieces that fade in, a route that moves). Each SVG `stroke-opacity` becomes the colour's own alpha,
// which looks the same: every SVG path is stroked as one shape, and so is every draw-list path.
//
// The draw list has no dashes (PORTING.md), so the dashed style's line is cut into dash segments with shapes.ts
// `dashPath`, the way Skia cuts SVG's stroke-dasharray: the pattern starts again at each subpath (each M), and
// a dash that runs round a corner keeps the corner.

import { alpha, casing, mix, type Theme } from '@endou/core/story/themes';
import type { Node } from '../drawlist';
import { dashPath } from '../shapes';

/** The flash a piece lands with is white on every theme (ui.tsx RouteStroke). */
const FLASH = '#ffffff';

export type RouteStrokeOptions = {
  /** The line's colour: a hex colour, or rgba() (a rest split's dimmed ink). */
  color: string;
  /** The core line's width; every style's other strokes are multiples of it. */
  width: number;
  /** 0..1 white flash over the core, as a piece lands. */
  flash?: number;
  /** Multiplies every width and dash length: 1 / the enclosing groups' scale keeps them in screen pixels. */
  unit?: number;
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGBA = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;

/**
 * A colour at `a` of its own strength: SVG's stroke-opacity over its stroke colour. Takes a hex colour or rgba().
 */
export function withAlpha(color: string, a: number): string {
  if (a >= 1) return color;
  if (HEX.test(color)) return alpha(color, a);
  const m = RGBA.exec(color);
  if (!m) throw new Error(`withAlpha: "${color}" is not a hex or rgba() colour`);
  const own = m[4] === undefined ? 1 : +m[4];
  return `rgba(${m[1]},${m[2]},${m[3]},${Math.round(own * a * 1000) / 1000})`;
}

/**
 * One route path drawn in the theme's route style (ui.tsx RouteStroke). `width` is the core line. Returns
 * the paths bottom to top; nothing when `d` is empty.
 */
export function routeStroke(t: Theme, d: string, { color, width, flash = 0, unit = 1 }: RouteStrokeOptions): Node[] {
  if (!d) return [];
  const w = width * unit;
  const line = (stroke: string, sw: number): Node => ({
    type: 'path',
    d,
    stroke,
    width: sw,
    cap: 'round',
    join: 'round',
  });
  const under = casing(t);
  const out: Node[] = [];
  switch (t.route) {
    case 'glow':
      out.push(line(withAlpha(color, 0.1), w * 4.4), line(withAlpha(color, 0.22), w * 2.6), line(color, w));
      // ui.tsx mixes the colour with white for the highlight; for a colour mix() cannot read (a rest split's
      // rgba) that gives an invalid colour, which SVG leaves unpainted, so there is no highlight.
      if (HEX.test(color)) out.push(line(withAlpha(mix(color, FLASH, 0.7), 0.9), Math.max(2 * unit, w * 0.32)));
      break;
    case 'outline':
      out.push(line(t.ink, w * 1.9), line(color, w));
      break;
    case 'dashed':
      out.push(line(withAlpha(color, 0.22), w * 0.9), {
        type: 'path',
        d: dashPath(d, [w * 1.6, w * 1.5]),
        stroke: color,
        width: w,
        cap: 'round',
        join: 'round',
      });
      break;
    case 'double':
      out.push(line(under, w * 2.6), line(color, w * 1.8), line(t.bg, w * 0.55));
      break;
    case 'chunky':
      out.push(line(under, w * 2.8), line(color, w * 1.75));
      break;
    case 'marker':
      out.push(line(withAlpha(color, 0.8), w * 2));
      break;
    default:
      out.push(line(under, w * 2), line(color, w));
  }
  if (flash > 0) out.push(line(withAlpha(FLASH, flash), w));
  return out;
}
