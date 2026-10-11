# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product

endou turns a Strava activity (or a Garmin FIT file) into a 30-second 1080×1920 Instagram-story MP4. It is headed for a paid launch with **Sign in with Strava** as the primary entry point (the owner holds the Strava subscription that Standard Tier API apps require).

Direction that shapes every change:

- **Mobile first.** Design and verify at phone width first; desktop is the secondary layout.
- **Every browser.** Safari (iOS) and Firefox must work, not just Chrome. Video export uses WebCodecs via Remotion's web renderer, so gate it with `checkExportSupport()` and give unsupported browsers a path (server-side render fallback is planned).
- **A native app is coming.** Keep domain logic (`model.ts`, `laps.ts`, `fit/`, `strava/group.ts`, `story/*timeline.ts`) as plain TypeScript with no DOM or React, so it can be shared. Apple Health / Health Connect imports will only exist in the native app.

## Commands

```bash
npm run dev        # Vite on :5173; also serves /api/strava and /__samples (see below)
npm run typecheck  # tsc -b over src, server, api, vite.config.ts
npm run build      # typecheck + vite build
```

There is no test runner or linter yet; `npm run typecheck` is the check. `.claude/launch.json` defines the `story` dev server for the preview tools.

Strava locally needs `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `SESSION_SECRET` in `.env.local` (template: `.env.example`), and the Strava app's callback domain set to `localhost`. Without them `/api/strava/me` returns `{configured: false}` and the Strava panel shows a setup hint in dev (and nothing in production). Restart the dev server after editing `.env.local`. The webhook additionally needs `STRAVA_WEBHOOK_VERIFY_TOKEN` and a one-time subscription to a public URL (command in `.env.example`); Strava cannot reach localhost.

## Architecture

**One activity model, several producers.** `src/model.ts` defines a source-agnostic `Activity` (legs, track points, laps, scene hints). Producers:
- `fit/parseFit.ts`: Garmin FIT file, parsed in the browser.
- `strava/group.ts`: joins one or more Strava activities' streams into one `Activity`; back-to-back activities (≤30 min gap, ≤2 km apart) become a multisport race with synthesized T1/T2 transitions.

Both run laps through `laps.ts` `classifyLaps()` so work/easy/rest effort is inferred identically. A new data source should produce `Activity` and reuse `classifyLaps`, never add a source-specific path into the story.

**Strava backend is one Web-standard handler.** `server/strava.ts` `handleStrava(Request, env) → Response` does OAuth and a thin read-only proxy. It runs in production as the Vercel Function `api/strava/[action].ts` and in dev as Vite middleware (`vite.config.ts` `devStravaApi`). Tokens live only in an AES-GCM-sealed HttpOnly cookie (`server/session.ts`); there is no database. The proxy trims Strava payloads to the shapes in `src/strava/types.ts`. Server-side imports use explicit `.js` extensions; `src/` imports are extensionless.

**Story = Remotion compositions, rendered client-side.** Two compositions share the frame budget in `story/timeline.ts` (`FPS`, `WIDTH`, `HEIGHT`, `INTRO_END` / `DRAW_END` / `OUTRO_END`):
- `story/FullBleed.tsx`: map story. `map/buildMap.ts` fetches OpenFreeMap vector tiles in the browser and rasterizes them into zoom-layer images plus per-leg cameras; `story/camera.ts` animates between them.
- `story/LapStory.tsx`: lap story for single-sport activities, picking a venue scene from `story/scenes/` (track for runs, pool for swims, indoor power graph for rides); `story/lapTimeline.ts` allots frames per lap.

`App.tsx` previews with `@remotion/player` and exports with `export/exportVideo.ts` (`renderMediaOnWeb`, H.264 MP4). On phones the export ends in a Share button because `navigator.share` must run inside a fresh tap, never after an await on rendering.

**Render-safe styling is a hard rule inside story components.** The web renderer drops `z-index` (use DOM order), CSS 3D / `perspective`, `backdrop-filter`, `mix-blend-mode`, `object-position`, and SVG `url()` filters and clip-paths. Use SVG, flexbox, transforms, opacity, canvas. 3D venues are projected to plain SVG paths in `story/scenes/perspective.ts` for exactly this reason. Colors live in `model.ts` `COLORS` and fonts/margins in `story/ui.tsx`.

**Samples are dev-only personal data.** `samples/*.fit` are served at `/__samples` by a dev-only Vite plugin and are excluded by `.gitignore` and `.vercelignore`; keep them out of builds and commits.

## Strava rules that constrain features

Full research, sources, and the review-form plan: `docs/research/2026-10-strava-limits-and-stack.md`. Check it before adding anything that stores, shares, monetizes, or analyzes Strava data. The rules most likely to bite:

- **No AI on Strava-sourced data** (captions, voiceover, highlight picking). AI features may use FIT-upload data only.
- A user's Strava data is shown **only to that user**: user-initiated export is fine; hosted public share pages, feeds, and leaderboards are not.
- Charge for themes, premium renders and formats, never for access to Strava data.
- Keep Strava streams out of server-side storage (7-day cache limit). `POST /api/strava/webhook` receives deauthorize and activity-delete events but only acknowledges them, since nothing is stored; once a database holds anything keyed by athlete, purge it there.
- OAuth asks for `read,activity:read`, not `activity:read_all`, so privacy-zone points and "Only You" activities never reach a shareable video. Don't widen it without revisiting that.
- Credits in the story (`story/ui.tsx`): `SourceCredits` puts the static "Made with endou · Powered by Strava" on the closing card, and `DeviceCredit` shows "Garmin [device model]" under the title on every frame for Garmin-recorded Strava activities (Garmin's API brand guidelines, Strava Policy 4.4). Keep both static and visible in any new story or theme.
- The app is self-upgraded to **10 athletes** (400 requests / 15 min and 4,000 / day overall; 200 / 2,000 for reads), shared by all users. Going past 10 requires Strava's Developer Program review, which is granted to apps nearing capacity with efficient API usage, so keep per-user Strava calls minimal.

Remotion's `licenseKey: 'free-license'` is valid only while the company is 3 people or fewer.
