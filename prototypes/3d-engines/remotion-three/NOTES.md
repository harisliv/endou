# remotion-three: the smallest step from the current stack

Score: **8 / 10**.

## Run

```bash
pnpm install --ignore-workspace   # or npm install
npm run dev                       # http://localhost:5303  (?sky=…&night=1&frame=240&fx=none)
npm run typecheck
node bench.mjs <chromium|firefox|webkit> [--query=sky=rain]
node verify.mjs                   # decodes results/*.mp4, counts frames, saves screenshots
node probe.mjs <browser>          # what the web renderer captures and drops
node stills.mjs chromium <dir> 240 240:sky=snow   # single frames through the export path
```

## Engine and versions

`remotion`, `@remotion/{three,web-renderer,player,google-fonts}` 4.0.547 (the app is on 4.0.534), `three` 0.187.0, `@react-three/fiber` 9.8.2, `@react-three/drei` 10.7.9 (probe only, not in the story), `@react-three/postprocessing` 3.2.2 + `postprocessing` 6.39.6 (Bloom, Vignette), React 19.3.1, Vite 8.4.0. WebGL2 through `<ThreeCanvas>`; all scene shaders are our own GLSL.

## Results

Apple M5 Pro, 64-bit macOS. 450 frames, 1080×1920. Every MP4 decodes end to end in ffmpeg with 450 frames, 15.00 s, 30 fps.

| Browser (Playwright, headless) | Export | File | Bitrate | Stream | Memory idle → peak |
| --- | --- | --- | --- | --- | --- |
| Chrome 158 (installed, Metal GPU) | 7.8–8.4 s | 18.2 MB | 9.7 Mbps | H.264 High | 0.8 → 1.1 GB |
| Firefox 159 | 14–20 s | 18.6 MB | 9.9 Mbps | H.264 High | 1.3 → **4.1 GB** |
| WebKit 27.2 | 12.6–13.7 s | 18.7 MB | 10.0 Mbps | H.264 **Baseline**, full range | 0.8 → 1.3 GB |

- JS: 600 KB gzip downloaded (three, R3F and postprocessing are most of what is new; not split out). Race data is a separate 195 KB gzip fetch.
- Memory is summed RSS of the browser processes (shared pages counted more than once), sampled every 500 ms. Compare trends, not absolutes.
- Firefox reports its GPU as "Apple M1, or similar": that is Firefox masking the name, not the hardware.
- **Playwright WebKit is not iOS Safari.** No real iPhone or Android phone was tested, so export time, memory limits, thermals and share-sheet behaviour on phones are unknown. Firefox's 4 GB peak suggests phone memory is the first thing to test.
- Preview kept real time in all three (4.9 s of story after about 5 s of play). The page has no horizontal scroll at 390 px. WebKit logs `InvalidStateError: AudioDestinationNode is not initialized` from the Player in headless; export still completes.
- Deterministic: frame 240 rendered in three separate runs gave byte-identical PNGs. The decoded video frame against the Chrome still: 34.8 dB PSNR (Chrome), 34.6 (Firefox), 29.3 (WebKit, lower quality profile); they look the same side by side.

## What the web renderer captures and drops

Measured with `probe.mjs` (`renderFramesOnWeb`, frames 0, 1, 10; raw data in `results/remotion-three-probe-*.json`). Chrome, Firefox and WebKit agree except where noted.

| Case | Result |
| --- | --- |
| WebGL canvas, `preserveDrawingBuffer` false or true | Captured (we keep `true` as a precaution) |
| Transparent canvas over DOM | Captured, alpha correct |
| `ThreeWebGPUCanvas` | Captured. WebGPU in Chrome and WebKit; Firefox here fell back to three's WebGL2 backend |
| `EffectComposer`, as is | **Frame 0 (and every still) is black**; later frames fine |
| `EffectComposer` + hold and re-`advance()` | Fixed (`RedrawWhenPassesExist` in `src/scene/Scene.tsx`) |
| drei `<Html>` | **Dropped** in every frame |
| drei `<Text>` (troika) | **Missing on frame 0**; later frames fine. Loads its font asynchronously (from a CDN by default), outside `delayRender` |
| drei `<Line>` | Captured |
| `useFrame` reading the clock | **Not deterministic**: `advance()` gets `performance.now()`. Drive everything from the frame number |
| Scene state set in `useEffect` | **One rendered frame late**. Use render or `useLayoutEffect` |
| CSS on the canvas: opacity, transform, `mix-blend-mode: screen`, `border-radius`, `clip-path: inset()` | Applied |
| CSS `filter: grayscale()` on the canvas | Applied in Chrome and Firefox, **dropped in WebKit** |

DOM text, `text-shadow`, gradients, SVG paths and SVG text over the canvas came out in all three. From Remotion's limitations page (not probed): CSS 3D/`perspective`, `backdrop-filter`, SVG masks, multiple gradient layers and `writing-mode` are unsupported, `z-index` is partial, and anything not listed as supported is not. `useVideoTexture` and `useOffthreadVideoTexture` throw in client-side rendering.

## Licence and cost (remotion.dev, read 2026-11-29)

- `remotion`, `@remotion/web-renderer`, `@remotion/player`: Remotion License. `@remotion/three` and `@remotion/google-fonts`: MIT.
- **Free** for individuals, for-profit companies of up to 3 people (total headcount), non-profits (some need written permission) and evaluation; commercial use included.
- **Above that**, "Remotion for Automators" (our case: client renders and an embedded Player): $0.01 per render, bought in blocks of 1,000 ($10), **minimum $100/month**. "Creators" ($25/seat/month) is for manual local use. Enterprise from $500/month. A render is a successful video, audio, GIF or image sequence; stills and previews don't count.
- **Telemetry**: client-side renders always report to Remotion and it can't be turned off: licence key, the end user's IP, page origin, success or failure, production or development; no video content. The free tier passes `licenseKey: 'free-license'`. `isProduction: false` (used here) marks non-billable development renders. The privacy page should say this. Remotion 5.0 makes the key and telemetry mandatory for Automators and will change the licence slightly.
- H.264 patent licensing is not covered.
- Everything else: three, R3F, drei, react-postprocessing MIT; `postprocessing` Zlib; `mediabunny` (inside the web renderer) MPL-2.0.

## Assets

No third-party art, models or textures. Barlow and Barlow Condensed (SIL OFL, loaded from Google Fonts at runtime, as the app does). Weather icon paths from `packages/core` (Phosphor, MIT). Map sketch data © OpenStreetMap contributors (ODbL), weather from Open-Meteo (CC BY 4.0). Dev only: `ffmpeg-static` (GPL binary) for `verify.mjs`, never shipped; Playwright.

## What was easy, what was hard

Easy: the Player and web renderer work as they do now; a WebGL canvas is just another layer; DOM text stays crisp and is placed with core's own `project()`, so it matches the 3D exactly; frame-driven shaders match between preview and export without effort.

Hard: the black frame 0 with post-processing (silent: preview looks perfect, only the file is wrong); drei helpers that assume a live page; writing our own fat lines so a route can stop part-way along a segment; the swim and transitions are tiny at one fixed zoom (about 30 px), so they are carried by tags and leader lines.

## Fit with the current pipeline

Adds to it, replaces nothing: same Player, `renderMediaOnWeb`, frame budget and fonts. The 3D story would be one more composition with a `<ThreeCanvas>`, reusing `wireModel`, `wireLabels`, `project`, formatting and weather helpers from core; it could replace the SVG wireframe, and the flat stories stay as they are. Needs: the three packages added (lazy-loaded), a WebGL capability check next to `checkExportSupport()`, an upgrade from 4.0.534, and the frame-0 hold. Story lengths (20/15/10/5 s), themes, photos and the image export were not built here.

## Native iOS / Android

`@remotion/player` and the web renderer are browser-only. The plain-TypeScript domain code carries over, and the GLSL and particle maths should port to three on `expo-gl` (`@react-three/fiber/native`), but the text overlay would be rewritten, `postprocessing` is unproven there, and export needs a native frame-capture and encoder pipeline (AVAssetWriter / MediaCodec). The other route is running this web page in a WebView, which depends on WebCodecs there. Neither was tested.

## Score: 8 / 10

For: smallest change from today; real 3D weather (sky, sun, moon, stars, clouds, wind streamlines in the true direction, slanted rain with ground ripples, settling snow, fog banks, lightning); 8 s export in Chrome; deterministic; all three desktop engines produce a good file.

Against: paid licence with mandatory telemetry once past 3 people; silent capture traps (frame 0, `<Html>`, `<Text>`, clocks) that only a check of the exported file catches; Firefox memory; no native path; phones untested.

## Open problems

1. Test on a real iPhone and mid-range Android (time, memory, heat, share).
2. Firefox's 4.1 GB peak.
3. The frame-0 workaround relies on a 60 ms timer; an own render pass, or a "passes ready" signal, would be sturdier.
4. Swim and T1/T2 are small and crowded at one fixed zoom.
5. Only the demo race was tried; tag slots are fixed screen positions tuned to it and need a layout pass for arbitrary routes.
