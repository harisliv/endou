// Shapes the map builder (packages/story) produces and the story layout code reads.

export type WaterLabel = { text: string; x: number; y: number; fontSize: number };

/**
 * A view onto the route. Positions are in "route space": the pixel space of the
 * whole-route view. On screen, p maps to (p - c) * s + focus.
 */
export type Camera = { cx: number; cy: number; s: number };

/** Route-space rectangle. */
export type Rect = { x: number; y: number; w: number; h: number };

/**
 * A basemap drawn at zoom `s` for the route-space area `rect`, so zoomed-in
 * views stay sharp. Its image is rect.w·s × rect.h·s pixels.
 */
export type MapLayer = { s: number; rect: Rect; image: string; waterLabel: WaterLabel | null };

/**
 * A street or a water edge for the wireframe's ground, as a thin route-space polyline:
 * flat x, y pairs. Major roads draw a little stronger than streets. `near` lines come from detailed
 * tiles around the route and draw on its grid; `far` ones from coarser tiles around that, drawn faintly.
 */
export type SketchLine = { kind: 'street' | 'major' | 'water'; zone: 'near' | 'far'; xy: number[] };

export type StoryMap = {
  /** Sorted from widest (s = 1) to most zoomed in. */
  layers: MapLayer[];
  /** Screen point the camera centre is drawn at. */
  focus: [number, number];
  /** The whole-route view. */
  full: Camera;
  /** Route-space x/y per activity point; null when there is no GPS or the point is trimmed. */
  xs: (number | null)[];
  ys: (number | null)[];
  areaName: string | null;
  /** Streets and water around the route as lines, when the story asked for a sketch (the wireframe). */
  sketch?: SketchLine[];
};
