# Babylon.js prototype — notes

A 15 s, 1080×1920, 30 fps triathlon story: Babylon.js for the 3D, a Canvas 2D overlay for text, our own frame loop, Mediabunny + WebCodecs for the MP4. No Remotion. **Score: 7/10.**

```bash
pnpm install --ignore-workspace
npm run dev                      # http://localhost:5302  (?sky=clear|cloudy|fog|rain|snow|thunder, ?night=1, ?gl=1)
node bench.mjs chromium          # firefox, webkit; --gl --sky=… --night --headed --skip-build
node shots.mjs <dir> "sky=fog:240"   # single frames from the last build (dev helper, uses port 5302)
```

## Versions and licences

| Package | Version | Licence |
| --- | --- | --- |
| @babylonjs/core | 9.38.0 | Apache-2.0 |
| mediabunny | 1.66.5 | MPL-2.0 (changes to its own files must be shared) |
| vite / typescript / playwright | 8.4.0 / 7.0.2 / 1.65.1 | MIT / Apache-2.0 / Apache-2.0 |
| Inter, Barlow Condensed (@fontsource) | latest | OFL |

No licence fee, seat count or company-size limit (Remotion's free licence stops at 3 people). Sport and weather icons and the map/projection maths are endou's own `packages/core` (Phosphor outlines, MIT). Map data © OpenStreetMap (ODbL); weather credit Open-Meteo (CC BY 4.0). H.264 comes from the browser's encoder. This is not a patent-licensing opinion.

## Measured (production build, headless, Apple M5 Pro, 2026-11-29)

| Browser | API used | Export, clear | Export, rain | File | Encoder | Decoded |
| --- | --- | --- | --- | --- | --- | --- |
| Chrome 158 | WebGPU | 1.7 s | 1.7 s | 18.9 MB, 10.05 Mbps | avc1.640028 | 450 |
| Chrome 158, `--gl` | WebGL2 | 2.3 s | 2.0 s | 18.9 MB, 10.06 Mbps | avc1.640028 | 450 |
| Playwright Firefox 159 | WebGL2 | 8.9 s | 7.4 s | 18.8 MB, 10.02 Mbps | — | 450 |
| Playwright WebKit 27.2 | WebGPU | 3.0 s | 3.0 s | 16.4 MB, 8.77 Mbps | avc1.424028 | 450 |

- Frame counts were checked twice: Mediabunny decode in the page, and AVFoundation `AVAssetReader` on the saved files (1080×1920, 15.00 s).
- The same frame after seeking elsewhere is pixel-identical (frame 170, clear and thunder, all three browsers, dev server). Different browsers and APIs are visually alike but not byte-identical.
- JS: **793 KB gzip**, of which the inlined fixture is about 190 KB. The rest is mostly Babylon (both engines, materials, shaders) and Mediabunny. In the product it would be a lazy chunk.
- No requests leave localhost.

**Browser honesty.** Playwright WebKit is not iOS Safari: nothing here ran on a phone, so iOS speed, memory limits and H.264 behaviour are unknown. Playwright Firefox reported "WebGPU is disabled by blocklist", so only its WebGL2 path ran; it is 4–5× slower than Chrome, with almost all the time in the frame draw (probably the GPU→2D canvas copy, not profiled). Firefox also masks the GPU name ("Apple M1, or similar"). WebKit gave a Baseline-profile stream at a lower bitrate.

## Memory

- JS heap after export: 84 MB (Chrome only; other browsers don't expose it).
- Not measured: GPU memory. By construction: one baked map texture (≤3072 px a side, up to about 50 MB with mipmaps), two 1080×1920 canvases, MSAA and glow targets, 35–37 meshes, about 30k vertices.
- The MP4 is built in memory (about 19 MB). A long or higher-bitrate export would want a streaming target.

## Easy

- `GreasedLine`: thick 3D lines with draw-on via `visibility`, native WGSL and GLSL, good for route, shadow, poles, bolts.
- `GlowLayer` limited to the route, head and bolts.
- WebGPU with a WebGL2 fallback behind one scene API; the two paths look the same.
- Reusing `packages/core` (projection, wire geometry, map names, weather, icons) unchanged.
- Mediabunny: the whole encode loop is about 30 lines.

## Hard

- **Particles.** `ParticleSystem` and `GPUParticleSystem` are stateful simulations, so a frame is not a function of its number. Wind, rain and snow are seeded vertex shaders instead.
- **Every custom shader twice** (WGSL and GLSL, 4 pairs). Babylon can transpile at run time only by downloading glslang/twgsl from a CDN.
- **Camera.** Matching core's pinhole projection needs an off-centre frozen projection and an override of `camera._getViewMatrix`, an internal that an upgrade could break.
- **Text.** Babylon GUI was not used; all text is a 2D canvas composited over the GL canvas.
- Small traps: trimming a submesh's `indexCount` drops its bounds and crashes the sorter.
- What Babylon gave here was lines, glow, materials and the two backends. The weather, the part that matters most, is hand-written shader work that any engine (or three.js, or raw WebGPU) would need.

## Open problems

- Leg tags sit in **hand-placed screen slots for this fixture**. A product needs automatic layout (`wireFlags` did not handle this race: no T1/T2, tags over the swim/run cluster).
- One fixed zoom over 40 km makes the 1.5 km swim tiny; rings round the drawing head help only while it draws.
- T1/T2 leaders are long and pass over place names.
- Snow and fog hide much of the map sketch; rain ripples can read as bubbles; the bike's amber reads yellow under the glow.
- Wind direction is true; its on-screen speed is stylised.
- Export runs on the main thread (yields every 5 frames). Not tried in a worker, in a backgrounded tab, or with the device under memory pressure.
- No server or `ffmpeg` fallback for browsers without H.264 `VideoEncoder`; they get an error message.

## Native iOS / Android

**Babylon Native** ([repo](https://github.com/BabylonJS/BabylonNative), MIT, commits within days of today) calls itself a *public preview in source form only*, with a contract that "will change". **Babylon React Native** ([repo](https://github.com/BabylonJS/BabylonReactNative), npm 2.0.8, 2026-10-26) packages it. Checked from READMEs and source, **nothing was built or run**:

- No WebGPU: it renders through bgfx (Metal on iOS, OpenGL by default on Android), so the GLSL shaders would be the ones used, translated natively.
- **No video encoding.** `NativeEncoding` is experimental and PNG-only. Export means our own module: render to a texture, feed AVAssetWriter / MediaCodec. This is the largest piece of work.
- No WebCodecs, so Mediabunny does not carry over.
- Post-processing is "partially supported", particles "not yet" (we don't use them), 2D controls "no plan". A Canvas polyfill exists, but our text overlay (fonts, Greek names, compositing) would likely be redone.
- `GreasedLine`, `GlowLayer` and our shaders are untested there.
- React Native baseline is 0.81.6, single view only, no Expo support, no JIT under Hermes/JSC. Behaviour with New-Architecture-only React Native (0.82+) is unverified.

What carries regardless of engine: `packages/core` geometry, the seeded frame-function design, the shader maths. Before choosing Babylon for the app, spike one thing: an iPhone and a mid-range Android rendering this scene offscreen into a hardware encoder.

## Fitting the Remotion pipeline

- **Replace** (what this does): own loop + Mediabunny. Fast and small to write, but preview controls, story lengths, image export, photos, themes and the other compositions would all have to be rebuilt.
- **Fit inside** (recommended if adopted; untested): a scene that renders frame *n* on demand can be driven by `useCurrentFrame()` into a canvas inside a composition, keeping Player and `renderMediaOnWeb`. Needs checking: canvas capture of a WebGPU canvas in the web renderer, async shader readiness (`delayRender`), and theme colours.

## Score: 7/10

- **For:** the weather looks like a place rather than an overlay; 1.7 s exports in Chrome; all three desktop engines produce correct 450-frame files; deterministic; permissive licence; WebGPU and WebGL2 parity.
- **Against:** about 600 KB gzip before the data, for a scene of lines and planes; built-in particles unusable; shaders written twice; an internal camera override; slow in Firefox; the native story is a preview with no video export.

## Strava rules

Flat sketch only: no terrain, elevation tiles, imagery, contours or extruded buildings. Height comes only from the route's altitude (swim flat). One fixed zoom, a slow turntable of about 50°, never following the route. No AI on activity data. Device, OpenStreetMap, Strava and Open-Meteo credits are static.
