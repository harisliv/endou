# Launch checklist

Status on 2026-12-16. Statuses: **to do**, **blocked** (names what it waits for), **in review**, **done**. Update the row when it changes.

## Owner

| Task | Status | Where |
|---|---|---|
| Buy endou.app | to do | Any registrar, or https://vercel.com/domains/search?q=endou.app |
| Point endou.app at Vercel, switch Strava and WorkOS over | blocked: domain | [domain.md](domain.md) |
| Answer the TODOs in the privacy policy and terms (`TODO(owner)` in both files: name, address, price, refund window, providers) | to do | [privacy.tsx](../../apps/web/src/routes/privacy.tsx), [terms.tsx](../../apps/web/src/routes/terms.tsx) |
| Ask an accountant whether a freelancer registration (έναρξη επαγγέλματος) is needed before the first payout, and how Apple, Google and Paddle payouts are declared | to do | Your accountant; https://www.aade.gr |
| EU trader status (DSA): decide which address, phone and email the stores will show publicly | to do | [App Store Connect](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements), [Play Console](https://support.google.com/googleplay/android-developer/answer/13628312) |
| Apple Developer Program membership (gives the Team ID) | to do | https://developer.apple.com/programs/enroll/ |
| Apple Paid Applications Agreement, with tax forms and bank account | blocked: membership | https://appstoreconnect.apple.com/business |
| App Store Small Business Program (15% instead of 30%) | blocked: membership | https://developer.apple.com/app-store/small-business-program/ |
| Google Play Console account. A new personal account must run a closed test with 12 testers for 14 days before it can publish to production | to do | https://play.google.com/console/signup, [testing rule](https://support.google.com/googleplay/android-developer/answer/14151465) |
| Google payments profile (merchant) | blocked: Play Console | https://support.google.com/googleplay/android-developer/answer/7161426 |
| Paddle: confirm it accepts an individual seller in Greece (ask support before building on it); Polar is the backup | to do | https://www.paddle.com/help, https://www.paddle.com/legal/aup, backup https://polar.sh |
| Paddle: account verification and website (domain) review | blocked: domain, legal TODOs, price, Paddle's yes | https://www.paddle.com/help/start/account-verification/what-is-domain-verification |
| RevenueCat account and project, then the store products, sandbox testers, webhook and keys | to do | [payments.md](payments.md#what-the-owner-sets-up-sandbox-first) |
| Decide what Premium unlocks (themes, effects, formats, lengths) and fill `PREMIUM_ITEMS` | to do | `packages/core/src/story/premium.ts` |
| Set the Premium price in App Store Connect, Play Console and Paddle, and write it in the terms | blocked: the three accounts | terms, section "Premium and pricing" |
| Open-Meteo API plan (its free API is non-commercial only) | to do, before the first sale | https://open-meteo.com/en/pricing |
| WorkOS production: Apple and Google sign-in with our own credentials | to do | https://dashboard.workos.com |
| Accept the data processing agreements of WorkOS, Convex, Vercel and RevenueCat; note Convex's production region | to do | Each provider's dashboard |
| Strava Developer Program review, to pass 10 athletes. Say in the form that Premium sells design only, and get the answer in writing | to do | [Form](https://share.hsforms.com/1VXSwPUYqSH6IxK0y51FjHwcnkd8), background in [the research doc](../research/2026-10-strava-limits-and-stack.md) |
| Remotion licence: nothing to buy while we are 3 people or fewer, and nothing at all once Remotion is removed | blocked: engine replacing Remotion | https://www.remotion.pro/license |
| Decide on a support address on endou.app (today: a personal Gmail in the app and both legal pages) | blocked: domain | Registrar or mail provider |

## Agent

| Task | Status | Where |
|---|---|---|
| Privacy policy and terms for the new stack, with pricing, refunds and in-app purchase wording | in review | `launch/domain-legal` |
| Domain read from one value (`apps/web/site.json`) and the switch runbook | in review | `launch/domain-legal`, [domain.md](domain.md) |
| `apple-app-site-association` and `assetlinks.json` with placeholders | in review | `apps/web/public/.well-known/` |
| Fill in the Team ID and the signing fingerprint | blocked: owner's accounts | [domain.md](domain.md#app-links-before-the-capacitor-apps-ship) |
| Change `site.json` to endou.app | blocked: domain | [domain.md](domain.md#steps), step 4 |
| Static SPA with client-side AuthKit; keep `/privacy` and `/terms` loading as direct URLs and take the production redirect URI from `lib/site.ts` | done in `app/spa`; real sign-in and Strava connect still to check by hand | [stack plan](../plans/2026-12-app-stack-and-payments.md) §1–2 |
| Capacitor apps (`app.endou`): sign-in plugin, Strava return path, Associated Domains, App Links | to do | [stack plan](../plans/2026-12-app-stack-and-payments.md) §2–3 |
| Payments: RevenueCat, Paddle checkout, webhook to Convex, Premium flag, Restore Purchases | in review | `app/payments`, [payments.md](payments.md) |
| Test buy, restore and refund on iOS, Android and the website in the sandboxes | blocked: owner's accounts | [payments.md](payments.md#the-end-to-end-sandbox-test), [issue #11](https://github.com/harisliv/endou/issues/11) |
| Delete account also deletes the RevenueCat customer and the user's Premium flag (the privacy policy promises it) | in review | `app/payments`, `apps/web/convex/users.ts` |
| Website: link Pricing and Refunds (`/terms#pricing`, `/terms#refunds`) from the start screen for Paddle's review. In the apps outside the US storefront, show no price, link or note that points to buying on the web, including through the legal pages | blocked: price | `apps/web/src/app/Gate.tsx`, [stack plan](../plans/2026-12-app-stack-and-payments.md) §4 |
| Move the Open-Meteo key server-side and update the privacy policy in the same release | blocked: Open-Meteo plan | `apps/web/src/app/useWeather.ts` |
| Remove Remotion and Google Fonts from the privacy policy and terms in the release that drops them | blocked: engine | Both legal pages |
| Check Strava's webhook subscription points at the production Convex deployment | to do (needs production keys) | [domain.md](domain.md#steps), step 8 |
| App Store privacy labels and Play Data safety form, from the privacy policy | blocked: payments, store accounts | App Store Connect, Play Console |
| Store screenshots and marketing with demo data only (Strava data can't be used in advertising) | blocked: apps | [research doc](../research/2026-10-strava-limits-and-stack.md), Policy §5.9 |
