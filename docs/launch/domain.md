# Moving to endou.app

What changes when endou goes from `endou.vercel.app` to `endou.app`, in order. **Owner** steps need the owner's accounts or money; **agent** steps are code or commands an agent can run (production ones only when the owner asks for them in that thread).

## The one value

`apps/web/site.json` holds the public domain. Today it says `endou.vercel.app`; the switch is changing it to `endou.app` and deploying. It is read by:

| Reader | What it sets |
|---|---|
| `apps/web/src/lib/site.ts` `webOrigin()` (used by `lib/authkit.ts`, `lib/stravaCallback.ts`, `app/useSession.tsx`) | the WorkOS redirect and sign-out URIs and the Strava redirect URI in production |
| `scripts/vercel-build.sh` → `apps/web/convex.json` | the production AuthKit redirect URI, homepage and CORS origin that `convex deploy` configures (and the homepage for previews) |
| `apps/web/src/lib/site.ts` | the domain printed in the privacy policy and terms; anything new that needs the public URL imports it from here |

The website returns to `/auth/callback` for WorkOS, `/auth/strava/callback` for Strava and `/` for logout. Production uses `SITE_ORIGIN`. Development and previews use their current origin, where AuthKit kept the PKCE verifier and refresh token. Sign in on the registered branch URL for previews. Strava allows only the configured domain and localhost. Capacitor will use native sign-in and its own return link as described below.

## Every place the domain appears

| Place | Today | After | Who |
|---|---|---|---|
| DNS | none | apex and `www` pointing at Vercel | owner |
| Vercel project `endou`, Domains | `endou.vercel.app` | `endou.app` primary; `www.endou.app`, `endou.vercel.app`, `en-ou-liv.vercel.app` 308 to it | owner |
| `apps/web/site.json` | `endou.vercel.app` | `endou.app` | agent |
| WorkOS client id in the bundle | read from the Convex deployment at build time (`scripts/web-build.sh`); Vercel's Production `WORKOS_CLIENT_ID` is only the fallback | no change | — |
| WorkOS production: redirect URIs, CORS origins, homepage, logout redirect | vercel.app | endou.app (add first, remove the old ones later) | owner |
| Strava API app: Authorization Callback Domain, Website | `endou.vercel.app` | `endou.app` | owner |
| Strava webhook subscription | see step 8 | the Convex site URL, which has no endou domain in it | owner + agent |
| Convex env vars | none contains the domain (`STRAVA_*`, `TOKEN_ENCRYPTION_KEY`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`) | no change | — |
| `/.well-known/apple-app-site-association` | placeholder Team ID | served on endou.app with the real Team ID | owner gives the id, agent edits |
| `/.well-known/assetlinks.json` | placeholder fingerprint | served on endou.app with the real fingerprint(s) | owner gives them, agent edits |
| Google OAuth consent screen (if sign-in uses our own Google credentials) | vercel.app links | homepage, privacy and terms on endou.app; authorised domain `endou.app` | owner |
| App Store Connect, Play Console, Paddle, RevenueCat | not set up | created with endou.app URLs from the start | owner |
| `CLAUDE.md` Deployment, `docs/strava/developer-email.md` | vercel.app | update `CLAUDE.md`; the email is a record of what was sent, leave it | agent |

`demo@endou.app` in `apps/web/src/app/useSession.tsx` is made-up demo data, not a setting.

## Steps

Steps 1–4 change nothing for users and can be done days ahead. Steps 5–7 belong in the same half hour: between them, sign-in or Connect Strava can fail.

1. **owner** Buy `endou.app`. `.app` is HTTPS-only in every browser, which Vercel's automatic certificate covers.
2. **owner** Vercel → project `endou` → Settings → Domains: add `endou.app` and `www.endou.app` (308 to `endou.app`). If the domain isn't bought at Vercel, create the records Vercel shows at the registrar. Wait until both show Valid and `https://endou.app` loads. Don't redirect `endou.vercel.app` yet.
3. **owner** WorkOS dashboard, production environment: add redirect URI `https://endou.app/auth/callback`, CORS origin `https://endou.app`, homepage and logout redirect `https://endou.app`. Keep the old values for now.
4. **agent** Open the PR that changes `apps/web/site.json` to `endou.app` (and `CLAUDE.md`'s Deployment paragraph). `vp check` and `vp run -r test` pass. Don't merge it yet.
5. **owner** Merge the PR from step 4 so production rebuilds. The build log should say `WorkOS client id: from Convex deployment …`.
6. **owner** https://www.strava.com/settings/api: set Authorization Callback Domain to `endou.app` and Website to `https://endou.app`. Strava allows one domain, so from this moment Connect Strava works on endou.app (and localhost) only. Existing connections keep working: tokens aren't tied to the domain.
7. **owner** Vercel → Domains: set `endou.vercel.app` to redirect to `endou.app` with status 308, and point `en-ou-liv.vercel.app` at `endou.app` too, so there is no double hop.
8. **owner or agent** Check the webhook subscription (needs the Strava client id and secret; read-only):
   ```bash
   curl -G https://www.strava.com/api/v3/push_subscriptions -d client_id=$STRAVA_CLIENT_ID -d client_secret=$STRAVA_CLIENT_SECRET
   ```
   `callback_url` must be `https://<production deployment>.convex.site/strava/webhook`. If it still says `https://endou.vercel.app/api/strava/webhook` (subscription 376304, from the old app), it is pointing at a route this app no longer has, and the 308 won't save it. Replace it (production action):
   ```bash
   curl -X DELETE "https://www.strava.com/api/v3/push_subscriptions/<id>?client_id=$STRAVA_CLIENT_ID&client_secret=$STRAVA_CLIENT_SECRET"
   curl -X POST https://www.strava.com/api/v3/push_subscriptions \
     -d client_id=$STRAVA_CLIENT_ID -d client_secret=$STRAVA_CLIENT_SECRET \
     -d callback_url=https://<production deployment>.convex.site/strava/webhook \
     -d verify_token=$STRAVA_WEBHOOK_VERIFY_TOKEN
   ```
9. **owner** Check on a phone: sign in on `https://endou.app`, Connect Strava, make and export a story, open `/privacy` and `/terms`, and check that `https://endou.vercel.app/privacy` lands on `https://endou.app/privacy`. Everyone signs in once more (the session belongs to the old host), and signed-out preferences kept in the old origin's local storage don't move.
10. **owner** After a week without trouble, remove the vercel.app redirect URI and CORS origin from WorkOS.

## App links (before the Capacitor apps ship)

Both files are in `apps/web/public/.well-known/` and are served as `application/json` by the `headers` in `vercel.json`. With placeholders in them they do nothing.

- **owner → agent** Replace `TEAM_ID_PLACEHOLDER` in `apple-app-site-association` with the 10-character Team ID from https://developer.apple.com/account#MembershipDetailsCard. The Xcode project also needs the Associated Domains entitlement `applinks:endou.app`.
- **owner → agent** Replace `SHA256_CERT_FINGERPRINT_PLACEHOLDER` in `assetlinks.json` with the SHA-256 fingerprint of the **Play App Signing** key (Play Console → Test and release → App integrity). Add the upload key's fingerprint as a second entry to test locally signed builds.
- **agent** Only `/auth/strava/app-callback` is claimed for iOS, a path reserved for the apps, so the website's own `/auth/strava/callback` keeps opening in the browser. The route doesn't exist yet: the Capacitor work adds it and the matching Android intent filter, or changes both if the custom scheme (`endou://endou.app/...`) wins the test in `docs/plans/2026-12-app-stack-and-payments.md` §3.
- **agent** Verify after deploy, with no redirect and `content-type: application/json`:
  ```bash
  curl -sI https://endou.app/.well-known/apple-app-site-association
  curl -sI https://endou.app/.well-known/assetlinks.json
  ```
