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
 * A line for the wireframe's ground, as a thin route-space polyline: flat x, y pairs. Major roads draw a
 * little stronger than streets; `green` is the edge of a park or wood, `building` a building's outline.
 * `near` lines come from detailed tiles around the route and draw on its grid; `far` ones from coarser
 * tiles around that, drawn faintly.
 */
export type SketchLine = {
  kind: 'street' | 'major' | 'water' | 'green' | 'building';
  zone: 'near' | 'far';
  xy: number[];
};

/** A park or wood to tint on the wireframe's ground: one closed route-space ring, flat x, y pairs. */
export type SketchArea = { zone: 'near' | 'far'; xy: number[] };

/**
 * A name on the sketch: a mountain, a park or forest, water, a main road, or a street (only where none of the
 * others fit), at a route-space point where the tiles put it. A road or river has a point every so often along
 * it, so its name can sit where it is clear.
 */
export type SketchLabel = {
  kind: 'peak' | 'park' | 'water' | 'road' | 'street';
  text: string;
  x: number;
  y: number;
  /** A peak's height in metres, when the map has it. */
  ele?: number;
};

/** The map around the route for the wireframe: lines, tinted areas and names. */
export type Sketch = { lines: SketchLine[]; areas: SketchArea[]; labels: SketchLabel[] };

export type AtlasMap = {
  /** Paths on one disc, in the same centred, north-up coordinates as its Prism ribbon. */
  water: number[][];
  parks: number[][];
  streets: number[][];
  roads: number[][];
  highways: number[][];
  rivers: number[][];
};

export type StoryMap = {
  /** One map per discipline in activity order. A fully hidden track gets no map. */
  atlas?: (AtlasMap | null)[];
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
  /** Streets, water, green, buildings and names around the route, when the story asked for a sketch (the wireframe). */
  sketch?: Sketch;
};
