import type { GeoProjection } from 'd3-geo';
import type { Activity } from '@endou/core/model';
import type { AtlasMap, StoryMap } from '@endou/core/map/types';
import { prismFootprint } from '@endou/core/story/prism';
import { fetchTiles, pickZoom, tilesForBBox, type TileFeature } from './tiles';

function layer(feature: TileFeature): keyof AtlasMap | null {
  const cls = feature.props.class;
  if (feature.type === 3) {
    if (feature.layer === 'water') return 'water';
    if (feature.layer === 'park' || (feature.layer === 'landcover' && (cls === 'wood' || cls === 'grass')))
      return 'parks';
  }
  if (feature.type !== 2 || feature.props.brunnel === 'tunnel') return null;
  if (feature.layer === 'waterway') return 'rivers';
  if (feature.layer !== 'transportation') return null;
  switch (cls) {
    case 'motorway':
    case 'trunk':
      return 'highways';
    case 'primary':
    case 'secondary':
    case 'tertiary':
      return 'roads';
    case 'minor':
    case 'service':
      return 'streets';
    default:
      return null;
  }
}

/** Only visible points set the footprint. A missing map leaves the original Prism sculpture in its place. */
export function atlasMaps(activity: Activity, master: GeoProjection, xs: StoryMap['xs'], ys: StoryMap['ys']) {
  return Promise.all(
    activity.legs
      .filter((l) => l.kind !== 'transition')
      .map(async (leg) => {
        const f = prismFootprint(xs.slice(leg.firstPoint, leg.lastPoint), ys.slice(leg.firstPoint, leg.lastPoint));
        if (!f) return null;
        const r = f.radius / f.scale;
        const [west, north] = master.invert!([f.cx - r, f.cy - r])!;
        const [east, south] = master.invert!([f.cx + r, f.cy + r])!;
        const box = { west, north, east, south };
        // Keep a hard tile budget even for a very long course.
        const preferred = Math.log2((Math.PI * master.scale()) / r) + 1;
        const zoom = pickZoom(box, preferred, 16);
        const features = await fetchTiles(tilesForBBox(box, zoom)).catch(() => []);
        const map: AtlasMap = { water: [], parks: [], rivers: [], streets: [], roads: [], highways: [] };
        for (const feature of features) {
          const key = layer(feature);
          if (!key) continue;
          for (const path of feature.geometry) {
            const line: number[] = [];
            let left = Infinity,
              top = -Infinity,
              right = -Infinity,
              bottom = Infinity;
            for (const coord of path) {
              const p = master(coord);
              if (!p) continue;
              const x = (p[0] - f.cx) * f.scale,
                y = (f.cy - p[1]) * f.scale;
              left = Math.min(left, x);
              right = Math.max(right, x);
              top = Math.max(top, y);
              bottom = Math.min(bottom, y);
              line.push(x, y);
            }
            if (line.length < 4 || left > f.radius || right < -f.radius || bottom > f.radius || top < -f.radius)
              continue;
            map[key].push(line);
          }
        }
        return Object.values(map).some((lines) => lines.length) ? map : null;
      }),
  );
}
