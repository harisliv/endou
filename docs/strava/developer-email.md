# Email to Strava Developer Program

To: developers@strava.com
Written against the API Agreement and API Policy dated 2026-06-01, the Brand Guidelines revised 2025-09-29, Garmin's API Brand Guidelines v6.30.2025, and Strava's Authentication, Webhooks and Changelog pages as of 2026-10-10.

---

**Subject:** Pre-review questions: endou, athlete-owned workout videos (web + iOS/Android), Client ID 244627

Hi Strava Developer team,

I'm Haris, a Strava subscriber and the developer of endou (Client ID 244627). Section 2.2 of the API Agreement invites developers to get in touch when unsure about a use case, so I'd like to confirm a few points now. The web app already works with a few test athletes; the paid tier and the mobile apps come next, and I'd rather build them the way you expect than ask after the fact.

**What endou does**

endou turns an athlete's own workout into a short, designed video they keep. Examples: a run told kilometre by kilometre with its pace, a track session lap by lap, a pool set length by length, an indoor ride by its power, or one leg of a triathlon. The athlete connects Strava, picks an activity and a visual theme, and gets an MP4 on their own device. The iOS and Android apps are in progress.

It's built to complement Strava, not replicate it. There's no feed, social graph, leaderboard, segment or route feature, and no 3D aerial terrain replay, which Strava already does well with Flyover. We focus on what a map can't show: laps, splits, pace and heart-rate rhythm, in visual styles the athlete chooses.

**How we handle Strava Data**

- Each athlete sees only their own data. We host no public pages, profiles or share links, and nothing about one athlete is ever shown to another.
- We request `activity:read`, not `read_all`. Privacy-zone data and "Only You" activities are never fetched, so a video can't reveal a hidden start or finish.
- We keep no database of Strava Data. The connection's tokens are stored encrypted on the athlete's own device. Activity data is fetched from Strava only while they use endou, passes through our server without being stored, and the video is rendered on their device. If we later add server rendering for older phones, the data will be held only for that render and the file deleted within 24 hours.
- Disconnecting revokes access through `oauth/revoke` and tells the athlete in writing that nothing is retained. Our webhook receives deauthorizations and deletions.
- Strava Data is never used with any AI system, in analytics or in advertising, and is never sold or shared.
- We use bearer-header tokens, the official Connect with Strava button and "View on Strava" links, and the app links back to the athlete's Strava account. Garmin-recorded activities carry "Garmin [device model]" under the title of every frame, as Garmin's guidelines require. Every video made from Strava data ends with a static "Powered by Strava" credit.

**What I'd like to confirm**

1. **Saving and sharing.** The athlete renders a video of their own activity and it's saved to their own device. Only they decide whether to share it, for example through their phone's share sheet. We read this as the athlete accessing their own data, which is consistent with Policy §2.3 and §6.2 because we never display it to anyone else. Is that right?
2. **Pricing.** Connecting Strava and making a basic video will be free. A paid subscription will unlock our own creative work: premium themes, more formats and resolutions, and no watermark. None of it exists on the Strava Platform. We read this as "functionality not provided by the Strava Platform" under §5.8. Is that right?
3. **One app, three clients.** We plan to serve the web, iOS and Android apps from a single registered Developer Application. All token exchange happens on our backend, so the client secret never ships inside an app. Is one Developer Application correct under Agreement §1.1, or would you prefer separate registrations?
4. **Capacity.** We'll submit the Developer Program form when we're close to 10 athletes. Is there anything you'd like to see in it for an app like this?

I'm happy to share screenshots, a test account or a short demo video. Thank you for your time.

Best,
Haris Livieratos
https://endou.vercel.app · Privacy: https://endou.vercel.app/privacy.html · harislivieratos@gmail.com
My Strava account (owner of Client ID 244627) is livieratos_haris@yahoo.com.

---

## Status of every claim (rechecked 2026-10-15)

Checked against the live site https://endou.vercel.app and Strava's docs on 2026-10-15. API Agreement and Policy are still the 2026-06-01 versions; no Strava changelog entries since 2026-09-01. The panel wording fix ("fetched only while you use endou") is local and goes live with the next deploy.

| Claim in the email | Rule | Where |
|---|---|---|
| `oauth/revoke` on disconnect | Auth docs | `server/strava.ts` `logout` |
| `activity:read` scope | Webhooks; privacy zones | `server/strava.ts` `login` (verified in the live OAuth URL) |
| Webhook for deauthorize/delete | Policy §6.3, §7.4 | `/api/strava/webhook`, Strava subscription id 376304 on endou.vercel.app, verify token in Vercel |
| Written confirmation on disconnect | Policy §2.5 | `StravaPanel.tsx` notice |
| No database; tokens on the athlete's device | Policy §5.5, §6.2 | Sealed HttpOnly cookie (web). The mobile apps must use secure device storage. |
| Consent disclosure before connecting | Policy §2.1 | Text under the Connect button |
| Links back to Strava, support contact | Policy §2.4 | "Open Strava", "Manage access on Strava", footer contact |
| Garmin "[device model]" on every frame | Policy §4.4 + Garmin guidelines | `DeviceCredit` in all three stories; seen live as "GARMIN FORERUNNER 965" on a real activity (2026-10-15) |
| Static "Powered by Strava" closing credit | Brand Guidelines §1.2, §4 | `SourceCredits` |
| Official Connect with Strava button | Brand Guidelines §1.1 | `public/brand/btn_strava_connect_with_orange.svg` |
| Privacy policy (GDPR, Strava usage-data statement) | Policy §6.5, §7.3 | `/privacy.html` |
| Terms with third-party warranty disclaimer | Policy §9.2 | `/terms.html` |
| No 3D terrain replay | Our commitment | Decided 2026-10-11: never built, for any source |
| No Strava Data in product analytics | Policy §5.4 | No analytics installed; keep activity fields out if added |

Before sending: have someone qualified read `/privacy.html` and `/terms.html`; they're a solid draft, not legal advice.
