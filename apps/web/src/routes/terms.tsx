import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '../app/LegalPage';
import { SITE_DOMAIN } from '../lib/site';

export const Route = createFileRoute('/terms')({
  head: () => ({ meta: [{ title: 'Terms of service · endou' }] }),
  component: Terms,
});

export function Terms() {
  return (
    <LegalPage title="Terms of service" effective="16 December 2026">
      {/* TODO(owner) T1: set the effective date to the day this version goes live. */}
      {/* TODO(owner) T2: the name here must match the seller name on your Paddle account exactly. Add the postal
          address, and the registered name and tax number if you register as a freelancer or a company. */}
      {/* TODO(owner) T3: have a Greek lawyer or your accountant read these terms once before Premium goes on sale,
          including whether to name a governing law. */}
      <p>
        These terms cover your use of endou on {SITE_DOMAIN} and in the endou apps, operated by Haris Livieratos (
        <a href="mailto:harislivieratos@gmail.com">harislivieratos@gmail.com</a>). By using endou you agree to them. How
        we handle data is described in the <a href="/privacy">privacy policy</a>.
      </p>

      <h2>The service</h2>
      <p>
        endou turns a workout from your Strava account into a short video saved to your device. You need an endou
        account (signed in with Apple, Google, or an email code or passkey) and must be at least 16 to use it. Keep your
        sign-in secure; you are responsible for what happens under your account.
      </p>

      <h2>Strava and Garmin</h2>
      <p>
        endou is an independent app. It is not developed, sponsored or endorsed by Strava or Garmin. endou works with
        your Strava account, which is also governed by{' '}
        <a href="https://www.strava.com/legal/terms">Strava&apos;s Terms of Service</a>. Strava can change or end
        endou&apos;s access to its API at any time, in which case endou stops working with Strava.
      </p>

      <h2>Your videos</h2>
      <p>
        Videos you make are yours. You decide whether and where to share them, and you are responsible for what you
        share. A video can show where you trained, so check it before posting.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Use endou only with your own activities. Do not try to access other people&apos;s data, disrupt the service, get
        around its limits, or use it for anything unlawful.
      </p>

      <h2 id="pricing">Premium and pricing</h2>
      {/* TODO(owner) T4: confirm what is free and what Premium unlocks, and write the price here before Paddle's
          website review (Paddle wants pricing visible on the site). Remove "when it is on sale" at launch. */}
      <p>
        Connecting Strava and making a basic video are free. Premium, when it is on sale, is a one-time purchase, not a
        subscription: you pay once and nothing renews. It unlocks extra design in endou, such as templates, themes,
        effects and export formats. It is never a charge for access to Strava or to your Strava data, which work the
        same with or without it.
      </p>
      <p>
        The price, in your currency and with any tax that applies, is shown before you pay. Premium belongs to your
        endou account and cannot be transferred or resold. It lasts for as long as we offer endou and you keep your
        account; deleting your account ends it.
      </p>
      {/* TODO(owner) T5: decide what buyers get if endou shuts down or loses Strava access soon after they pay. */}

      <h2 id="buying">Where you buy it</h2>
      <ul>
        <li>
          <b>On the website</b>: our order process is conducted by our online reseller Paddle.com. Paddle.com is the
          Merchant of Record for all our orders there. Paddle provides all customer service inquiries and handles
          returns. <a href="https://www.paddle.com/legal/checkout-buyer-terms">Paddle&apos;s buyer terms</a> apply to
          the purchase.
        </li>
        <li>
          <b>In the iPhone app</b>: through Apple&apos;s in-app purchase, charged to your Apple Account under
          Apple&apos;s terms.
        </li>
        <li>
          <b>In the Android app</b>: through Google Play&apos;s billing, charged to your Google account under Google
          Play&apos;s terms.
        </li>
      </ul>
      {/* TODO(owner) T6: true only once RevenueCat is wired up and buying, restoring and refunds are tested on all
          three (issue #11). */}
      <p>
        Sign in to the same endou account and Premium works on the website and in both apps, wherever you bought it. If
        it doesn&apos;t show up in an app, use <b>Restore Purchases</b>. You only need to buy it once.
      </p>

      <h2 id="refunds">Refunds</h2>
      {/* TODO(owner) T7: choose the refund window for website purchases. 30 days is a draft: Paddle's seller handbook
          asks for at least 30, another Paddle page says 14 to 90, and EU consumers have a 14-day right of withdrawal
          unless it is validly waived for digital content. */}
      <ul>
        <li>
          <b>Bought on the website</b>: ask for a full refund within 30 days of the purchase, for any reason. Use the
          link in your Paddle receipt or <a href="https://paddle.net">paddle.net</a>, or email us and we will arrange it
          with Paddle. The money goes back to the payment method you used.
        </li>
        <li>
          <b>Bought in the iPhone app</b>: Apple decides and pays refunds. Ask at{' '}
          <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>. We can&apos;t refund an App Store
          purchase ourselves.
        </li>
        <li>
          <b>Bought in the Android app</b>: refunds follow{' '}
          <a href="https://support.google.com/googleplay/answer/2479637">Google Play&apos;s refund policy</a>. Ask
          Google Play, or email us.
        </li>
      </ul>
      <p>
        A refund ends Premium. Videos you already exported stay yours. None of this limits rights you have under
        mandatory consumer law, including if Premium is faulty or not as described.
      </p>

      <h2>Third-party service providers</h2>
      <p>
        endou relies on third-party service providers, including Strava, Garmin, WorkOS, Convex, Vercel, RevenueCat,
        Paddle, Apple, Google, Open-Meteo, OpenFreeMap, Google Fonts and Remotion. On their behalf, endou disclaims all
        warranties, express or implied, including the implied warranties of merchantability, fitness for a particular
        purpose and non-infringement. Those third-party service providers are not liable to you for any consequential,
        special, punitive or indirect damages arising from your use of endou.
      </p>

      <h2>The apps</h2>
      {/* TODO(owner) T8: decide between Apple's standard EULA for the iPhone app (the default, assumed here) and these
          terms as a custom EULA, which must then carry Apple's required minimum terms. */}
      <p>
        If you got endou from the App Store or Google Play, that store&apos;s terms also apply. These terms are between
        you and us: Apple and Google are not responsible for endou or for supporting it. The iPhone app is licensed to
        you under{' '}
        <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">
          Apple&apos;s standard end user licence agreement
        </a>
        , and these terms cover your endou account and the service behind the app.
      </p>

      <h2>Our responsibility</h2>
      <p>
        endou is provided as it is and as available. We work to keep it running but cannot promise it will always be
        available or error-free. To the extent the law allows, we are not liable for indirect or consequential losses.
        Nothing in these terms limits rights you have under mandatory consumer law where you live.
      </p>

      <h2>Ending use</h2>
      <p>
        You can stop at any time: disconnect Strava in the account menu or under{' '}
        <a href="https://www.strava.com/settings/apps">My Apps on Strava</a>, and delete your endou account from the
        account menu. We may suspend access for misuse.
      </p>

      <h2>Changes</h2>
      <p>
        If these terms change, we update this page and the date above. Continuing to use endou after that means you
        accept the new terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions and support: <a href="mailto:harislivieratos@gmail.com">harislivieratos@gmail.com</a>.
      </p>
    </LegalPage>
  );
}
