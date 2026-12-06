# 3D race story: Skia (CanvasKit-wasm)

**Score: 8/10.** One drawing layer for web and (by its types) react-native-skia, fast deterministic export in all three test engines, strong weather. It loses points for a 2.9 MB wasm download, hand-built layout and text, and no proof yet on a phone or on native.

## Run

```bash
npm install --legacy-peer-deps --ignore-scripts   # react / react-native peers are not needed on web
npm run dev                                       # http://localhost:5304  (?sky=rain&night=1)
node bench.mjs <chromium|firefox|webkit> [--sky=rain] [--night]
```

## Engine

| Package | Version | Licence |
|---|---|---|
| canvaskit-wasm (Skia, WebGL) | 0.42.0 | BSD-3-Clause |
| @shopify/react-native-skia (its `Skia` API and web adapter) | 2.14.0 | MIT |
| mediabunny (MP4 mux over WebCodecs) | 1.66.5 | MPL-2.0 (changes to its own files must be shared) |
| Barlow, Barlow Condensed (@expo-google-fonts) | 0.4.1 | OFL-1.1 |
| vite / typescript / playwright (dev) | 8.4.0 / 7.0.2 / 1.65.1 | MIT / Apache-2.0 / Apache-2.0 |

Cost: nothing, with no company-size limit. Icons come from `packages/core` (Phosphor, MIT). No other assets.

The adapter declares canvaskit-wasm 0.41.0; 0.42.0 is what runs here.

## How it works

- `src/scene/` draws frame `n` as a pure function into a 1080×1920 `SkCanvas`. Particles are hashed from their index.
- `core/story/wire.ts` supplies the 3D model, sketch, labels and card fit. Its camera and flags are replaced: a lower pitch (0.66), and tags placed by a solver in `world.ts`.
- **Height is exaggerated more than in the product:** up to 2.4× on top of wire.ts's 10×, capped at 16.5% of the route's width. The source is still only the altitude stream, and the swim is flat. On an 80 m course this looks hilly; dial `LIFT` down if that reads as dishonest.
- SkSL: lit ground (cloud shadows, wind gusts, rain rings, snow), sky (sun, rays, moon, stars, cloud), two world-space fog sheets. Geometry: 3D wind ribbons with eddies, rain, snow, lightning, wet reflections.
- `src/web/main.ts` is the frame loop, preview and export (`CanvasSource`, H.264, 10 Mbps).

## Measured (Apple M5 Pro, production build, 450 frames, 1080×1920)

| Browser (Playwright) | Export | File | Decodes 450 frames | H.264 profile | GPU reported |
|---|---|---|---|---|---|
| Chrome 158 (installed) | 6.1 s (two runs; earlier builds 6.4–7.5 s) | 18.86 MB | yes | High | ANGLE Metal, Apple M5 Pro |
| Chrome 158, rain | 7.2 s | 18.85 MB | yes | High | same |
| Firefox 159 | 11.3 s | 18.85 MB | yes | High | "Apple M1, or similar" (masked) |
| WebKit 27.2 | 6.2 s | 18.85 MB | yes | Baseline | Apple GPU |

- Download, gzip: JS **206 KB**, canvaskit.wasm **2,894 KB**, fonts about 193 KB.
- Ready in 0.5–1.1 s from a local server (no network cost included).
- Preview: holds 30 fps at 867×1541 in Chrome with iPhone 13 emulation (desktop GPU).
- CPU time issuing draw calls: 12–16 ms per full-size frame.
- Memory (Chrome): wasm heap 134 MB, JS heap about 48 MB. GPU memory not measured.
- Two exports of the same story differ in 8 bytes, all in the MP4's header timestamps.

**Not tested:** iOS Safari (Playwright WebKit is not iOS Safari: different encoder, memory limits and background behaviour), Android, any real phone, and the CPU-raster fallback. A browser without H.264 WebCodecs gets an error message, with no server fallback.

## Easy and hard

Easy: SkSL worked first time; blur, gradients, blend modes, fonts and paths behave the same in the three browsers; the export loop is about 40 lines; ground-plane maths is one 3×3 matrix, so map paths are built once.

Hard:
- No layout engine. Every card, column and baseline is placed by hand, and so is tag collision avoidance.
- No depth buffer. Draw order is manual.
- Text is per-font with no fallback, so non-Latin map names are dropped.
- The web adapter's `MakeVertices` joins per-vertex colours in quadratic time. Ribbons use texture coordinates into a gradient instead.
- Installing react-native-skia pulls native binaries: `node_modules` is about 910 MB.

## Carrying to native (react-native-skia)

**The drawing code should carry almost as is. This is shown by types, not by running it.**

- `src/scene/` (about 1,300 lines) is typed against react-native-skia's own `Skia` / `SkCanvas` types, typechecks, and touches no DOM. On web it runs through react-native-skia's own CanvasKit adapter.
- Change: `sk.ts` (21 lines, enum and type import paths). Replace: `src/web/main.ts` (host, fonts, loop).
- Preview: draw into a Skia `Picture` or canvas from a frame clock.
- Export: **the real work.** react-native-skia has no video encoder and there is no WebCodecs. It needs a native module (AVAssetWriter on iOS, MediaCodec on Android) taking frames from an offscreen surface.
- Check on a device: per-frame JSI cost (rain and snow pass about 2,000 point objects), Hermes support for `toLocaleDateString` options and for core's `\p{Script}` regex, and shader cost on mid-range Android (fog and ground are full-screen noise).

## Against the Remotion pipeline

- It replaces Remotion for this story: no licence, and preview and export are the same function.
- It does not reuse the current stories. They are React/SVG, so moving them means rewriting each as canvas draws, and rebuilding the Player's controls.
- Practical path: lazy-load Skia only for the 3D/weather story and keep Remotion for the rest. Hosting this canvas inside a Remotion composition is possible in principle and untried.
- No render-safe style limits: blur and blend modes work.

## Open problems

1. No phone and no native run.
2. 2.9 MB of wasm before the first frame; a custom Skia build could shrink it (untried).
3. The swim (1.5 km beside a 40 km loop, one fixed zoom) is tiny.
4. Leader lines for the swim and transition tags cross the bike and run lines.
5. Title, leg timeline, sport colours and layout are tuned to this fixture; themes, story lengths and other activity shapes are not handled.
6. In snow and fog the map sketch nearly disappears.
