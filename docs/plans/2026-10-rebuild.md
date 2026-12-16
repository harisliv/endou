# Rebuild plan: TanStack Start + Vite+ + Convex + WorkOS

Written 2026-10-21. **Partly superseded:** the video engine by `docs/plans/2026-11-video-engine.md`, and the framework, Capacitor and the Strava callback by `docs/plans/2026-12-app-stack-and-payments.md`. The code in this repo gets replaced in place (same repo, same Vercel project, same domain). The stories, scenes and themes, i.e. everything the user sees inside the 1080×1920 frame, are ported unchanged; the app around them is rebuilt.

This file is self-contained: a new session should be able to execute it with only this file, `CLAUDE.md` and the current code.

## 0. Starting a new session on this plan

1. **Network first.** The cloud environment must allow these hosts (environment menu → Edit → Network access → Allowed domains, keep "Allow package managers" ticked; steps at https://code.claude.com/docs/en/cloud-environments#network-access). Without `version.convex.dev`, Convex agent mode fails with "Failed to fetch latest backend version" (seen 2026-10-21).
   ```
   version.convex.dev
   *.convex.cloud
   *.convex.site
   api.workos.com
   *.authkit.app
   ```
2. **Kickoff prompt** to paste into the new session:
   > Execute `docs/plans/2026-10-rebuild.md`, starting at phase 0. Work on a new branch off `main`. Follow §12 for setup (Convex agent mode, no logins). Stop and ask me only when a step in §12 needs my browser. Commit after each phase with its exit criteria checked.
3. Read `CLAUDE.md` and `docs/research/2026-10-strava-limits-and-stack.md` before touching anything Strava-related; their rules still apply.

## Why this stack (decided 2026-10-21, don't re-litigate)

- **TanStack Start over Next.js 16.4:** the hot path (Remotion preview + WebCodecs export) is client-only, so RSC buys nothing; Start is Vite-native, which is what Vite+ needs; `server/strava.ts` was already Web `Request/Response`. Next also shipped two critical RCE fixes on 2026-10-14 (16.4.1).
- **Vite+:** gives the repo its first test runner, linter and formatter from one config.
- **Web only for now.** Capacitor was considered and parked: whether WKWebView / Android WebView can encode H.264 with WebCodecs is unverified. React Native / Expo was rejected for the stories: Remotion doesn't run in React Native (its docs say support isn't planned), and the Skia export libraries are beta. The rules in §7 keep a native app possible later.
- **Remotion stays.** No mature alternative exists that runs both on the web and in React Native.
- **WorkOS account + Connect Strava** instead of "Sign in with Strava": see §3.

---

## 1. Decisions

| Layer | Pick | Version to pin | Notes |
|---|---|---|---|
| Package manager | **pnpm** | 12.14.0, pinned in root `package.json` `"packageManager": "pnpm@12.14.0"` | Workspace via `pnpm-workspace.yaml` (`apps/*`, `packages/*`). Vite+ falls back to pnpm anyway and downloads the version named in `packageManager`; always install through `vp install` so the two agree. Replaces today's npm + `package-lock.json`. |
| TypeScript | **TypeScript 7** (native Go compiler) | 7.0.2 | Stable since July 2026, 8–12× faster type checks; `tsc` in the `typescript` package is the Go compiler now. It has **no stable programmatic API** until 7.1, so any tool that imports `typescript` as a library (custom transformers, old ESLint type-aware rules, some `.d.ts` bundlers) may need TS 6 alongside. Our stack avoids those (Oxlint, no library builds); if one breaks, install `typescript@6` under an alias for that tool only. Today's repo is on 5.9. |
| Toolchain | **Vite+** (`vp`) | 1.0.x (stable 2026-09-28) | One config for dev, build (Rolldown), test (Vitest), lint (Oxlint), format (Oxfmt), tasks. VoidZero is now owned by Cloudflare; MIT licence unchanged. |
| Framework | **TanStack Start** | `@tanstack/react-start` ≥ 1.169.1, `@tanstack/start-server-core` ≥ 1.169.39 | 1.0 stable 2026-10-13. The second pin carries the server-function XSS fix from the RC line. |
| React | **19.3** | 19.3.x | `<ViewTransition>` and `addTransitionType` are stable. |
| UI kit | **shadcn/ui + Base UI** | shadcn CLI v4 | Base UI is the default primitive library since July 2026 ([changelog](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default)). |
| Motion | **Animate UI** (Base UI variants) + React `<ViewTransition>` | latest | Animate UI animates components with Motion; ViewTransition animates screen changes. They don't overlap (see §6). |
| Styling | Tailwind v4 | 4.x | App shell only. Never inside story components (§6). |
| Backend + DB | **Convex** | latest | Strava proxy, tokens, preferences, webhook, later billing. |
| Auth | **WorkOS AuthKit**, then **Connect Strava** | `@workos/authkit-tanstack-react-start` (pin; see §3) | An endou account first (Apple, Google, email, passkey), Strava linked to it after. See §3. |
| Video | Remotion 4 (`player`, `web-renderer`, `google-fonts`) | 4.0.534+ | Unchanged. |
| Hosting | Vercel (Start via Nitro) + Convex cloud | | `endou.vercel.app` keeps serving the old app until cutover (§9). |

Not now: Capacitor / any native shell. Native stays possible because of the rules in §7.

Latest on npm as of 2026-10-21 (re-check with `npm view <pkg> version` before pinning): `pnpm` 12.14.0, `typescript` 7.0.2, `convex` 1.47.0, `@tanstack/react-start` 1.169.3, `@workos/authkit-tanstack-react-start` 0.12.0, `workos` (CLI) 0.23.0. Node in the cloud container: 22.22.0 (meets React Router / Start minimums).

---

## 2. Target layout

A Vite+ workspace, so a native app can join later without moving code again.

```
apps/web/                     TanStack Start app
  src/routes/                 file routes (see §5)
  src/components/ui/          shadcn + Animate UI (generated, owned by us)
  src/app/                    app shell: browse, story screen, sheets, account
  src/styles.css              Tailwind + glass tokens (--glass, --blur)
  convex/                     Convex functions + schema (lives next to the app that deploys it)
packages/core/                plain TS, no DOM, no React. Shared with a future native app
  model.ts laps.ts splits.ts hrZones.ts
  strava/group.ts strava/types.ts
  story/timeline.ts lapTimeline.ts splitsTimeline.ts piecesLayout.ts themes.ts format.ts route.ts camera.ts
  story/scenes/perspective.ts
packages/story/               Remotion compositions (React DOM, render-safe styling only)
  SplitsStory.tsx PiecesStory.tsx LapStory.tsx ui.tsx fonts.ts scenes/*.tsx
  map/buildMap.ts map/tiles.ts
  export/exportVideo.ts
  demo.ts                     sample + ?demo activities
```

`packages/core` has a lint rule (Oxlint `no-restricted-imports`) that bans `react`, `react-dom`, `remotion` and DOM globals, so the "plain TypeScript" rule from CLAUDE.md is enforced, not just written down.

### Where today's files go

| Today | New home | Change |
|---|---|---|
| `src/model.ts`, `laps.ts`, `splits.ts`, `hrZones.ts`, `strava/group.ts`, `strava/types.ts`, `story/*timeline.ts`, `piecesLayout.ts`, `themes.ts`, `format.ts`, `route.ts`, `camera.ts`, `scenes/perspective.ts` | `packages/core` | Move as is, plus unit tests |
| `src/story/*.tsx`, `scenes/*.tsx`, `ui.tsx`, `fonts.ts`, `map/*`, `export/exportVideo.ts`, `strava/demo.ts` | `packages/story` | Move as is |
| `src/App.tsx` (808 lines) | `apps/web/src/app/*` | Rewrite, split into screens, shadcn/Animate UI |
| `src/strava/StravaPanel.tsx`, `AccountPanel.tsx`, `ThemeGallery.tsx` | `apps/web/src/app/*` | Rewrite on shadcn primitives, same behaviour |
| `src/styles.css` | `apps/web/src/styles.css` | Glass tokens become Tailwind theme tokens |
| `server/strava.ts`, `server/session.ts`, `api/strava/[action].ts` | `apps/web/convex/strava.ts` + auth routes | Rewrite: tokens move from cookie to Convex (§4) |
| `src/strava/api.ts` | Convex `useQuery` / `useAction` | Rewrite |
| `public/privacy.html`, `terms.html` | Start routes `/privacy`, `/terms` (prerendered) | Content updated (§8) |
| localStorage: theme, story length, max HR | Convex `preferences` once signed in; localStorage stays as the signed-out fallback | |

---

## 3. Auth: an endou account first, then Connect Strava

Decided 2026-10-21. WorkOS can't sign people in with Strava (its social providers are a fixed list without Strava, and Strava isn't OIDC), and wrapping Strava in a WorkOS user would need fake emails and server-held passwords. So identity and data access are two steps:

1. **Sign in** with WorkOS AuthKit: Apple, Google, email code or passkey. This creates the endou account and gives us a real email (receipts, support). Strava never returns one.
2. **Connect Strava**: a full-screen step right after the first sign-in, with the official "Connect with Strava" button. It links one Strava athlete to the account.

Why: the account, email and subscription survive a Strava disconnect or a change in Strava's API terms, and the native app's Apple Health / Health Connect users can have an account without Strava.

Convex verifies the WorkOS JWT (`convex/auth.config.ts`); `ctx.auth.getUserIdentity().subject` is the WorkOS user id. `users` rows are created on first authenticated call (`users.ensure` mutation).

### Connect flow

```
1. Signed in (WorkOS session cookie on endou.vercel.app)
2. "Connect Strava" → Start route /auth/strava/start
   → Convex mutation strava.beginConnect() as the user
       inserts oauthStates { state: random 128-bit, userId, expiresAt: now + 10 min }
   → 302 to strava.com/oauth/authorize?state=…&scope=read,activity:read&approval_prompt=auto
3. User approves on Strava
4. Strava → /auth/strava/callback?code=…&state=…&scope=…
   → Start route reads the WorkOS session (getAuth) and calls the Convex action
     strava.completeConnect({ code, state, scope }) as that user:
       a. state exists, unexpired, belongs to ctx.auth's user → delete it (single use)
       b. scope includes activity:read (people can untick it on the consent screen)
       c. exchange code at Strava (client secret only in Convex env)
       d. athlete.id from the token response
       e. link per the rules below
   → 302 to /?strava=connected | taken | scope | denied | error
```

The state is bound to the user in the database, so a forged callback can't attach someone else's Strava, and the callback doesn't depend on a Strava cookie. The same flow works for a native app later (system browser → deep link → `completeConnect`). The callback is a Start route on `endou.vercel.app`, not a Convex HTTP action, because Strava only redirects to the registered callback domain and that's where the WorkOS cookie lives.

### Linking rules

One user ↔ one Strava athlete, enforced in both directions by unique indexes.

| Situation | Result |
|---|---|
| Athlete not linked to anyone | Create the connection |
| Athlete already linked to this user | Reconnect: replace tokens |
| Athlete linked to **another** endou account | **Refuse**, store nothing: "This Strava account is connected to another endou account (h•••@gmail.com). Sign in with that one, or disconnect it there first." Never move it automatically, or anyone with a Strava login could take it over |
| This user already has a **different** athlete | Ask to replace: revoke the old tokens at Strava, delete the old connection, then link |

### Disconnect, deauthorize, delete

- **Disconnect** (account panel): revoke the refresh token at Strava, delete the `stravaConnections` row. User, preferences and subscription stay; the app shows the Connect Strava step again.
- **Strava deauthorize webhook**: `owner_id` is the athlete id → `stravaConnections.by_athlete` → delete. Same end state.
- **Delete account**: cancel any subscription, revoke, delete the connection, preferences and user, then delete the WorkOS user.

OAuth scope stays `read,activity:read`; the scope check and revoke-on-disconnect from `server/strava.ts` carry over.

Known issues to plan around: `authkit-tanstack-start` #18 (Node-only `@workos-inc/node` leaking into the client bundle with Convex) and #45 (JWT issuer/audience mismatch with SDK 0.4.x → `getUserIdentity()` returns null). Start from WorkOS's `template-convex-tanstack-react-start-authkit`, pin the SDK, and test sign-in end to end on a preview deploy.

---

## 4. Convex: data and functions

### Schema

```ts
users:             { workosUserId, email, name?, createdAt }                        unique: by_workos
stravaConnections: { userId, athleteId, athleteName, avatarUrl?,
                     accessEnc, refreshEnc, expiresAt, scope, connectedAt }         unique: by_user, by_athlete
oauthStates:       { state, userId, expiresAt }                                     by_state; expired rows swept by a cron
preferences:       { userId, theme: Record<view, themeId>, storyLength, maxHr? }    unique: by_user
```

Preferences (and later `subscriptions`, `renders`) hang off `users`, not the Strava connection, so they survive a disconnect. Nothing else is stored.

**Never stored:** activity lists, streams, laps, track points. Strava's 7-day cache limit and "only shown to that user" rule make the browser the only place activity data lives. Tokens are encrypted at rest with AES-GCM (key in a Convex env var), on top of Convex's own encryption, so a leaked export doesn't leak Strava access.

### Functions

| Function | Kind | Replaces |
|---|---|---|
| `users.ensure` / `users.me` | mutation / query | — |
| `strava.me` | query: connected?, athlete name | `GET /api/strava/me` |
| `strava.beginConnect` / `strava.completeConnect` | mutation / action (§3) | `/api/strava/login`, `/callback` |
| `strava.activities({ page })` | action (fetches Strava, returns trimmed `StravaActivity[]`, no write) | `GET /api/strava/activities` |
| `strava.streams({ id })` | action (same, `StravaStreams`) | `GET /api/strava/streams` |
| `strava.disconnect` | action: revoke at Strava, delete the connection | `POST /api/strava/logout` |
| `users.deleteAccount` | action (§3) | — |
| `tokens.refresh` | internal mutation/action, called by the two actions when `expiresAt` is near | `withSession` |
| `preferences.get` / `preferences.set` | query / mutation | localStorage |
| `http.ts` `GET/POST /strava/webhook` | httpAction | `/api/strava/webhook` |

The trimming code (Strava payload → `src/strava/types.ts` shapes) moves over unchanged. Each Strava action goes `ctx.auth` → `users` → `stravaConnections.by_user`, refreshes the token if it expires within 5 minutes, calls Strava, trims, returns. The webhook now **does real work**: `deauthorize` deletes the athlete's connection (the purge CLAUDE.md asks for "once a database holds anything keyed by athlete"); activity events are still only acknowledged.

Rate limit: still 10 athletes, 200 reads / 15 min shared. Use `@convex-dev/rate-limiter` with a global bucket so one user can't burn the app's quota; keep the client-side "list stays mounted, never refetch" behaviour.

---

## 5. Routes (TanStack Start)

| Route | Rendering | Content |
|---|---|---|
| `/` | `ssr: false` (client only) | The phone screen. Signed out: sample story behind "Continue with Apple / Google / email". Signed in without Strava: the Connect Strava step over the sample story. Connected: browse and story mode. Remotion and WebCodecs are browser-only, so SSR buys nothing here. |
| `/privacy`, `/terms` | prerendered | Today's static pages as routes |
| `/auth/callback`, `/auth/logout` | server routes | WorkOS AuthKit |
| `/auth/strava/start`, `/auth/strava/callback` | server routes | Connect Strava (§3) |
| `?demo` | query param on `/` | Kept for dev and for trying every theme |

Later, a marketing landing page can become an SSR route without touching the app.

---

## 6. UI rebuild

Same screens, same behaviour as today (CLAUDE.md "One phone screen" and "Picking an activity"): browse layer over the dimmed story, inset-grouped glass list by day, multisport tick circles, playing row with equalizer bars, story mode with theme picker, options bottom sheet, play/scrub/length/Export, account panel.

- **shadcn + Base UI** for: Drawer/Sheet (options sheet, account), Dialog, Tabs/Toggle Group (Video/Image, length pill), Slider (scrub, max HR), Avatar, Button, Sonner toasts.
- **Animate UI** variants of the same primitives for component motion (sheet springs, toggle highlights, list press states, the equalizer).
- **`<ViewTransition>`** for screen-level changes only: browse ↔ story (shared element: the tapped row's title morphs into the story header), opening the theme gallery. Every such state change goes through `startTransition` with `addTransitionType('to-story' | 'to-browse')` so the CSS can pick the direction. ViewTransition only fires on transitions, so the 30 fps Player updates never trigger it.
- **Glass:** `--glass` / `--blur` become Tailwind tokens. Rule carried over: nothing between the stage and the glass may set `opacity`, `filter` or `mask`, so check Animate UI components don't animate opacity on a *parent* of the glass (animate the glass element itself).
- **Mobile first:** build and review every screen at 390×844 first, then the desktop phone frame. Test in Safari iOS and Firefox from phase 3 on, not at the end.
- **Hard boundary:** nothing from Tailwind, shadcn, Animate UI or Motion goes inside `packages/story`. The web renderer drops `z-index`, 3D, `backdrop-filter`, blend modes, SVG `url()` filters/clips; story components keep inline styles, SVG, transforms and theme-derived colours exactly as today.

---

## 7. Native-ready rules (for later)

- Domain logic only in `packages/core`, enforced by lint (§2).
- All server access goes through Convex functions with typed args. Convex has a React Native client, so a native app calls the same functions.
- Auth never depends on cookies alone: Convex calls carry a bearer JWT, so a native app can hold that JWT in Keychain/Keystore.
- ViewTransition, Motion and shadcn are web-only presentation; no business logic in them.
- `exportVideo.ts` stays behind one interface (`exportStory(props, length) → Blob`) so a native encoder or server render can replace it.

---

## 8. Legal and Strava compliance

Update before cutover, not after:
- `privacy`: we now store, on Convex (US), the account email and name, the Strava athlete id, name, avatar URL, encrypted OAuth tokens and story preferences; WorkOS processes sign-in and holds the account email; Vercel hosts. What's still never stored: activities, streams, GPS. Deletion: Disconnect or revoking on Strava deletes all Strava data (webhook); Delete account deletes everything.
- `terms`: no change expected; re-read.
- Scope unchanged, so no re-consent (Policy §7.2).
- Credits (`SourceCredits`, `DeviceCredit`) and the "View on Strava" link are ported with the stories; check them in phase 2.
- The webhook subscription moves to the Convex site URL (`https://<deployment>.convex.site/strava/webhook`): delete the old subscription and create the new one at cutover.

---

## 9. Phases

Each phase ends with `vp check` (typecheck + lint + fmt) and `vp test` green, and, once the owner's §11 clicks are done, a Vercel preview deploy.

| # | Phase | Exit criteria |
|---|---|---|
| 0 | **Scaffold**: `vp create` → Start, shadcn (Base UI), Animate UI, Convex, workspace packages; start from WorkOS's Convex + Start template for the auth wiring | `vp dev`, `vp build`, `vp check`, `vp test` all pass on the empty app against the local agent backend; WorkOS sign-in returns a non-null `getUserIdentity()` (§12 step 5) |
| 1 | **Port `packages/core`** + Vitest tests for `classifyLaps`, splits, `group` (multisport joining, T1/T2), `pacing()` for every length | ≥ 1 test per module; the repo gets its first test suite |
| 2 | **Port `packages/story`**: Player preview, MP4 + PNG export, fonts, demo data | Every theme × view renders in `?demo`; an exported MP4 matches today's production frame by frame (side-by-side stills at intro, journey and totals) on 3 demo activities |
| 3 | **App shell UI** (§6) on demo data | Feature parity with today's browse/story/options/account at 390 px and in the desktop frame; Safari iOS + Firefox checked |
| 4 | **Sign-in screens**: start screen, WorkOS sign-in, Connect Strava step, account panel (sign out, disconnect, delete account) | Sign in, sign out, re-sign-in on preview at 390 px and in Safari iOS |
| 5 | **Connect Strava + Convex Strava backend** (§3, §4) + webhook | Real activities load; refresh works after token expiry; every row of the linking-rules table tested with two accounts; deauthorize on strava.com deletes the connection |
| 6 | **Legal + cutover**: §8 updates, prod env vars, Strava callback domain check, webhook re-subscribe, merge to `main` | `endou.vercel.app` runs the new app; old API routes gone; CLAUDE.md rewritten for the new layout |

Phases 1–3 need no accounts or keys. Phase 0 and 4–5 run on Convex agent mode locally (§12); only preview/prod deploys need the owner's one-time logins.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| Two steps (sign in, then Connect Strava) lose people at sign-up | Sample story keeps playing behind both steps; Apple/Google are one tap; measure the drop between the steps once live |
| Start 1.0 (8 days old) and Vite+ 1.0 (3 weeks) churn; Start had config rough edges under Vite+ in beta | Pin exact versions; phase 0 proves dev, build and deploy before porting; one Vitest copy (Vite+ #1391 double-instance 404) |
| A tool needs the TypeScript compiler API, which TS 7.0 doesn't ship (Convex codegen, TanStack Router codegen, Vite+ type-aware lint are the ones to watch) | Check in phase 0 that `vp check`, `npx convex dev` and route generation all run on 7.0.2; if one fails, give only that tool `typescript@6` via a pnpm alias |
| AuthKit + Convex SDK bugs (#18, #45) | Start from the official template, pin, test on preview |
| Animate UI animating a parent's opacity kills the glass blur | Review each component against the §6 rule |
| Strava quota shared by all users | Convex global rate limiter; no refetch on back navigation |
| Story pixels drift during the port | Phase 2 exit criterion compares exports with production |

---

## 11. Needed from the owner

Three browser clicks, nothing else, and none of them before phase 4:
1. `npx convex login` once on your machine (or approve the device-login link the agent prints). Needed only to move from the local agent backend to a cloud dev/preview deployment.
2. **Add Convex from the Vercel Marketplace** to the `endou` project (Production + Preview ticked, Custom Prefix empty). This creates the Convex project and injects `CONVEX_DEPLOY_KEY`.
3. In the WorkOS dashboard that Convex created for you: turn on Apple and Google sign-in for production (dev environments work with WorkOS's test credentials).

Env vars that end up set (the agent sets the Convex ones with `npx convex env set`; Vercel gets the rest):
- Convex: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `STRAVA_WEBHOOK_VERIFY_TOKEN`, `TOKEN_ENCRYPTION_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` (auto-provisioned).
- Vercel: `CONVEX_DEPLOY_KEY` (marketplace), `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_COOKIE_PASSWORD`, `WORKOS_REDIRECT_URI` (copied once for prod; Convex docs say these aren't injected automatically).

---

## 12. Fast setup: AI-ready paths, no dashboards

Verified 2026-10-21 from Convex and WorkOS docs.

**Convex agent mode (no login, no deploy key).** In a non-interactive shell, `npx convex dev` never prompts for login; it runs a local anonymous backend on the agent's machine and keeps its data in `.convex/`. Set the flag explicitly so it doesn't depend on TTY detection:
```bash
CONVEX_AGENT_MODE=anonymous npx convex dev --once     # push functions + codegen, then exit
CONVEX_AGENT_MODE=anonymous npx convex dev            # watch mode while building
```
Notes: `--once` has been seen to linger for minutes after "functions ready" (convex-js #195), so run it with a timeout. `npx convex whoami` doesn't exist; use `npx convex login status`. Agent mode is beta. A local backend can't receive Strava's webhook (needs a public URL); test the webhook on a cloud dev deployment in phase 5.

**Convex auto-provisions WorkOS.** AuthKit is Convex's default auth. With the owner logged in, `npm create convex@latest` (pick AuthKit) or `npx convex dev` on an existing app creates a free WorkOS team and an AuthKit environment per dev deployment, and writes `WORKOS_CLIENT_ID` / `WORKOS_API_KEY` to `.env.local`. Control it per deployment type with the `authKit` block in `convex.json` (needs `convex` ≥ 1.31.6). Any team member can provision dev/preview environments; production needs a team or project admin.

**WorkOS AI installer.** `npx workos@latest install` detects the framework and generates sign-in/out routes, session middleware, protected routes and env config, and configures redirect URIs and CORS. Without credentials it provisions a temporary WorkOS environment, no account needed. Run it after the Start scaffold exists, then review its diff against §3 (the Connect Strava routes are ours, not the installer's). WorkOS also publishes a Claude Code plugin (`workos/skills`).

**Strava redirects only to its one Authorization Callback Domain** (currently `endou.vercel.app`; `localhost` and `127.0.0.1` are always allowed). Vercel preview URLs (`endou-git-….vercel.app`) don't match, so test Connect Strava on localhost or production, never on a preview. Strava keys for local dev come from the owner's `.env.local` / the Vercel project's env vars, and are needed only from phase 5.

**Starting point.** WorkOS's `template-convex-tanstack-react-start-authkit` repo is the reference for wiring AuthKit middleware, the Convex auth config and authenticated server calls; it's the fallback if the installer output fights Vite+.

**Order in phase 0:**
1. Root `package.json` with `"packageManager": "pnpm@12.14.0"` and `pnpm-workspace.yaml`; `vp create` → TanStack Start in `apps/web`; `packages/core`, `packages/story`; `typescript@7.0.2` at the root; delete `package-lock.json`.
2. `npx shadcn@latest init` (Base UI is the default) + Animate UI components via the shadcn registry.
3. `npm i convex` in `apps/web`, add `convex/schema.ts` from §4, run agent mode.
4. `npx workos@latest install`, then `convex/auth.config.ts` for WorkOS JWTs.
5. Smoke test: a signed-in page calling a Convex query that returns `ctx.auth.getUserIdentity()`.

Sources: [Convex agent mode](https://docs.convex.dev/cli/agent-mode) · [Using Claude Code with Convex](https://docs.convex.dev/ai/using-claude-code) · [Convex auto-provisioned AuthKit](https://docs.convex.dev/auth/authkit/auto-provision) · [Convex & WorkOS AuthKit](https://docs.convex.dev/auth/authkit/) · [Adding AuthKit to an existing app](https://docs.convex.dev/auth/authkit/add-to-app) · [convex.json](https://docs.convex.dev/config/convex.json) · [Convex + TanStack Start](https://docs.convex.dev/client/tanstack/tanstack-start/) · [WorkOS CLI](https://github.com/workos/cli) · [WorkOS CLI changelog](https://workos.com/changelog/workos-cli) · [WorkOS template](https://github.com/workos/template-convex-tanstack-react-start-authkit) · [Convex on Vercel Marketplace](https://vercel.com/changelog/convex-joins-the-vercel-marketplace) · [Using Convex with Vercel](https://docs.convex.dev/production/hosting/vercel) · [TanStack Start 1.0](https://tanstack.com/blog/tanstack-start-1-0) · [Vite+ 1.0](https://voidzero.dev/posts/announcing-vite-plus-1-0) · [React 19.3](https://github.com/react/react/releases/tag/v19.3.0) · [shadcn Base UI default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default) · [Animate UI](https://animate-ui.com/) · [Remotion and React Native](https://www.remotion.dev/docs/react-native)
