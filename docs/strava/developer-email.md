# Email to Strava Developer Program

To: developers@strava.com
Written against the API Agreement and API Policy dated 2026-06-01, the Brand Guidelines revised 2025-09-29, Garmin's API Brand Guidelines v6.30.2025, and Strava's Authentication, Webhooks and Changelog pages as of 2026-10-10.

---

**Subject:** Pre-review questions: endou, athlete-owned workout videos (web + iOS/Android), Client ID [XXXXX]

Hi Strava Developer team,

I'm Haris, a Strava subscriber and the developer of endou (Client ID [XXXXX]). Section 2.2 of the API Agreement invites developers to get in touch when unsure about a use case, so I'd like to confirm a few points before we grow past 10 athletes and submit the Developer Program form.

**What endou does**

endou turns an athlete's own workout into a short, designed video they keep. Examples: a track session told lap by lap, a pool set length by length, an indoor ride, or a whole triathlon with every leg and transition in one story. The athlete connects Strava (or uploads a FIT file), picks an activity and a visual theme, and gets an MP4 on their own device. We're building it as a web app and as iOS and Android apps.

It's built to complement Strava, not replicate it. There's no feed, social graph, leaderboard, segment or route feature, and no 3D aerial terrain replay, which Strava already does well with Flyover. We focus on what a map can't show: laps, splits, pace and heart-rate rhythm, and multisport transitions, in visual styles the athlete chooses.

**How we handle Strava Data**

- Each athlete sees only their own data. We host no public pages, profiles or share links, and nothing about one athlete is ever shown to another.
- We request `activity:read`, not `read_all`. Privacy-zone data and "Only You" activities are never fetched, so a video can't reveal a hidden start or finish.
- We keep no database of Strava Data. The connection's tokens are stored encrypted on the athlete's own device. Activity data is fetched only when they make a video, and it's rendered there. If we later add server rendering for older phones, the data will be held only for that render and the file deleted within 24 hours.
- Disconnecting revokes access through `oauth/revoke` and tells the athlete in writing that nothing is retained. Our webhook receives deauthorizations and deletions.
- Strava Data is never used with any AI system, in analytics or in advertising, and is never sold or shared.
- We use bearer-header tokens, the Connect with Strava button and "View on Strava" links. Garmin-recorded activities carry "Garmin [device model]" under the title of every frame, as Garmin's guidelines require. Every video made from Strava data ends with a static "Powered by Strava" credit.

**What I'd like to confirm**

1. **Saving and sharing.** The athlete renders a video of their own activity and it's saved to their own device. Only they decide whether to share it, for example through their phone's share sheet. We read this as the athlete accessing their own data, which is consistent with Policy §2.3 and §6.2 because we never display it to anyone else. Is that right?
2. **Pricing.** Connecting Strava and making a basic video will be free. A paid subscription will unlock our own creative work: premium themes, more formats and resolutions, and no watermark. It works the same for FIT uploads. We read this as "functionality not provided by the Strava Platform" under §5.8. Is that right?
3. **One app, three clients.** We plan to serve the web, iOS and Android apps from a single registered Developer Application. All token exchange happens on our backend, so the client secret never ships inside an app. Is one Developer Application correct under Agreement §1.1, or would you prefer separate registrations?
4. **Capacity.** We'll submit the Developer Program form when we're close to 10 athletes. Is there anything you'd like to see in it for an app like this?

I'm happy to share screenshots, a test account or a short demo video. Thank you for your time.

Best,
Haris Livieratos
[App URL] · [Privacy policy URL] · [Support email]

---

## Before sending: every claim above must be true

| Claim in the email | Rule | Status |
|---|---|---|
| `oauth/revoke` on disconnect | Auth docs; the legacy endpoint is retired 2027-06-01 | ✅ `server/strava.ts` `logout` |
| `activity:read` scope | Webhooks need it; excludes privacy zones | ✅ `server/strava.ts` `login` |
| Webhook for deauthorize/delete | Policy §6.3, §7.4 | ✅ `/api/strava/webhook`. **Still to do:** set `STRAVA_WEBHOOK_VERIFY_TOKEN` in Vercel and run the one-time subscribe command in `.env.example` after deploying |
| Written confirmation on disconnect | Policy §2.5 | ✅ `StravaPanel.tsx` notice |
| No database of Strava Data; tokens on the athlete's device | Policy §5.5, §6.2 | ✅ sealed HttpOnly cookie (web). The mobile apps must use secure device storage. |
| Garmin "[device model]" on every frame | Policy §4.4 + Garmin API Brand Guidelines ("Visual and social media") | ✅ `DeviceCredit` in both stories. Not yet seen on a real Garmin activity; check one once connected. |
| Static "Powered by Strava" closing credit | Brand Guidelines §1.2, §4 | ✅ `SourceCredits` ("Made with endou · Powered by Strava") |
| Connect with Strava button | Brand Guidelines §1.1 | ⚠️ Currently a styled text link. Swap in the official button asset (orange or white, 48 px tall) before submitting screenshots. |
| "View on Strava" links | Brand Guidelines §3 | ✅ activity list |
| Privacy policy (GDPR) with Strava usage-data statement; consent screen listing data types, withdrawal and deletion | Policy §2.1, §6.5, §7.3 | ❌ write before sending (the email links to it) |
| Support contact and a link to the athlete's Strava account | Policy §2.4 | ❌ |
| Terms of service disclaiming third-party warranties | Policy §9.2 | ❌ |
| No Strava Data in product analytics | Policy §5.4 | Keep analytics events free of activity fields |
| No 3D terrain replay of Strava activities | Our own commitment in the email | Decide before sending (see the chat notes) |
