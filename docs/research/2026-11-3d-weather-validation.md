# 3D wireframe route + weather: validation before production

Date: 2026-11-29. Code read at `4787107` plus the uncommitted work in the checkout. Not legal advice.
Engine choice is covered in `2026-11-video-engines.md` (written by another agent) and not repeated here.

**Labels.** **Proven** = read in a primary source, in our code, or reproduced. **Likely** = inference or
secondary source. **Open** = only user testing, a device test or a written answer can settle it.

## Verdict

**Build it, but do not launch it paid yet.** Nothing found forbids a wireframe route with weather, the data is
obtainable for about €99 a month, and no product found draws weather inside a 3D route video. But:

- The feature as described does not ship yet: weather in the product today is an icon and a text line. 3D weather
  exists only as prototypes (`prototypes/3d-engines/`).
- "Most valuable" is **not validated**. There is real demand evidence for 3D activity video and for weather on
  activities, and none for the two together.

### Blockers

| # | Blocker | Type |
|---|---|---|
| B1 | Free Open-Meteo is non-commercial; we need the Professional plan (or to drop the archive API), with a server-side key and a privacy update | Legal, cost |
| B2 | Open-Meteo attribution is incomplete (no link, no licence link, no "changes made"); our terms leave it out of the provider disclaimer | Legal |
| B3 | Weather is wrong or unstable: false "CALM" / "clear", no fog or thunder for older activities, and the same activity can change weather depending on when the video is made | Data |
| B4 | Pinned Remotion 4.0.534 matches a silent Safari export hang | Technical |
| B5 | No export proven on a real iPhone; Firefox Android cannot export video at all | Technical |
| B6 | Strava's written answer: wireframe vs Flyover, charging for it, sending route location to third parties | Legal |
| B7 | Above 10 athletes needs Strava's review | Business |

## 1. Market

### Who does what (pages read 2026-11-29)

| Product | 3D route video | Weather in it | Price | Source |
|---|---|---|---|---|
| Strava Flyover | Yes, terrain; shareable to Instagram; subscribers, app only | None mentioned | Strava subscription | [help](https://support.strava.com/hc/en-us/articles/19900004650125-Flyover) |
| Strava activity page | No | **Yes, weather for subscribers** (Apple WeatherKit) | Strava subscription | [help](https://support.strava.com/en-us/articles/15402044-what-features-are-included-in-a-strava-subscription) |
| Strava, June 2026 update | 3D activity maps in the feed (free), Activity Replays (subscribers) | None mentioned | Free / subscription | [9to5Mac](https://9to5mac.com/2026/06/11/strava-expands-hiking-tools-with-better-maps-route-planning-and-trail-navigation/), [T3](https://www.t3.com/active/strava-hiking-update-0626) |
| Relive | Yes, terrain | None found | Free; Plus $6.99/mo or $38.99/yr | [App Store](https://apps.apple.com/us/app/relive-hike-ride-memories/id1201703657); price from a competitor's comparison |
| AvoMap | Yes, terrain; Strava/GPX; MP4 up to 4K 60 fps | None found | Credits per export, no subscription | [pricing](https://avomap.com/pricing) |
| Pebbls | Yes, "3D flyby" from GPX/Strava | None found | Advertised free | [pebbls.com](https://pebbls.com) |
| GPX Map 3D | Yes, terrain, WebM export | A trip **forecast** panel (Open-Meteo); not shown to be in the video | Free | [guide](https://www.gpxmap3d.com/guide/) |
| COROS app | Yes, terrain | None mentioned | With the watch | [COROS](https://coros.com/stories/coros-metrics/c/3D-flyover-videos) |
| SHUTT | No (2D stickers on own photo/video) | **Yes, as a stat** | Free; Pro $1.99/mo, $17.99/yr, $49.99 lifetime | [vendor's comparison](https://shutt.run/blog/best-strava-overlay-tools-compared) |
| STREIV | No (data over own footage) | Temperature | Free + Pro $9.99 | [App Store](https://apps.apple.com/us/app/strava-data-on-video-streiv/id1667661684); 4.2★, 51 ratings |
| Klimat, CycleLytic, myWindsock | No | Text in the Strava description, wind analysis | $9.99–24.99/yr | [Apps for Strava](https://appsforstrava.com/apps/weather) roundup |

- **Proven:** 3D route video is a crowded category; weather on a shared activity image or clip already exists as a
  number (SHUTT, STREIV).
- **Likely:** nobody combines a wireframe 3D route with weather drawn in the scene. This is absence of evidence
  from a handful of searches, not a full app-store sweep.
- **Likely:** our position is different rather than "better": no terrain (by rule), so the look, the weather and
  on-device export have to carry it.

### Demand evidence

- **Proven:** Relive shows about 70,000 App Store ratings at 4.8. Several paid apps sell weather on activities.
  Users ask how to get a Flyover out of Strava (vendor pages and a community thread; Flyover now shares to Instagram).
- **Not found:** any request, survey or sales figure for weather *in an activity video*.
- **Open:** whether people share it, pay for it, or care about 3D weather over a text line.

### What would make ours best (hypotheses to test, not findings)

1. Weather that is visibly true: wind moving in the real direction against the route, rain only when it rained.
   One wrong sky on a day the athlete remembers costs trust, so B3 comes first.
2. "Into the wind / tailwind" per split. It is derived from our own geometry and weather, and none of the video
   products found does it.
3. Export finishes on the phone, first time, in under a minute, ready for a Story.
4. Credits that stay small and correct.

## 2. Legal

### Strava (Agreement and Policy effective 2026-06-01)

Sources: [Agreement](https://www.strava.com/legal/api), [Policy](https://www.strava.com/legal/api_policy),
[brand guidelines](https://developers.strava.com/guidelines/) (rev. 2025-09-29),
[changelog](https://developers.strava.com/docs/changelog/) (newest entry 2026-11-13).

Proven text:

- Agreement: "You may not create applications that compete with or replicate Strava functionality."
- Policy 5.2: no use "in any manner that is competitive to Strava or the Strava Platform".
- Policy 5.8: charging is allowed only for functionality "not provided by the Strava Platform" and not
  "substantially duplicative" of it.
- 5.10: no transfer of Strava Data to any third party "except as expressly permitted by this Agreement and your
  then-current privacy policy and in full compliance with applicable law (including Section 28 of the GDPR…)".
- 5.7: no storing of geographic location beyond what 6.2 allows. 2.3 / 6.2: shown only to that user; 7-day cache.
- 5.3: no AI. 5.4: no aggregation, no combining with other customers' data. 5.9: no Strava data in ads without
  written consent (marketing videos need a demo activity, not a user's).
- 4.4: Garmin attribution. 4.6: no press releases mentioning Strava without consent. 3.6: access is discretionary.
- Brand: never modify or animate Strava's marks, never more prominent than ours.

Reading:

| Question | Assessment |
|---|---|
| Is a wireframe turntable "Flyover"? | **Likely not**: no terrain, no imagery, no following camera. But "replicate" and "competitive" are undefined and Strava decides. **Open.** Strava ended Relive's integration in 2019 citing its API agreement ([road.cc](https://road.cc/content/tech-news/strava-introduces-flyover-3d-video-maps-305103); Relive said the dispute was about social features) |
| May we charge for 3D or weather? | **Open.** Strava itself sells 3D Flyover and subscriber weather, which is the 5.8 "duplicative" risk. Safer: price themes and render formats, keep weather free, never market it as "Flyover" or "Strava weather" |
| Is weather joined to an activity "derived data"? | **Likely** fine: shown only to that user, nothing stored server-side, no AI. Weather looked up from a Strava location is still arguably a use of Strava Data |
| May the browser send a rounded route point to Open-Meteo, and tile requests to OpenFreeMap? | **Open, real risk.** 5.10 allows it only as the Agreement and privacy policy permit and cites GDPR Art. 28 (processors). Open-Meteo calls itself an independent controller (free-API logs with coordinates up to 90 days; paid: IP and URLs 90 days; Swiss law), not a processor |

A paid Open-Meteo key forces a proxy: then **our server** sends the location, which makes Open-Meteo look more
like our recipient of Strava-derived data. Decide this with the Strava question, not after.

### Open-Meteo

Sources: [pricing](https://open-meteo.com/en/pricing), [terms](https://open-meteo.com/en/terms),
[licence](https://open-meteo.com/en/licence).

- **Proven:** free tier is non-commercial (under 10,000 calls a day); products with subscriptions or ads are
  commercial; the free tier may be used "for evaluation and prototyping".
- **Proven:** Standard (1M calls/month) **excludes Historical Weather and Historical Forecast**. Professional
  (5M/month) includes them. Paid calls go to `customer-api.open-meteo.com` with a key; 99.9% uptime target.
- **Price:** Professional "starting at 99 Euro per month"
  ([Open-Meteo's own post, 2026-05-15](https://openmeteo.substack.com/p/single-runs-api)). The pricing page renders
  prices by script; Standard at $29 is third-party only. **Open:** confirm at checkout, with VAT.
- Cheaper path (**Likely**, check with Open-Meteo): Standard plus only the Forecast API, accepting no weather for
  activities older than about two months.
- **Proven:** CC BY 4.0 requires credit, a licence link and a note of changes; the licence page also says "You must
  include a link next to any location Open-Meteo data are displayed".

Gaps in our app (**proven** by code reading):

- The video says "Weather by Open-Meteo" on the closing card only. No link anywhere in the app: not beside the
  weather on the stage or in the options (`apps/web/src/app/OptionsSheet.tsx:401`).
- No CC BY 4.0 link, no "averaged by endou" note.
- `apps/web/src/routes/terms.tsx:53` lists providers for the disclaimer and omits Open-Meteo (Policy 9.2 expects
  third-party providers to be covered). `privacy.tsx:109` does name it.
- **Open:** whether a credit in a video, where no link can be clicked, satisfies them. CC BY allows "reasonable to
  the medium"; ask. Some upstream sources (UK Met Office) are CC BY-SA; ask what that means for our output.

### OpenStreetMap and OpenFreeMap

Sources: [OpenFreeMap](https://openfreemap.org) and its [terms](https://openfreemap.org/tos/) (2026-11-24),
[OSMF attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines).

- **Proven:** commercial use allowed, no limits, no key; "as-is", no SLA, may stop without notice; integrators 18+.
- **Proven:** video must carry "© OpenMapTiles Data from OpenStreetMap" (the OpenFreeMap name is optional). We do.
- **Proven:** OSMF asks, for video, a corner credit where the map is a major element **and** in end credits
  including the URL openstreetmap.org/copyright. `SplitsStory.tsx:729-731` prints the URL; `MapCredit` in
  `PiecesStory.tsx:1554` (the wireframe story) does not. Small fix.
- **Likely:** a single free host is an availability risk for a paid export. Plan a fallback (self-hosted tiles or a
  paid host).

### Garmin

[API brand guidelines](https://developer.garmin.com/downloads/brand/Garmin-Developer-API-Brand-Guidelines.pdf) (V 6.30.2025).

- **Proven:** "Garmin [device model]" directly under or beside the title, visible in every exported image, never
  animated; plain "Garmin" if the model is unknown. `DeviceCredit` (`ui.tsx:205`) meets this in the story.
- **Likely gap:** the same rule covers "activity feeds", "settings or historical views". The app's own activity
  list and options sheet show no Garmin credit (no `garminCredit` use in `apps/web`).
- **Likely, minor:** weather sits on the same row as the Garmin credit. The guidelines forbid implying other data
  is Garmin's; the separate closing-card credit helps.
- Any new 3D weather story must keep the credit on every frame.

### Remotion

- **Proven** ([docs](https://www.remotion.dev/docs/client-side-rendering/), telemetry page): browser renders send
  telemetry even on the free licence (disclosed in `privacy.tsx:117`); free only up to 3 people
  (`2026-11-video-engines.md`).

## 3. Technical

### Browser support

[MDN compat data](https://github.com/mdn/browser-compat-data), [caniuse data](https://github.com/Fyrd/caniuse),
Remotion docs, read 2026-11-29.

| | WebCodecs `VideoEncoder` | WebGL2 | WebGPU | Our video export |
|---|---|---|---|---|
| iOS Safari | 16.4 (video only), full in 26 | 15+ | 26+ | Documented from **26** |
| Android Chrome | 94+ | Yes | 121+ (hardware dependent) | Yes |
| Firefox desktop | 130+ | Yes | Partial; not Linux or Intel Mac | 130+ |
| Firefox Android | **None** (MDN; caniuse lists it as unsupported) | Yes | None | **No** |

- **Proven:** use WebGL2 as the baseline for any GPU scene; WebGPU cannot be required.
- **Proven:** canvas/CSS `filter` effects do not export in Safari/WebKit (Remotion
  [limitations](https://www.remotion.dev/docs/client-side-rendering/limitations)). Bake glow and blur into the drawing.
- **Proven:** [remotion#11964](https://github.com/remotion-dev/remotion/issues/11964): `renderMediaOnWeb()` hangs
  silently on Safari 27.0.1 with H.264 using 4.0.532. We pin 4.0.534 (`mediabunny` 1.56.1). Per the engines report,
  4.0.540+ carries the workaround and Safari 27.2 the WebKit fix. **Open:** that upgrading fixes a real iPhone.
- **Firefox Android** needs the image export or a server render. A server render sends activity data off the
  device: privacy page first, private outputs, deletion within 7 days.

### Phone memory

- **Proven (arithmetic):** one 1080×1920 RGBA buffer is 8.3 MB; a 30 s file at 10 Mbps is about 37 MB.
- **Likely:** iOS caps total canvas memory per page ([WebKit 195325](https://bugs.webkit.org/show_bug.cgi?id=195325)
  reports 384 MB on iOS 16.4) and kills heavy tabs; WebGL context is lost on backgrounding in some versions
  ([261331](https://bugs.webkit.org/show_bug.cgi?id=261331)). Current limits on current iPhones are not published.
- **Open:** peak memory, heat and time for a 3D weather export on a 3–4 year old iPhone and a mid-range Android.

### Deterministic 3D weather

Requirements (match `prototypes/3d-engines/BRIEF.md`):

1. Every frame is a pure function of the frame number. No `Math.random`, clocks, `useFrame`, or simulation state
   carried between frames.
2. Particles are closed-form: seeded start position + velocity × time, wrapped in a box. Seed from activity data
   (a `seeded()` helper already exists in `ui.tsx:306`), so preview, export and re-export agree.
3. Drive the turntable and lightning from the same frame number.
4. Fixed render size and sample count; never scale quality by device mid-export.
5. Handle `webglcontextlost` and add a stall watchdog that aborts with a message.
6. No filters or blend tricks the composer cannot draw in Safari.
7. A cap on particles per condition, chosen from the slowest supported phone.

- **Likely:** same device, same output. **Not achievable to promise:** identical pixels across GPUs and browsers.
- **Open:** test by rendering frame N twice, in reverse order, and comparing; then preview vs exported frame.
- Today's story code has no `Math.random` or `Date.now` in `story/*.tsx` or `scenes/*.tsx` (**proven**, grep).

## 4. Weather data accuracy

Docs: [forecast](https://open-meteo.com/en/docs), [archive](https://open-meteo.com/en/docs/historical-weather-api),
[historical forecast](https://open-meteo.com/en/docs/historical-forecast-api). Live calls used made-up points only.

### What matches the docs (proven)

- Wind direction is where it blows **from**, the usual meteorological convention we assume (the docs pages read do
  not spell it out; **Likely**, confirm by eye against a station report). The compass mapping is right for that.
- Temperature, wind, direction and `weather_code` are instantaneous hourly values; averaging over the activity is
  reasonable. Rain amounts are previous-hour sums, which we do not use.
- `timezone=GMT` with unix time, the ±1 h day range, the -0 °C guard and 0.01° rounding behave correctly.

### Bugs (report only; nothing changed)

Reproduced on a copy of `weather.ts` unless marked.

| # | Where | Problem | Severity |
|---|---|---|---|
| 1 | `packages/core/src/weather.ts:216` | All wind values missing prints "CALM" | High |
| 2 | `weather.ts:219` | No weather code prints sky "clear" | High |
| 3 | `weather.ts:189-201`, `apps/web/src/app/useWeather.ts:20` | Partial coverage accepted: a 4 h activity with data for hour 1 only shows that hour (30 °C) as the average and never tries the next API | High |
| 4 | `weather.ts:194-197, 223` | Speed is a scalar mean, direction a vector mean: opposing 15 km/h winds print "WIND 15 KM/H N" (an artefact of the sample tie) | Medium; worse once wind is drawn |
| 5 | `weather.ts:223` vs `:262` | Direction dropped on the unrounded value, CALM decided on the rounded one: 1.6 km/h prints "WIND 2 KM/H" with no direction | Low |
| 6 | `weather.ts:64, 109` | `RECENT_DAYS = 80`, but the forecast API returned nulls before about 63 days: one wasted call, and the boundary day is partial and accepted (with bug 3) | Medium |
| 7 | `weather.ts:109` (choice of archive) | Archive `weather_code` never has fog or thunder (see below) | High |
| 8 | `packages/core/src/strava/group.ts:154`, `model.ts:115` (code reading) | Multisport and `legActivity` get `hints: {}`: joined virtual activities would fetch weather for game-world coordinates. Virtual sports other than run and ride are not recognised | Medium |
| 9 | `useWeather.ts:17` (code reading) | No fetch timeout: a hang stays "loading" and is cached for the visit | Medium |
| 10 | `apps/web/src/app/Stage.tsx:139` (code reading) | Export is not held while weather loads: the video can silently lack it | Medium |

Limits, not bugs: one point for a whole route (wrong for long point-to-point or mountain days); no `elevation`
parameter (pass the route's altitude); °C and km/h only.

### Live API results (proven, 2026-11-29)

- Forecast API accepted 2026-08-28 to 2026-12-14 (outside: HTTP 400 `Parameter 'start_date' is out of allowed
  range`), but returned **HTTP 200 with nulls** before about 2026-09-27.
- Archive returned all 24 hours for today, including hours not yet happened; future dates give HTTP 400.
- Archive, all of 2025 at 45°N 10°E: codes only 0–3, 51–55, 61–65, 71–73. Historical Forecast, same year and
  point: 1,210 fog hours, 32+16+1 thunder hours.
- Forecast vs archive, same hours:

| Point | Temp mean / max error | Wind mean error | Direction off >45° | Same sky category |
|---|---|---|---|---|
| Po valley | 1.0 / 6.4 °C | 2.3 km/h | 19% | 45% |
| Central US | 1.0 / 4.3 °C | 3.4 km/h | 9% | 68% |
| SE Australia | 0.05 / 6.5 °C | 0.1 km/h | 0% | 96% |
| Singapore | 0.12 / 5.5 °C | 0.2 km/h | 3% | 84% |

- Forecast vs **Historical Forecast**, 2026-10-05 to 11-22, same four points: sky agrees 98–100%, temperature mean
  error 0.00–0.02 °C (max 1.8). It returned data for today and for 2022 and 2020 (documented coverage starts about
  2022, so treat older as unverified).

**Suggested fix for 6 and 7:** use Historical Forecast for past activities and the archive only before 2022. One
call, same format, fog and thunder, and the weather no longer changes as the activity ages. It needs the
Professional plan, which the archive already does.

**Open:** how close either model is to what the athlete felt. Models are 9–25 km grids, not observations. Compare
20–30 real outings (the owner's own, on their own device) against memory or a nearby station.

## 5. Summary by certainty

**Proven:** free Open-Meteo cannot be used commercially; archive needs Professional; attribution and terms gaps;
bugs 1–7; archive vs forecast disagreement; Firefox Android cannot encode; the Safari hang report against a
near-identical version; Strava's clause wording; Strava shows weather to subscribers; weather stickers exist
elsewhere.

**Likely:** wireframe is not a "flyover"; no competitor draws weather in a 3D route video; same-device
determinism is achievable; iPhone memory is the main technical risk; in-app Garmin credit is missing.

**Cannot be proven without testing or a written answer:** that users want and will pay for it; that Strava accepts
it, paid; that location transfer to weather and map hosts is compliant; real iPhone export reliability; that the
weather feels right.

## 6. Plan to close each gap

In order. Effort figures are estimates.

| Step | Closes | Action | Done when |
|---|---|---|---|
| 1 | B6 | Send Strava the questions below with screenshots and a demo-data video | Written answer filed in `docs/` |
| 2 | B1, B2 | Ask Open-Meteo: price, Standard-only option, video and in-app attribution, CC BY-SA sources, data processing agreement. Then subscribe, proxy with the key, cache nothing keyed to an athlete, update privacy and terms, add links | Paid endpoint live; credits and pages updated |
| 3 | B3 | Fix bugs 1–10 with tests (`packages/core/tests/weather.test.ts`); switch to Historical Forecast. Rule: show nothing rather than a guess | Tests cover missing, partial, opposing, boundary cases |
| 4 | B4 | Upgrade Remotion to 4.0.547+, add stall watchdog (under a day) | Exports on Safari 27.0.x and 26 |
| 5 | B5 | Device matrix: iPhone (oldest on iOS 26, and newest), mid-range Android, Firefox desktop; 30 s and 15 s with the heaviest weather. Record time, failures, heat; repeat 5 times in a row | No failures; time limit agreed in advance (suggest 60 s for 15 s video) |
| 6 | B5 | Decide Firefox Android and old iOS: image only, or server render | Behaviour shipped and stated |
| 7 | Determinism | Frame-repeat and preview-vs-export comparisons | Matching on each tested browser |
| 8 | Demand | Ten athletes (the current cap, with consent): same activity as text-weather 2D, wireframe, wireframe + 3D weather. Ask which they would post, then watch what they export and share. Separately, a price question with a real pre-order or waitlist button | Agreed bar, e.g. 6 of 10 pick 3D weather and post it |
| 9 | Accuracy | The 20–30 outing comparison | Wrong sky rare enough to accept |
| 10 | Market | App Store and Play sweep for "3D route weather video"; try Relive, AvoMap, Strava Flyover by hand | Table above re-verified |
| 11 | B7 | Apply to Strava's Developer Program when nearing 10, with step 1's answer | Approval |
| 12 | Garmin, OSM | Add Garmin credit to the activity list and options sheet; add the copyright URL to `MapCredit` | Shipped |

### Draft questions to Strava (not sent)

1. Our export shows one athlete's own route as a thin line standing on a flat grid by its own altitude, with no
   terrain, imagery or moving viewpoint along it, slowly rotating. Is this permitted under Agreement "compete
   with or replicate" and Policy 5.2?
2. May we charge for video themes and render formats that include it? Does the answer change if the video also
   shows weather, which Strava shows to subscribers (5.8)?
3. May we send a point rounded to about 1 km, with the date, from the user's activity to a weather provider (an
   independent controller), and request map tiles for the route's area from a map host, if both are named in our
   privacy policy (5.10)?
4. Does using the activity's location to look up weather create any storage or deletion duty beyond the 7-day limit?

## Method and limits

Pages were downloaded and read on 2026-11-29; some were searched by keyword rather than read whole. Competitor
facts marked "comparison" or "roundup" come from other vendors' pages. No app was installed or bought, no device
test was run, nobody was interviewed, and nothing was sent to Strava or Open-Meteo beyond anonymous test calls.
