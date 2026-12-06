# Video engines for endou: is anything better than what we use?

Researched 2026-11-29. Versions and dates come from the npm registry and GitHub; behaviour comes from each project's docs, source or issue tracker unless marked **unverified**. No engine was benchmarked or run for this note.

## Recommendation

1. **Keep Remotion and its web renderer.** No other maintained option renders our React DOM/SVG stories to MP4 on the user's device in Chrome, Firefox and Safari. Most "HTML to video" tools render in a server-side headless Chrome.
2. **Upgrade every Remotion package from 4.0.534 to 4.0.547 now** (see [Urgent](#urgent-the-pinned-version-can-hang-in-safari)). This is the most important finding.
3. **Get creativity from canvas layers inside Remotion, not from a new engine.** Draw 3D, shaders and particles into a `<canvas>` (`<ThreeCanvas>`, `<SkiaCanvas>` or our own), keep titles and credits in DOM/SVG. Which 3D library: let the prototypes in `prototypes/3d-engines/` decide.
4. **Keep the exit cheap.** Scenes stay pure functions of the frame number, geometry stays plain TypeScript in `@endou/core`. A custom Mediabunny loop can then replace the web renderer if licence cost or speed demands it.
5. **Do not build server rendering yet.** First measure which real devices fail `checkExportSupport()`.

What would change this: the prototypes show a canvas-only renderer is far faster on a mid-range iPhone; or the licence cost stops being acceptable; or the story stops needing DOM layout.

## Urgent: the pinned version can hang in Safari

- WebKit bug: the H.264 `VideoEncoder` accepts a few High or Main profile frames and never emits output. No error, no timeout.
- Reported against `renderMediaOnWeb()` on Safari 27.0.1 ([remotion#11964](https://github.com/remotion-dev/remotion/issues/11964), closed 2026-10-30), and on an iOS 26.2 simulator ([mediabunny#587](https://github.com/Vanilagy/mediabunny/issues/587); physical iPhones untested there).
- Apple lists the fix in [Safari 27.2](https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes) (2026-10-26). Older Safari stays broken.
- Mediabunny works around it by requesting Constrained Baseline on WebKit ([commit](https://github.com/Vanilagy/mediabunny/commit/912733d2461c1a2b5fbc472fbdc1bc49fa3aa1cd), 2026-10-28, in 1.63.0+).
- Our lockfile has `@remotion/web-renderer` 4.0.534 → `mediabunny` **1.56.1**, which asks for High profile with `latencyMode: 'quality'`. Both conditions of the bug.
- 4.0.540+ ships Mediabunny 1.64.0+; 4.0.547 ships 1.66.0.
- **Unverified:** that 4.0.547 fixes it on a real iPhone. Test there. Also add a stall watchdog (abort if progress stops for N seconds), since this failure is silent.

## Comparison

| Option | Latest (date) | Licence / cost | Where it renders | iOS Safari / Firefox, on device | Our React stories | Verdict |
|---|---|---|---|---|---|---|
| **Remotion web renderer** | 4.0.547 (2026-11-24) | Source-available; free ≤3 people | Browser (WebCodecs + Mediabunny) | Yes: Safari 26+, Firefox 130+ desktop | As is | **Keep** |
| Remotion Lambda | 4.0.547 | Licence + AWS | Server, distributed | Any client | As is | Fastest server option; not needed now |
| Remotion on Vercel Sandbox | `@remotion/vercel` 4.0.547 | Licence + Sandbox usage | One VM, **no GPU** | Any client | As is | Fallback of choice if needed |
| **HyperFrames** (HeyGen) | 0.9.106 (2026-11-29), very active | Apache-2.0, no fees | Node 22 + headless Chrome + FFmpeg; also Lambda / cloud | No in-browser export found (**absence unverified**) | Rewrite to HTML + data attributes | No: server-only |
| Revideo | 0.11.0 (2026-07-10) | MIT | Headless browser | Not its model | Rewrite (generator scenes) | No |
| Motion Canvas | 3.17.2 (2024-12-14); last commit 2026-07 | MIT | Editor-driven | Not checked | Rewrite | No: release-dormant |
| Diffusion Studio core | 4.0.3 (2025-11-30); no commits since 2025-11 | MPL-2.0 | Browser, Canvas2D + WebCodecs | Unverified | Rewrite | No: stale, built for timeline editing |
| Editframe | 0.60.37 (2026-10-30) | Source-available; free ≤3, then $49/mo (4–10) | Browser (WebCodecs), CLI, cloud $0.02/min | Unverified | Rewrite to web components (has React wrapper) | Closest rival; no reason to switch |
| **Mediabunny + own renderer** | 1.66.5 (2026-11-26), very active | MPL-2.0, free | Browser (also Node via `@mediabunny/server`) | Yes, where WebCodecs encodes H.264 | Rewrite drawing to canvas/WebGL | Best exit path and for canvas-only scenes |
| HTML-in-Canvas | Stable in [Chrome 157](https://developer.chrome.com/blog/html-in-canvas) (blog 2026-10-26) | Web standard | Browser | **No**: Chromium only | Works with DOM | Not a foundation |
| tscaps engine | 0.8.0 | MIT (engine folder) | Browser, HTML/CSS layers + WebCodecs | Claims Safari 16.4+, Firefox 130+ (untested) | Rewrite; built for captions over footage | Watch |
| UberScene / motlab | new in 2026 | MIT / MIT or Apache-2.0 | Headless Chrome | No | Rewrite | No: early, server-side |
| Etro / Twick | 0.14.1 / 0.15.31 | GPL-3.0 / custom | Browser | Unverified | Rewrite | No: licence |
| ffmpeg.wasm, CCapture, html2canvas | 2025-01 / 2026-07 / 2022-01 | MIT | Browser | Slow or partial | n/a | No: superseded by WebCodecs |
| Own headless Chrome + FFmpeg | n/a | Infra only | Server | Any client | Reuse via player capture | Remotion's renderer already does this better |
| Shotstack | hosted | 20¢/min pay-as-you-go to 5¢/min ([pricing](https://shotstack.io/pricing/)) | Their servers | Any client | No: JSON templates | No |
| Creatomate | hosted | $45/mo ≈ 289 30 s 720p videos ([pricing](https://creatomate.com/pricing)) | Their servers | Any client | No: templates | No |

Hosted APIs cannot express our stories, send Strava data to a third party (privacy page, Policy §5.16 risk on intermediaries — our reading, not confirmed by Strava), and cost money per render.

## Remotion today

**Browser support** ([docs](https://www.remotion.dev/docs/client-side-rendering/)): Chrome 94+, Firefox 130+, Safari 26+. Stable since 4.0.491.

- caniuse: `VideoEncoder` is partial (video only) in Safari and iOS 16.4–18. Our export is muted, so iOS 17–18 *may* work (**unverified**; Remotion documents 26+).
- caniuse: **Firefox for Android has no WebCodecs.** It needs the image export or a server fallback.
- Firefox H.264 encoding on Linux has an unconfirmed [malformed-header bug](https://bugzilla.mozilla.org/show_bug.cgi?id=2031056). Test it.

**CSS limits** ([docs](https://www.remotion.dev/docs/client-side-rendering/limitations), updated 2026-11-26) have loosened, so the render-safe rule in `CLAUDE.md` is now stricter than the renderer:

- Now supported, at least partly: `z-index` (sibling stacking), `object-position`, `mix-blend-mode` (4.0.540+), `clip-path`, `mask-image`, `filter` including some SVG `url()` filters.
- Still unsupported: `perspective` / 3D transforms, `backdrop-filter`, `writing-mode`; **filters do not work in Safari/WebKit at all**.
- `<ThreeCanvas>`, `<SkiaCanvas>`, `<Lottie>`, `<Rive>` are supported.
- The DOM is emulated onto a canvas, so new styling needs an export check in all three engines.

**Performance:** single-threaded, one render queue. Untried by us: `pageResponsiveness: 'disabled'` (default `'medium'` yields every 33 ms of work) and `hardwareAcceleration: 'prefer-hardware'` ([API](https://www.remotion.dev/docs/web-renderer/render-media-on-web)). Measure both. Background tabs slow the render.

**HTML-in-Canvas:** opt-in `allowHtmlInCanvas`, Chromium only, and Remotion warns pixels may differ from its own composer. Leave it off: one output on every browser is worth more. Mozilla's [position issue](https://github.com/mozilla/standards-positions/issues/1076) is open with no stance; a WebKit engineer [said on 2026-08-03](https://github.com/WebKit/standards-positions/issues/630) they would mark it "support" barring objections. No Safari or Firefox implementation found.

**Licence** ([LICENSE](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md), [pricing](https://www.remotion.dev/docs/license/pricing)):

- Free: individuals and for-profits with up to 3 employees.
- Above that: "Automators" $0.01 per render, **$100/month minimum** (covers 10,000 renders), in $10 blocks of 1,000. "Creators" $25/seat/month is for manual authoring, not our case. Enterprise from $500/month.
- Client renders send telemetry (user's IP, our domain, success) even on the free licence. `privacy.tsx` already discloses it.
- Remotion 5.0 is not released ([PR](https://github.com/remotion-dev/remotion/pull/3750), open): it rewords the free tier to "team of individuals with up to 3 people", bans rendering services that run users' own code (not us), and makes `licenseKey` mandatory for Automators.

**Server rendering:**

- Lambda: distributed, fastest; Remotion recommends it for most. Cost examples in their [docs](https://www.remotion.dev/docs/lambda/cost-example) cover compute only.
- Vercel Sandbox: one machine, slower cold start, no GPU, so WebGL scenes render in software and may be slow or need flags (**unmeasured**). Pro iad1: $0.128 per active CPU-hour, $0.0212 per GB-hour ([pricing](https://vercel.com/docs/sandbox/pricing)). Illustrative only: 60 s on 4 vCPU / 8 GB ≈ 1.1¢, before Blob and transfer.

## Graphics engines (they draw; something else encodes)

| Engine | Latest | Licence | Note |
|---|---|---|---|
| three.js | 0.187.0 (2026-10-30) | MIT | Default choice; `<ThreeCanvas>` |
| Babylon.js | 9.38.0 (2026-11-26) | Apache-2.0 | Being prototyped |
| PlayCanvas | 2.24.3 (2026-11-23) | MIT | Third 3D option; low priority to prototype |
| PixiJS | 8.23.0 (2026-11-11) | MIT | 2D sprites, particles, filters |
| CanvasKit (Skia) | 0.42.0 (2026-08-18) | BSD-3 | Same drawing model as react-native-skia; sizeable WASM download |
| `react-native-skia` | npm `@shopify/react-native-skia` 2.14.0 (2026-10-01); GitHub also releasing 3.13.x | MIT | `@remotion/skia` uses it |
| Raw WebGPU | — | — | caniuse: iOS 26 yes; macOS Safari and Firefox partial; Firefox Android no. Use **WebGL2 as the baseline** |

## Native app

No engine here carries over whole. Remotion's web renderer and DOM do not run in React Native.

- Portable today: `@endou/core` (timeline, themes, `wire.ts` path strings, piece layout).
- Drawing: `react-native-svg` or react-native-skia from the same geometry.
- Encoding: AVAssetWriter (iOS) / MediaCodec (Android). There is **no official react-native-skia video export**: two upstream PRs ([#4505](https://github.com/wcandillon/react-native-skia/pull/4505), [react-native-webgpu#641](https://github.com/wcandillon/react-native-webgpu/pull/641)) were closed unmerged.
- Community options: `@azzapp/react-native-skia-video` 0.10.1 (2026-08-04, MIT), `react-native-video-pipeline` 0.5.2 (2026-11-18, MIT, 3 stars). Compatibility with current Skia **unverified**.
- Alternative: run the web export in a WebView. Lowest effort, same WebKit limits (**unverified** inside WKWebView).

## What deserves a prototype

The five running ones (three.js, Babylon, Remotion+R3F, CanvasKit, Remotion+SVG) cover the 3D question, and three of them already pair their engine with Mediabunny. Beyond those:

1. **One existing 2D story on Canvas2D/OffscreenCanvas + Mediabunny**, against Remotion: export time and memory on a real iPhone and Firefox. This prices the exit path.
2. **Native export spike** (Skia → AVAssetWriter / MediaCodec) before the app starts; it is the biggest unknown.
3. Not now: PlayCanvas, raw WebGPU, HyperFrames, Editframe.

Compare every prototype on real iOS Safari. Playwright WebKit is not it.

## Migration cost

Effort figures are estimates, not measurements.

| Path | Cost |
|---|---|
| Upgrade to 4.0.547 | Under a day: bump all pinned packages together, typecheck, export on Chrome, Firefox, iOS |
| Add canvas/3D layers inside Remotion | Per scene, incremental |
| Vercel Sandbox fallback | Several days plus auth, rate limits, cleanup, privacy update |
| Own Mediabunny renderer for all stories | Weeks: re-implement text layout, transitions, font loading and preview for every story and theme |
| HyperFrames / Editframe / Revideo | Rewrite of `packages/story`; HyperFrames and Revideo also add a render server |

## Risks

- **Silent encoder hangs** like the WebKit one; mitigate with a watchdog, real-device tests and a pinned, tested version.
- **Renderer emulation gaps:** preview and export can differ, mostly in Safari (no filters).
- **Licence step:** $100/month minimum from the fourth person; terms change again in 5.0.
- **Single vendor:** mitigated by point 4 of the recommendation. Mediabunny, under it, is MPL-2.0 and used directly.
- **Constrained Baseline on WebKit** compresses less efficiently than High; check gradients and glow at our bitrate.
- **Phones:** 3D plus encode may hit memory or thermal limits (**unmeasured**).
- **Strava and privacy:** any server render sends activity data off the device. Update the privacy page (`apps/web/src/routes/privacy.tsx`) first, keep outputs private to that user (Remotion's Vercel example uses a public blob; don't), delete promptly and within 7 days, never use AI on the data.
- **Photos:** `CLAUDE.md` promises the athlete's own photos never leave the device. Server rendering must exclude photo stories or that promise changes.
