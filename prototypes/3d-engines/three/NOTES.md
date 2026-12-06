# three.js prototype (engine `three`)

`pnpm install --ignore-workspace`, then `npm run dev` (port 5301), `node bench.mjs <chromium|firefox|webkit> [query]`,
`node verify.mjs <file.mp4> <out-prefix> [seconds...]`. Query: `sky=`, `night=1`, `gl=1` (force WebGL2).

## Engine
three 0.187.0 (`three/webgpu` + TSL, WebGL2 fallback, BloomNode), Mediabunny 1.66.5, own frame loop, no Remotion.
Vite 8.4.0, TypeScript 7.0.2, Playwright 1.65.1. One offscreen GPU canvas is copied to a 2D canvas, where the text
layer is drawn; preview and export share that path.

## Licence and cost
three MIT; Mediabunny MPL-2.0 (changes to its own files must be published); Barlow Condensed and Inter OFL (Fontsource);
Phosphor icons MIT (through core). No fees, no per-render cost. Map lines are OpenStreetMap data (credited).

## Browser results (Mac, Apple M5 Pro, 15 s, 1080×1920, clear sky)
| Run | Backend | Export | File | RSS idle → peak |
|---|---|---|---|---|
| Chrome 158, headless | WebGPU (apple metal-3) | 2.2 s | 17.05 MB | 744 → 848 MB |
| Chrome 158, `gl=1` | WebGL2 (ANGLE Metal) | 1.9 s | 16.96 MB | 753 → 986 MB |
| Playwright Firefox 159 | WebGL2 (WebGPU "disabled by blocklist") | 4.8 s | 17.22 MB | 1277 → 1636 MB |
| Playwright WebKit 27.2 | WebGPU | 1.9 s | 16.50 MB | 112 → 238 MB (see below) |

- All MP4s decode in Chrome: H.264 (High; Baseline from WebKit), 450 frames, no identical neighbours.
- **Playwright WebKit is not iOS Safari.** Nothing was run on a real iPhone, Android phone or desktop Safari/Firefox.
- The WebKit memory figure is probably too low: its content/GPU processes are likely outside the sampled process tree.
- Other skies in Chrome export in 2.1–2.9 s; one batch gave 5.8 s (fog) and 4.2 s (cloudy), probably because other
  work was using the machine. Fog took 2.8 s in an earlier run.
- Other skies and rain were not exported in Firefox or WebKit.
- Same frame rendered twice gives an identical PNG (WebGPU and forced WebGL2, dev server).
- JS 476 KB gzip, of which about 193 KB is the statically imported fixture. Fonts are not counted.

## Easy and hard
Easy: instanced GPU weather as pure functions of time, one TSL source for both backends, bloom, Mediabunny export.
Hard: matching core's wireframe pinhole camera (custom projection matrix) so labels and geometry agree; label layout
and all text by hand on Canvas 2D; TSL typings; tuning rain, fog and reflections so they don't read as artefacts.

## Native iOS / Android (not tried)
Data, wire geometry, timeline and palettes are plain TS. The three.js scene could plausibly run on react-native-webgpu,
but that needs proof. The Canvas 2D text layer would be rewritten (Skia), and export would move to AVAssetWriter /
MediaCodec: there is no WebCodecs or Mediabunny encoding there. Expect to port the scene, not reuse the app as is.

## Fit with the Remotion pipeline
It replaces Remotion for this story type: `render(frame)` is the preview clock and `exportVideo` replaces
`renderMediaOnWeb`. It would need its own player controls, story lengths, image export, theme mapping (palettes here
are separate from `themes.ts`), photos and effects, and the app would carry two renderers. Running the scene inside a
Remotion composition is the other route, untested here. Keep a server render fallback for browsers without H.264
WebCodecs (the app gates Export on `checkExportSupport`).

## Open problems
- Leg tag positions and draw timings are hand-tuned to this fixture; other routes need an automatic layout.
- The swim is tiny at the single fixed zoom.
- Preview always renders at 1080×1920; phone frame rate, heat and memory are unknown.
- Export runs on the main thread.
- `?sky=snow` keeps the fixture's 23 °C (only the sky is overridden).

## Score: 8/10
For: the best weather a browser can reasonably draw (wind, cloud shadows, rain, snow, fog, lightning, night), export
in about 2 s on this Mac, works on all three engines tested, MIT core, no fees.
Against: everything 2D is hand-built, layout is not general, no real-device evidence, high memory in Chrome and
Firefox, and native reuse is uncertain.
