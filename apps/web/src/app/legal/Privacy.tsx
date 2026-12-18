import { LegalPage } from '../LegalPage';
import { SITE_DOMAIN } from '../../lib/site';

const MAIL = <a href="mailto:harislivieratos@gmail.com">harislivieratos@gmail.com</a>;

export function Privacy() {
  return (
    <LegalPage title="Privacy policy" effective="16 December 2026">
      {/* TODO(owner) P1: set the effective date to the day this version goes live. */}
      <p>
        endou turns your own workout into a short video. This policy explains what data that involves on the website (
        {SITE_DOMAIN}) and in the endou apps for iPhone and Android, where it goes and what you can do about it. It does
        not modify or replace <a href="https://www.strava.com/legal/privacy">Strava&apos;s Privacy Policy</a>, which
        governs your Strava account and prevails over this policy wherever the two conflict.
      </p>

      <h2>Who is responsible</h2>
      {/* TODO(owner) P2: confirm you sell and operate endou as an individual under this name. If you register as a
          freelancer or a company, add the registered name, address and tax number. */}
      {/* TODO(owner) P3: add the postal address to publish (GDPR Art. 13 asks for the controller's contact details;
          the stores will show one for an EU trader anyway), and switch the email if you want one on endou.app. */}
      <p>
        endou is operated by Haris Livieratos, the data controller for the processing described here. Contact: {MAIL}.
      </p>

      <h2>What we process</h2>
      <ul>
        <li>
          <b>Your endou account</b>: your email address and name, from the sign-in method you choose (Apple, Google, or
          an email code or passkey). We use them to run your account and to contact you about it.
        </li>
        <li>
          <b>If you connect Strava</b> (permissions <code>read</code> and <code>activity:read</code>): your name and
          profile picture link; your activity list (title, sport, start time, duration, distance, start and end
          coordinates, average heart rate, indoor flag, recording device); and, only for the activities you pick, the
          time, GPS track, distance, speed, heart rate, power and lap data; and, when you open <b>Photos</b> on a story,
          that activity&apos;s Strava cover photo. Strava does not give us your privacy-zone points or activities set to
          &quot;Only You&quot;.
        </li>
        <li>
          <b>Photos in your videos</b>: the Strava cover photo passes through our backend to your device and is not
          kept. Photos you add from your own device are never uploaded: they are read and drawn into the video entirely
          on your device. Neither kind is saved by endou, and both are dropped when you move to another activity or
          close the app.
        </li>
        <li>
          <b>What we store</b>: your account (email, name), your Strava connection (Strava athlete id, name, profile
          picture link and the access tokens that let endou read your Strava data, encrypted), and your story
          preferences (the themes and animations you pick, looks you save and the names you give them, the story length,
          which place names a map shows, whether stories show the weather and, if you enter it, your max heart rate,
          used only to colour heart-rate zones). Signed out, preferences stay on your device (in the browser&apos;s or
          the app&apos;s local storage) instead. For an activity whose laps you check, we store the Strava activity id,
          the lap types you set (warm-up, main, rest, cool-down) and which reps you group together, nothing else about
          the activity.
        </li>
        <li>
          <b>Staying signed in</b>: a cookie or token kept on your device. We use no advertising or tracking cookies.
        </li>
        {/* TODO(owner) P4: Premium is built (app/payments) but not yet tested end to end in the stores' sandboxes.
            After that test (docs/launch/payments.md), check this item against what RevenueCat's dashboard shows it
            received. Remove it if you launch without Premium. */}
        <li>
          <b>If you buy Premium</b>: Apple, Google or Paddle takes the payment, and we never see your card or bank
          details. We and RevenueCat process your endou user id, what you bought, when, in which store, the transaction
          id and whether it was refunded, so that Premium works on all your devices. On the website we also pass your
          account&apos;s email address to RevenueCat and Paddle so the checkout doesn&apos;t ask for it again. We store
          on your account whether you have Premium, from which store, which product and when you bought it.
        </li>
        <li>
          <b>What we never store</b>: your activities, activity lists, GPS tracks, laps, photos or any other workout
          data. They pass through our backend to your browser when you make a story, are used only there, and are gone
          when you close the page.
        </li>
        <li>
          <b>Videos</b> are rendered in your browser and saved to your device. We never receive them. You alone decide
          whether to share them.
        </li>
        <li>
          <b>Server logs</b>: our hosting and backend providers record standard request logs (such as IP address and
          browser type) to run and protect the service.
        </li>
      </ul>

      <h2>Why, and on what legal basis</h2>
      <ul>
        <li>
          To run your account, make the video you ask for and give you the Premium you bought (performance of our
          service to you, GDPR Art. 6(1)(b)).
        </li>
        <li>
          To read your Strava data, which you authorise on Strava&apos;s own consent screen (consent, Art. 6(1)(a)). You
          can withdraw it at any time.
        </li>
        <li>To keep the service secure and working (legitimate interests, Art. 6(1)(f)).</li>
      </ul>
      <p>
        We never sell your data, never use it for advertising or analytics, and never use Strava data with any
        artificial-intelligence system.
      </p>

      <h2>Who else is involved</h2>
      {/* TODO(owner) P5: confirm each provider's company name and role, and that you have accepted its data processing
          agreement where it processes data for us (WorkOS, Convex, Vercel, RevenueCat). */}
      <ul>
        <li>
          <b>Strava</b> is the source of your Strava data and an independent controller. Strava may monitor and collect
          data about how endou uses the Strava API (&quot;Usage Data&quot;) and use it for any business purpose,
          including improving its API and platform, providing support and checking compliance.
        </li>
        <li>
          <b>WorkOS Inc.</b> runs sign-in and holds your account&apos;s email address and name, and the sign-in methods
          you use. If you sign in with <b>Apple</b> or <b>Google</b>, they tell WorkOS who you are.
        </li>
        <li>
          <b>Convex, Inc.</b> runs our backend and database in the US: it stores what is listed under &quot;What we
          store&quot; and relays your requests to Strava, including the cover photo, without storing activity data.
        </li>
        <li>
          <b>Vercel Inc.</b> hosts the endou website. It sees standard request data, such as your IP address.
        </li>
        <li>
          <b>RevenueCat, Inc.</b> keeps the record of who has Premium, whichever store they bought it in. It receives
          your endou user id, your purchases, your email address if you buy on the website, and technical data such as
          your device type, app version and IP address. It receives no Strava data.
        </li>
        <li>
          <b>Paddle</b> sells Premium on our website as the merchant of record. You give it your email address, payment
          details and billing country or address; it processes them as an independent controller under{' '}
          <a href="https://www.paddle.com/legal/privacy">Paddle&apos;s privacy policy</a>. It receives no Strava data.
        </li>
        <li>
          <b>Apple</b> (App Store) and <b>Google</b> (Google Play) distribute the apps and sell Premium inside them.
          They process your download and payment as independent controllers under their own privacy policies, and tell
          RevenueCat about the purchase. They receive no Strava data from us.
        </li>
        {/* TODO(owner) P6: confirm the region of the production Convex deployment (this page says the US) and that each
            US provider relies on Standard Contractual Clauses or the EU-US Data Privacy Framework for you. */}
        <li>Transfers to the US rely on the EU Standard Contractual Clauses.</li>
        <li>
          <b>OpenFreeMap</b> supplies map images. Your browser requests the map tiles for the area of your route, which
          shares your IP address and that area with them.
        </li>
        <li>
          {/* TODO(owner) P7: this is true while the browser calls Open-Meteo directly. With the paid plan the key moves
              to our server, and this item must change in the same release. */}
          <b>Open-Meteo</b> supplies the weather shown on stories of outdoor activities. Your browser sends them the
          activity&apos;s date and a point from the middle of the route rounded to about 1 km, which shares your IP
          address and that place with them. Turn off <b>Show weather</b> in the story options and nothing is sent.
        </li>
        <li>
          {/* TODO(owner) P8: Google Fonts and Remotion are true today. Drop both items (here and in the terms) in the
              release that moves stories to our own engine, which bundles its fonts. */}
          <b>Google Fonts</b> supplies the typefaces used in videos; your browser downloads them from Google, which sees
          your IP address.
        </li>
        <li>
          <b>Remotion</b>, the video library, receives a licence-counting event when you export a video: your IP
          address, our site&apos;s domain and whether it was a video or an image. No video content or activity data is
          sent.
        </li>
        <li>
          <b>Garmin</b>: when an activity was recorded on a Garmin device, the video names the device, as Garmin
          requires. Nothing is sent to Garmin.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        Activity data lives only in your browser while you make a video and is gone when you close the page. Your Strava
        connection, and the lap types you set, are kept until you disconnect, revoke endou on Strava or delete your
        account; deleting an activity on Strava also deletes its lap types here. Your account, preferences and Premium
        status are kept until you delete your account. Apple, Google, Paddle and RevenueCat keep purchase records for as
        long as their own policies and tax law require. Hosting logs are kept for the providers&apos; standard retention
        periods.
      </p>

      <h2>Disconnecting and deletion</h2>
      {/* TODO(owner) P9: "Strava also notifies us" is true only once Strava's webhook subscription points at the
          production Convex deployment. Confirm with the check in docs/launch/domain.md, step 8. */}
      <p>
        Press <b>Disconnect Strava</b> in the account menu, or remove endou under{' '}
        <a href="https://www.strava.com/settings/apps">My Apps on Strava</a>. Either revokes our access and deletes your
        Strava connection (athlete id, name and tokens) straight away; your endou account stays. Strava also notifies us
        when you revoke access or delete an activity or account. <b>Delete account</b> in the account menu deletes your
        account, Strava connection, preferences and Premium status here, your customer record at RevenueCat, and your
        account at WorkOS. Apple, Google and Paddle keep their own purchase records. To request deletion, or a copy of
        anything we hold about you, email {MAIL}. We act within 30 days and confirm in writing.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to access, correct, delete, restrict or port your data, object to processing, and withdraw consent
        at any time. You can also complain to the data protection authority where you live or work.
      </p>

      <h2>Children</h2>
      <p>endou is not intended for anyone under 16.</p>

      <h2>Changes</h2>
      <p>
        If what we collect changes, we update this page and ask for your consent again before using the new data. The
        date at the top shows the latest version.
      </p>
    </LegalPage>
  );
}
