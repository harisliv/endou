import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '../app/LegalPage';

export const Route = createFileRoute('/terms')({
  head: () => ({ meta: [{ title: 'Terms of service · endou' }] }),
  component: Terms,
});

export function Terms() {
  return (
    <LegalPage title="Terms of service" effective="21 October 2026">
      <p>
        These terms cover your use of endou, operated by Haris Livieratos (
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

      <h2>Paid features</h2>
      <p>
        Connecting Strava and making a basic video are free. If we offer paid features, such as premium themes or
        formats, their price and terms are shown before you buy, and you are never charged for access to your Strava
        data itself.
      </p>

      <h2>Third-party service providers</h2>
      <p>
        endou relies on third-party service providers, including Strava, Garmin, WorkOS, Convex, Vercel, OpenFreeMap,
        Google Fonts and Remotion. On their behalf, endou disclaims all warranties, express or implied, including the
        implied warranties of merchantability, fitness for a particular purpose and non-infringement. Those third-party
        service providers are not liable to you for any consequential, special, punitive or indirect damages arising
        from your use of endou.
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
