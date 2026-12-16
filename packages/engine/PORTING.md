# Porting a story to the engine

How a Remotion story (`packages/story/src/story/*.tsx`) becomes an engine story (`packages/engine/src/stories/*.ts`),
how to check it against Remotion, and the rules it must follow. `src/stories/lapTrack.ts` is the reference: read
it next to `LapStory.tsx` and `scenes/Minimal.tsx`.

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

While the totals card fades in over the header, Remotion still shows the header's credit under the card. Do
the same: push `deviceCredit(kit, activity, head.credit)` into your nodes under the cover (lapTrack does), and
return the card's slot as `credit`.

## The shell (`src/shell.ts`, the engine's `ui.tsx`)

| Module | What | ui.tsx counterpart |
|---|---|---|
| `shell/kit.ts` | `storyKit()`: theme, `display(weight)` and `body(weight)` face ids (CSS weight matching against what Remotion loads), `fs()`, `dim()`, `soft`, `hrColor()`, effects, weather. `kitFaces(theme)` | ThemeProvider, useTheme, useHrColor, fs, display |
| `shell/css.ts` | Where CSS puts a line: `baseline()` (Chrome's rounding), `valueLine()`, `column()`, `LEFT`, `RIGHT`, `SIDE` | line boxes, padding |
| `shell/type.ts` | Text in fixed boxes: `caps()`, `displayText()`, `valueUnit()`, `titleBlock()` (two lines max, then smaller, then an ellipsis) | smallCaps, display, Stat's value line |
| `shell/backdrop.ts` | `backdrop(theme, frame, {opacity, glowAt})`: colour, gradient, glow and all 15 patterns. `fadePanel()` | Backdrop, fade |
| `shell/header.ts` | `storyHeader()`: fade, caption and date, label and clock on one baseline, credit row | LapStory/SplitsStory Header |
| `shell/credits.ts` | `creditRow()` (credit plus weather, wraps rather than crowd), `deviceCredit()`, `sourceCredits()`, `storyScene()` | DeviceCredit, WeatherBadge, CreditRow, SourceCredits |
| `shell/entrance.ts` | `cardEntrances()` with every totals effect (rise, pop, stamp, slide, unfold, fade), `entrance()` (CSS transform-origin semantics) | cardEntrances, useCardEntrances, poseStyle |
| `shell/card.ts` | `cardHead()` (caption, moving time, credit row), `statsRow()` (Stat, space-between) | LapTotals/SplitsTotals top, Stat |
| `shell/checks.ts` | `checkStory()`: the checks every story passes on every frame | |
| `shell/route.ts` | `routeStroke()`: a route path in the theme's route style (solid, glow, outline, dashed, double, chunky, marker), the landing flash, `unit` for non-scaling strokes; `dashPath()`, `withAlpha()` | RouteStroke |

`closingFrame(length)` is the frame Image export renders (core `endFrame`), the same card at every length.

**Images** (the street map, any raster). A scene lists its images once in `Scene.images` (`{ id: SceneImage }`)
and draws them by id with `image` nodes. `sceneImage(blob, w, h)` (`src/images.ts`) decodes the blob to one
`ImageBitmap` the first time a backend acquires it, shares it between every backend open at once (preview plus
export is one bitmap, not two) and closes it when the last one is disposed; the scene itself keeps only the encoded
bytes. The backend acquires every image before frame 0 and fails whole if one does not decode, so a frame never
paints with an image missing. Keep a story to one 1080×1920-ish raster (8.3 MB decoded): WebKit caps the total
canvas memory of a page.

**The street map** (`src/map.ts`). `loadStoryMap(activity, options, { timeoutMs })` builds the whole-route raster
with the same `buildStoryMap` (OpenFreeMap tiles, `@endou/story/map/buildMap`) Remotion uses, once, before the
story is made, and returns `{ map, image, tiles }`. It never throws for the network: when the tiles fail or take
longer than 10 s it returns the route's projection alone (`routeOnlyMap`, no image), and the story draws the
route on the theme background. Pass the map's attribution with `storyScene(kit, activity, { mapCredit: true })`:
the shell draws "Map data from OpenStreetMap · © OpenMapTiles" on the closing card, entering with the story's
`mapCreditPose`, and `checkStory` requires it there.

The draw list has no dashes: cut dashed lines into segments (`dashPath`, or lapTrack's `dashedLine` for a
straight one), and no blur on strokes outside a group's `blur`.

## Rules

- **One code path on every device** (plan §0). No feature detection, no fallbacks inside a story.
- **Pure `sceneAt`.** Same frame, same list (`JSON.stringify` equal). Precompute per-frame sums (lapTrack's
  `lapMotion`) once in the scene, in the same 32-bit floats as the Remotion version if it uses them.
- **Draw-list vocabulary only.** No `ctx.filter`, no canvas `letterSpacing`, no CSS: tracking is a `Text` field
  the backend paints glyph by glyph; blur is a group's `blur`; clips are rects or paths. Order is z-order.
- **Group opacity costs a layer.** Put opacity on leaves (`alpha(colour, a)` or a group around one leaf) when
  the children do not overlap; `entrance()` does this for you. Use a real group opacity only over overlaps.
- **Text in fixed boxes.** Every text node has a `box`; layout comes from the font metrics (`text.ts`), never from
  a browser. Give the right-hand item of a row its measured width (as the header does for the date and the
  clock) and the rest to the other; long text shrinks, then ends in an ellipsis. Never let text push a neighbour.
- **Bundled fonts only.** Faces come from `kit.display()` / `kit.body()` (CSS font matching, so a weight lands
  on the file Remotion paints with). All 30 theme families are bundled (`fonts/README.md`); Latin everywhere,
  Greek in Inter, JetBrains Mono, Press Start 2P and Syne. Every other character a face lacks (Greek in a
  Latin-only face, Polish or Czech letters, Orbitron's middle dot) is painted by the face's bundled fallback
  (`src/fallbacks.ts`: one Greek-capable face per style, scaled to the face's cap height), on every device; the
  text node keeps the theme's face and the layout measures it run by run. Characters no bundled face has (emoji,
  Cyrillic) are dropped before layout, never painted in a system face. You need do nothing for this: `textBox`,
  `titleBlock`, `caps` and the rest handle it, and the backend loads the Greek and fallback files only when a
  frame's text needs them (`prepare`, called by the player, the export and the still).
- **Capitals through `upper()`** (shell/type.ts), never `toUpperCase()`: Greek capitals drop their accents, as
  Greek typesetting does ("Πρωινό τρέξιμο" → "ΠΡΩΙΝΟ ΤΡΕΞΙΜΟ"). `checkStory` flags capitals that kept them.
- **Colours from the theme.** `kit.t`, `kit.dim()`, `alpha`, `mix`, `casing`, `onColor`; heart rates always
  through `kit.hrColor()` (Garmin zones). No hard-coded colours.
- **Credits through `storyScene`.** Never draw "Powered by Strava" or the Garmin credit yourself, except the
  outgoing header credit under a cover (above).
- **Demo data in tests.** `@endou/story/strava/demo` activities, `demoWeather` for the weather. Never Strava.
- **The Strava and Garmin rules in `CLAUDE.md`** still hold: no terrain, no follow cameras, credits static.

## Tests and checks

`tests/<story>.test.ts`, in Node, no browser (`vp test` in `packages/engine`):

```ts
const r = checkStory(scene, activity); // every frame: finite numbers, text in its box and a listed face, no
expect(r.problems).toEqual([]);        // accented Greek capitals, device credit last and on screen, source
                                       // credits on the closing card
```

Run it for every length, every theme of the story's family, every totals effect, weather on and off, and
awkward data (a very long device name; lapTrack's test is the template). Also check the closing card is the same
at every length.

## Comparing with Remotion

Register the story in `apps/bench/src/stories.ts` (its theme family, default demo, how to build ours, how to
mount Remotion's), then:

```bash
LENGTHS=30,20,15,10,5 lab/matrix/compare.sh lapTrack out/compare-lapTrack 8841
lab/matrix/compare.sh lapTrack out/cmp-night 8842 "theme=track-night&weather=1&effects=slide,stamp&frames=134,756,899"
```

It builds the bench, renders the frames on our engine and on Remotion in the local headless Chromium (the one
`stills.sh` uses; Remotion needs the network for Google Fonts), runs the shell checks in the browser and writes
`out/<dir>/compare/<story>-<length>s/side-NNN.png` (Remotion | ours | differences in red) and `compare.json`.
Query keys: `theme`, `demo` (`+` joins activities into a race, `leg=N` picks its leg), `effects=<laps>,<totals>`,
`weather=1`, `frames`, `tiles=off` (map stories without their map) (`apps/bench/src/story.ts`).

**Remotion's web renderer draws an `<svg>`'s own `opacity` twice** (`turnSvgIntoDrawable` keeps the inline style
in the serialized image and the renderer applies it again), so an exported SVG fade is squared while the Player
fades it once. Put the opacity on a wrapping `div` in the Remotion story (SplitsStory does) before comparing.

Greek: the bench's `fonts` test (`apps/bench/src/fonts.ts`, on every CI target) checks that every face file and
every fallback run paints within 3% of the layout's widths; `tests=fonts&specimens=<theme ids>` also sends one
still per theme with a Greek title, place name and a mixed line.

**The tolerance** (`lab/matrix/compare.mjs`). Layout differs by design (fixed boxes and font-file metrics vs
flexbox and browser shaping), so pixel counts are not the test. Frames are compared in 8×8 averaged blocks; a
block differs when a channel differs by more than 16/255. A frame fails when 8 or more touching blocks differ
or 1% of all blocks do. The track lap story (14 themes × 5 lengths, weather, all effects) stays at 2 blocks or
fewer; erasing the device credit gives 23, the closing credit 57, moving the 200 px clock 2 px gives 21. A
failure means something moved or vanished: open the side-by-side image and fix the port, not the tolerance.

The design directions harness is separate: `lab/matrix/stills.sh <direction> <out> <port>`.

## CI

Add the story to `lab/matrix/ci/stories.txt` (`<name> <bench query>`). Every push to `engine/**`,
`build/launch` or the engine branch runs the `compare` job (every story, every length, Linux Chrome) and
uploads the side-by-side images. Commit tags add real browsers: `[win]`, `[android]`, `[mac]` (10× minutes; the
orchestrator spends `[mac]`, `[phones]`, `[bs]`, `[all]`). Each target runs every story as `<target>~<name>`;
the summary compares each with `mac-chrome~<name>` and Remotion vs ours with the same tolerance.

## Known differences by design

- Text sits in fixed boxes: a label too long for its box shrinks and gets an ellipsis where flexbox would
  overflow or wrap. The header's date and clock boxes are measured, so ordinary text lands where flexbox puts it.
- The credits are the last nodes of every frame (on top of everything), where Remotion had them in the header.
- Glyphs a face lacks paint in our bundled fallback (above), where a browser would pick a system face; glyphs no
  bundled face has are dropped.
