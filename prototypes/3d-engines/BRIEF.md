# 3D triathlon prototype: shared brief

endou turns Strava activities into a 1080×1920 Instagram-story MP4, rendered in the user's browser. We are choosing
the rendering engine for its most valuable story: a **3D route with weather**. Every prototype implements the same
video from the same data, so they can be compared side by side. Read `/Users/harisliv/endou/CLAUDE.md` first.

## Input
`prototypes/3d-engines/fixture/race.json` (made by `make.mts` beside it): the whole demo triathlon (`activity`, with
`legs` swim/T1/bike/T2/run and `points` lat/lon/alt/dist/t), `weather`, `legWeather`, and `map` (route-space `xs`/`ys`
on a 1080×1920 plane, `areaName`, `sketch` with ground lines, areas and place names in the same space). Do not edit it.
You may import plain-TypeScript helpers from `packages/core/src/` (e.g. `story/wire.ts`, `weather.ts`, `story/format`).

## Video
15 s, 30 fps, 1080×1920, H.264 MP4, about 10 Mbps. Every frame is a pure function of the frame number (seeded
particles), so preview and export match. Export runs entirely client-side.
1. The ground: a thin-line flat sketch of the map with a few place names.
2. The **whole race** in 3D (all five legs, one colour per sport, transitions marked). Height comes only from the
   athlete's altitude stream (exaggerated and capped; swim stays flat). Legs draw in sequence, then each shows a tag
   with its distance, time and pace/speed.
3. **Weather inside the 3D scene**, the part that must impress: wind visibly moving in the true wind direction relative
   to the map (`windFrom` is where it blows from), sky/light by condition and day/night, rain, snow, fog, cloud; plus
   temperature and wind as text. `?sky=clear|cloudy|fog|rain|snow|thunder` and `?night=1` override the data so every
   condition can be shown.
4. A slow turntable (about 50° in total) and a closing totals card.
5. Credits, static and legible: "Garmin Forerunner 965" under the title on every frame, "© OpenStreetMap" while the
   map shows, "Made with endou · Powered by Strava" and "Weather by Open-Meteo" on the closing card.

Aim for the best-looking, best-in-market result this engine can give: use what it is actually good at.

## Hard rules (Strava policy)
No terrain, elevation tiles, satellite imagery, contours or extruded buildings. One fixed zoom; the camera never
follows or flies along the route. It is a route object, not a 3D map. No AI applied to activity data. No code, art or
assets copied from other products; any third-party asset must be licensed for commercial use and noted.

## Where to work
Only inside `prototypes/3d-engines/<your-engine>/` and `prototypes/3d-engines/results/`. It is a standalone package
outside the pnpm workspace: install with `pnpm install --ignore-workspace` (or npm). Use the latest stable versions and
check them on the registry. Do not touch any other file in the repo, do not run git commands that change state, do
not commit. Other agents are working in this checkout at the same time.

## Deliverables
- `npm run dev` on your assigned port: a page with a phone-shaped preview, play/scrub, and an Export button.
- `node bench.mjs <chromium|firefox|webkit>`: serves the production build, exports in Playwright (for chromium use the
  installed Chrome, `channel: 'chrome'`, with the real GPU; record the GL/WebGPU renderer so software rendering is
  visible), saves `results/<engine>-<browser>.mp4`, and prints one JSON line:
  `{engine, browser, supported, exportSeconds, fileBytes, jsGzipKB, gpu, error}`. Run it for all three.
- Screenshots of exported frames at 2 s, 8 s, 14 s (clear) plus one rain frame: `results/<engine>-*.png`. Look at them
  yourself and fix what looks wrong. Verify the MP4 really decodes and has 450 frames.
- `NOTES.md` in your folder: engine and versions, licence and cost, what was easy and hard, browser results (stated
  honestly, failures included; Playwright WebKit is not iOS Safari, say so), memory, how it would carry to a native
  iOS/Android app, how it would fit or replace the current Remotion pipeline, and your score out of 10 with reasons.

Do the work yourself; do not start subagents.
