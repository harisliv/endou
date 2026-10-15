import { geoMercator } from 'd3-geo';
import type { Activity } from '../model';
import type { MapColors } from '../story/themes';
import { fetchTiles, latToTileY, lonToTileX, pickZoom, tilesForBBox, type BBox, type LonLat, type TileFeature } from './tiles';

export type AreaLevel = 'city' | 'neighbourhood' | 'hidden';

export type MapOptions = {
  width: number;
  height: number;
  /** Rectangle the route is fitted into: [[x0, y0], [x1, y1]]. */
  routeBox: [[number, number], [number, number]];
  /** Rectangle where a water label may be placed (avoid UI panels). */
  labelBox: [[number, number], [number, number]];
  areaLevel: AreaLevel;
  /** Metres hidden at the start and end of the route. */
  trimMeters: number;
  /** False skips drawing the street map; only the route projection and place name are built. */
  basemap?: boolean;
  colors?: MapColors;
};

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
};

const DEFAULT_COLORS: MapColors = {
  land: '#0e131d',
  water: '#0f2740',
  park: '#11261d',
  road: '#273244',
  roadMajor: '#313d52',
};

const ROADS: Record<string, { width: number; major: boolean; minZoom: number }> = {
  motorway: { width: 7, major: true, minZoom: 0 },
  trunk: { width: 6, major: true, minZoom: 0 },
  primary: { width: 4.5, major: false, minZoom: 0 },
  secondary: { width: 3.2, major: false, minZoom: 11 },
  tertiary: { width: 2.2, major: false, minZoom: 13 },
};
const GREEN_LANDCOVER = new Set(['wood', 'grass']);
// Tried in order: a nearby gulf beats a nearby strait, which beats a lake.
const WATER_LABEL_TIERS: { classes: string[]; maxDistance: number }[] = [
  { classes: ['bay', 'gulf', 'sea', 'ocean'], maxDistance: 0.5 },
  { classes: ['strait'], maxDistance: 0.15 },
  { classes: ['lake', 'lagoon'], maxDistance: 0.05 },
];
const PLACE_CLASSES: Record<Exclude<AreaLevel, 'hidden'>, string[]> = {
  city: ['city', 'town', 'village'],
  neighbourhood: ['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet', 'town', 'city'],
};

export async function buildStoryMap(activity: Activity, opts: MapOptions): Promise<StoryMap> {
  const total = activity.points[activity.points.length - 1]?.dist ?? 0;
  // Trimming hides home; a swim cannot reveal it, so swim points are never trimmed.
  const isSwim = new Uint8Array(activity.points.length);
  for (const leg of activity.legs) if (leg.kind === 'swim') isSwim.fill(1, leg.firstPoint, leg.lastPoint);
  const visible = activity.points.map(
    (p, i) => p.lat !== null && p.lon !== null && (isSwim[i] === 1 || (p.dist >= opts.trimMeters && p.dist <= total - opts.trimMeters)),
  );
  const coords: LonLat[] = activity.points.filter((_, i) => visible[i]).map((p) => [p.lon!, p.lat!]);
  const focus: [number, number] = [(opts.routeBox[0][0] + opts.routeBox[1][0]) / 2, (opts.routeBox[0][1] + opts.routeBox[1][1]) / 2];
  const full: Camera = { cx: focus[0], cy: focus[1], s: 1 };
  if (coords.length < 2) {
    const nulls = activity.points.map(() => null);
    return { layers: [], focus, full, xs: nulls, ys: nulls, areaName: null };
  }

  const master = geoMercator().fitExtent(opts.routeBox, { type: 'MultiPoint', coordinates: coords });
  const xs: (number | null)[] = [];
  const ys: (number | null)[] = [];
  activity.points.forEach((p, i) => {
    if (!visible[i]) {
      xs.push(null);
      ys.push(null);
      return;
    }
    const [x, y] = master([p.lon!, p.lat!]) as [number, number];
    xs.push(Math.round(x * 100) / 100);
    ys.push(Math.round(y * 100) / 100);
  });

  const layerSpecs: { s: number; rect: Rect }[] = opts.basemap === false ? [] : [{ s: 1, rect: viewRect(full, focus, opts) }];

  // Large water bodies and town names often only appear in lower-zoom tiles.
  const center = master.invert!(focus)! as LonLat;
  const labelZ = 11;
  const labelTiles = [-1, 0, 1].flatMap((dx) =>
    [-1, 0, 1].map((dy) => ({ x: Math.floor(lonToTileX(center[0], labelZ)) + dx, y: Math.floor(latToTileY(center[1], labelZ)) + dy, z: labelZ })),
  );
  const labelFeatures = await fetchTiles(labelTiles);
  const waterName = pickWaterName(labelFeatures, center);

  const layers = await Promise.all(
    layerSpecs.map(async ({ s: zoom, rect }) => {
      // Same mercator as the master view, scaled to this layer: pixel q = (p - rect origin) · zoom.
      const [tx, ty] = master.translate();
      const projection = geoMercator()
        .scale(master.scale() * zoom)
        .translate([(tx - rect.x) * zoom, (ty - rect.y) * zoom]);
      const width = Math.round(rect.w * zoom);
      const height = Math.round(rect.h * zoom);
      const { image, waterPath, features } = await drawBasemap(projection, width, height, opts.colors ?? DEFAULT_COLORS);
      // Whole-route layer: keep the label between the panels. Zoomed layers: anywhere.
      const labelBox: [[number, number], [number, number]] = zoom === 1 ? opts.labelBox : [[0, 0], [width, height]];
      const waterLabel = placeWaterLabel(
        waterName,
        waterPath,
        xs.map((x) => (x === null ? null : (x - rect.x) * zoom)),
        ys.map((y) => (y === null ? null : (y - rect.y) * zoom)),
        { width, height, labelBox },
      );
      return { layer: { s: zoom, rect, image, waterLabel } satisfies MapLayer, features };
    }),
  );

  const allLabels = [...(layers[0]?.features ?? []), ...labelFeatures];
  return {
    layers: layers.map((l) => l.layer).sort((a, b) => a.s - b.s),
    focus,
    full,
    xs,
    ys,
    areaName: opts.areaLevel === 'hidden' ? null : pickArea(allLabels, center, opts.areaLevel),
  };
}

/** Route-space area a static camera sees. */
function viewRect(cam: Camera, focus: [number, number], opts: MapOptions): Rect {
  return { x: cam.cx - focus[0] / cam.s, y: cam.cy - focus[1] / cam.s, w: opts.width / cam.s, h: opts.height / cam.s };
}

async function drawBasemap(projection: ReturnType<typeof geoMercator>, width: number, height: number, colors: MapColors) {
  const project = (c: LonLat) => projection(c) as [number, number];
  const [west, north] = projection.invert!([0, 0])!;
  const [east, south] = projection.invert!([width, height])!;
  const cardBBox: BBox = { west, south, east, north };

  // d3 mercator: world width in px = 2π·scale. Vector tiles are designed for 512 px.
  const preferredZoom = Math.log2((2 * Math.PI * projection.scale()) / 512) + 0.5;
  const z = pickZoom(cardBBox, preferredZoom);
  const features = await fetchTiles(tilesForBBox(cardBBox, z));

  const water: string[] = [];
  const parks: string[] = [];
  const roads: { d: string; style: (typeof ROADS)[string] }[] = [];
  for (const f of features) {
    if (f.type === 3 && f.layer === 'water') water.push(polygonPath(f, project));
    else if (f.type === 3 && (f.layer === 'park' || (f.layer === 'landcover' && GREEN_LANDCOVER.has(String(f.props.class)))))
      parks.push(polygonPath(f, project));
    else if (f.type === 2 && f.layer === 'transportation') {
      const style = ROADS[String(f.props.class)];
      if (style && z >= style.minZoom && f.props.brunnel !== 'tunnel') roads.push({ d: linePath(f, project), style });
    }
  }
  roads.sort((a, b) => a.style.width - b.style.width);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="${colors.land}"/>`,
    `<path fill="${colors.park}" fill-rule="nonzero" d="${parks.join('')}"/>`,
    `<path fill="${colors.water}" fill-rule="nonzero" d="${water.join('')}"/>`,
    ...roads.map(
      (r) => `<path fill="none" stroke="${r.style.major ? colors.roadMajor : colors.road}" stroke-width="${r.style.width}" stroke-linecap="round" stroke-linejoin="round" d="${r.d}"/>`,
    ),
    `</svg>`,
  ].join('');

  return { image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, waterPath: water.join(''), features };
}

const round = (v: number) => Math.round(v * 10) / 10;

function polygonPath(f: TileFeature, project: (c: LonLat) => [number, number]) {
  return f.geometry.map((ring) => ringPath(ring, project) + 'Z').join('');
}
function linePath(f: TileFeature, project: (c: LonLat) => [number, number]) {
  return f.geometry.map((line) => ringPath(line, project)).join('');
}
function ringPath(ring: LonLat[], project: (c: LonLat) => [number, number]) {
  return ring
    .map((c, i) => {
      const [x, y] = project(c);
      return `${i === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`;
    })
    .join('');
}

// Latin-script names only, so the story reads the same for everyone.
const nameOf = (f: TileFeature) => String(f.props['name:en'] ?? f.props['name:latin'] ?? '').trim();

function geoDistance(a: LonLat, b: LonLat) {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * k, a[1] - b[1]);
}

function nearestNamed(features: TileFeature[], center: LonLat, accept: (f: TileFeature) => boolean) {
  let best: { name: string; d: number } | null = null;
  for (const f of features) {
    if (!accept(f)) continue;
    const name = nameOf(f);
    const at = f.geometry[0]?.[0];
    if (!name || !at) continue;
    const d = geoDistance(at, center);
    if (!best || d < best.d) best = { name, d };
  }
  return best;
}

function pickArea(features: TileFeature[], center: LonLat, level: Exclude<AreaLevel, 'hidden'>): string | null {
  for (const cls of PLACE_CLASSES[level]) {
    const hit = nearestNamed(features, center, (f) => f.layer === 'place' && f.props.class === cls);
    // ~0.15° ≈ 15 km: farther than that the name is not really "where" the activity was.
    if (hit && hit.d < 0.15) return hit.name;
  }
  return null;
}

function pickWaterName(features: TileFeature[], center: LonLat): string | null {
  for (const tier of WATER_LABEL_TIERS) {
    const hit = nearestNamed(features, center, (f) => f.layer === 'water_name' && tier.classes.includes(String(f.props.class)));
    if (hit && hit.d < tier.maxDistance) return hit.name;
  }
  return null;
}

/** Finds an open patch of water, away from the route, big enough for the label. */
function placeWaterLabel(
  text: string | null,
  waterPath: string,
  xs: (number | null)[],
  ys: (number | null)[],
  opts: { width: number; height: number; labelBox: [[number, number], [number, number]] },
): WaterLabel | null {
  if (!text || !waterPath || typeof document === 'undefined') return null;
  const cell = 12;
  const cols = Math.ceil(opts.width / cell);
  const rows = Math.ceil(opts.height / cell);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  const water = new Path2D(waterPath);

  // blocked[r][c] = 1 when the cell is land, near the route, or outside the label box.
  const blocked = new Uint8Array(cols * rows);
  const [[lx0, ly0], [lx1, ly1]] = opts.labelBox;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cell + cell / 2;
      const y = r * cell + cell / 2;
      const inBox = x >= lx0 && x <= lx1 && y >= ly0 && y <= ly1;
      blocked[r * cols + c] = inBox && ctx.isPointInPath(water, x, y, 'nonzero') ? 0 : 1;
    }
  }
  const routeClearance = 3; // cells
  for (let i = 0; i < xs.length; i += 2) {
    const x = xs[i];
    const y = ys[i];
    if (x === null || y === null) continue;
    const c0 = Math.floor(x / cell);
    const r0 = Math.floor(y / cell);
    for (let r = r0 - routeClearance; r <= r0 + routeClearance; r++)
      for (let c = c0 - routeClearance; c <= c0 + routeClearance; c++)
        if (r >= 0 && r < rows && c >= 0 && c < cols) blocked[r * cols + c] = 1;
  }

  // 2D prefix sum for O(1) "any blocked cell in rectangle" checks.
  const sum = new Int32Array((cols + 1) * (rows + 1));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      sum[(r + 1) * (cols + 1) + c + 1] =
        blocked[r * cols + c] + sum[r * (cols + 1) + c + 1] + sum[(r + 1) * (cols + 1) + c] - sum[r * (cols + 1) + c];
  const rectBlocked = (r0: number, c0: number, h: number, w: number) =>
    sum[(r0 + h) * (cols + 1) + c0 + w] - sum[r0 * (cols + 1) + c0 + w] - sum[(r0 + h) * (cols + 1) + c0] + sum[r0 * (cols + 1) + c0];

  const label = text.toUpperCase();
  for (const fontSize of [34, 28, 22]) {
    // Uppercase italic with 0.3em tracking: about 0.95em per character.
    const w = Math.ceil((label.length * fontSize * 0.95 + 40) / cell);
    const h = Math.ceil((fontSize * 2.4) / cell);
    let best: { r: number; c: number; score: number } | null = null;
    for (let r = 0; r + h <= rows; r++) {
      for (let c = 0; c + w <= cols; c++) {
        if (rectBlocked(r, c, h, w) > 0) continue;
        // Prefer spots close to the middle of the label box.
        const cx = (c + w / 2) * cell - (lx0 + lx1) / 2;
        const cy = (r + h / 2) * cell - (ly0 + ly1) / 2;
        const score = -Math.hypot(cx, cy * 0.6);
        if (!best || score > best.score) best = { r, c, score };
      }
    }
    if (best) return { text: label, x: (best.c + w / 2) * cell, y: (best.r + h / 2) * cell, fontSize };
  }
  return null;
}
