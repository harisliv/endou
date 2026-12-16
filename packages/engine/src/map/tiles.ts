import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

// OpenFreeMap (OpenMapTiles schema). The TileJSON gives the current versioned tile URL.
let tileJsonUrl = 'https://tiles.openfreemap.org/planet';
const MAX_ZOOM = 14;

let tileUrlTemplate: Promise<string> | null = null;

/**
 * Points the maps at another TileJSON. Only the bench calls it: the golden compare replays tiles recorded with
 * the golden frames (lab/matrix/server.mjs --tiles), so its map stories never change with OpenStreetMap's data.
 */
export function setTileIndex(url: string) {
  tileJsonUrl = url;
  tileUrlTemplate = null;
  cache.clear();
}

function getTileTemplate(): Promise<string> {
  tileUrlTemplate ??= fetch(tileJsonUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`Tile index request failed (${r.status})`);
      return r.json();
    })
    .then((j: { tiles: string[] }) => j.tiles[0]);
  return tileUrlTemplate;
}

export type LonLat = [number, number];

export type TileFeature = {
  layer: string;
  props: Record<string, string | number | boolean>;
  /** 1 point, 2 line, 3 polygon. */
  type: 1 | 2 | 3;
  /** Rings or lines in lon/lat. */
  geometry: LonLat[][];
};

export const WANTED_LAYERS = [
  'water',
  'waterway',
  'park',
  'landcover',
  'landuse',
  'aeroway',
  'building',
  'transportation',
  'transportation_name',
  'place',
  'water_name',
  'mountain_peak',
] as const;

export function lonToTileX(lon: number, z: number) {
  return ((lon + 180) / 360) * 2 ** z;
}
export function latToTileY(lat: number, z: number) {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
}
function tileXToLon(x: number, z: number) {
  return (x / 2 ** z) * 360 - 180;
}
function tileYToLat(y: number, z: number) {
  const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

export type BBox = { west: number; south: number; east: number; north: number };

export function tilesForBBox(b: BBox, z: number) {
  const x0 = Math.floor(lonToTileX(b.west, z));
  const x1 = Math.floor(lonToTileX(b.east, z));
  const y0 = Math.floor(latToTileY(b.north, z));
  const y1 = Math.floor(latToTileY(b.south, z));
  const out: { x: number; y: number; z: number }[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ x, y, z });
  return out;
}

/** Highest zoom (<= MAX_ZOOM, <= preferred) that covers the bbox with at most maxTiles tiles. */
export function pickZoom(b: BBox, preferred: number, maxTiles = 30) {
  let z = Math.min(MAX_ZOOM, Math.max(0, Math.round(preferred)));
  while (z > 0 && tilesForBBox(b, z).length > maxTiles) z--;
  return z;
}

async function fetchTile(x: number, y: number, z: number): Promise<TileFeature[]> {
  const template = await getTileTemplate();
  const url = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const res = await fetch(url);
  if (res.status === 204 || res.status === 404) return [];
  if (!res.ok) throw new Error(`Tile ${z}/${x}/${y} failed (${res.status})`);
  const tile = new VectorTile(new PbfReader(await res.arrayBuffer()));
  const out: TileFeature[] = [];
  for (const name of WANTED_LAYERS) {
    const layer = tile.layers[name];
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      out.push(toFeature(name, f, x, y, z, layer.extent));
    }
  }
  return out;
}

function toFeature(layer: string, f: VectorTileFeature, x: number, y: number, z: number, extent: number): TileFeature {
  const geometry = f
    .loadGeometry()
    .map((ring) => ring.map((p) => [tileXToLon(x + p.x / extent, z), tileYToLat(y + p.y / extent, z)] as LonLat));
  return { layer, props: f.properties as TileFeature['props'], type: f.type as 1 | 2 | 3, geometry };
}

/** Recent tiles, so switching themes or options redraws the map without downloading it again. */
const cache = new Map<string, Promise<TileFeature[]>>();
const CACHE_TILES = 300;

function cachedTile(x: number, y: number, z: number): Promise<TileFeature[]> {
  const key = `${z}/${x}/${y}`;
  let hit = cache.get(key);
  if (hit) {
    cache.delete(key);
  } else {
    hit = fetchTile(x, y, z);
    hit.catch(() => cache.delete(key));
  }
  cache.set(key, hit);
  if (cache.size > CACHE_TILES) cache.delete(cache.keys().next().value!);
  return hit;
}

export async function fetchTiles(tiles: { x: number; y: number; z: number }[]): Promise<TileFeature[]> {
  const results = await Promise.all(tiles.map((t) => cachedTile(t.x, t.y, t.z)));
  return results.flat();
}
