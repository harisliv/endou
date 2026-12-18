# Payments: Premium through RevenueCat

Built 2026-12-16 on `app/payments` (plan: [stack plan §4](../plans/2026-12-app-stack-and-payments.md)). Nothing here charges real money: every step below uses the stores' sandboxes. What is still unproven is tracked in [issue #11](https://github.com/harisliv/endou/issues/11).

## How it works

| Where | Who sells | Code |
|---|---|---|
| iOS app | Apple in-app purchase (StoreKit) | `@revenuecat/purchases-capacitor`, `apps/web/src/lib/purchases/native.ts` |
| Android app | Google Play Billing | the same plugin |
| Website | Paddle, through RevenueCat's web SDK and its Paddle Billing integration | `@revenuecat/purchases-js`, `apps/web/src/lib/purchases/web.ts` |

- **One product, one entitlement.** A one-time unlock (non-consumable on Apple, one-time product on Google, a one-time price on Paddle), all attached to the RevenueCat entitlement **`premium`** (`PREMIUM_ENTITLEMENT` in `packages/core/src/story/premium.ts`). The price lives only in each store's dashboard; the app shows the store's own price string.
- **RevenueCat user id = WorkOS user id.** The apps and the website configure the SDK with the signed-in user's id, never an anonymous one, so a purchase anywhere is the same customer everywhere. A website purchase unlocks the apps.
- **Convex holds the flag, RevenueCat is the record.** `users.premium` is written only by
  - the webhook, `POST https://<deployment>.convex.site/revenuecat/webhook` (`apps/web/convex/http.ts`): checks the `Authorization` header, then re-reads each user the event names from RevenueCat's REST API (`GET /v1/subscribers/{id}`) and stores what it says. Duplicates, retries, late or out-of-order events, refunds, revocations and transfers all end in RevenueCat's current state. Events for users the deployment doesn't know are acknowledged and dropped;
  - `premium.refresh`, which the app calls right after a purchase or Restore Purchases so it doesn't wait for the webhook. It reads RevenueCat server-side too (rate limited per user).
- **The client never decides.** The app reads `premium.status`; the SDKs' customer info only changes the sheet's wording ("Purchase confirmed by the store. Unlocking…"). `preferences.set` drops Premium picks for accounts without Premium.
- **Premium is design, never data.** What is Premium is data: `PREMIUM_ITEMS` in `packages/core/src/story/premium.ts` (themes, effects, formats, lengths). It is **empty**, so production locks nothing and shows no Premium row until the owner decides. Previewing a Premium look is free; only Export asks for Premium. Activities and Strava data are never gated.
- **Delete account** deletes the user row (and its flag) and the RevenueCat customer (`DELETE /v1/subscribers/{id}`), then the WorkOS user.
- **The apps never mention the website** for buying (Apple 3.1.3(b)): the sheet offers the store's purchase and **Restore Purchases** only, and doesn't link the terms' pricing section, which talks about Paddle.

## Keys

| Name | Public or secret | Where it goes |
|---|---|---|
| `VITE_REVENUECAT_WEB_KEY` | public (in the bundle) | `apps/web/.env.local`, Vercel (website builds) |
| `VITE_REVENUECAT_APPLE_KEY` (`appl_…`) | public | `apps/web/.env.local` for app builds |
| `VITE_REVENUECAT_GOOGLE_KEY` (`goog_…`) | public | `apps/web/.env.local` for app builds |
| `REVENUECAT_SECRET_API_KEY` (v1 secret key, `sk_…`) | **secret** | Convex env only: `cd apps/web && pnpm exec convex env set REVENUECAT_SECRET_API_KEY` |
| `REVENUECAT_WEBHOOK_AUTH` (e.g. `Bearer <32 random chars>`) | **secret** | Convex env only, and the same exact string in RevenueCat's webhook "Authorization header value" |
| Paddle API key, App Store Connect in-app purchase key, Google Play service account | **secret** | RevenueCat's dashboard only; never in this repo, Vercel or Convex |

Unset public keys mean "Not on sale yet" on that platform. Unset secrets make the webhook answer 503 (RevenueCat retries for about 80 minutes) and `refresh` fail.

## What the owner sets up (sandbox first)

1. **RevenueCat**: a project "endou" at https://app.revenuecat.com.
   - Entitlement `premium`.
   - Project settings → "Transfer behavior": keep the default (transfer to the new App User ID), so Restore Purchases on another endou account moves Premium there (the webhook clears the old one).
   - API keys: copy the secret key (v1) → Convex dev: `REVENUECAT_SECRET_API_KEY`.
   - Integrations → Webhooks: URL `https://<dev deployment>.convex.site/revenuecat/webhook` (the dev deployment's name is in `apps/web/.env.local`, `VITE_CONVEX_SITE_URL`), environment **Sandbox only**, Authorization header value = a new random `Bearer …` string → Convex dev: `REVENUECAT_WEBHOOK_AUTH`. A second webhook for production later, pointing at the production deployment with its own value.
2. **Apple** (needs the Developer Program membership and the Paid Applications Agreement):
   - App Store Connect → the app `app.endou` → In-App Purchases → a **Non-Consumable**, product id e.g. `endou_premium`, a price, a review screenshot.
   - Users and Access → Integrations → In-App Purchase key → upload it to RevenueCat's App Store app; add the app's bundle id there.
   - RevenueCat: import the product, attach it to `premium`, put it in the current offering as the **Lifetime** package. Copy the `appl_` key → `VITE_REVENUECAT_APPLE_KEY`.
   - Users and Access → Sandbox → a sandbox tester (a new email address). On the test iPhone: Settings → Developer → Sandbox Apple Account.
   - Xcode: the target's Signing & Capabilities → add **In-App Purchase**.
3. **Google** (needs the Play Console account and payments profile):
   - Upload a signed build to the internal testing track (Play only shows products for an app it has a build of).
   - Monetize → Products → **One-time products** → `endou_premium`, a price, active.
   - A service account with Play access, its JSON key uploaded to RevenueCat's Play Store app; turn on Real-time developer notifications as RevenueCat describes.
   - RevenueCat: import, attach to `premium`, same offering. Copy the `goog_` key → `VITE_REVENUECAT_GOOGLE_KEY`.
   - Setup → License testing → add the tester's Google account (purchases are then free test purchases).
4. **Paddle** (after Paddle confirms an individual seller in Greece; sandbox needs no website review):
   - A **sandbox** account at https://sandbox-vendors.paddle.com: a product "endou Premium" with a one-time price; Checkout → Website approval: `localhost` and the preview domain; turn off abandoned-cart emails.
   - Developer tools → API key with no expiry and the permissions RevenueCat lists (https://www.revenuecat.com/docs/web/integrations/paddle), pasted into RevenueCat → Web → Paddle (sandbox config), "Automatic purchase tracking".
   - RevenueCat: import the Paddle price, attach to `premium`, same offering. Copy the web app's public key → `VITE_REVENUECAT_WEB_KEY`.
   - Paddle's test card: `4242 4242 4242 4242`, any future date, CVC `100`.
5. **Tell the agent** which of steps 1–4 are done. It can set the two secrets on the dev deployment and run the test below; production keys and the production webhook are yours to set.

## The end-to-end sandbox test

Build with the sandbox keys in `apps/web/.env.local` (`VITE_VERCEL_ENV=preview pnpm --filter web exec vp build`, then `cd apps/mobile && pnpm exec cap sync`), sign in with a test endou account, and for each of the three:

1. Account menu → **endou Premium** (or a locked story's **Unlock Premium**): the sheet shows the store's price.
2. Buy with the sandbox tester / license tester / Paddle test card. The sheet says "Unlocking…" and then "Premium is unlocked"; the locked Export becomes Export.
3. RevenueCat → Customers → the WorkOS user id shows the purchase and a delivered webhook (200).
4. Sign in to the same account on the other two platforms: Premium is already unlocked there.
5. Apps: delete and reinstall, sign in, **Restore Purchases**: unlocked again.
6. Refund: Paddle sandbox → the transaction → refund; Apple sandbox → refund via the sandbox tester's purchase history (or RevenueCat → customer → "Refund" for Google); RevenueCat sends `CANCELLATION`, Premium goes off within a minute.
7. Account → Delete account: RevenueCat → Customers no longer finds the id.

Without any of this, the agent can only check the wiring: `lab/payments/mock-revenuecat-webhook.mjs` posts RevenueCat-shaped events to a dev deployment (`--event purchase|refund|transfer|test|bad-auth`), and the convex-test suite `apps/web/convex/premium.test.ts` runs the same handler with RevenueCat's REST API mocked.

## Trying the sheet without RevenueCat

Development and preview builds take `?premium-test`: a made-up set of Premium items (`TEST_PREMIUM_ITEMS`: two effects and image export) and a pretend store with "Test price" that charges nothing and unlocks nothing. `?premium-sheet` opens the sheet at launch. A test build in the apps can use both for screenshots, and `/native-lab?step=premium` calls the RevenueCat plugin over the bridge (no CI job runs the apps since the engine's device matrix was removed).

![The Premium sheet on a phone-width website](img/premium-sheet-web.png) ![The Premium sheet in the iOS app (CI simulator)](img/premium-sheet-ios.png)
