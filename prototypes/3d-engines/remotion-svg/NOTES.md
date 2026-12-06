# remotion-svg: the baseline, pushed

What the product does today (Remotion, SVG projected with `packages/core/src/story/wire.ts`), plus two canvas layers for weather.

```
pnpm install --ignore-workspace
npm run dev                      # http://localhost:5305  (?sky=rain&night=1&frame=200)
node bench.mjs <chromium|firefox|webkit> [--sky=rain] [--night]
```

Layers, bottom to top: sky canvas (gradient, sun or moon, stars, ground light, cloud shadows, splashes, ground fog) → one SVG (map sketch, names, route) → air canvas (wind, rain, snow, clouds, haze, lightning) → DOM type. `scene.ts` (geometry, camera, timeline, tag placement) and `weatherCanvas.ts` (particles) are plain TypeScript; every frame is a pure function of its number (seeded tables). The same frame rendered twice gave identical PNG bytes.

## Versions

Remotion, `@remotion/player`, `@remotion/web-renderer`, `@remotion/google-fonts` 4.0.547; React 19.3.1; Vite 8.4.0; TypeScript 7.0.2; Playwright 1.65.1. Mediabunny comes with the web renderer.

## Licence and cost

- Remotion: source-available. Free for individuals and for-profit companies of up to 3 people (`LICENSE.md` in the package). Above that, per `docs/research/2026-11-video-engines.md`: "Automators" $0.01 per render, $100/month minimum. Prices were **not** re-checked on Remotion's site in this run. Remotion 5.0 changes the terms.
- Each export calls `www.remotion.pro/api/track/register-usage-point`, also on the free licence (seen in the network log). The product already does this and its privacy page discloses it.
- Mediabunny: MPL-2.0. React, Vite: MIT.
- Space Grotesk: SIL OFL 1.1, fetched from Google Fonts. Weather icons: Phosphor, MIT (from `packages/core`). Map data: © OpenStreetMap (ODbL). All clouds, particles and sprites are drawn in code; no image assets.

## Results (Apple M5 Pro, 15 cores, 24 GB)

15 s, 1080×1920, 30 fps. All four MP4s were decoded with AVFoundation: H.264, 450 frames, 15.0 s, 9.98–10.04 Mbps.

| Browser | Export, two runs | File | Memory, idle → peak | Renderer reported |
| --- | --- | --- | --- | --- |
| Chrome 158 (installed, headless) | 9.1 s, 10.6 s (rain 9.3 s) | 18.8 MB | 0.8 → 1.4–2.0 GB | ANGLE Metal, Apple M5 Pro |
| Playwright Firefox 159 | 26.2 s, 33.8 s | 18.8 MB | 1.1 → 2.9–4.1 GB | "Apple M1, or similar" (Firefox masks it) |
| Playwright WebKit 27.2 | 24.0 s, 27.4 s | 18.7 MB | 0.4 → 0.8–2.2 GB | Apple GPU |

- Other engines' benchmarks ran on this machine during the session. The second run started after they finished, with the load average still about 8, so treat timings as ±25%.
- Memory is summed RSS of the browser's processes: it double counts shared pages and is sampled every 0.7 s. It is large for a phone, above all in Firefox.
- **Playwright WebKit is not iOS Safari.** Nothing was run on a real iPhone or Android phone. The repo's research lists Safari 26+ and desktop Firefox 130+ for the web renderer.
- Preview (dev build, Chrome, M5 Pro): 30 fps; with the CPU throttled 4×, 26.7 fps, worst gap 51 ms. That throttle does not slow the GPU and is not a phone measurement.
- The page's Export button works (13.5 s on the dev server), with no page errors.
- JS: `jsGzipKB` 800 counts every chunk in `dist`. The page loads only one, 327 KB gzipped; the rest are lazy audio encoders that a muted export never fetches. The race fixture is a separate 192 KB gzipped.

Frames: `../results/remotion-svg-<browser>-{2s,8s,14s}.png`, `../results/remotion-svg-chromium-rain-8s.png`. The three browsers look the same.

## Easy

- Type, tags, totals card and credits: ordinary DOM, sharp everywhere.
- Map and route: `wireModel`, `wireSketch`, `wireLabels` and `project` worked as they are.
- Preview and export are the same component. Canvas layers drawn in `useLayoutEffect` exported with no extra work.
- Determinism, and the same picture in three browser engines.

## Hard, or not solved

- **No depth between layers.** Weather is either under the map or over the whole route; rain behind the route still draws over it. Fixing it means drawing route and weather in one canvas (or a 3D engine).
- No real lighting, fog per depth or volumetrics. Clouds are soft sprites and are the weakest part; fog is mostly a wash. Wind, rain, snow and lightning read well.
- Soft glows are stacked strokes and gradient sprites: the renderer has no SVG filters, and Safari has no canvas `filter`.
- SVG paths are rebuilt every frame, and the export renders one frame at a time.
- The swim is about 30 px wide at one fixed zoom. Ripple rings and its tag carry it, and the first 2 s look sparse.
- Some place names are crossed by the route, and "Poseidonos" sits under the swim tag for part of the video. Without `overRoute` only two names survived.
- Height is exaggerated about **34×** (wire's 10×, then up to 4× more, capped at 17% of the route's footprint): the course only climbs 83 m over 16 km of map.
- Wind direction is true to the map; its on-screen speed only scales with km/h, it is not to map scale.
- `?sky=snow` keeps the data's 23°C, so the override can look odd.

## Native iOS and Android

Remotion and the DOM do not run in React Native. `scene.ts` and the core helpers carry over unchanged. `weatherCanvas.ts` uses only paths, gradients, transforms, sprites and additive blending, which map closely to react-native-skia, as do the route's path strings. The type layer would be rewritten, and video needs a native writer (AVAssetWriter, MediaCodec) fed with Skia frames. None of that was tried.

## Fit with the current pipeline

It is the current pipeline: a new composition beside `PiecesStory`, same player, same `renderMediaOnWeb`, same render-safe rule. Nothing to replace. Before it could ship:

- Colours are hard-coded here; derive them from themes.
- Only 15 s exists; wire it to `pacing()` for 30/20/10/5 s, the still image, photos and effects.
- Move `scene.ts` to `packages/core`, the weather layer to `packages/story`, and use theme fonts.
- Measure export time and memory on a mid-range iPhone, and offer fewer particles there.

## Score: 7 / 10

For: lowest cost and risk by far (no new engine, about 1,600 lines), exports in all three browser engines, crisp design, deterministic, small download, geometry ready to share. Against: the weather is 2.5D with no occlusion or lighting, so it will look flatter than a good shader engine next to it; Firefox and WebKit take 24–34 s to export a 15 s video; memory is high. Good enough to ship as the weather version of the wireframe story, not the most spectacular 3D on offer.
