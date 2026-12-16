# Design directions

Each direction is one 30 s run story for endou (1080×1920, 30 fps, 900 frames), written as a draw-list scene
for our own engine and rendered to PNG stills on the demo run. Read the repo's `CLAUDE.md` (product rules),
`../lap.ts` and `../lap/` (a full story written this way) and `../../drawlist.ts` / `../../text.ts` (the vocabulary).

## The contract

One file, `packages/engine/src/stories/directions/<slug>.ts` (files starting with `_` are never loaded):

```ts
import type { Node, Scene } from '../../drawlist';
import { textBox, lineOfRuns } from '../../text';
import { fitRoute, polylinePath, STORY, type RunData } from './_types';

export const meta = { slug: '<slug>', name: 'Human name', concept: 'One or two sentences.' };
export const MID_FRAME = 450;                    // the frame that best shows the story under way
export const FACES = ['anton-400', 'space-grotesk-500'];   // every face the scene draws with
export function scene(data: RunData): Scene {    // build once: layout, geometry, fitted text
  return { ...STORY, faces: FACES, sceneAt: (frame) => [/* nodes */] };   // pure, per frame
}
```

The harness loads the metrics of `FACES` (and only those) before calling `scene`, so lay text out in
`scene()` or `sceneAt()` freely; a face missing from `FACES` fails with "metrics are not loaded".
`sceneAt(frame)` must be pure: same frame, same list. No `Date.now()`, no unseeded `Math.random()`, no fetches.
Compute heavy geometry once in `scene()`; `sceneAt` runs 900 times per export.

## Rendering stills (the one command)

From the repo root, with your own out dir and a port nobody else uses:

```
lab/matrix/stills.sh <slug> <out dir> <port> [frames]
# e.g. lab/matrix/stills.sh tempo-poster $SCRATCH/tempo 8821            → MID_FRAME and 899
#      lab/matrix/stills.sh tempo-poster $SCRATCH/tempo 8821 0,300,899  → any frames
```

It builds `apps/directions` into `<out>/dist`, renders in headless Chromium through the engine's
`renderStill`, prints `ok` or the problems found, each face's width error (browser vs our metrics), text
overflow counts over **all 900 frames**, and the PNG paths (`<out>/frames/<slug>/<slug>-still-NNN.png`). Look
at the PNGs (the Read tool shows images). Typecheck with `pnpm exec tsc -p packages/engine/tsconfig.json`.

## The data (`RunData`, defined in `_types.ts`)

The demo "Morning Run": an 8.44 km road loop, 43:21 moving, 5:08 /km, heart rate, altitude, Garmin Forerunner 965.
Demo data only; never anything else.

- `title` "Morning Run", `sport` "RUN", `date` (`label` "14 OCT 2026", `weekday`, `time` "07:00", UTC).
- `deviceCredit` "Garmin Forerunner 965", `closingCredit` "Made with endou · Powered by Strava".
- `totals`: `distance` m, `moving` s, `elapsed` s, `pace` s/km, `avgHr`, `maxHr`, `gain`/`loss` m.
- `text`: the same as the app prints them: `distance` {value "8.44", unit "km"}, `moving` "43:21", `pace`
  {value "5:08", unit "/km"}, `avgHr` "152 bpm", `maxHr` "159 bpm", `gain` "137 m".
- `splits[]` per km: `index`, `label` ("KM 1"; a short last one "KM 8.4"), `distance`, `time` s, `pace` s/km,
  `paceText` "5:08/km", `avgHr`, `gain`, `loss`, `elevationChange`, `firstPoint`/`lastPoint` (into the route).
- `route.points[]`: `x`, `y` in a unit box (north up, aspect kept, longer side 1; `route.width`,
  `route.height`, `route.aspect`, `route.metersPerUnit`), and per point `t` (s), `moving` (the clock to show),
  `dist` m, `alt`, `speed` m/s, `pace` s/km, `hr`. `fitRoute(route, {x, y, w, h}, inset)` gives frame pixels;
  `polylinePath(pts, from, to, tail)` gives path data, partly drawn if you like.
- `elevation[]` {dist, alt} (smoothed) and `elevationRange` {min, max}.
- `weather`: made-up {temp "21°C", wind "WIND 10 KM/H N", sky "Partly cloudy", icon (path on a 256 grid)}. Outdoor stories
  print it under the title; the demo's weather needs no credit.
- `activity`: the full model (`@endou/core/model`), for anything else. Heart-rate colours always come from
  Garmin's zones: `hrZoneColor(hr, maxHr)` from `@endou/core/hrZones` (max HR: 185).

## What the draw list has (`../../drawlist.ts`)

- **group** `{ x, y, rotate (deg), scale, opacity, blend, blur, clip, children }`: translate, then rotate, then
  scale, around the group's origin. The only place for opacity, blend, blur and clips.
- **rect** `{ x, y, w, h, r?, fill }` (rounded corners via `r`).
- **path** `{ d, fill?, stroke?, width?, cap?, join? }`: `d` uses absolute **M L C Q Z only**. Convert any other
  SVG path (arcs, relative, H/V, S/T) once with `pathAbs(d)` from `../../pathAbs`. Helpers: `circlePath`,
  `roundRectPath`, `linePath` (drawlist), `fitRoute`, `polylinePath` (`_types`). Fill rule is non-zero.
- **text** `{ text, x, y (alphabetic baseline), size, face, fill, align?, tracking? (em), box? }`: one line, in a
  bundled face, painted glyph by glyph where our metrics put them.
- **Paints**: `'#rgb' | '#rrggbb' | '#rrggbbaa' | 'rgba(…)'`, `{ linear: [x0,y0,x1,y1], stops }`,
  `{ radial: [cx,cy,r], stops }`, in the node's own coordinates. For fills, strokes and text.
- **Clips**: `{ rect: [x,y,w,h,r?] }` or `{ d }` on a group, in its coordinates. Hard-edged (antialiased).
- **Blend**: `normal`, `screen`, `multiply`, `plus` on a group.
- **Blur**: `blur` px on a group (Gaussian, sigma = blur/2), our own CPU blur on every frame, no cache: keep
  blurred groups few and small. Opacity < 1 on a group with several children also costs a layer.
- **Text helpers** (`../../text.ts`): `textBox(text, {face, size, fill, left, right, y, align, tracking, minSize})`
  (one fitted line in a box), `lineOfRuns(runs, {left, right, y, align})` (mixed faces and sizes on one baseline,
  e.g. "8.44" big + "km" small), `fitLine`, `fitLines` (up to two lines), `stack` (rows that fit),
  `measure`, `glyphRun` (each glyph's x, for per-glyph placement and animation), `baseline`, `lineBox`,
  `face(id)` (ascent, descent, capHeight per em). Tracking is ours, in em after every glyph; never canvas
  `letterSpacing`.

## What does not exist (do not fake it with something else)

No line dashes (cut the path into pieces yourself), no text on a path (place glyphs from `glyphRun`, each in a
rotated group), no masks (only clip shapes), no shadows (a blurred copy underneath), no conic gradients or
pattern fills, no opacity on a leaf node (wrap it in a group or use an rgba paint), no images (the `image` node
draws nothing in `renderStill`/export), no filters (`ctx.filter` is not used: Safari lacks it), no CSS, DOM, 3D
or perspective (project to 2D paths yourself), no multi-line paragraphs, no OpenType features (no ligatures,
no tabular or lining figure switch), no network (no map tiles). Characters a face lacks (emoji, Greek) are
dropped.

## Bundled faces (`FACES`; see `packages/engine/fonts/README.md`)

`space-grotesk-400` `-500` `-600` `-700` · `anton-400` · `bebas-neue-400` (caps only) · `archivo-500` `-700`
`-900` · `barlow-condensed-500` `-700` · `oswald-500` `-700` · `unbounded-500` `-800` · `syne-700` `-800` ·
`fraunces-400` `-700` · `instrument-serif-400` · `instrument-serif-400-italic` · `dm-serif-display-400` ·
`playfair-display-700` `-900` (old-style figures) · `jetbrains-mono-400` `-700` · `space-mono-400` `-700`.
Digits are proportional except in the monos, Bebas Neue and Archivo 900, so a number counting up in other
faces shifts as digits change: right-align it, or give each digit its own fixed cell.

## Rules

- **Text sits in fixed boxes.** Every text node has a `box` and never pushes anything; too long shrinks, then
  ends in an ellipsis. Use `textBox` / `lineOfRuns` with `left` / `right`. The harness counts any text leaving
  its box on any frame, and text without a box.
- **One theme object.** Every colour derives from one `Theme` (`@endou/core/story/themes`: start from
  `themeFor('run', id)` or spread one with your own `bg`, `ink`, `accent`, `palette`) through `dim`, `alpha`,
  `mix`, `onColor`, `ramp`. No stray hex values in the drawing code; heart rates use the zone colours.
- **Credits are static and visible.** `data.deviceCredit` under the title on every frame, never animated
  (no fade, no move); `data.closingCredit` on the closing card at full strength, never animated. Frame 899 is the
  closing card fully in (the app's image export shows it).
- **The route is an object, not a map.** No map zoom, no camera that follows or flies along the route, no 3D
  terrain or aerial flyover (Strava's Flyover; we told Strava we don't build one), no satellite or tiles.
- **Leave room for Instagram's bars**: the existing story keeps the header from y≈200 and the closing credit
  about 300 px above the bottom.
- **Demo data only**, and no AI-generated text about the activity.
- **Do not edit shared files**: the engine (`src/*.ts`), `_types.ts`, this README, the harness
  (`apps/directions`), fonts, scripts. If you need something the engine lacks, write it down instead, in a
  `// WISHES:` comment at the top of your file and in your report, and work around it.
