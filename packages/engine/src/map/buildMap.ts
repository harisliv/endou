import { geoMercator } from 'd3-geo';
import type { Activity } from '@endou/core/model';
import { LATIN } from '@endou/core/story/mapNames';
import type { MapColors } from '@endou/core/story/themes';
import {
  fetchTiles,
  latToTileY,
  lonToTileX,
  pickZoom,
  tilesForBBox,
  type BBox,
  type LonLat,
  type TileFeature,
} from './tiles';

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
  /** Point index range (end exclusive) fitted into routeBox; points outside it may run off screen. Default all. */
  fit?: [number, number];
  /** False skips drawing the street map; only the route projection and place name are built. */
  basemap?: boolean;
  /**
   * Also collect the streets and water around the route as thin lines (`StoryMap.sketch`), for the wireframe,
   * out to `cover`: the route-space area its screen shows, given the route's projected points.
   */
  sketch?: { cover: (xs: (number | null)[], ys: (number | null)[]) => Rect };
  colors?: MapColors;
  /** Fades the map out beyond this rectangle, over `feather` pixels, so it can float on the background. */
  fade?: { box: [[number, number], [number, number]]; feather: number };
};

// The shapes live in core so the story layout code there can read them.
export type { Camera, MapLayer, Rect, Sketch, SketchLine, StoryMap, WaterLabel } from '@endou/core/map/types';
import type {
  Camera,
  MapLayer,
  Rect,
  Sketch,
  SketchArea,
  SketchLabel,
  SketchLine,
  StoryMap,
  WaterLabel,
} from '@endou/core/map/types';

const DEFAULT_COLORS: MapColors = {
  land: '#1a1e25',
  urban: '#1f232b',
  industrial: '#22232b',
  farmland: '#1c231d',
  grass: '#1a281f',
  wood: '#16271c',
  park: '#192d20',
  pitch: '#1c3424',
  sand: '#2a2720',
  wetland: '#18282a',
  ice: '#262b33',
  water: '#0e2b45',
  building: '#2a2f39',
  buildingEdge: '#333946',
  path: '#4b5262',
  rail: '#3d4350',
  road: '#363d4b',
  roadCasing: '#13161c',
  roadMajor: '#4a5163',
  roadMajorCasing: '#14171d',
  motorway: '#5e5440',
  motorwayCasing: '#15151a',
};

type Fill = Exclude<
  keyof MapColors,
  | 'buildingEdge'
  | 'roadCasing'
  | 'roadMajorCasing'
  | 'motorwayCasing'
  | 'path'
  | 'rail'
  | 'road'
  | 'roadMajor'
  | 'motorway'
>;
/** Ground polygons, bottom to top. */
const FILL_ORDER: Fill[] = [
  'urban',
  'industrial',
  'farmland',
  'grass',
  'wetland',
  'sand',
  'ice',
  'wood',
  'park',
  'pitch',
];
const LANDUSE: Record<string, Fill> = {
  residential: 'urban',
  suburb: 'urban',
  quarter: 'urban',
  neighbourhood: 'urban',
  commercial: 'urban',
  retail: 'urban',
  garages: 'urban',
  school: 'urban',
  university: 'urban',
  college: 'urban',
  kindergarten: 'urban',
  library: 'urban',
  hospital: 'urban',
  bus_station: 'industrial',
  industrial: 'industrial',
  railway: 'industrial',
  military: 'industrial',
  quarry: 'industrial',
  dam: 'industrial',
  cemetery: 'grass',
  stadium: 'pitch',
  pitch: 'pitch',
  playground: 'pitch',
  track: 'pitch',
  theme_park: 'park',
  zoo: 'park',
};
const LANDCOVER: Record<string, Fill> = {
  farmland: 'farmland',
  wood: 'wood',
  grass: 'grass',
  wetland: 'wetland',
  sand: 'sand',
  ice: 'ice',
  rock: 'industrial',
};

type RoadStyle = { rank: number; width: number; minZoom: number; fill: 'road' | 'roadMajor' | 'motorway' | 'path' };
/** Widths in pixels at zoom 15; they thin out as the map zooms out. */
const ROADS: Record<string, RoadStyle> = {
  path: { rank: 0, width: 1.6, minZoom: 14, fill: 'path' },
  track: { rank: 1, width: 1.8, minZoom: 13.5, fill: 'path' },
  service: { rank: 2, width: 2.6, minZoom: 14, fill: 'road' },
  minor: { rank: 3, width: 4, minZoom: 12.5, fill: 'road' },
  tertiary: { rank: 4, width: 5.5, minZoom: 11, fill: 'road' },
  secondary: { rank: 5, width: 6.5, minZoom: 10, fill: 'roadMajor' },
  primary: { rank: 6, width: 7.5, minZoom: 8, fill: 'roadMajor' },
  trunk: { rank: 7, width: 8.5, minZoom: 5, fill: 'motorway' },
  motorway: { rank: 8, width: 9.5, minZoom: 5, fill: 'motorway' },
};
const CASING: Record<RoadStyle['fill'], keyof MapColors | null> = {
  path: null,
  road: 'roadCasing',
  roadMajor: 'roadMajorCasing',
  motorway: 'motorwayCasing',
};
const WATERWAYS: Record<string, { width: number; minZoom: number }> = {
  river: { width: 5, minZoom: 8 },
  canal: { width: 4, minZoom: 10 },
  stream: { width: 1.6, minZoom: 13 },
  drain: { width: 1.2, minZoom: 14.5 },
  ditch: { width: 1.2, minZoom: 14.5 },
};
/** Buildings show from this zoom and get outlines from the next. */
const BUILDING_ZOOM = 13.5;
const BUILDING_EDGE_ZOOM = 14.5;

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

/** Route space: the mercator that fits the route into `routeBox`, and every point in it (null when hidden). */
function projectRoute(activity: Activity, opts: MapOptions) {
  const total = activity.points[activity.points.length - 1]?.dist ?? 0;
  // Trimming hides home; a swim cannot reveal it, so swim points are never trimmed.
  const isSwim = new Uint8Array(activity.points.length);
  for (const leg of activity.legs) if (leg.kind === 'swim') isSwim.fill(1, leg.firstPoint, leg.lastPoint);
  const visible = activity.points.map(
    (p, i) =>
      p.lat !== null &&
      p.lon !== null &&
      (isSwim[i] === 1 || (p.dist >= opts.trimMeters && p.dist <= total - opts.trimMeters)),
  );
  const [fitFrom, fitTo] = opts.fit ?? [0, activity.points.length];
  const inFit = (i: number) => visible[i] && i >= fitFrom && i < fitTo;
  const fitted = activity.points.some((_, i) => inFit(i));
  const coords: LonLat[] = activity.points
    .filter((_, i) => (fitted ? inFit(i) : visible[i]))
    .map((p) => [p.lon!, p.lat!]);
  const focus: [number, number] = [
    (opts.routeBox[0][0] + opts.routeBox[1][0]) / 2,
    (opts.routeBox[0][1] + opts.routeBox[1][1]) / 2,
  ];
  const full: Camera = { cx: focus[0], cy: focus[1], s: 1 };
  if (coords.length < 2) {
    const nulls = activity.points.map(() => null);
    return { master: null, focus, full, xs: nulls, ys: nulls };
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
  return { master, focus, full, xs, ys };
}

/**
 * The route alone, with no network: its projection into route space, the whole-route camera and no street map,
 * place name or sketch. What a story draws when the tiles cannot be had (the same xs and ys as buildStoryMap).
 */
export function routeOnlyMap(activity: Activity, opts: MapOptions): StoryMap {
  const { focus, full, xs, ys } = projectRoute(activity, opts);
  return { layers: [], focus, full, xs, ys, areaName: null };
}

export async function buildStoryMap(activity: Activity, opts: MapOptions): Promise<StoryMap> {
  const { master, focus, full, xs, ys } = projectRoute(activity, opts);
  if (!master) return { layers: [], focus, full, xs, ys, areaName: null };

  // The basemap is painted on a canvas, so it is only drawn in the browser.
  const layerSpecs: { s: number; rect: Rect }[] =
    opts.basemap === false || typeof document === 'undefined' ? [] : [{ s: 1, rect: viewRect(full, focus, opts) }];

  // Large water bodies and town names often only appear in lower-zoom tiles.
  const center = master.invert!(focus)! as LonLat;
  const labelZ = 11;
  const labelTiles = [-1, 0, 1].flatMap((dx) =>
    [-1, 0, 1].map((dy) => ({
      x: Math.floor(lonToTileX(center[0], labelZ)) + dx,
      y: Math.floor(latToTileY(center[1], labelZ)) + dy,
      z: labelZ,
    })),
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
      const fade = opts.fade && {
        box: opts.fade.box.map(([x, y]) => [(x - rect.x) * zoom, (y - rect.y) * zoom]) as [
          [number, number],
          [number, number],
        ],
        feather: opts.fade.feather * zoom,
      };
      const { image, water, features } = await drawBasemap(
        projection,
        width,
        height,
        opts.colors ?? DEFAULT_COLORS,
        fade,
      );
      // Whole-route layer: keep the label between the panels. Zoomed layers: anywhere.
      const labelBox: [[number, number], [number, number]] =
        zoom === 1
          ? opts.labelBox
          : [
              [0, 0],
              [width, height],
            ];
      const waterLabel = placeWaterLabel(
        waterName,
        water,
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
    sketch: opts.sketch ? await sketchMap(master, xs, ys, labelFeatures, opts.sketch.cover(xs, ys)) : undefined,
  };
}

/** Most tiles each ring of the sketch fetches. */
const SKETCH_MAX_TILES = 16;
/** Sketch lines keep a point at most this often, in route-space pixels; buildings, being small, twice as often. */
const SKETCH_KEEP_PX = 3;
const SKETCH_BUILDING_KEEP_PX = 1.5;
/**
 * How far past the route each ring reaches, as a share of its footprint: the near ring covers the
 * wireframe's grid in detail, the far ring the faint map around it (the wireframe clips both exactly).
 */
const SKETCH_NEAR_PAD = 0.2;
const SKETCH_FAR_PAD = 1.25;
const SKETCH_MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary']);
const SKETCH_STREETS = new Set(['tertiary', 'minor']);
const SKETCH_WATERWAYS = new Set(['river', 'canal', 'stream']);
/** Parks, woods and grass get a tint; farmland and nature reserves are left out, as they can cover the whole map. */
const SKETCH_GREEN: Record<string, Set<string>> = {
  park: new Set(['park']),
  landcover: new Set(['wood', 'grass']),
};
/** Buildings only come in zoom-14 tiles, so only a route compact enough for this many of them around it gets them. */
const SKETCH_BUILDING_ZOOM = 14;
const SKETCH_BUILDING_TILES = 12;
/** A city's tiles hold hundreds of thousands of building points; only the biggest buildings, up to this many points, are kept. */
const SKETCH_BUILDING_POINTS = 8000;
/** The wireframe's grid reaches about this share of the route's size past it (`GROUND_PAD` in core/story/wire.ts, rounded up to a grid line). */
const SKETCH_BUILDING_PAD = 0.12;
/** A road's or river's name gets a spot along it this often, in route-space pixels. */
const SKETCH_LABEL_EVERY_PX = 40;

/**
 * The map around the route for the wireframe, in route space: streets and water as lines thinned to a
 * point every few pixels, parks and woods as tinted areas, building outlines when the route is compact,
 * and the names of the landscape around it (`sketchLabels`). In detail near the route; main roads, water,
 * green and names only, from coarser tiles, in a wide ring around it. No paths, tracks or land use: only
 * what reads as a sketch.
 */
async function sketchMap(
  master: ReturnType<typeof geoMercator>,
  xs: (number | null)[],
  ys: (number | null)[],
  labelFeatures: TileFeature[],
  cover: Rect,
): Promise<Sketch> {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  xs.forEach((x, i) => {
    const y = ys[i];
    if (x === null || y === null) return;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  });
  const sketch: Sketch = { lines: [], areas: [], labels: [] };
  if (!Number.isFinite(x0)) return sketch;
  const span = Math.max(x1 - x0, y1 - y0);
  const zoom = Math.log2((2 * Math.PI * master.scale()) / 512) - 0.5;
  const local = zoom >= 12;
  const bboxFor = (padShare: number): BBox => {
    const pad = span * padShare;
    const [west, north] = master.invert!([x0 - pad, y0 - pad])!;
    const [east, south] = master.invert!([x1 + pad, y1 + pad])!;
    return { west, south, east, north };
  };
  const near = bboxFor(SKETCH_NEAR_PAD);
  // The far ring reaches out to whatever the screen shows, which the turning, tilted view stretches well past the route.
  const [west, north] = master.invert!([
    Math.min(x0 - span * SKETCH_FAR_PAD, cover.x),
    Math.min(y0 - span * SKETCH_FAR_PAD, cover.y),
  ])!;
  const [east, south] = master.invert!([
    Math.max(x1 + span * SKETCH_FAR_PAD, cover.x + cover.w),
    Math.max(y1 + span * SKETCH_FAR_PAD, cover.y + cover.h),
  ])!;
  const far: BBox = { west, south, east, north };
  const buildingTiles = tilesForBBox(near, SKETCH_BUILDING_ZOOM);
  // The far ring is three times as wide, so it reads coarser tiles for the same count.
  const [nearZ, farZ] = [pickZoom(near, zoom, SKETCH_MAX_TILES), pickZoom(far, zoom, SKETCH_MAX_TILES)];
  const [nearFeatures, farFeatures, buildingFeatures] = await Promise.all([
    fetchTiles(tilesForBBox(near, nearZ)),
    fetchTiles(tilesForBBox(far, farZ)),
    buildingTiles.length <= SKETCH_BUILDING_TILES ? fetchTiles(buildingTiles) : Promise.resolve([]),
  ]);
  sketchRing(sketch, master, nearFeatures, nearZ, 'near', local);
  sketchRing(sketch, master, farFeatures, farZ, 'far', false);
  // Only buildings on the wireframe's grid, which runs a little past the route.
  const gridPad = span * SKETCH_BUILDING_PAD;
  const onGrid = (xy: number[]) => {
    for (let k = 0; k < xy.length; k += 2)
      if (xy[k] >= x0 - gridPad && xy[k] <= x1 + gridPad && xy[k + 1] >= y0 - gridPad && xy[k + 1] <= y1 + gridPad)
        return true;
    return false;
  };
  const buildings: { xy: number[]; size: number }[] = [];
  for (const f of buildingFeatures)
    if (f.layer === 'building' && f.type === 3)
      for (const ring of f.geometry)
        for (const xy of thinLines(master, ring, SKETCH_BUILDING_ZOOM, SKETCH_BUILDING_KEEP_PX))
          if (onGrid(xy)) buildings.push({ xy, size: perimeter(xy) });
  // The biggest buildings first, up to what the wireframe could ever draw of them.
  buildings.sort((a, b) => b.size - a.size);
  let points = 0;
  for (const { xy } of buildings) {
    points += xy.length / 2;
    if (points > SKETCH_BUILDING_POINTS) break;
    sketch.lines.push({ kind: 'building', zone: 'near', xy });
  }
  sketch.labels = sketchLabels(master, [...nearFeatures, ...farFeatures, ...labelFeatures]);
  return sketch;
}

function perimeter(xy: number[]): number {
  let d = 0;
  for (let k = 2; k < xy.length; k += 2) d += Math.hypot(xy[k] - xy[k - 2], xy[k + 1] - xy[k - 1]);
  return d;
}

function sketchRing(
  sketch: Sketch,
  master: ReturnType<typeof geoMercator>,
  features: TileFeature[],
  z: number,
  zone: SketchLine['zone'],
  streets: boolean,
) {
  const push = (kind: SketchLine['kind'], ring: LonLat[], polygon: boolean) => {
    for (const xy of thinLines(master, ring, polygon ? z : null, SKETCH_KEEP_PX)) sketch.lines.push({ kind, zone, xy });
  };
  for (const f of features) {
    const cls = String(f.props.class);
    if (f.type === 3) {
      if (f.layer === 'water') for (const ring of f.geometry) push('water', ring, true);
      else if (SKETCH_GREEN[f.layer]?.has(cls))
        for (const ring of f.geometry) {
          push('green', ring, true);
          const area: SketchArea = { zone, xy: thinLines(master, ring, null, SKETCH_KEEP_PX)[0] ?? [] };
          if (area.xy.length >= 6) sketch.areas.push(area);
        }
    } else if (f.type !== 2 || f.props.brunnel === 'tunnel') continue;
    else if (f.layer === 'waterway' && SKETCH_WATERWAYS.has(cls)) for (const l of f.geometry) push('water', l, false);
    else if (f.layer === 'transportation' && SKETCH_MAJOR.has(cls))
      // Around the route, where the map reaches the screen's edges, secondary roads draw as streets: the wireframe
      // drops streets first when a city is too busy, so the bigger roads still reach the edges.
      for (const l of f.geometry) push(zone === 'far' && cls === 'secondary' ? 'street' : 'major', l, false);
    else if (f.layer === 'transportation' && streets && SKETCH_STREETS.has(cls))
      for (const l of f.geometry) push('street', l, false);
  }
}

/**
 * A line or ring in route space, keeping a point every `keepPx`. With a tile zoom `z`, it is a polygon
 * cut at tile edges: those straight cuts aren't shore or a park's edge, so the pen lifts over them.
 */
function thinLines(
  master: ReturnType<typeof geoMercator>,
  ring: LonLat[],
  z: number | null,
  keepPx: number,
): number[][] {
  const out: number[][] = [];
  let xy: number[] = [];
  let lx = NaN;
  let ly = NaN;
  const flush = () => {
    if (xy.length >= 4) out.push(xy);
    xy = [];
  };
  ring.forEach((c, i) => {
    if (z !== null && i > 0 && onTileEdge(ring[i - 1], c, z)) {
      flush();
      lx = NaN;
    }
    const [x, y] = master(c) as [number, number];
    const last = i === ring.length - 1;
    if (xy.length && !last && Math.hypot(x - lx, y - ly) < keepPx) return;
    xy.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    lx = x;
    ly = y;
  });
  flush();
  return out;
}

/** Parks, forests and reserves; not historic sites or protected areas in general. */
const LABEL_PARKS = new Set(['park', 'national_park', 'nature_reserve', 'wildlife_refuge', 'conservation']);
/** Rivers and canals; streams are too many. */
const LABEL_WATERWAYS = new Set(['river', 'canal']);
const LABEL_ROADS = new Set(['motorway', 'trunk', 'primary']);
/** Named only where nothing else fits. */
const LABEL_STREETS = new Set(['secondary', 'tertiary', 'minor']);

/**
 * The names of the landscape around the route, where the tiles put them: mountains, parks and forests at their
 * label point, seas, bays and lakes at theirs, and rivers, main roads and streets at a spot every so often along
 * them. Motorway junctions carry their own names in the tiles; those are left out. Every peak and every script
 * is kept, with a peak's height, so the story's name options (`wireLabels`) can switch without a new map. A Latin
 * name or road number wins over the local one.
 */
function sketchLabels(master: ReturnType<typeof geoMercator>, features: TileFeature[]): SketchLabel[] {
  const seen = new Set<string>();
  const labels: SketchLabel[] = [];
  for (const f of features) {
    const cls = String(f.props.class);
    const road = f.layer === 'transportation_name' && f.type === 2 && f.props.subclass !== 'junction';
    const kind: SketchLabel['kind'] | null =
      f.layer === 'mountain_peak' && f.type === 1 && cls === 'peak'
        ? 'peak'
        : f.layer === 'park' && f.type === 1 && LABEL_PARKS.has(cls)
          ? 'park'
          : f.layer === 'water_name' || (f.layer === 'waterway' && f.type === 2 && LABEL_WATERWAYS.has(cls))
            ? 'water'
            : road && LABEL_ROADS.has(cls)
              ? 'road'
              : road && LABEL_STREETS.has(cls)
                ? 'street'
                : null;
    if (!kind) continue;
    const names = [
      nameOf(f),
      kind === 'road' ? String(f.props.ref ?? '').trim() : '',
      String(f.props.name ?? '').trim(),
    ];
    const text = names.find((n) => n && LATIN.test(n)) ?? names.find(Boolean);
    if (!text) continue;
    const ele =
      kind === 'peak' && f.props.ele != null && Number.isFinite(Number(f.props.ele)) ? Number(f.props.ele) : undefined;
    for (const line of f.geometry) {
      let last: [number, number] | null = null;
      for (const c of line) {
        const [x, y] = master(c) as [number, number];
        if (last && Math.hypot(x - last[0], y - last[1]) < SKETCH_LABEL_EVERY_PX) continue;
        last = [x, y];
        // The same spot comes again from each ring's tiles.
        const key = `${kind}:${text}:${Math.round(x / SKETCH_LABEL_EVERY_PX)}:${Math.round(y / SKETCH_LABEL_EVERY_PX)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        labels.push({
          kind,
          text,
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          ...(ele === undefined ? {} : { ele }),
        });
      }
    }
  }
  return labels;
}

/** Whether a segment runs straight along a tile's edge (or its buffer) at zoom z. */
function onTileEdge(a: LonLat, b: LonLat, z: number): boolean {
  const near = (v: number) => Math.abs(v - Math.round(v)) < 0.03;
  const ax = lonToTileX(a[0], z);
  const bx = lonToTileX(b[0], z);
  if (Math.abs(ax - bx) < 1e-7 && near(ax)) return true;
  const ay = latToTileY(a[1], z);
  const by = latToTileY(b[1], z);
  return Math.abs(ay - by) < 1e-7 && near(ay);
}

/** Route-space area a static camera sees. */
function viewRect(cam: Camera, focus: [number, number], opts: MapOptions): Rect {
  return { x: cam.cx - focus[0] / cam.s, y: cam.cy - focus[1] / cam.s, w: opts.width / cam.s, h: opts.height / cam.s };
}

async function drawBasemap(
  projection: ReturnType<typeof geoMercator>,
  width: number,
  height: number,
  colors: MapColors,
  fade: MapOptions['fade'],
) {
  const [west, north] = projection.invert!([0, 0])!;
  const [east, south] = projection.invert!([width, height])!;
  const cardBBox: BBox = { west, south, east, north };

  // d3 mercator: world width in px = 2π·scale. Vector tiles are designed for 512 px.
  const zoom = Math.log2((2 * Math.PI * projection.scale()) / 512) + 0.5;
  const z = pickZoom(cardBBox, zoom);
  const features = await fetchTiles(tilesForBBox(cardBBox, z));
  /** Line widths are set for zoom 15 and thin out (more slowly than the map) as it zooms out. */
  const k = Math.min(1.25, Math.max(0.3, 2 ** ((zoom - 15) * 0.55)));

  const fills = new Map<Fill, Path2D>(FILL_ORDER.map((f) => [f, new Path2D()]));
  const water = new Path2D();
  const buildings = new Path2D();
  const waterways: { path: Path2D; width: number }[] = [];
  const rails: Path2D[] = [];
  const roads: { path: Path2D; style: RoadStyle; bridge: boolean }[] = [];
  // Tile polygon rings already end on their first point, so no closePath(): Chrome's slows to minutes on a busy city tile.
  const add = (path: Path2D, f: TileFeature) => {
    for (const ring of f.geometry) {
      ring.forEach((c, i) => {
        const [x, y] = projection(c) as [number, number];
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      });
    }
    return path;
  };
  for (const f of features) {
    const cls = String(f.props.class);
    if (f.type === 3) {
      const fill =
        f.layer === 'landuse'
          ? LANDUSE[cls]
          : f.layer === 'landcover'
            ? LANDCOVER[cls]
            : f.layer === 'park' && cls === 'park'
              ? 'park'
              : f.layer === 'aeroway'
                ? 'industrial'
                : undefined;
      if (fill) add(fills.get(fill)!, f);
      else if (f.layer === 'water') add(water, f);
      else if (f.layer === 'building' && zoom >= BUILDING_ZOOM) add(buildings, f);
    } else if (f.type === 2 && f.props.brunnel !== 'tunnel') {
      if (f.layer === 'waterway') {
        const w = WATERWAYS[cls];
        if (w && zoom >= w.minZoom) waterways.push({ path: add(new Path2D(), f), width: w.width });
      } else if (f.layer === 'transportation') {
        if (cls === 'rail' && zoom >= 10) rails.push(add(new Path2D(), f));
        const style = ROADS[cls];
        if (style && zoom >= style.minZoom)
          roads.push({ path: add(new Path2D(), f), style, bridge: f.props.brunnel === 'bridge' });
      }
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Read back whole once (the faded map's pixel pass, the encode below): a CPU canvas, as canvas2d.ts READ_BACK explains.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.fillStyle = colors.land;
  ctx.fillRect(0, 0, width, height);
  // The land as painted, for a faded map's clear ground (landToAlpha).
  const land = fade ? ctx.getImageData(0, 0, 1, 1).data : null;
  for (const [fill, path] of fills) {
    ctx.fillStyle = colors[fill];
    ctx.fill(path);
  }
  ctx.fillStyle = colors.water;
  ctx.fill(water);
  ctx.strokeStyle = colors.water;
  for (const w of waterways) {
    ctx.lineWidth = Math.max(0.8, w.width * k);
    ctx.stroke(w.path);
  }

  if (zoom >= BUILDING_ZOOM) {
    // Buildings fade in over the first zoom level they show at.
    ctx.globalAlpha = Math.min(1, zoom - BUILDING_ZOOM + 0.3);
    ctx.fillStyle = colors.building;
    ctx.fill(buildings);
    if (zoom >= BUILDING_EDGE_ZOOM) {
      ctx.strokeStyle = colors.buildingEdge;
      ctx.lineWidth = 0.8;
      ctx.stroke(buildings);
    }
    ctx.globalAlpha = 1;
  }

  // Rail: a solid line with pale ties dashed over it.
  const railWidth = Math.max(1, 2.4 * k);
  for (const r of rails) {
    ctx.strokeStyle = colors.rail;
    ctx.lineWidth = railWidth;
    ctx.stroke(r);
  }
  if (zoom >= 13) {
    ctx.setLineDash([railWidth * 2.5, railWidth * 2.5]);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = colors.land;
    ctx.lineWidth = railWidth * 0.45;
    for (const r of rails) ctx.stroke(r);
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
  }

  // Roads: ground level, then bridges over it; each pass draws every casing under every fill, small roads first.
  roads.sort((a, b) => a.style.rank - b.style.rank);
  for (const bridge of [false, true]) {
    const pass = roads.filter((r) => r.bridge === bridge);
    for (const r of pass) {
      const casing = CASING[r.style.fill];
      const w = r.style.width * k;
      if (!casing || w < 1.6) continue;
      ctx.strokeStyle = colors[casing];
      ctx.lineWidth = w + Math.max(1, 2 * k);
      ctx.stroke(r.path);
    }
    for (const r of pass) {
      const w = Math.max(0.7, r.style.width * k);
      ctx.strokeStyle = colors[r.style.fill];
      ctx.lineWidth = w;
      if (r.style.fill === 'path') ctx.setLineDash([w * 2.2, w * 1.6]);
      ctx.stroke(r.path);
      if (r.style.fill === 'path') ctx.setLineDash([]);
    }
  }

  if (fade && land) {
    landToAlpha(ctx, width, height, land);
    applyFade(ctx, width, height, fade);
  }
  // Only a faded map needs alpha; a JPEG of a full city map is a tenth of the PNG and decodes faster.
  const image = fade ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
  // Give the pixels back now: WebKit caps the memory all canvases hold, and frees a dropped one only when it collects it.
  canvas.width = canvas.height = 0;
  return { image, water, features };
}

/**
 * A faded map lies on the theme's own backdrop (its colour, gradient and pattern), never on a box of land colour:
 * the land goes clear, and every other pixel becomes its colour over the land at the least opacity that paints it
 * (each channel's step away from the land, out of the room that channel has). Over the land colour the map looks
 * exactly as drawn, so a theme whose background is close to its map's land keeps its look; over an orange or a
 * gradient the streets, water and parks keep their contrast instead of sitting in a dark rectangle.
 */
function landToAlpha(ctx: CanvasRenderingContext2D, width: number, height: number, land: Uint8ClampedArray) {
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  const [lr, lg, lb] = [land[0], land[1], land[2]];
  const step = (c: number, l: number) => (c > l ? (c - l) / (255 - l) : c < l ? (l - c) / l : 0);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const a = Math.max(step(r, lr), step(g, lg), step(b, lb));
    if (a < 1 / 255) {
      d[i + 3] = 0;
      continue;
    }
    d[i] = lr + (r - lr) / a;
    d[i + 1] = lg + (g - lg) / a;
    d[i + 2] = lb + (b - lb) / a;
    d[i + 3] = a * d[i + 3];
  }
  ctx.putImageData(image, 0, 0);
}

/** Keeps the map opaque inside the box and fades it to transparent over `feather` pixels beyond it. */
function applyFade(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fade: NonNullable<MapOptions['fade']>,
) {
  const [[x0, y0], [x1, y1]] = fade.box;
  const f = fade.feather;
  // Two soft bands multiplied together: one across, one down. Canvas filters are missing in Safari, so no blur.
  const band = (a0: number, a1: number, size: number, across: boolean) => {
    const g = across ? ctx.createLinearGradient(0, 0, size, 0) : ctx.createLinearGradient(0, 0, 0, size);
    const at = (v: number) => Math.min(1, Math.max(0, v / size));
    g.addColorStop(at(a0 - f), 'rgba(0,0,0,0)');
    g.addColorStop(at(a0), 'rgba(0,0,0,1)');
    g.addColorStop(at(a1), 'rgba(0,0,0,1)');
    g.addColorStop(at(a1 + f), 'rgba(0,0,0,0)');
    return g;
  };
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = band(x0, x1, width, true);
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = band(y0, y1, height, false);
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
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
    const hit = nearestNamed(
      features,
      center,
      (f) => f.layer === 'water_name' && tier.classes.includes(String(f.props.class)),
    );
    if (hit && hit.d < tier.maxDistance) return hit.name;
  }
  return null;
}

/** Finds an open patch of water, away from the route, big enough for the label. */
function placeWaterLabel(
  text: string | null,
  water: Path2D,
  xs: (number | null)[],
  ys: (number | null)[],
  opts: { width: number; height: number; labelBox: [[number, number], [number, number]] },
): WaterLabel | null {
  if (!text) return null;
  const cell = 12;
  const cols = Math.ceil(opts.width / cell);
  const rows = Math.ceil(opts.height / cell);
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return null;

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
    sum[(r0 + h) * (cols + 1) + c0 + w] -
    sum[r0 * (cols + 1) + c0 + w] -
    sum[(r0 + h) * (cols + 1) + c0] +
    sum[r0 * (cols + 1) + c0];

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
