# App stack, sign-in and payments

Written 2026-12-06. How the app is packaged for the web, iOS and Android, how people sign in and connect Strava, and how a paid version works without our own VAT registration. Companion to `docs/plans/2026-11-video-engine.md` (engine, templates, studio). Its rule 0 ("one thing that works") applies here too, and everything still unproven is tracked in [issue #11](https://github.com/harisliv/endou/issues/11).

This replaces parts of `docs/plans/2026-10-rebuild.md`: the Framework row (TanStack Start), the Video row (Remotion) and "Not now: Capacitor" in §1, the Start-route callback in §3, and the server routes in §5. Its account model (§3: a WorkOS account first, then Connect Strava, with its linking rules) and its Convex schema stay.

## 0. Status

| Topic | Status |
|---|---|
| Capacitor for the iOS and Android apps | Decided by the owner |
| iOS 26+ only, no fallbacks, no server render | Decided 2026-11-30 (video-engine plan §0). The server-render line was inferred from "no fallbacks"; the owner hasn't said it outright |
| Static SPA, no TanStack Start (§1) | Decided 2026-12-16 |
| Tokens, not cookies; WorkOS native sign-in in the app (§2) | Decided 2026-12-16 |
| A real paid version now, through third parties that handle VAT | Decided by the owner 2026-12-06 |
| Apple and Google in-app purchase, Paddle on the web, RevenueCat (§4) | Decided 2026-12-16; Paddle not yet checked for an individual in Greece |
| One-time Premium unlock rather than a subscription | Built as a one-time unlock; the price is set in the store dashboards at launch (owner, 2026-12-16: no payment now) |

## 1. Packaging: one static SPA

- **Vite, React and TanStack Router** (file routes stay). Remove TanStack Start, SSR, Nitro and every server route: `@tanstack/react-start`, `@tanstack/start-server-core`, `nitro`, `@workos/authkit-tanstack-react-start`, and `apps/web/src/lib/convexServer.ts` (which reads the session server-side with `getAuth`).
- **One build, two destinations.** The same static files go to the CDN for the website and into Capacitor's `webDir` for the apps. Capacitor serves them from `capacitor://localhost` on iOS and `https://localhost` on Android.
- **All server logic lives in Convex.** Strava already does: `beginConnect`, `completeConnect`, `activities`, `streams` and `disconnect` in `apps/web/convex/strava.ts`, and the webhook in `apps/web/convex/http.ts`.
- **Legal pages** stay static files.

Why: Capacitor can only ship static files; the engine is client-only, so SSR buys nothing; and one build path for every platform is rule 0.

## 2. Sign-in: tokens, never cookies

- **Why not cookies.** The app's origin (`capacitor://localhost`) is not the website's domain, so a session cookie set on the website never reaches the app. A bearer token works the same everywhere, and Convex already verifies the WorkOS JWT (`apps/web/convex/auth.config.ts`).
- **Website:** WorkOS AuthKit's client-only SDK (PKCE, no server). The Convex client gets the access token through `setAuth`.
- **Apps:** WorkOS's native iOS and Android SDKs behind a small Capacitor plugin of ours with three calls: `signIn()`, `getAccessToken()` and `signOut()`. Sign-in opens in the system sheet (ASWebAuthenticationSession on iOS, Custom Tabs on Android), never inside the web view.
- **Unknowns (in #11):** the WorkOS Android SDK is in beta; Apple guideline 4.8 (Sign in with Apple must sit next to Google).

## 3. Connect Strava: one flow everywhere

The logic of `2026-10-rebuild.md` §3 stays: the state is bound to the user in Convex, and the linking rules are unchanged. Only the callback moves, from a Start server route to the client: the page or the app receives `code`, `state` and `scope`, and calls `strava.completeConnect` with its own WorkOS token.

- **Website:** a client route on our domain receives the redirect.
- **Apps:** Strava opens in the system sheet and redirects back into the app. Strava support's suggestion is a custom scheme whose host is the callback domain (`endou://endou.app/...`); the alternative is an https universal link or App Link (ASWebAuthenticationSession accepts https callbacks since iOS 17.4, reported flaky). To be tested on the simulator before choosing.
- **One callback domain.** Strava allows one Authorization Callback Domain, so the website and the apps share it (§5).

## 4. Payments: a real paid version through third parties

The owner's goal: a fully legitimate paid version now, without a VAT registration of our own. Third parties sell to the customer as the "merchant of record", collect and remit VAT in every country, take a commission and pay out the rest. If the app grows, the website can move to our own payments later.

| Where | Who sells | Their cut | VAT handled by |
|---|---|---|---|
| iOS app | Apple in-app purchase | 15% (Small Business Program) | Apple |
| Android app | Google Play Billing | 15% | Google |
| Website | Paddle (Polar as the backup) | about 5% + $0.50 | Paddle |

- **RevenueCat is the one record of who has Premium**, whichever store they paid in: `@revenuecat/purchases-capacitor` in the apps, and `purchases-js` with RevenueCat's Paddle Billing integration on the website. The RevenueCat user ID is the WorkOS user ID. A RevenueCat webhook to a Convex HTTP action sets the user's premium flag, and Convex functions check that flag wherever Premium matters.
- **A website purchase unlocks the apps** because the apps also sell the same item through in-app purchase (Apple guideline 3.1.3(b)). Outside the US storefront the app must not point people to the website to pay, so it never shows a "buy on the web" note or link.
- **Restore Purchases** is required by Apple.
- **Premium is design, never data:** templates, themes, effects, formats and premium renders. Strava's rules forbid charging for access to Strava data.
- **Later, our own payments.** The website can swap Paddle for our own Stripe once we have a VAT registration. Card details don't move between processors, so subscribers would re-enter their card; a one-time unlock avoids that. The apps keep Apple's and Google's in-app purchase whatever our VAT status. RevenueCat hides the swap from the app's code.

**What the owner must do or check:**
- Whether Paddle accepts an individual seller in Greece (not confirmed); then Polar. One 2026 source says Lemon Squeezy has closed to new sellers (not confirmed).
- Income tax: VAT is covered, but the payouts are income. An accountant should say whether a freelancer registration is needed before the first payout.
- EU trader status (Digital Services Act): the EU App Store shows a selling developer's address, phone and email; Google Play shows a monetizing developer's address. Without a company, that is a home address.
- Apple's Paid Applications Agreement (tax forms, bank account) and Google Play's payments profile.
- Open-Meteo's paid API plan, because a paid app is commercial use.
- Strava's 10-athlete cap holds until Strava's Developer Program review, which limits a paid launch.

**Unproven, to add to #11 once the owner confirms this section:** buying, restoring and refunds removing Premium on iOS, Android and the website; the RevenueCat plugin inside our Capacitor shell; Paddle checkout in iOS Safari and Firefox.

## 5. Our own domain

Needed before the apps: Strava's callback domain, universal links (`apple-app-site-association`), Android App Links (`assetlinks.json`), WorkOS redirect URIs, and a website with pricing, terms and a refund policy for Paddle's review. **`endou.app`, chosen by the owner 2026-12-16**; the owner buys it. Moving off `endou.vercel.app` also means updating Strava's callback domain and webhook (`CLAUDE.md`, Deployment).

## 6. Open decisions for the owner

1. Confirm the SPA and token-based sign-in (§1–2).
2. Confirm the payment setup (§4): one-time unlock or subscription, and the price.
3. The domain (§5).
4. Confirm that the server-render fallback is dropped (§0).
5. The open decisions in `2026-11-video-engine.md` §6: map framing, variants, how free the studio is, who uses it.

## 7. Order of work

Independent of the engine work in `2026-11-video-engine.md` §7, so it can run alongside it:

1. **SPA conversion.** Remove Start, SSR and the server routes; client-only WorkOS; the Strava callback as a client route. Verify on the website in Chrome, Safari and Firefox.
2. **Capacitor shell** with the sign-in plugin and the Strava redirect, tested on the iOS simulator. `lab/ios-shell/` is the bare WKWebView harness the engine tests already use.
3. **Payments**: RevenueCat with Apple and Google sandboxes and Paddle's sandbox, the premium flag in Convex.

No step starts on something #11 still lists as unproven for it.
