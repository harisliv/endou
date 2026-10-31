# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product

endou turns Strava activities into a 1080×1920 Instagram-story MP4 (30 seconds by default; 20, 15, 10 and 5 s versions too). It is headed for a paid launch with **Sign in with Strava** as the primary entry point (the owner holds the Strava subscription that Standard Tier API apps require).

Direction that shapes every change:

- **Mobile first.** Design and verify at phone width first; desktop is the secondary layout.
- **Every browser.** Safari (iOS) and Firefox must work, not just Chrome. Video export uses WebCodecs via Remotion's web renderer, so gate it with `checkExportSupport()` and give unsupported browsers a path (server-side render fallback is planned).
- **A native app is coming.** Keep domain logic (`model.ts`, `laps.ts`, `splits.ts`, `strava/group.ts`, `story/*timeline.ts`, `story/themes.ts`) as plain TypeScript with no DOM or React, so it can be shared. Apple Health / Health Connect imports will only exist in the native app.

## Deployment

Vercel project `endou` (production: https://endou.vercel.app; the old `en-ou-liv.vercel.app` 308-redirects there). GitHub: `harisliv/endou`. Strava's Authorization Callback Domain must match the domain users sign in on, and the webhook subscription points at `https://endou.vercel.app/api/strava/webhook`.

## Commands

```bash
npm run dev        # Vite on :5173; also serves /api/strava
npm run typecheck  # tsc -b over src, server, api, vite.config.ts
npm run build      # typecheck + vite build
```

There is no test runner or linter yet; `npm run typecheck` is the check. `.claude/launch.json` defines the `story` dev server for the preview tools. In dev and on Vercel preview links (`VITE_VERCEL_ENV`, set in `apps/web/vite.config.ts`), open `/?demo` to swap the Strava API for made-up activities (`strava/demo.ts`: run, track intervals, ride, trainer, pool, open water, a triathlon), so every story and theme can be tried without Strava. The same module also serves the sample story behind the start screen in production.

Strava locally needs `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `SESSION_SECRET` in `.env.local` (template: `.env.example`), and the Strava app's callback domain set to `localhost`. Without them `/api/strava/me` returns `{configured: false}` and the Strava panel shows a setup hint in dev (and nothing in production). Restart the dev server after editing `.env.local`. The webhook additionally needs `STRAVA_WEBHOOK_VERIFY_TOKEN` and a one-time subscription to a public URL (command in `.env.example`); Strava cannot reach localhost.

## Architecture

**One activity model, Strava as the only producer.** `src/model.ts` defines a source-agnostic `Activity` (legs, track points, laps, scene hints). `strava/group.ts` joins one or more Strava activities' streams into one `Activity`; back-to-back activities (≤30 min gap, ≤2 km apart) become a multisport race with synthesized T1/T2 transitions. Laps go through `laps.ts` `classifyLaps()` to infer work/easy/rest effort. FIT upload was removed on 2026-10-11; a future source (the native app's Apple Health / Health Connect import) should produce `Activity` and reuse `classifyLaps`, never add a source-specific path into the story.

**Strava backend is one Web-standard handler.** `server/strava.ts` `handleStrava(Request, env) → Response` does OAuth and a thin read-only proxy. It runs in production as the Vercel Function `api/strava/[action].ts` and in dev as Vite middleware (`vite.config.ts` `devStravaApi`). Tokens live only in an AES-GCM-sealed HttpOnly cookie (`server/session.ts`); there is no database. The proxy trims Strava payloads to the shapes in `src/strava/types.ts`. Server-side imports use explicit `.js` extensions; `src/` imports are extensionless.

**Lap views.** Runs can show as laps on a track or on a treadmill, swims in a pool, rides indoors. Strava's trainer flag (or no GPS) opens a run on the treadmill, a ride indoors and a swim in the pool (`SceneHints` from `strava/group.ts`); other runs keep the route and offer the lap views in the options sheet.

**One phone screen, everywhere.** The whole app is one phone-sized screen (`.screen` in `App.tsx`): it fills a phone, and on bigger screens `styles.css` puts it in a phone frame. Nothing lives outside it; overlays such as the theme gallery portal into `#screen`. The story stage always plays underneath. In browse mode it is dimmed behind the top bar (wordmark, avatar) and the activity list, with a bar that reopens the current story; story mode shows it with its controls (theme picker on top, options as a bottom sheet, play/scrub/story length and Export at the bottom), fading them while it plays untouched. Until an activity is picked, a sample run from `strava/demo.ts` plays behind (no Strava calls). The avatar opens `AccountPanel.tsx`: the Strava connection, Disconnect, Privacy, Terms and contact.

**Picking an activity.** `strava/StravaPanel.tsx` lists recent activities as a native-style inset-grouped list, one frosted-glass section per day over the playing story (`--glass` and `--blur` in `styles.css`, which the browse layer shares; the stage is the backdrop, so nothing between them may set opacity, filter or mask, or the blur stops reaching it). One tap builds the story and switches to story mode, and the playing row shows equalizer bars. The list stays mounted in story mode so going back never refetches. The Multisport button in the list header turns on tick circles to join back-to-back activities. Each row links back with a Strava icon (`StravaLink`, a placeholder square until the official mark is dropped in); the options sheet spells out "View on Strava" as the brand guidelines ask.

**Themes.** `story/themes.ts` is the catalogue, plain data per family: `run`, `bike` and `swim` (40 each, for route stories; a theme's `layout` picks the pieces, the map or the wireframe story), and the lap views `track`, `treadmill`, `indoor` and `pool`. Every lap view starts with the 14 flat `scene: 'minimal'` themes (line figures in one ink and one accent, drawn in `story/scenes/Minimal.tsx`, with the lap line underneath filling as the session plays); indoor and pool then add their cartoon themes, and `scene: 'classic'` keeps the original 3D track, power graph and 3D pool. A theme sets colours, palette, display and body font, background pattern and route stroke style; stories read it through `ThemeProvider`/`useTheme` in `story/ui.tsx`, which also has `Backdrop` and `RouteStroke`. `story/fonts.ts` loads a theme's Google fonts on demand and export waits for them. Font `scale` values are measured so the widest header still fits; re-measure when adding a face. Never hard-code colours in a story; derive them from the theme (`dim`, `alpha`, `mix`, `casing`). Heart rates are the exception: they always take Garmin's zone colours (`hrZones.ts`, zones as % of max heart rate) via `useHrColor()`. The max heart rate comes from the options sheet (kept in localStorage), else 185 or the activity's highest reading. Strava's own zones would need the `profile:read_all` scope, which we don't request.

**Story lengths drop beats, never speed up.** Every story takes a `length` (30, 20, 15, 10 or 5 s). `story/timeline.ts` `pacing(length)` turns it into a `Beat` and the frames for intro, journey (route drawing or laps), and the totals card: 30 s plays everything live; 20 s lands each split or lap whole, one after another (`stepProgress`); 15 s fades in the finished route or scene, then the totals; 10 s is the totals card alone; 5 s is the closing card with everything fading in together (`cardEntrances` in `story/ui.tsx`, which every totals card uses). Animations that do play keep their own speed. Stories without a journey get one that ended at frame 0 (negative `introEnd`), so the finished state needs no special case. The length pill on the stage cycles through them and is kept in localStorage.

**Story = Remotion compositions, rendered client-side.** Three compositions share the frame budget in `story/timeline.ts` (`FPS`, `WIDTH`, `HEIGHT`, `pacing()`):
- `story/SplitsStory.tsx`: map story for one GPS leg (a multisport race picks a leg via `legActivity`). `map/buildMap.ts` fetches OpenFreeMap vector tiles in the browser and rasterizes the whole-route view; `story/camera.ts` places it on screen. The follow-cam "Flyover" map story was removed on 2026-10-11 so nothing resembles Strava's Flyover; don't bring back zooming, leg-following map cameras.
- `story/PiecesStory.tsx`: the story for route themes with `layout: 'pieces'` (runs, rides and open-water swims). No street map (`buildStoryMap` with `basemap: false`, so only the projection and place name): the route is cut into one piece per split, each in its own palette color. The pieces fade in whole and slide sideways into place, alternating from the right and the left edge and a few frames apart, so the route assembles in about 3 s; each then draws a leader line out to a km badge and pace. The finished route holds, and the totals card arrives at 10 s. `story/piecesLayout.ts` computes the slide offsets and the two callout columns.
- The wireframe (`layout: 'wire'`, the four Wireframe themes at the end of each route family) is drawn by `PiecesStory.tsx` too, with no basemap: the route stands up in 3D by its own altitude over a flat ground grid, with thin drop lines under it and the map sketched flat on the grid (hairline streets, main roads and water from the same vector tiles, `buildStoryMap` with `sketch: true`; clipped to the grid and capped at 6,000 points by `wireSketch`), and slowly turns on a turntable that ends at the same angle at every length. The geometry is plain TypeScript in `core/story/wire.ts`, projected through `scenes/perspective.ts` to SVG path strings, so the native app can draw the same paths with react-native-svg or Skia; no 3D engine. Keep it a route object, not a map: no terrain, elevation tiles or imagery, one fixed zoom, and never a camera that follows or flies along the route (`docs/research/2026-10-3d-wireframe-route.md`).
- `story/LapStory.tsx`: lap story for single-sport activities (the only story when there's no GPS track), picking a venue scene from `story/scenes/` by theme: the minimal line figures for every view (track, treadmill, pool, indoor ride), and for swims and rides the cartoon `CartoonPool.tsx` (swimmer doing freestyle and flip turns, seen from above) and `Room.tsx` (a rider on a trainer whose pedalling follows the power, with the ride's graph on the wall TV), or the classic `Pool.tsx` / `Indoor.tsx`; `story/lapTimeline.ts` allots frames per lap.

`App.tsx` previews with `@remotion/player` and exports with `export/exportVideo.ts` (`renderMediaOnWeb`, H.264 MP4). A Video / Image toggle on the stage (video by default) switches to the closing card (`endFrame(length)`, the same card at every length): the preview becomes a `Thumbnail` and Export makes a 1080×1920 PNG with `renderStillOnWeb`, which needs no WebCodecs, so it skips `checkExportSupport()`. On phones the export ends in a Share button because `navigator.share` must run inside a fresh tap, never after an await on rendering.

**Render-safe styling is a hard rule inside story components.** The web renderer drops `z-index` (use DOM order), CSS 3D / `perspective`, `backdrop-filter`, `mix-blend-mode`, `object-position`, and SVG `url()` filters and clip-paths. Use SVG, flexbox, transforms, opacity, canvas. 3D venues are projected to plain SVG paths in `story/scenes/perspective.ts` for exactly this reason. The cartoon scenes clip with a nested `<svg>` viewport and round their corners by painting the page colour over them, never with clip-paths. Colours and fonts come from the theme; margins live in `story/ui.tsx`.

## Strava rules that constrain features

Full research, sources, and the review-form plan: `docs/research/2026-10-strava-limits-and-stack.md`. Check it before adding anything that stores, shares, monetizes, or analyzes Strava data. The rules most likely to bite:

- **No AI on Strava-sourced data** (captions, voiceover, highlight picking). With Strava as the only source, that means no AI features on activity data at all.
- A user's Strava data is shown **only to that user**: user-initiated export is fine; hosted public share pages, feeds, and leaderboards are not.
- Charge for themes, premium renders and formats, never for access to Strava data.
- **Never build a 3D terrain / aerial flyover** for any source. It duplicates Strava's Flyover (Policy §5.8), and we told Strava in writing we don't offer it.
- Legal pages are static files: `public/privacy.html` and `public/terms.html`. Update them whenever what we collect or who we send it to changes (new provider, analytics, server rendering), and re-ask consent if the Strava data scope changes (Policy §7.2).
- Keep Strava streams out of server-side storage (7-day cache limit). `POST /api/strava/webhook` receives deauthorize and activity-delete events but only acknowledges them, since nothing is stored; once a database holds anything keyed by athlete, purge it there.
- OAuth asks for `read,activity:read`, not `activity:read_all`, so privacy-zone points and "Only You" activities never reach a shareable video. Don't widen it without revisiting that.
- Credits in the story (`story/ui.tsx`): `SourceCredits` puts the static "Made with endou · Powered by Strava" on the closing card, and `DeviceCredit` shows "Garmin [device model]" under the title on every frame for Garmin-recorded Strava activities (Garmin's API brand guidelines, Strava Policy 4.4). Keep both static and visible in any new story or theme.
- The app is self-upgraded to **10 athletes** (400 requests / 15 min and 4,000 / day overall; 200 / 2,000 for reads), shared by all users. Going past 10 requires Strava's Developer Program review, which is granted to apps nearing capacity with efficient API usage, so keep per-user Strava calls minimal.

Remotion's `licenseKey: 'free-license'` is valid only while the company is 3 people or fewer.
