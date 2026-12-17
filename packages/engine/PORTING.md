# Stories on the engine

How a story is built on the engine (`packages/engine/src/stories/*.ts`), how it is checked against its golden frames,
and the rules it must follow. Every story was ported from the app's Remotion compositions, which were removed on
2026-12-16 (their sources are at commit `5296159684`, `packages/story/src/story/`). `src/stories/lap.ts` (LapStory)
is the reference story; `src/story.ts` is the one factory the app, the bench and the tests build stories through.
`src/stories/splitBySplit.ts` (Split by split, 2026-12-16) is the first story made on the engine rather than ported:
it has no golden frames until the owner approves its look (then `golden.sh` with `GOLDEN_ENGINE=ours`, see
`lab/matrix/golden/README.md`).

## The shape of a story

A story is a pure function from props to a `Scene`. `sceneAt(frame)` returns the draw list for one frame
(`src/drawlist.ts`: group, rect, path, text, image) and nothing else: no DOM, no canvas, no clock, no randomness
that is not seeded. The same list drives the preview, the still and the export, on every device.

```ts
import { backdrop, cardEntrances, cardHead, kitFaces, storyHeader, storyKit, storyScene, type StoryFrame } from '../shell';

export const myStoryFaces = (theme: Theme) => kitFaces(theme); // the caller loads these: await loadMetrics(faces)

export function myStoryScene({ activity, theme, maxHr, showHr, length, effects, weather = null }: MyProps): Scene {
  const kit = storyKit({ theme, maxHr, effects, weather }); // theme, faces, sizes, colours, effects, weather
  const pc = pacing(length);
  // Lay out everything that does not change per frame here, once.
  const header = storyHeader(kit, activity, { caption: 'TRACK SESSION · 8 × 400 M', clockSample: '1:02:33' });

  return storyScene(kit, activity, {
    frames: pc.durationFrames,
    frame(f): StoryFrame {
      const nodes = [...backdrop(theme, f) /* , your venue, ... */];
      const head = header.draw({ label: 'LAP 3', clock: '4:12' });
      nodes.push(...head.nodes);
      // ...the totals card with cardEntrances(f - pc.outroEnd, pc.beat, kit.effects.totals) and cardHead().
      return { nodes, credit: head.credit, closing: onTotals };
    },
  });
}
```

`storyScene` adds the credits after the story's own nodes on every frame. A story never draws them itself and
cannot move, fade or cover them:

- the device credit ("GARMIN FORERUNNER 965") at the slot the frame returns (`credit`), required on every frame;
- the source credits ("Made with endou · Powered by Strava", plus Open-Meteo's when the weather shows) whenever
  the frame says `closing: true` (the totals card is up).

While the totals card fades in over the header, the header's credit still shows under the card (as it did in
the golden frames). Do that: push `deviceCredit(kit, activity, head.credit)` into your nodes under the cover (`lap.ts` does), and
return the card's slot as `credit`.

## The shell (`src/shell.ts`, the engine's `ui.tsx`)

| Module | What | ui.tsx counterpart |
|---|---|---|
| `shell/kit.ts` | `storyKit()`: theme, `display(weight)` and `body(weight)` face ids (CSS weight matching, as the golden frames did), `fs()`, `dim()`, `soft`, `hrColor()`, effects, weather. `kitFaces(theme)` | ThemeProvider, useTheme, useHrColor, fs, display |
| `shell/css.ts` | Where CSS puts a line: `baseline()` (Chrome's rounding), `valueLine()`, `column()`, `LEFT`, `RIGHT`, `SIDE` | line boxes, padding |
| `shell/type.ts` | Text in fixed boxes: `caps()`, `displayText()`, `valueUnit()`, `titleBlock()` (two lines max, then smaller, then an ellipsis) | smallCaps, display, Stat's value line |
| `shell/backdrop.ts` | `backdrop(theme, frame, {opacity, glowAt})`: colour, gradient, glow and all 15 patterns. `fadePanel()` | Backdrop, fade |
| `shell/header.ts` | `storyHeader()`: fade, caption and date, label and clock on one baseline, credit row | LapStory/SplitsStory Header |
| `shell/credits.ts` | `creditRow()` (credit plus weather, wraps rather than crowd), `deviceCredit()`, `sourceCredits()`, `storyScene()` | DeviceCredit, WeatherBadge, CreditRow, SourceCredits |
| `shell/entrance.ts` | `cardEntrances()` with every totals effect (rise, pop, stamp, slide, unfold, fade), `entrance()` (CSS transform-origin semantics) | cardEntrances, useCardEntrances, poseStyle |
| `shell/card.ts` | `cardHead()` (caption, moving time, credit row), `statsRow()` (Stat, space-between) | LapTotals/SplitsTotals top, Stat |
| `shell/checks.ts` | `checkStory()`: the checks every story passes on every frame | |
| `shell/route.ts` | `routeStroke()`: a route path in the theme's route style (solid, glow, outline, dashed, double, chunky, marker), the landing flash, `unit` for non-scaling strokes (the dashed style is cut by shapes.ts `dashPath`); `withAlpha()` | RouteStroke |

`closingFrame(length)` is the frame Image export renders (core `endFrame`), the same card at every length.

`shell/route.ts` has `RouteStroke` (the route styles: glow, outline, dashed, double, chunky, marker) as `routeStroke()`.

`src/shapes.ts` has the geometry SVG elements gave the Remotion scenes for free, as absolute M/L/C/Q/Z paths:
`ellipsePath()` (and `circlePath()` in `drawlist.ts`) start at the rightmost point and run clockwise like Skia's, `arcPath()`,
`rectPathD()`, `polylinePath()`, `flatten()`, and `dashPath(d, pattern, offset)`, which cuts a path with Skia's
dash rules (phase, closed contours joining the first dash to the last), so a dashed SVG stroke lands on the
same pixels. Shared pure geometry (venue shapes, per-frame motion tables, ride series) lives in
`packages/core/src/story/` (`venues.ts`, `lapMotion.ts`, `ride.ts`) and both engines import it.

**Images** (the street map, any raster). A scene lists its images once in `Scene.images` (`{ id: SceneImage }`)
and draws them by id with `image` nodes. `sceneImage(blob, w, h)` (`src/images.ts`) decodes the blob to one
`ImageBitmap` the first time a backend acquires it, shares it between every backend open at once (preview plus
export is one bitmap, not two) and closes it when the last one is disposed; the scene itself keeps only the encoded
bytes. The backend acquires every image before frame 0 and fails whole if one does not decode, so a frame never
paints with an image missing. Keep a story to one 1080×1920-ish raster (8.3 MB decoded): WebKit caps the total
canvas memory of a page.

**The street map** (`src/map.ts`). `loadStoryMap(activity, options, { timeoutMs })` builds the whole-route raster
with `buildStoryMap` (OpenFreeMap tiles, `src/map/buildMap.ts`), once, before the story is made, and returns `{ map, image, tiles }`. It never throws for the network: when the tiles fail or take
longer than 10 s it returns the route's projection alone (`routeOnlyMap`, no image), and the story draws the
route on the theme background. Pass the map's attribution with `storyScene(kit, activity, { mapCredit: true })`:
the shell draws "Map data from OpenStreetMap · © OpenMapTiles" on the closing card, entering with the story's
`mapCreditPose`, and `checkStory` requires it there.

The draw list has no dashes: cut dashed lines into segments with shapes.ts `dashPath` (the one dash cutter;
`routeStroke` uses it too), or lapTrack's `dashedLine` for a straight one, and no blur on strokes outside a group's `blur`.

## Rules

- **One code path on every device** (plan §0). No feature detection, no fallbacks inside a story.
- **Pure `sceneAt`.** Same frame, same list (`JSON.stringify` equal). Precompute per-frame sums (core
  `lapMotion()`) once in the scene, in the same 32-bit floats the Remotion version used, if it did.
- **Draw-list vocabulary only.** No `ctx.filter`, no canvas `letterSpacing`, no CSS: tracking is a `Text` field
  the backend paints glyph by glyph; blur is a group's `blur`; clips are rects or paths. Order is z-order.
- **Read back once from a CPU canvas.** A canvas the engine reads whole once (`toBlob`, `toDataURL`, `getImageData`)
  is made with `READ_BACK` (`{ willReadFrequently: true }`, `canvas2d.ts`) on every browser: the still's backend
  (`cpu: true`) and its layers, the map raster, the pixel checks. Safari reads a GPU canvas only when the machine gives
  it one: GitHub's macOS runners stopped on 2026-12-16 and every GPU canvas came back empty ("Canvas has no frame", no
  PNG, no map). The export and the startup check stay on the GPU canvas (a CPU one doubled desktop exports of the
  path-heavy stories), so such a machine fails the startup check, honestly; its still and map work.
- **Group opacity costs a layer.** Put opacity on leaves (`alpha(colour, a)` or a group around one leaf) when
  the children do not overlap; `entrance()` does this for you. Use a real group opacity only over overlaps.
- **Text in fixed boxes.** Every text node has a `box`; layout comes from the font metrics (`text.ts`), never from
  a browser. Give the right-hand item of a row its measured width (as the header does for the date and the
  clock) and the rest to the other; long text shrinks, then ends in an ellipsis. Never let text push a neighbour.
- **Bundled fonts only.** Faces come from `kit.display()` / `kit.body()` (CSS font matching, so a weight lands
  on the file the golden frames were painted with). All 30 theme families are bundled (`fonts/README.md`); Latin everywhere,
  Greek in Inter, JetBrains Mono, Press Start 2P and Syne. Every other character a face lacks (Greek in a
  Latin-only face, Polish or Czech letters, Orbitron's middle dot) is painted by the face's bundled fallback
  (`src/fallbacks.ts`: one Greek-capable face per style, scaled to the face's cap height), on every device; the
  text node keeps the theme's face and the layout measures it run by run. Characters no bundled face has (emoji,
  Cyrillic) are dropped before layout, never painted in a system face. You need do nothing for this: `textBox`,
  `titleBlock`, `caps` and the rest handle it, and the backend loads the Greek and fallback files only when a
  frame's text needs them (`prepare`, called by the player, the export and the still).
- **Capitals through `upper()`** (shell/type.ts), never `toUpperCase()`: Greek capitals drop their accents, as
  Greek typesetting does ("Πρωινό τρέξιμο" → "ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ"). `checkStory` flags capitals that kept them.
- **SVG text sets `svg: true`.** Remotion painted an `<svg>` through Chrome's SVG image path, where a `<text>`
  baseline sits on a 1/64 px grid in the group's scaled space (y × scale, cut toward zero) before the group's
  translation. In a translated or scaled group it can land half a pixel off where a canvas rounds the same y
  (the wire flags' .505 baselines). Text that was SVG in the Remotion story gets the flag (the pieces' `svgRuns`
  sets it); HTML text never does.
- **Colours from the theme.** `kit.t`, `kit.dim()`, `alpha`, `mix`, `casing`, `onColor`; heart rates always
  through `kit.hrColor()` (Garmin zones). No hard-coded colours, except a scene's own
  fixed art (the classic track's tartan and grass, the pool water, the cartoon skin and props): keep those as
  named constants (copied from the Remotion scenes, so the golden frames match).
- **Boxes on whole pixels.** Chrome keeps CSS lengths in 1/64 px and paints a box's background with both edges
  rounded to whole pixels; a rect the Remotion stories laid out with flexbox (bars, chips) has crisp edges there.
  Snap such rects the same way (`lap.ts` strip), or high-contrast themes differ along every edge.
- **Credits through `storyScene`.** Never draw "Powered by Strava" or the Garmin credit yourself, except the
  outgoing header credit under a cover (above).
- **Demo data in tests.** `@endou/core/strava/demo` activities, `demoWeather` for the weather. Never Strava.
- **The Strava and Garmin rules in `CLAUDE.md`** still hold: no terrain, no follow cameras, credits static.

## Tests and checks

`tests/<story>.test.ts`, in Node, no browser (`vp test` in `packages/engine`):

```ts
const r = checkStory(scene, activity); // every frame: finite numbers, text in its box and a listed face, no
expect(r.problems).toEqual([]);        // accented Greek capitals, device credit last and on screen, source
                                       // credits on the closing card
```

Run it for every length, every theme of the story's family, every totals effect, weather on and off, and
awkward data (a very long device name; `tests/lap.test.ts` is the template). Also check the closing card is the same
at every length.

## Comparing with the golden set

The golden set (`lab/matrix/golden/`, its README says what it holds and how it was made) is Remotion's frames from
before the switch: 71 story × length cases, a few frames each, with the map tiles they drew. Check the engine
against it after any change to a story, the shell, text or the backend:

```bash
lab/matrix/compare.sh out/cmp 8841                 # every case
SKIP_BUILD=1 lab/matrix/compare.sh out/cmp 8841 lapPool wire3d   # only these, reusing the build
```

It builds the bench (`apps/bench`, where `src/stories.ts` lists the stories and builds each through `src/story.ts`),
renders each case's frames on our engine in the local headless Chromium (the one `stills.sh` uses; `HEADLESS_SHELL`
overrides it), replays the recorded tiles so it needs no network, runs the shell checks in the browser and writes
`out/cmp/compare/<name>-<length>s/side-NNN.png` (golden | ours | differences in red) and `compare.json`. A case is a
line of `lab/matrix/golden/cases.txt`: a name, its lengths and a bench query (`story`, `theme`, `demo` (`+` joins
activities into a race, `leg=N` picks its leg), `effects=<laps>,<totals>`, `weather=1`, `3d=1`, `split=laps`,
`draw=whole`, `tiles=off`; `apps/bench/src/story.ts`). A deliberate look change re-renders its cases on our engine
once the owner has approved it (the golden README).

Greek: the bench's `fonts` test (`apps/bench/src/fonts.ts`, on every CI target) checks that every face file and
every fallback run paints within 3% of the layout's widths; `tests=fonts&specimens=<theme ids>` also sends one
still per theme with a Greek title, place name and a mixed line.

**The tolerance** (`lab/matrix/compare.mjs`). Layout differs from the golden frames by design (fixed boxes and
font-file metrics vs Remotion's flexbox and browser shaping), so pixel counts are not the test. Frames are compared in 8×8 averaged blocks; a
block differs when a channel differs by more than 16/255. A frame fails when 8 or more touching blocks differ
or 1% of all blocks do. The track lap story (14 themes × 5 lengths, weather, all effects) stays at 2 blocks or
fewer; erasing the device credit gives 23, the closing credit 57, moving the 200 px clock 2 px gives 21. A
failure means something moved or vanished: open the side-by-side image and fix the story, not the tolerance.

The design directions harness is separate: `lab/matrix/stills.sh <direction> <out> <port>`.

## CI

Every push to `engine/**`, `story/**`, `fix/**`, `build/launch` or the engine branch runs the `compare` job (`lab/matrix/compare.sh`
over every golden case, Linux Chrome) and uploads the side-by-side images. Commit tags add real browsers: `[win]`,
`[android]`, `[mac]` (the orchestrator spends `[mac]`, `[phones]`, `[bs]`, `[all]`). Each target runs every story
in `lab/matrix/ci/stories.txt` (`<name> <bench query>`) as `<target>~<name>`: startup check, export, playback,
preview, stills, fonts. `lab/matrix/ci/plan.mjs` splits them into jobs (one per story on Windows and the
emulators), so a new line needs nothing else. The `gate` job posts the target × story table and fails the run
when anything failed or never reported, or a map story drew without its map (tiles that failed, not `tiles=off`); failures that are the test environment's and not ours go in
`lab/matrix/ci/known-limits.txt`. The `summary` artifact compares each target's stills with `mac-chrome~<name>`.

## Known differences by design

Where the engine and the golden frames differ on purpose (the compare passes them):

- Text sits in fixed boxes: a label too long for its box shrinks and gets an ellipsis where flexbox would
  overflow or wrap. The header's date and clock boxes are measured, so ordinary text lands where flexbox puts it.
- The credits are the last nodes of every frame (on top of everything), where Remotion had them in the header.
- Glyphs a face lacks paint in our bundled fallback (above), where a browser would pick a system face; glyphs no
  bundled face has are dropped.
- Contextual alternates (`calt`) are left out, like ligatures, and stay out: Caveat (the lap views' Chalk themes)
  swaps in alternate letters in a browser (`LAP 1` paints `P.ss01`). The golden frames were rendered with them
  off on Remotion's side too (Caveat faces got `font-feature-settings "calt" 0`), so the reference shows what the
  engine ships: steadier, less varied handwriting than the Remotion export had.
- A block fading in is one group, as CSS composites it: a badge's text stays white over its pill. Remotion's web
  renderer multiplies `globalAlpha` per element (`drawing/opacity.ts`), so mid-fade its pill shows through the
  text. Frames where that crosses the tolerance (the BEST badge under the pop and slide totals effects in
  high-contrast themes) are Remotion's error, not the port's.
- Remotion's web renderer clips an `<svg>` to its own box even with `overflow: visible`, though its Player
  shows the overflow. We draw what the Player shows: the splits chart's dot over its tallest bar (a 2–4 block
  cluster in the 20 s route-drawn-whole compare, frame 210).
