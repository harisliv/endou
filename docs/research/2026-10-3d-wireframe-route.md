# A 3D wireframe route, within Strava's rules (2026-10-31)

The question: can endou have a 3D view of the route, thin-lined, minimal and futuristic, that is our own and doesn't conflict with Strava? Which libraries fit the stack, given the native Mac and Android apps to come?

## Is it widely used?

- **3D route videos are everywhere:** Strava Flyover (subscriber-only, shareable to Instagram Stories since 2025), Relive, Rumbo, Mapdirector, Travel Animator, MapAnim. They almost all look the same: satellite or terrain ground, with a camera that flies along the route. That look is crowded, and it is exactly Strava's Flyover.
- **The thin-line wireframe look exists only as static art:** route posters (PeakVisor Track Poster), GPS-art tools, 3D-printed route reliefs, and design components like Framer's "Ridgeline". We found no activity *video* product with it, so it is open ground.

## Where the line with Strava is

`2026-10-strava-limits-and-stack.md` §4 records that we told Strava in writing that we won't offer a 3D terrain or aerial flyover (Policy §5.8 "substantially duplicative", §5.2). The wireframe stays clear of that by being a route **object**, not a 3D **map**:

1. **No terrain:** no elevation tiles, satellite imagery, 3D buildings or basemap. The route floats over a flat, abstract grid.
2. **Height comes only from the athlete's own altitude stream** (exaggerated and capped), never from a terrain model.
3. **The camera stays put:** one fixed zoom, a slow turntable turn around the whole route (about 50° over a 30 s story), never zooming, following the athlete or flying along the route.
4. **The name** is "Wireframe", never "Flyover" or "3D map". Mention it in the Developer Program form alongside the paid-model question.

## Libraries: none

The brief is "as light as possible, and it must carry over to the Mac and Android apps". So the wireframe uses **no 3D engine**:

- `core/story/wire.ts` (plain TypeScript, no DOM or React) lifts the route's projected points into 3D by altitude. It keeps a point every 2.5 route-space pixels, so long rides stay cheap. It projects through the existing pinhole camera in `scenes/perspective.ts` and returns **SVG path strings**.
- The web story draws those strings as `<path>`s, which the Remotion web renderer exports reliably in every browser. The native app can draw the same strings with `react-native-svg` or Skia (`Skia.Path.MakeFromSVGString`) without porting any maths.
- Glow is the theme's existing `RouteStroke` (stacked strokes with falling opacity), because the renderer drops SVG filters. Depth comes from fading the far grid lines.
- The added cost is about 250 lines of code, no dependencies, and no extra network: the wireframe skips the basemap, so it only fetches the nine low-zoom tiles that give the place name.

**Considered and set aside:**

- **three.js through `@remotion/three` `<ThreeCanvas>`** (with React Three Fiber, drei's `Line2`-based `<Line>` and `@react-three/postprocessing` for bloom):
  - Remotion lists `<ThreeCanvas>` as supported by the client renderer, and it would give real bloom.
  - But it costs hundreds of KB, its frames must be driven by Remotion's clock, WebGL export in Safari and Firefox is unproven, and none of it carries to native.
  - Revisit only if a theme truly needs lighting or bloom.
- **MapLibre or Mapbox with pitch and terrain:** literally a 3D map flyover, plus basemap tiles.
- **deck.gl, Cesium:** built around maps and globes, heavy, and they run their own render loops.
- **MeshLine:** a forum answer says it has lacked active maintainers.

## The map sketch (added the same day)

The ground also carries a sketch of the map: the streets, main roads, rivers and shorelines around the route, drawn flat at z = 0 as hairlines.

- **Rules:** it is still a flat, abstract street map, with no terrain, imagery or buildings. The camera rules above don't change, so it stays a route object.
- **Data:** the same OpenFreeMap vector tiles the other route themes use, one zoom level coarser, with at most 16 tiles. Paths, tracks, buildings and land cover are skipped, and the tiles are cached and shared with the place-name lookup. The © OpenMapTiles / OpenStreetMap credit stays on the totals card.
- **Per frame:** `wireSketch` clips the lines to the grid once per story and caps them at 6,000 points, dropping streets before main roads and never water. Projecting the worst case takes about 1.4 ms a frame in Node, roughly 1.3 s on a 30 s export.
- **Native:** the sketch is the same SVG path strings as the route, so the native app draws it the same way.

## 3D for every theme, and a wider map (2026-11-01)

- **3D switch:** a switch in the story options draws any route theme as the wireframe, in that theme's colours and type. The camera rules don't change.
- **Wider map:** the map reaches about one grid-width past the route on every side. It is drawn at full strength on the grid where the workout was, then fades in two rings: 35 % of that strength, then 14 % out to the edge.
- **Tiles:** the outer rings use main roads and water only, from their own coarser tiles, so they don't take detail from the area near the route. Each ring fetches at most 16 tiles.
- **Points:** the cap is now 9,000. The outer rings give way first.

## A richer sketch: green, buildings, names and peaks (2026-11-01)

The ground now carries more of the map, still as a flat, theme-coloured sketch:

- **Green:** parks, woods and grass, as a faint tint of the theme's park colour with a hairline edge. Farmland and nature reserves are left out, because they can cover the whole map.
- **Buildings:** flat outlines in dim ink, only on the grid. They appear only when the route is compact enough that its area needs at most 12 zoom-14 tiles. `sketchMap` keeps the biggest buildings, up to 8,000 points, so a city's few hundred thousand points never reach the story.
- **Names:** up to five places (towns and villages; suburbs and neighbourhoods only for compact routes) and three peaks with their height. They are upright text pinned to a point on the ground, faded with their ring. Names that sit on the route, behind the panels, off screen at the closing view, or that repeat the header's area name are skipped. Peaks come from the tiles' `mountain_peak` layer.
- **Points:** the cap is now 15,000. Points are dropped in this order: streets in the outer rings, then the outer rings' green and main roads, then the smallest buildings, then the grid's own streets, green and main roads. Water is never dropped.
- **Cost:** Chrome on a Mac, 30 s export, timed against the same story with only today's lines. The run took 12.6 s before and 15.0 s now. The ride took 13.5 s before and 15.4 s now. Building the sketch once per story takes about 7 ms. Safari was not timed.
- **Rules:** these changes add no terrain, contours, elevation tiles, imagery or extruded buildings, and the camera rules are the same. The wireframe is still a route object.

## The map fills the screen (2026-11-03)

The route stays in its middle box, but the map now reaches every edge of the 1080×1920 frame at every turntable angle, the closing card included.

- **Cover:** `wireCover` (`core/story/wire.ts`) runs the screen's corners back onto the ground (`unproject` in `scenes/perspective.ts`) at 13 yaws across the turn. It does this for the closing card's shrunken view, which shows the most ground. The result is the ground rect the screen can ever show, plus 4 %. The edge ring is that rect joined with the old one-grid-width ring. `buildMap` fetches the far tiles out to it. That is about 12 grid-widths across for a city run, so the far tiles come out one zoom coarser.
- **Strength:** the outer rings are drawn at 60 % and 38 % of the grid's strength (was 35 % and 14 %).
- **Points:** outer lines are thinned to a point every 0.8 % (far ring) or 2.5 % (edge ring) of the grid's size. Edge-ring parks keep their tint but drop their outline. The outer ring's secondary roads count as streets, so they go first. The cap is now 22,000. The drop order is: outer streets, outer green and land, **the smallest buildings, then the outer main roads**, then the grid's own streets, green and main roads. This keeps main roads running out to the edges in a dense city. Water is never dropped.
- **Cost:** not yet timed. Last time, 15,000 points added about 2 s to a 30 s Chrome export.
- **Credit:** with the map now a major part of the picture, OpenStreetMap's attribution guidelines ask for a credit in a corner of the map. A faint "© OpenStreetMap" (`MapCorner`) sits bottom right on every frame that shows the sketch. It fades out as the closing card's full credit (`MapCredit`) fades in.
- **Tiles stay on OpenFreeMap for now:** it is free, needs no key, and allows commercial use, but it has no SLA. If that becomes a risk, the plan is to self-host the same OpenMapTiles-schema tiles as one PMTiles file on Cloudflare R2. That needs only a URL change.
- **Rules:** the cover only widens the flat sketch. The camera, zoom and turntable are unchanged, with no terrain or imagery.

## Sources

- [Remotion: client-side rendering limitations](https://www.remotion.dev/docs/client-side-rendering/limitations)
- [Remotion: @remotion/three](https://remotion.dev/docs/three)
- [Strava Flyover support page](https://support.strava.com/hc/en-us/articles/19900004650125-Flyover)
- [Strava revamps Flyovers and adds sharing (endurance.biz)](https://endurance.biz/2025/industry-news/strava-revamps-athlete-intelligence-leaderboards-flyovers-and-progress-analytics)
- [Strava 3D terrain (Cycling Weekly)](https://cyclingweekly.com/news/strava-unveils-new-3d-terrain-to-help-with-route-planning)
- [Travel map animation apps in 2026](https://travelmapreel.com/guides/best-travel-map-animation-apps)
- [PeakVisor Track Poster](https://peakvisor.com/en/news/track-poster.html)
- [Framer Ridgeline component](https://www.framer.com/marketplace/components/ridgeline/)
- [three.js forum: Line2](https://discourse.threejs.org/tag/line2/784)
