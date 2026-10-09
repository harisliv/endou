import { geoMercator } from 'd3-geo';
import type { Activity } from '../model';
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
};

export type WaterLabel = { text: string; x: number; y: number; fontSize: number };

export type StoryMap = {
  /** Static basemap as an SVG data URI (water, parks, main roads). */
  basemap: string;
  /** Projected x/y per activity point; null when there is no GPS or the point is trimmed. */
  xs: (number | null)[];
  ys: (number | null)[];
  areaName: string | null;
  waterLabel: WaterLabel | null;
};

const MAP_COLORS = {
  land: '#0e131d',
  water: '#0f2740',
  park: '#11261d',
  road: '#273244',
  roadMajor: '#313d52',
};

const ROADS: Record<string, { width: number; color: string; minZoom: number }> = {
  motorway: { width: 7, color: MAP_COLORS.roadMajor, minZoom: 0 },
  trunk: { width: 6, color: MAP_COLORS.roadMajor, minZoom: 0 },
  primary: { width: 4.5, color: MAP_COLORS.road, minZoom: 0 },
  secondary: { width: 3.2, color: MAP_COLORS.road, minZoom: 11 },
  tertiary: { width: 2.2, color: MAP_COLORS.road, minZoom: 13 },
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
  const visible = activity.points.map(
    (p) => p.lat !== null && p.lon !== null && p.dist >= opts.trimMeters && p.dist <= total - opts.trimMeters,
  );
  const coords: LonLat[] = activity.points.filter((_, i) => visible[i]).map((p) => [p.lon!, p.lat!]);
  if (coords.length < 2) {
    return { basemap: '', xs: activity.points.map(() => null), ys: activity.points.map(() => null), areaName: null, waterLabel: null };
  }

  const projection = geoMercator().fitExtent(opts.routeBox, { type: 'MultiPoint', coordinates: coords });
  const project = (c: LonLat) => projection(c) as [number, number];

  const xs: (number | null)[] = [];
  const ys: (number | null)[] = [];
  activity.points.forEach((p, i) => {
    if (!visible[i]) {
      xs.push(null);
      ys.push(null);
      return;
    }
    const [x, y] = project([p.lon!, p.lat!]);
    xs.push(round(x));
    ys.push(round(y));
  });

  const [west, north] = projection.invert!([0, 0])!;
  const [east, south] = projection.invert!([opts.width, opts.height])!;
  const cardBBox: BBox = { west, south, east, north };

  // d3 mercator: world width in px = 2π·scale. Vector tiles are designed for 512 px.
  const preferredZoom = Math.log2((2 * Math.PI * projection.scale()) / 512) + 0.5;
  const z = pickZoom(cardBBox, preferredZoom);
  const tiles = tilesForBBox(cardBBox, z);

  // Large water bodies and town names often only appear in lower-zoom tiles.
  const center = projection.invert!([(opts.routeBox[0][0] + opts.routeBox[1][0]) / 2, (opts.routeBox[0][1] + opts.routeBox[1][1]) / 2])!;
  const labelZ = Math.min(z, 11);
  const labelTiles = [-1, 0, 1].flatMap((dx) =>
    [-1, 0, 1].map((dy) => ({
      x: Math.floor(lonToTileX(center[0], labelZ)) + dx,
      y: Math.floor(latToTileY(center[1], labelZ)) + dy,
      z: labelZ,
    })),
  );

  const [features, labelFeatures] = await Promise.all([
    fetchTiles(tiles),
    labelZ === z ? Promise.resolve([] as TileFeature[]) : fetchTiles(labelTiles),
  ]);
  const allLabels = [...features, ...labelFeatures];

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
    `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${opts.height}" viewBox="0 0 ${opts.width} ${opts.height}">`,
    `<rect width="100%" height="100%" fill="${MAP_COLORS.land}"/>`,
    `<path fill="${MAP_COLORS.park}" fill-rule="nonzero" d="${parks.join('')}"/>`,
    `<path fill="${MAP_COLORS.water}" fill-rule="nonzero" d="${water.join('')}"/>`,
    ...roads.map(
      (r) => `<path fill="none" stroke="${r.style.color}" stroke-width="${r.style.width}" stroke-linecap="round" stroke-linejoin="round" d="${r.d}"/>`,
    ),
    `</svg>`,
  ].join('');

  return {
    basemap: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    xs,
    ys,
    areaName: opts.areaLevel === 'hidden' ? null : pickArea(allLabels, center as LonLat, opts.areaLevel),
    waterLabel: placeWaterLabel(pickWaterName(allLabels, center as LonLat), water.join(''), xs, ys, opts),
  };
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
  opts: MapOptions,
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
