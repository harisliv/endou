# apps/mobile: the iOS and Android apps

Capacitor 9 shells around the website's own static build (`apps/web/dist`): one build for the web and both apps
(`docs/plans/2026-12-app-stack-and-payments.md` §1). iOS 26+ (Xcode target and `Package.swift`), Android 14+
(`minSdkVersion = 34`). App id `app.endou` on both.

## Why a separate `apps/mobile`

The native projects (`ios/`, `android/`, Capacitor's CLI and native plugin packages) stay out of the website's
package, its Vite build and its Vercel deploy. `apps/web` only carries the JavaScript halves it calls
(`@capacitor/core`, `app`, `filesystem`, `share`), behind `isNativeApp()`. The same shell also wraps the engine
bench (`ENDOU_WEB_DIR=../bench/dist`), so the bench runs in the real Capacitor runtime with nothing copied.

## Sign-in: our own PKCE flow, not WorkOS's native SDKs

`apps/web/src/lib/native/appAuth.ts` runs the same AuthKit PKCE flow authkit-js runs on the website, against the
same public endpoints (`/user_management/authorize`, `/user_management/authenticate`). The native plugin
(`ios/App/App/EndouAuthPlugin.swift`, `android/app/src/main/java/app/endou/EndouAuthPlugin.java`) does only two
things: open the system sheet (ASWebAuthenticationSession / Custom Tabs) and keep a secret in the Keychain (this
device only) / encrypted with an Android Keystore key. The JavaScript facade has `signIn()`, `getAccessToken()`,
`signOut()`; `apps/web/src/lib/authClient.ts` puts it and authkit-js behind one interface for `auth.tsx`.

Why: one implementation for both platforms, unit-tested without a device (`appAuth.test.ts`: PKCE proof, state,
single-flight refresh with rotation, revoked vs offline); no beta SDK (WorkOS Android); no extra native
dependencies; token requests go through native HTTP (`CapacitorHttp`), so no CORS origin has to be registered for
`capacitor://localhost`. Trade-off: the refresh token passes through the web view's memory, as it does on the
website. The sheet is ephemeral on iOS (no Safari cookies, and no "wants to use … to sign in" alert); sign-out
forgets the session on the device.

## Connect Strava: the custom scheme `endou://<domain>/…`

`beginConnect` gets `endou://<domain>/auth/strava/callback` as the redirect, Strava opens in the system sheet,
and the result goes to the same `/auth/strava/callback` route the website uses, which calls
`strava.completeConnect` with the app's WorkOS token. `<domain>` is `apps/web/site.json` (Android reads it in
`app/build.gradle`), so Strava's one Authorization Callback Domain covers the website and both apps.

Tested on the simulator and emulator against `lab/capacitor/mock-oauth.mjs` (results in the PR):

| | custom scheme `endou://<domain>/auth/strava/callback` | https `https://<domain>/auth/strava/app-callback` |
|---|---|---|
| iOS | returns to the app | refused at once: ASWebAuthenticationSession needs the Associated Domains entitlement, i.e. a Team ID, a provisioning profile and the real AASA file |
| Android 14 and 16 | returns to the app | unverified App Link: Android opens the website instead; returns to the app only once the link is approved by hand (`pm set-app-links-user-selection`), so it needs the Play signing key in `assetlinks.json` |

Links into the app are read as https (`routeForLink` in `apps/web/src/lib/native/links.ts`): Android 14's built-in
WebView (Chrome 113, as on the emulator image) gives `endou://` URLs no host or path, so parsing them directly
matched nothing there.

The custom scheme works today with nothing but the callback domain, as Strava support suggested; the https link
needs the domain, the Team ID and the Play key first. Another app could claim `endou://`, but a Strava code is
useless without our client secret and the state bound to the signed-in user in Convex, and a WorkOS code without
the PKCE verifier.

## Saving and sharing the MP4

`apps/web/src/lib/native/share.ts`: the export (any Blob) is written to the app's cache in 3 MiB pieces, then the
native share sheet opens on it. iOS: Save Video (into Photos, `NSPhotoLibraryAddUsageDescription`) or
Instagram. Android: Photos, Files or Instagram through the app's FileProvider, so no storage permission.

## Premium: RevenueCat's plugin

`@revenuecat/purchases-capacitor` (StoreKit on iOS, Play Billing on Android) sells the one-time Premium unlock and
offers Restore Purchases; `apps/web/src/lib/purchases/native.ts` drives it with the WorkOS user id as RevenueCat's
app user id. Convex holds the flag, set from RevenueCat's webhook (`docs/launch/payments.md`). CI calls the plugin
from `/native-lab?step=premium` and screenshots the sheet (`?demo&premium-test&premium-sheet`, a pretend store).
Before a real sandbox purchase: the In-App Purchase capability in Xcode, the product in each store, and the
`VITE_REVENUECAT_APPLE_KEY` / `VITE_REVENUECAT_GOOGLE_KEY` public keys in `apps/web/.env.local` at build time.

## Build and run

```bash
pnpm install
VITE_VERCEL_ENV=preview pnpm --filter web exec vp build   # a preview build, so ?demo and /native-lab work
cd apps/mobile && pnpm exec cap sync                      # copies apps/web/dist into both projects
open ios/App/App.xcodeproj                                # or: xcodebuild -scheme App -sdk iphonesimulator
```

Debug builds open a link at launch without the "Open in endou?" alert: `SIMCTL_CHILD_ENDOU_LINK='endou://<domain>/?demo' xcrun simctl launch <device> app.endou`.
CI: `lab/matrix/ci/capacitor-ios.sh` and `capacitor-android.sh`, in `.github/workflows/engine-matrix.yml`
(`[cap-ios]`, `[cap-android]`, and with `[mac]`, `[android]`); APKs by `lab/capacitor/build-android.sh`.

## What the owner sets up

WorkOS dashboard (each environment the app signs in to: staging first, then production):
- Redirect URI: `endou://endou.vercel.app/auth/callback` (later `endou://endou.app/auth/callback`).
  If WorkOS refuses a custom scheme in production, tell the agent: the https universal-link route is the fallback.
- Nothing else: no CORS origin (native HTTP), no logout redirect (the app forgets the session itself).

Strava (https://www.strava.com/settings/api): nothing new. The Authorization Callback Domain stays the website's
domain; the app's redirect `endou://<that domain>/auth/strava/callback` matches it.

Apple / Google, before a release: the bundle id `app.endou` in App Store Connect and Play Console; the URL scheme
`endou` is already in `Info.plist` and the Android manifest.

## The owner's real check (once the redirect URI is added)

1. `VITE_VERCEL_ENV=preview` build with the staging Convex URL and its WorkOS client id in `apps/web/.env.local`,
   `pnpm --filter web exec vp build`, `cd apps/mobile && pnpm exec cap sync`, run on a simulator or a phone from Xcode /
   Android Studio.
2. Tap **Continue with Apple**, **Google** and the email option in turn: the system sheet opens, you come back
   signed in to the Connect Strava step. Kill the app and open it again: still signed in.
3. **Connect Strava**: Strava opens in the sheet; after Authorize you are back in the app with your activities.
4. Make a story and Export, then Share: the share sheet offers Save Video / Instagram; save one and open it in Photos.
   On iOS the video export is still Remotion's, which stalls there (issue #11, H.264 High); the Image export and
   the share path work, and the video works once the engine replaces Remotion.
5. Account → Sign out: back to the start screen; kill and reopen: still signed out.
