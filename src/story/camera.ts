import { Easing } from 'remotion';
import type { Activity } from '../model';
import type { Camera, LegCamera, MapLayer, StoryMap } from '../map/buildMap';
import { lowerBound } from '../fit/parseFit';
import { DRAW_END, INTRO_END, OUTRO_END, type Segment } from './timeline';

/** Frames a real leg takes to ease in when no transition precedes it. */
const LEG_EASE_FRAMES = 24;
const ease = Easing.inOut(Easing.cubic);

/** Centre moves linearly, zoom moves in log space so it feels even. */
export function lerpCamera(a: Camera, b: Camera, u: number): Camera {
  const k = ease(Math.min(1, Math.max(0, u)));
  return {
    cx: a.cx + (b.cx - a.cx) * k,
    cy: a.cy + (b.cy - a.cy) * k,
    s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * k),
  };
}

/**
 * Swim close-up, bike wide, run in between. Transitions carry the camera move
 * from one leg to the next; the intro flies in and the outro pulls back out.
 */
export function cameraAt(frame: number, segments: Segment[], map: StoryMap, activity: Activity): Camera {
  const cams = map.legCams;
  const legs = activity.legs;
  if (cams.length === 0) return map.full;
  const at = (leg: number | null, t: number) => (leg === null ? map.full : resolve(cams[leg], t, map, activity, leg));
  const legStart = (leg: number) => legs[leg].start;
  const legEnd = (leg: number) => legs[leg].end;

  if (frame < INTRO_END) return lerpCamera(map.full, at(0, legStart(0)), (frame - INTRO_END * 0.3) / (INTRO_END * 0.7));
  const last = legs.length - 1;
  if (frame >= DRAW_END) return lerpCamera(at(last, legEnd(last)), map.full, (frame - DRAW_END) / (OUTRO_END - DRAW_END));

  const i = Math.max(0, segments.findIndex((s) => frame < s.f1));
  const seg = segments[i];
  const u = (frame - seg.f0) / (seg.f1 - seg.f0);
  const t = seg.t0 + Math.min(1, Math.max(0, u)) * (seg.t1 - seg.t0);

  if (legs[i].kind === 'transition') {
    const prev = findLeg(legs, i, -1);
    const next = findLeg(legs, i, 1);
    return lerpCamera(at(prev, prev === null ? 0 : legEnd(prev)), at(next, next === null ? 0 : legStart(next)), u);
  }
  if (i > 0 && legs[i - 1].kind !== 'transition') {
    return lerpCamera(at(i - 1, legEnd(i - 1)), at(i, t), (frame - seg.f0) / LEG_EASE_FRAMES);
  }
  return at(i, t);
}

/** Share of the leg's duration the follow camera averages over, so it glides. */
const FOLLOW_WINDOW = 0.08;

function resolve(cam: LegCamera, t: number, map: StoryMap, activity: Activity, legIndex: number): Camera {
  if (!cam.follow) return cam;
  const leg = activity.legs[legIndex];
  const w = (leg.end - leg.start) * FOLLOW_WINDOW;
  const pts = activity.points;
  let sx = 0, sy = 0, n = 0;
  for (let k = lowerBound(pts, Math.max(leg.start, t - w)); k < pts.length && pts[k].t <= Math.min(leg.end, t + w); k++) {
    const x = map.xs[k], y = map.ys[k];
    if (x === null || y === null) continue;
    sx += x; sy += y; n++;
  }
  if (!n) return cam;
  const { x0, y0, x1, y1 } = cam.follow;
  return { cx: Math.min(x1, Math.max(x0, sx / n)), cy: Math.min(y1, Math.max(y0, sy / n)), s: cam.s };
}

function findLeg(legs: Activity['legs'], from: number, step: 1 | -1): number | null {
  for (let k = from + step; k >= 0 && k < legs.length; k += step) if (legs[k].kind !== 'transition') return k;
  return null;
}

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
