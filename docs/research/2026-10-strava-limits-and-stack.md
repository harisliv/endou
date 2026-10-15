# Strava limits and the stack to scale on

Researched 2026-10-10 against Strava's developer docs, API Agreement and API Policy (both effective 2026-06-01), and current Remotion, Next.js, TanStack and shadcn docs. Third-party claims are marked as such.

---

## 1. Strava: what limits us

### Athlete capacity (the thing blocking "more users")

| Stage | Athletes | Rate limits (overall / read) | How to get there |
|---|---|---|---|
| Single Player Mode | 1 (you) | 200 per 15 min, 2,000/day / 100, 1,000 | Default for every new app |
| Self-upgrade | 10 | 400 / 4,000 overall, 200 / 2,000 read | Button on https://www.strava.com/settings/api, no review |
| Standard Tier, reviewed | up to 9,999 | Set by Strava | Developer Program form, discretionary |
| Extended Access | 10,000+ | Higher, plus Partner APIs and priority support | Case-by-case review |

- A **Strava subscription is required** to run an API app (Standard Tier) since June 2026. There's no separate API fee.
- Limits apply **per app, not per user**. The 15-minute windows reset at :00, :15, :30 and :45, and the daily limit resets at midnight UTC.
- Strava doesn't commit to a review time (API Policy §3.6). One forum report: more than 10 business days with no reply.

### How to apply for more athletes

1. ~~**Self-upgrade to 10** in https://www.strava.com/settings/api.~~ Done 2026-10-10.
2. **Fill those 10 seats with real users.** The rate-limits page says increases go "only to apps nearing capacity", and apps with under 100 users that hit limits usually have inefficient API usage.
3. **Fix compliance first** (checklist below). Reviewers want screenshots of every place Strava data appears and of the "Connect with Strava" button.
4. **Submit the Developer Program form**, which is linked from the Athlete Capacity section of https://developers.strava.com/docs/rate-limits/. The current form is https://share.hsforms.com/1VXSwPUYqSH6IxK0y51FjHwcnkd8. Questions go to developers@strava.com.

What Strava says it looks for (FAQ): apps that **complement the Strava experience**, meet a quality bar, and follow the Agreement and Policy. Apps that expose athlete data to AI tools are rejected outright.

### Policy rules that affect this product directly

| Rule | Clause | Impact on us |
|---|---|---|
| A user's data may be shown **only to that user** | Policy §2.3, §6.2 | **Biggest grey area.** We render a video *for the user*, and the user shares it themselves. That is defensible as the user exporting their own data (§6.6). But **no public share pages hosted by us** (e.g. `endou.vercel.app/s/abc`), no feeds, no leaderboards. Ask Strava explicitly in the review form. |
| **No AI** on Strava data: training, grounding, RAG or "operation" of an AI app | §5.3 | **No LLM-written captions, AI voiceover or AI-picked highlights from Strava data.** With FIT upload dropped (2026-10-11), no AI features on activity data at all. |
| No vector stores or search indexes of Strava data | §5.5 | Don't build "search your activities". |
| Cache Strava data for **7 days max** | §6.2 | Fine with in-browser rendering. Don't persist streams server-side. Store only our own outputs (theme choice, render settings). |
| User deletions reflected within **48 h**, full deletion within 30 days of revocation | §6.3, §7.4 | Subscribe to the **webhook** for `athlete deauthorize` and purge. |
| Can't charge users **for access to Strava data** | §5.8 | Charge for **themes, premium renders and formats**: "functionality not provided by the Strava Platform". |
| Must not compete with or imitate Strava | §5.2 | Strava has its own share stickers. Position the product as a *cinematic story studio*, not a feed or tracker, and avoid Strava's orange look. |
| Strava data can't appear in **advertising** without written consent | §5.9 | Marketing videos need Strava's written consent, or must use mock data. |
| Garmin-recorded activities need **Garmin attribution** | §4.4 | Show a Garmin attribution on the story when `device_name` is a Garmin device. |
| No intermediaries, proxies or MCP re-exposure | §5.16 | Our own server proxy is a direct integration, which is fine. Don't add Zapier-style or agent layers. |

### Brand checklist (developers.strava.com/guidelines)

- [ ] Official **"Connect with Strava"** button asset (48 px tall), linking to `strava.com/oauth/authorize`.
- [ ] **"Powered by Strava"** logo wherever Strava data shows. That includes videos: the guidelines name "images, videos". **Never animate or modify it**, and keep it less prominent than our logo. In the video, use a static end-card or corner placement.
- [ ] Link back as **"View on Strava"** (bold, underlined or `#FC5200`).
- [ ] No "Strava" in the app name or icon.

### Code changes already due

- `server/strava.ts:103` calls `/oauth/deauthorize`. That endpoint is **retired 2027-06-01**. Move to `POST /oauth/revoke` (HTTP Basic auth).
- New base URL `api-v3.strava.com` becomes available 2027-01-04 (dates differ between the changelog and the announcement). Make the base URL config.
- Use **webhooks** instead of polling the activity list, and throttle backfill using the `X-ReadRateLimit-Usage` header.

### Don't depend on Strava alone

- **FIT upload was dropped on 2026-10-11.** Strava is now the only source, so losing Strava access means losing the product. The options below are the fallbacks to revisit if that risk grows.
- **Garmin Connect API:** new partner applications are **paused** as of Sep 2026 (forum reports, no official statement). Existing users can still export FIT.
- **Polar AccessLink:** open and free. **COROS:** partner application form. **Apple Health / Health Connect:** need a native app.

---

## 2. Stack recommendation

### Summary

| Layer | Pick | Why |
|---|---|---|
| Full-stack framework | **Next.js 16** (App Router) | See the comparison below. |
| App-shell UI | **shadcn/ui CLI v4 + Tailwind v4** | Base UI is now the default primitive library (Jul 2026), with presets, `shadcn apply` and private GitHub registries. |
| Video engine | **Remotion 4** (already in use) | The only mature React-native option. Its web renderer is stable since 4.0.491. |
| Render path | **Client-first** (`renderMediaOnWeb`, WebCodecs), **server fallback** (`@remotion/vercel` Sandbox or Lambda) | Client: zero compute cost, instant, and Strava data never leaves the device. Server: Safari gaps, 4K, low-end phones. |
| 3D / "futuristic" layer | **three.js WebGPURenderer + TSL shaders** via `@remotion/three` `<ThreeCanvas>` and **R3F v9** | `ThreeCanvas` is supported by the web renderer. R3F v10 (WebGPU-first) is still alpha, so plan the upgrade but don't ship on it. |
| Motion authoring | Remotion `spring`/`interpolate` for core; **GSAP** (now 100% free, all plugins: SplitText, MorphSVG, DrawSVG) seeked by frame; **Rive** or **Lottie** for designer-made assets | GSAP timelines are deterministic when you `seek(frame / fps)`. |
| Data | Postgres via the Vercel Marketplace (users, themes, purchases). **No Strava streams at rest.** | Policy §6.2 |

### Next.js 16 vs. the alternatives

- **Next.js 16** (16.2 in Mar 2026; Turbopack is the default and stable): stable RSC, the best fit for marketing and SEO pages and payments, and the most hiring depth. Remotion has an official Next.js + Vercel template.
- **TanStack Start**: Vite-native (we're on Vite 8 today), with better type-safe routing and faster dev starts. But its own docs **still label it a Release Candidate**, and RSC is experimental.
- **Plain Vite SPA + a small API** (today's setup): fastest to iterate, but you'd build SSR and SEO for marketing pages yourself.

**Verdict:** the framework isn't our bottleneck. The hot path is a client-side WebCodecs render that runs the same under any framework. Pick **Next.js 16** because you're confident in it and it covers marketing, auth, payments and server rendering in one deployment. `server/strava.ts` is already written against Web `Request`/`Response`, so it drops into a Route Handler unchanged. Re-evaluate TanStack Start when it ships 1.0.

### Remotion: costs and constraints to design around

- **License:** free while the company is ≤3 people (our `licenseKey: 'free-license'` is valid until then). After that, **Automators: $0.01 per render, $100/month minimum**. Client-side renders also send telemetry and count as renders. Previews in `<Player>` are free.
- **Client renderer CSS subset.** These are **not supported**: `z-index` (use DOM order), `perspective` / CSS 3D, `backdrop-filter`, `mix-blend-mode`, `object-position`, SVG `url()` filters and clip-paths. Filters don't work in Safari.
  → `scenes/perspective.ts` already projects 3D to SVG for exactly this reason. **Make that the rule for every theme.**
- **Fonts:** auto-embedding is documented only for text inside `<svg>`. Our stats are HTML `<div>` text, so verify exported MP4s in Safari and Firefox.
- **HTML-in-Canvas** (Chrome origin trial, API still changing in Chrome 150/155): Remotion can use it to lift all the CSS limits. It's a nice-to-have for Chrome, not a foundation.
- No multithreading, and background tabs are throttled. Keep the tab visible during export.

---

## 3. A design system for the story, not the app

The admin and app shell use shadcn. The **story** needs its own system, because its output is pixels in an MP4, not DOM. The constraint is the render-safe subset above.

### Layers

```
Theme (data, Zod-validated)      ← what users pick
  ├─ tokens: color, type, motion, layout
  └─ scene map: which scene component per sport/segment
Story primitives (render-safe)   ← StatNumber, RouteLine, LapBars, SplitTable, Venue, Map, Title, Badge, Attribution
Scene components                 ← Intro, Map, Track/Pool/Indoor, Laps, Outro
Composition                      ← timeline + camera (existing timeline.ts / camera.ts)
```

### Tokens: frames, not milliseconds

```ts
type StoryTheme = {
  id: string; name: string; tier: 'free' | 'pro';
  color: { bg: string; surface: string; ink: string; inkMuted: string; accent: string; route: string; hr: string; power: string; gradient?: string[] };
  type:  { display: FontRef; body: FontRef; numeric: FontRef; scale: number[]; tracking: { caps: string } };
  motion:{ enter: SpringConfig; exit: SpringConfig; stagger: number /* frames */; holdFrames: number; easing: [number, number, number, number] };
  layout:{ side: number; safe: Record<'9:16' | '1:1' | '16:9', Insets> /* IG/TikTok UI overlays */ };
  fx:    { grain?: number; glow?: number; shader?: 'none' | 'holo' | 'chrome' | 'neon' /* TSL materials */ };
  scenes: Partial<Record<SceneSlot, SceneComponentId>>;
};
```

- **Primitives read only tokens** (`useTheme()`). There are no hard-coded `COLORS` or `SIDE`; today `model.ts` and `ui.tsx` hold them, and those become the default theme.
- **Every primitive is render-safe by contract.** Each uses SVG, flexbox, transforms, opacity and canvas/WebGL only. Add a lint rule or a dev-time check against the unsupported CSS list.
- **Themes swap tokens first and scenes second.** Most themes are tokens only. A "hero" theme can replace a scene slot with its own look (e.g. a neon-glow route), but never a 3D terrain flyover: we promised Strava we won't build one (decided 2026-10-11).
- **Aspect ratio is a token.** Lay out against safe-area insets so one theme exports 9:16, 1:1 and 16:9.

### Workbench and QA

- **Remotion Studio is the story's Storybook.** Register one composition per theme × fixture activity (run, swim, multisport, indoor).
- **Visual regression:** `renderStill` key frames per theme in CI, then diff the images.
- **Theme distribution:** themes can live as items in a private **shadcn registry** (GitHub registries are supported since Aug 2026), so new themes ship as `shadcn add @endou/theme-neon` without app releases. Optional, but it fits "many themes".

### Making it look pioneering, within the rules

- WebGPU/TSL materials on route lines, numbers and venue scenes: holographic, chrome and neon glow, rendered through `<ThreeCanvas>`. No 3D terrain flyovers (see section 4).
- Camera moves in 3D space (you already have `camera.ts`), with depth-of-field and bloom post-processing in three.js.
- GSAP SplitText kinetic typography on the numbers. Heart-rate-synced pulses (you already do this in `Heart`).
- Data-driven audio: beats on lap splits (`@remotion/media` `<Audio>` works client-side).
- **Not** AI-generated narration from Strava data (§5.3). With Strava as the only source, AI can't touch activity data at all.

---

## 4. Selling it as a subscription

### What Strava allows (API Policy §5.8, verbatim)

> "You may not charge end users, in any manner, for access to or use of the Strava API Materials or any services or functionality included in or related to the Strava API Materials or the Strava Platform. [...] The foregoing does not prohibit you from charging for the provision of functionality not provided by the Strava Platform in your Developer Application and that is not substantially duplicative of functionality offered by Strava."

So a subscription is allowed **only if what it buys is ours and isn't a Strava look-alike**. The trap is **Strava Flyover**: a subscriber-only 3D aerial video replay of GPS activities, shareable to Instagram and other apps. A paid "3D map flyover video of your Strava ride" is very likely "substantially duplicative" (§5.8) and "competitive" (§5.2).

### How to structure the product so it's defensible

1. **The subscription buys the studio, not the data.** Sell themes, formats, scene types, exports and branding. Connecting Strava and seeing your own activity stays **free**.
2. **Sell the rendering, not the import.** Strava is the only source since FIT upload was dropped (2026-10-11), so the case rests on the paid features being our own creative work.
3. **Lead with what Strava doesn't do:** the track, pool and indoor scenes, lap and split storytelling, multisport stitching (tri/duathlon in one story), kinetic-type themes, and multiple aspect ratios. A plain map flyover should not be the headline paid feature.
4. **Visually distinct from Strava** (§5.2): no orange-on-white Strava look, and no "Strava" in the product name.
5. **Disclose the paid model in the Developer Program form** and get Strava's answer in writing before launch. Their discretion is final (§3.6), and access can be pulled at any time.

### Tiers (suggested)

| | Free | Pro (monthly / yearly) |
|---|---|---|
| Sources | Strava | Same |
| Themes | 1–2 basic | All, plus new monthly drops |
| Export | 1080p, watermark, 9:16 only | Up to 4K, no watermark, 9:16 / 1:1 / 16:9 |
| Scenes | Map + stats | Track / pool / indoor / laps / multisport |
| Extras | — | Custom colours and fonts, music beds (no AI on activity data, §5.3) |

### Enforcing the paywall when rendering happens in the browser

Client-side rendering means a paywall check in JS can be bypassed. Make the server hold the valuable parts:

- **Premium themes are shipped from an authenticated endpoint.** Theme code and assets (fonts, shaders, music) are fetched as dynamic chunks or signed URLs only after an entitlement check. Free users never download them.
- **The watermark is part of the free composition**, not a CSS overlay toggled by a flag.
- **4K and no-watermark exports render on the server** (Remotion on Vercel Sandbox), gated by subscription. This costs compute, so it belongs to paying users.
- Accept that a determined user can still hack the client. The goal is to make paying easier than cheating.

### Payments

- **Stripe** (native on the Vercel Marketplace: `vercel integration add stripe`) with **Stripe Billing** for subscriptions, **Checkout** for the payment page, and the **Customer Portal** for cancel and upgrade.
- **Tax:** selling digital subscriptions to consumers across the EU means VAT in each buyer's country (OSS). Either enable **Stripe Tax**, or use **Stripe Managed Payments** (Stripe as merchant of record, extra fee on top of processing). Managed Payments was announced for Checkout and Payment Links in April 2026. Confirm Greek/EU eligibility and pricing in your Stripe dashboard.
- **Entitlements:** a Stripe webhook (`customer.subscription.*`) updates a `subscriptions` row in Postgres. The app checks that row, never Stripe, on each premium request.
- **Stay web-first.** A native iOS/Android app would push subscriptions through in-app purchase and the store fee.

### Cost side

- Strava subscription: ~$80/yr (developer).
- Remotion: free while ≤3 people. After that, $0.01 per render with a $100/month minimum (Automators).
- Server renders (premium 4K): Vercel Sandbox compute plus Blob storage. Delete outputs after download, and keep Strava-derived files ≤7 days anyway (§6.2).

## Open questions to settle with Strava (put them in the review form)

1. Is a user-initiated MP4 export of their **own** activity, which they share themselves, compliant with §2.3 / §6.2?
2. May the "Powered by Strava" mark appear as a static end-card in exported videos? (The guidelines suggest yes.)
3. Is a paid subscription for themes, formats and scene types acceptable under §5.8, given connecting Strava stays free and we don't offer an aerial map flyover as a paid feature? (Section 4.)

## Sources

- Strava: [Rate limits & athlete capacity](https://developers.strava.com/docs/rate-limits/) · [Getting started](https://developers.strava.com/docs/getting-started/) · [API Policy](https://www.strava.com/legal/api_policy) · [API Agreement](https://www.strava.com/legal/api) · [Brand guidelines](https://developers.strava.com/guidelines/) · [Developer program update (2026-06-01)](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428) · [API FAQ](https://communityhub.strava.com/developers-knowledge-base-14/strava-api-faq-12906) · [Changelog](https://developers.strava.com/docs/changelog/)
- Third-party Strava summaries: [appsforstrava.com](https://appsforstrava.com/blog/strava-developer-program-changes-2026) · [sahha.ai](https://sahha.ai/blog/strava-api-changes-2026/) · [Terra](https://tryterra.co/blog/strava-api-changes-2026)
- Other data sources: [Garmin program paused (the5krunner)](https://the5krunner.com/2026/09/14/garmin-developer-api-access-paused/) · [Terra on the Garmin pause](https://tryterra.co/blog/garmin-connect-developer-program-pause) · [Polar API](https://www.polar.com/en/business/api)
- Remotion: [Client-side rendering](https://www.remotion.dev/docs/client-side-rendering/) · [Limitations](https://www.remotion.dev/docs/client-side-rendering/limitations) · [renderMediaOnWeb](https://www.remotion.dev/docs/web-renderer/render-media-on-web) · [Render on Vercel](https://www.remotion.dev/docs/vercel/render-media-on-vercel) · [License](https://www.remotion.pro/license) · [Telemetry](https://www.remotion.dev/docs/client-side-rendering/telemetry)
- Monetisation: [Strava Flyover support page](https://support.strava.com/hc/en-us/articles/19900004650125-Flyover) · [Flyover launch (road.cc)](https://road.cc/content/tech-news/strava-introduces-flyover-3d-video-maps-305103) · [Stripe Managed Payments changelog](https://docs.stripe.com/changelog/dahlia/2026-04-22/managed-payments)
- Frameworks: [Next.js 16.2](https://nextjs.org/blog/next-16-2-turbopack) · [TanStack Start overview](https://tanstack.com/start/latest/docs/framework/react/overview)
- UI and motion: [shadcn changelog](https://ui.shadcn.com/docs/changelog) · [GSAP is free](https://webflow.com/blog/gsap-becomes-free) · [three.js WebGPURenderer](https://threejs.org/manual/en/webgpurenderer) · [R3F v10 alpha](https://newreleases.io/project/github/pmndrs/react-three-fiber/release/v10.0.0-alpha.4) · [Rive React data binding](https://rive.app/docs/runtimes/react/data-binding.md) · [HTML-in-Canvas OT changes](https://developer.chrome.com/blog/html-in-canvas-ot-changes)
