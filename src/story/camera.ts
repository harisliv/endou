import type { Camera, MapLayer } from '../map/buildMap';

/** CSS/SVG transform that maps route space to the screen for this camera. */
export function routeToScreen(cam: Camera, focus: [number, number]) {
  return { s: cam.s, tx: focus[0] - cam.cx * cam.s, ty: focus[1] - cam.cy * cam.s };
}

/** Transform that places a basemap layer's image on screen for `cam`. */
export function layerTransform(layer: MapLayer, cam: Camera, focus: [number, number]) {
  return {
    r: cam.s / layer.s,
    tx: (layer.rect.x - cam.cx) * cam.s + focus[0],
    ty: (layer.rect.y - cam.cy) * cam.s + focus[1],
  };
}

/**
 * Opacity per layer (sorted widest first). A zoomed layer fades in as the
 * camera zooms past the next wider layer, and is fully shown at its own zoom.
 */
export function layerOpacities(layers: MapLayer[], cam: Camera): number[] {
  return layers.map((l, i) => {
    if (i === 0) return 1;
    const lo = Math.log(layers[i - 1].s);
    const hi = Math.log(l.s);
    if (hi - lo < 1e-6) return 1;
    return Math.min(1, Math.max(0, (Math.log(cam.s) - lo) / (hi - lo)));
  });
}
