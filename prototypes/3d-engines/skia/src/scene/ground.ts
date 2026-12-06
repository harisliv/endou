// The map sketch. The ground is a plane, so its projection is one 3×3 matrix: the paths are built once,
// in world units, and Skia does the perspective every frame.
import { wireLabels, type SketchLayer } from '../../../../../packages/core/src/story/wire';
import { project, type View } from '../../../../../packages/core/src/story/scenes/perspective';
import { nameCaps } from '../../../../../packages/core/src/story/mapNames';
import type { Kit } from './kit';
import { clamp, col } from './kit';
import type { Palette } from './palette';
import type { SkCanvas, SkPath } from './sk';
import type { World } from './world';

/** World x/y on the ground → screen, as `perspective.project` with z = 0, row-major. */
export function groundMatrix(v: View): number[] {
  const c = Math.cos(v.yaw);
  const s = Math.sin(v.yaw);
  const cp = Math.cos(v.pitch);
  const sp = Math.sin(v.pitch);
  const f = v.focal;
  const wx = cp * s;
  const wy = cp * c;
  return [v.cx * wx + f * c, v.cx * wy - f * s, v.cx * v.dist, v.cy * wx - f * sp * s, v.cy * wy - f * sp * c, v.cy * v.dist, wx, wy, v.dist];
}

export function createGround(kit: Kit, world: World, pal: Palette) {
  const { Skia } = kit;
  const lines = (list: number[][], close = false): SkPath => {
    const b = Skia.PathBuilder.Make();
    for (const l of list) {
      b.moveTo(l[0], l[1]);
      for (let k = 2; k < l.length; k += 2) b.lineTo(l[k], l[k + 1]);
      if (close) b.close();
    }
    return b.detach();
  };
  const layerPaths = (l: SketchLayer) => ({
    area: lines(l.area, true), green: lines(l.green), building: lines(l.building),
    street: lines(l.street), major: lines(l.major), water: lines(l.water),
  });
  const rings = (['edge', 'far', 'near'] as const).map((ring) => ({
    paths: layerPaths(world.sketch[ring]),
    a: ring === 'near' ? 1 : ring === 'far' ? 0.55 : 0.34,
  }));
  const g = world.model.ground;
  const grid: number[][] = [];
  for (let x = g.x0; x <= g.x1 + 1e-6; x += g.step) grid.push([x, g.y0, x, g.y1]);
  for (let y = g.y0; y <= g.y1 + 1e-6; y += g.step) grid.push([g.x0, y, g.x1, y]);
  const gridPath = lines(grid);

  /** World units per screen pixel near the middle of the ground. */
  const px = 1 / world.focal0;
  const lineP = kit.stroke(pal.line, 1);
  const fillP = kit.paint(pal.green);
  const glowP = kit.stroke(pal.water, 1);
  glowP.setMaskFilter(kit.blur(4 * px));

  function draw(canvas: SkCanvas, v: View, alpha: number) {
    canvas.save();
    canvas.concat(Skia.Matrix(groundMatrix(v)));
    lineP.setColor(col(pal.line, 0.07 * alpha));
    lineP.setStrokeWidth(px);
    canvas.drawPath(gridPath, lineP);
    for (const { paths, a } of rings) {
      fillP.setColor(col(pal.green, 0.13 * a * alpha));
      canvas.drawPath(paths.area, fillP);
      const at = (path: SkPath, color: string, width: number, o: number) => {
        lineP.setColor(col(color, o * a * alpha));
        lineP.setStrokeWidth(width * px);
        canvas.drawPath(path, lineP);
      };
      at(paths.green, pal.green, 1.2, 0.4);
      at(paths.building, pal.line, 1, 0.22);
      at(paths.street, pal.line, 1.4, 0.3);
      at(paths.major, pal.line, 3, 0.48);
      glowP.setColor(col(pal.water, 0.45 * a * alpha));
      glowP.setStrokeWidth(7 * px);
      canvas.drawPath(paths.water, glowP);
      at(paths.water, pal.water, 2.6, 0.9);
    }
    canvas.restore();
  }

  function labels(canvas: SkCanvas, v: View, alpha: number, card: number) {
    for (const l of world.labels) {
      const [x, y] = project(v, l.at[0], l.at[1], 0);
      const water = l.kind === 'water';
      kit.text(canvas, nameCaps(l.text), x, y, {
        size: 23, weight: 'semi', align: 'center', track: 0.16,
        // Names fade out before they slide under the header.
        color: water ? pal.water : '#ffffff', alpha: alpha * clamp((y - 480) / 60) * (1 - card * clamp((y - 980) / 40)) * (water ? 0.95 : 0.72), halo: pal.ground,
      });
    }
  }

  return { draw, labels };
}
