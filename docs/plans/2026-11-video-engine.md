# Our own video engine, templates and the creators studio

> **Superseded (2026-12-18).** The engine was built, then rolled back: stories are Remotion compositions again (`packages/story`), with one theme (Afterglow). Kept for history; nothing here describes the code.

Written 2026-11-30. Replaces Remotion with an engine of our own, turns stories into published templates, and adds a private studio to design them. Read `CLAUDE.md` and `docs/research/2026-10-strava-limits-and-stack.md` first; their rules still apply. Packaging, sign-in and payments: `docs/plans/2026-12-app-stack-and-payments.md`.

## Why

- **Remotion's licence.** `licenseKey: 'free-license'` holds only while the company is 3 people or fewer. A paid launch probably ends that.
- **Remotion renders HTML/CSS, and that is where browsers differ.** The render-safe list in `CLAUDE.md` exists because its web renderer drops z-index, 3D, backdrop-filter, blend modes, clip-paths and filters. Our own engine never renders HTML.
- **The app is going into Capacitor.** One web codebase becomes the iOS and Android apps, running in WKWebView (WebKit) and Android System WebView (Chromium). The engine needs only a canvas and a video encoder. iOS's WKWebView has both (§5); Android's is unverified.
- **We use little of Remotion.** Its timing helpers (`interpolate`, `Easing`, `spring`), `Series`, `useCurrentFrame`, `Player`/`Thumbnail` and the two `render*OnWeb` calls. `pacing()` and `lapTimeline.ts` are already ours.
- **The studio needs stories as data** (§3), which a Remotion composition is not.

Not a general HTML/CSS-to-video engine. That means re-implementing a browser's painting, and it would end with its own unsupported-CSS list. The engine draws a fixed set of shapes, and the template format can describe only those.

## 0. Rules: one thing that works (decided 2026-11-30)

A stable version first. One thing that works on every supported device beats many things of which some break.

- **Supported devices only, no fallbacks.** The app needs iOS 26 or later (Safari 26 is the first with full WebCodecs). Android and desktop browsers are supported when they pass the startup check. There is no native encoder plugin and no server render. A device that fails the check sees a clear "this device can't make videos" screen instead of an export that might break.
- **The startup check is a real test encode**, about 2 s of frames through the exact export path, cached per device and OS version. `isConfigSupported` is not enough: on iOS it said yes to High profile, and the encoder then stalled.
- **One code path per feature.** If a feature needs a fallback on any supported device, every device uses the fallback, or the feature is left out. So: our own CPU blur everywhere (never `ctx.filter`), one H.264 config everywhere, letter spacing done by our own layout (never canvas `letterSpacing`).
- **The format holds only verified features.** A layer type, effect or property enters the template format only after the lab proves it on every supported device. The studio cannot offer what the format does not have.
- **Everything not yet proven is tracked in [issue #11](https://github.com/harisliv/endou/issues/11)**, "Prove the video engine on every supported device", and stays out of the app until its box is ticked.

## 1. Engine

```
template + Activity + length ──► sceneAt(frame) ──► draw list (plain JSON) ──► backend ──► canvas ──► encoder ──► MP4
```

- **`sceneAt(frame)` is pure.** Plain TypeScript, no DOM, canvas or React: the same rule as `model.ts` and `story/*timeline.ts`. It returns a list of nodes: `group` (translate, rotate, scale, opacity, blend, blur, clip), `rect`, `path` (SVG path data), `text`, `image`. Paints are colours, linear and radial gradients. The lab's `lab/shared/scene.js` header is the first version of the spec.
- **One backend draws for the preview, the still and the export.** The Player becomes a canvas the engine draws at the playhead. The playhead lives outside React state, so scrubbing never re-renders React.
- **Text layout is ours** (below). The story shells use HTML text in flexbox for headers, totals cards and callouts (about 120 elements across `LapStory`, `PiecesStory`, `SplitsStory` and `ui.tsx`). This is the largest single piece of work; the scenes in `story/scenes/` are already SVG paths.
- **Credits are drawn by the engine, not by templates.** "Made with endou · Powered by Strava" and the Garmin device credit stay static and visible in every template; a template cannot move them off screen or cover them.

### Text layout: fixed boxes, no flexbox

Canvas has no flexbox, and building one is exactly the "hundred things" rule 0 avoids. The layout is deliberately small:

- **Every text box has a fixed position and width** set by the template. Text never pushes other elements around.
- **Text always fits its box.** One line by default, two at most (titles), broken at spaces. Text that doesn't fit shrinks in steps down to the box's minimum size, then ends in an ellipsis. It never overflows.
- **Inline runs.** One line can mix sizes and fonts ("42.20" large, "km" small) and is still one box.
- **Stacks.** A vertical list of fixed-height rows with a fixed gap (the totals grid, the callout columns). A row that would fall outside the stack is left out, never squeezed.
- **Widths come from the font files, not the browser.** A build step extracts each font's advance widths and kerning into a metrics file, and the layout measures with those, never with `measureText`. Every browser then makes the same line breaks and the same sizes, and only paints the glyphs where the layout put them. A 3% margin in every box absorbs small differences in how browsers paint.
- **Layout runs once per story, in plain TypeScript**, before the first frame. A test lays out every template × demo activity × length in Node, with no browser, and fails on any overflow.
- **Bundled fonts only.** A curated set shipped with the app (Latin and Greek subsets), each with its metrics file. No Google Fonts at runtime.
- **Characters the fonts don't have** (emoji, other scripts in an activity title) are dropped before layout, so nothing paints in an unknown system font. Until decided otherwise (see the issue).

### Backend: Canvas 2D (recommended by the lab results, §5)

Canvas 2D was faster than CanvasKit (Skia in WebAssembly) on every engine we measured, needs no download, and holds no extra memory. CanvasKit's advantages were identical pixels everywhere and blur on Safari, and both are covered otherwise:

- **Blur.** Safari has no `ctx.filter`, so the backend always blurs layers itself (a CPU box blur on a downscaled copy) in every browser, per rule 0. On the iOS simulator it drew the test story at 11 ms a frame.
- **Identical pixels.** Not needed. Regression checks compare frames with a tolerance instead of checksums.

CanvasKit cost 7.3 MB of WebAssembly (2.9 MB gzipped), took 128 MB of memory on load that it never returns, crashed WebKit when encoding straight from its WebGL canvas, and its pixel-identical CPU path takes about 200 ms a frame. The draw list stays backend-neutral, so it can be added later if an effect needs it.

## 2. Encoding

- **WebCodecs `VideoEncoder`, H.264, muxed by Mediabunny** (`mediabunny`, MPL-2.0: fine in a closed app as long as its files stay unmodified). Frames go to the encoder as soon as they are drawn, never kept, with a keyframe every 2 s and the MP4 written in memory with the index first (fast start).
- **One config everywhere: H.264 Baseline, level 4.0** (`avc1.424028`), 10 Mbps, hardware preferred. High stalled after 7 frames on iOS (also Mediabunny issue #541), and per rule 0 every device uses the config that works on all of them.
- **A stall watchdog.** If the encoder makes no progress for 5 s, the export stops with a clear message. No silent retry with another config.
- **No fallbacks** (rule 0). A device without a working H.264 `VideoEncoder` fails the startup check and can't export.
- **Saving.** Inside Capacitor, `navigator.share` and `<a download>` don't apply; use Capacitor's Share and Filesystem plugins. The website keeps today's Share button.

## 3. Templates

A story becomes a **template**: versioned JSON that the engine interprets. Never code, because Apple's guideline 2.5.2 forbids an app downloading code that changes what it does; downloading content is fine.

- **Layers on a timeline.** Text; stat (an activity field plus a format); repeaters (one per split or lap); map; route; charts (elevation, heart rate, pace); lap scenes (track, treadmill, pool, indoor); shapes; images; groups.
- **Every property can be keyframed** with easing curves: position, size, rotation, opacity, colour, type size and spacing, blur and glow, masks and the map framing.
- **In and out points** with preset entrances and exits, staggering (each split a few frames after the last), and text animated per letter, word or line. Today's `effects.ts` entries become presets.
- **Palette and fonts by name.** Layers refer to palette slots and font roles, so one design takes many palettes and pairings. `themes.ts` becomes the first set of palettes. Fonts come only from the bundled set (§1, text layout).
- **Any activity, any length.** A template is designed at 30 s in sections (intro, journey, totals, closing card). Shorter lengths drop sections the way `pacing()` does today, and any length can be overridden by hand. Repeaters handle 3 splits or 42.
- **Versioning.** Each template states the format version and the minimum engine version. An app with an older engine skips templates it can't draw.
- **Validated before publishing.** Every template is rendered across all demo activities (`strava/demo.ts`: run, intervals, ride, trainer, pool, open water, triathlon) at all five lengths. Checks: text fits its box, credits are visible, export stays inside a time budget on a slow phone. Reference frames are saved and re-checked whenever the engine changes.

## 4. Studio and publishing

- **Studio.** An admin-only route, private to the owner for now. A timeline with layers and keyframes, a property panel, the real engine as the preview, and a switcher for the demo activity and length. It previews only demo data, never a real athlete's activities.
- **Variants.** A template exposes settings (palette, font pairing, effect set, layout options). The studio lays out a grid of combinations to pick from. No AI on Strava data; AI over templates and made-up data only, if ever.
- **Publishing is a CDN, not a database.** Publish writes each template as an immutable JSON file, plus its fonts and images, to a CDN (Vercel Blob or Cloudflare R2), with a small manifest. The app bundles a copy of the catalogue, so it opens instantly and works offline, then fetches only what changed. Studio drafts can live in Convex for live autosave; Convex is never in a user's path.
- **Map tiles.** The real latency today is OpenFreeMap. Self-hosted PMTiles on the same CDN is the speed win.
- **Selling templates is allowed**: the rules let us charge for themes, never for access to Strava data.

## 5. Lab results

`lab/` (uncommitted) runs four tests: encode only, Canvas 2D drawing, CanvasKit drawing, and the full export (draw 900 frames of a 1080×1920 test story, encode, play the MP4 back). Speeds are times faster than real time for the 30 s story; the simulator runs on the Mac's CPU and GPU, so its speed says nothing about a phone, only whether it works.

| Where | Encode only | Export, Canvas 2D | Export, CanvasKit |
|---|---|---|---|
| Chromium (Mac, headless) | 13.3× | 8.6× | 3.9× |
| WebKit (Mac, headless) | 9.1× | 6.1× | 2.5× (via a 2D copy) |
| Firefox (Mac, headless) | 8.9× | not run | not run |
| iOS 27.1 simulator, Safari | 2.0× | 2.9× | 2.0× (via a 2D copy) |
| iOS 27.1 simulator, WKWebView over http://localhost | 4.8× | 2.9× | 2.0× (via a 2D copy) |
| iOS 27.1 simulator, WKWebView, `capacitor://` scheme | 5.2× | 2.9× | 2.0× (via a 2D copy) |

The WKWebView rows come from a bare test app (SwiftUI, one `WKWebView`, built with `swiftc` for the simulator; source and run steps in `lab/ios-shell/`). In the `capacitor://` run the lab's files are bundled in the app and served by a `WKURLSchemeHandler`, the way Capacitor serves its web build.

Findings:
- **WebCodecs works inside an iOS app's WKWebView**, the question that parked Capacitor in `docs/plans/2026-10-rebuild.md`. A `capacitor://` page is a secure context, WebAssembly is allowed, and module scripts and `instantiateStreaming` work through the scheme handler.
- Every MP4 played back at 1080×1920 and 30 s, and the frame read back at the 29 s seek matched.
- iOS Safari: Baseline H.264 only (High stalls), no canvas `filter` (the CPU blur took over), preview at 30 fps with no dropped frames.
- WebKit crashes when it encodes straight from a WebGL canvas; copying into a 2D canvas first fixes it. This only matters for a WebGL backend.
- Canvas 2D checksums differ between engines, so cross-device checks need a pixel tolerance.

Everything not yet proven (real iPhones, iOS 26, Android, Firefox export, memory, the Capacitor runtime, sign-in in the app and more) is listed in the GitHub issue from rule 0.

## 6. Open decisions

1. **Map framing.** On 2026-10-11 we decided never to zoom, follow or fly along a route, and told Strava we don't build a Flyover. The studio wants zooming into map areas. Proposed line: 2D framing keyframes to fixed regions of a flat map are allowed; tilt, terrain and any camera tied to the athlete's position or the route are not. The format would have no "follow" option at all. **Decided 2026-12-16: the owner said yes**; `CLAUDE.md` updated.
2. **What "generate variants" means**: combinations of settings (proposed), or AI suggestions on templates.
3. **How free the studio is**: settings on built-in blocks first, freeform layers next (proposed), or freeform from the start.
4. **Who uses it**: the owner only for now; outside creators later would need accounts, review and maybe revenue sharing.

## 7. Order of work

1. Engine package (`packages/engine`): draw list, Canvas 2D backend, encoder, startup check, the lab's tests as its regression suite.
2. Text layout: font metrics build step, boxes, runs, stacks, the Node overflow test.
3. Template format, with `LapStory` and the Minimal scenes ported as the first template; compare against Remotion's output for look, speed and size.
4. The other stories as templates (`PiecesStory` with the wireframe, `SplitsStory`), behind a flag; remove Remotion at the end.
5. Studio.
6. Publishing (CDN and manifest) and PMTiles.
7. Capacitor shell with Share and Filesystem.

No step starts on something the issue still lists as unproven for it.

## 8. Verification on every OS (decided 2026-12-10)

Supported: devices from the last 2–3 years, meaning iOS 26+, Android 14+, current macOS and Windows 11. Free tools only, and nothing installed on the owner's Mac.

| OS | What runs | Where |
|---|---|---|
| Windows 11 | Chrome, Edge, Firefox | GitHub Actions, Windows runner |
| macOS | Safari, Chrome, Firefox | GitHub Actions, macOS runner |
| iOS 26+ | Safari, and the app shell in both modes (http and `capacitor://`, `lab/ios-shell/`) | GitHub Actions, macOS runner, iOS 26 simulator |
| Android 14+ | Chrome, and a bare Android WebView app serving bundled files the way Capacitor does | GitHub Actions, Linux runner, Android emulator |
| Real Android phones | The Android test app on 2023+ phones covering Qualcomm, Samsung Exynos, MediaTek and Google Tensor | Firebase Test Lab, free Spark daily quota |
| Real iPhone | Safari | The owner opens one link; the lab runs by itself and reports back |

- **Pass:** the startup check passes; the MP4 exports and plays back; its duration and frame count are right; its frames match the reference images within a tolerance; no text overflows.
- **Speed:** cloud machines have no GPU, so only real phones count.
- **Firebase:** project `endou-lab-3f1758`, on the Spark plan with no billing. The service account `test-lab-ci` has Editor on that project only. Its key is the GitHub secret `FIREBASE_SA_KEY`; the project ID is the GitHub variable `FIREBASE_PROJECT_ID`.
- **Untested devices:** the app's startup check still means a device we never tested can't make a broken export. From TestFlight and Play testing on, anonymous check and export results per phone model catch any device that fails, and it joins the test list.
