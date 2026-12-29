import { createFileRoute } from '@tanstack/react-router';
import { LegalPage } from '../app/LegalPage';

export const Route = createFileRoute('/privacy')({
  head: () => ({ meta: [{ title: 'Privacy policy · endou' }] }),
  component: Privacy,
});

const MAIL = <a href="mailto:harislivieratos@gmail.com">harislivieratos@gmail.com</a>;

function Privacy() {
  return (
    <LegalPage title="Privacy policy" effective="29 December 2026">
      <p>
        endou turns your own workout into a short video. This policy explains what data that involves, where it goes and
        what you can do about it. It does not modify or replace{' '}
        <a href="https://www.strava.com/legal/privacy">Strava&apos;s Privacy Policy</a>, which governs your Strava
        account and prevails over this policy wherever the two conflict.
      </p>

      <h2>Who is responsible</h2>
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
          that activity&apos;s Strava cover photo. When you open <b>Progress</b>, the sport, start time, distance,
          indoor flag, recording device and simplified GPS route of your activities in the months you look at, to draw
          them in one image. Strava does not give us your privacy-zone points or activities set to &quot;Only You&quot;.
        </li>
        <li>
          <b>Photos in your videos</b>: the Strava cover photo passes through our backend to your browser and is not
          kept. Photos you add from your own device are never uploaded: they are read and drawn into the video entirely
          on your device. Neither kind is saved by endou, and both are dropped when you move to another activity or
          close the page.
        </li>
        <li>
          <b>What we store</b>: your account (email, name), your Strava connection (Strava athlete id, name, profile
          picture link and the access tokens that let endou read your Strava data, encrypted), and your story
          preferences (the themes you pick, the story length, whether stories show the weather and, if you enter it,
          your max heart rate, used only to colour heart-rate zones). Signed out, preferences stay in your
          browser&apos;s local storage instead. For an activity whose laps you check, we store the Strava activity id
          and the lap types you set (warm-up, main, rest, cool-down), nothing else about the activity.
        </li>
        <li>
          <b>What we never store</b>: your activities, activity lists, GPS tracks, laps, photos or any other workout
          data. They pass through our backend to your browser when you make a story or a Progress image, are used only
          there, and are gone when you close the page.
        </li>
        <li>
          <b>Videos and images</b> are rendered in your browser and saved to your device. We never receive them. You
          alone decide whether to share them.
        </li>
        <li>
          <b>Server logs</b>: our hosting and backend providers record standard request logs (such as IP address and
          browser type) to run and protect the service.
        </li>
      </ul>

      <h2>Why, and on what legal basis</h2>
      <ul>
        <li>
          To run your account and make the video you ask for (performance of our service to you, GDPR Art. 6(1)(b)).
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
          <b>Vercel Inc.</b> hosts the endou website.
        </li>
        <li>Transfers to the US rely on the EU Standard Contractual Clauses.</li>
        <li>
          <b>OpenFreeMap</b> supplies map images. Your browser requests the map tiles for the area of your route, which
          shares your IP address and that area with them.
        </li>
        <li>
          <b>Open-Meteo</b> supplies the weather shown on stories of outdoor activities. Your browser sends them the
          activity&apos;s date and a point from the middle of the route rounded to about 1 km, which shares your IP
          address and that place with them. Turn off <b>Show weather</b> in the story options and nothing is sent.
        </li>
        <li>
          <b>Google Fonts</b> supplies the typefaces used in videos; your browser downloads them from Google, which sees
          your IP address.
        </li>
        <li>
          <b>Remotion</b>, the video library, receives a licence-counting event when you export a video: your IP
          address, our site&apos;s domain and whether it was a video or an image. No video content or activity data is
          sent.
        </li>
        <li>
          <b>Garmin</b>: when an activity was recorded on a Garmin device, the video or image names the device, as
          Garmin requires. Nothing is sent to Garmin.
        </li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        Activity data lives only in your browser while you make a video or image and is gone when you close the page.
        Your Strava connection, and the lap types you set, are kept until you disconnect, revoke endou on Strava or
        delete your account; deleting an activity on Strava also deletes its lap types here. Your account and
        preferences are kept until you delete your account. Hosting logs are kept for the providers&apos; standard
        retention periods.
      </p>

      <h2>Disconnecting and deletion</h2>
      <p>
        Press <b>Disconnect Strava</b> in the account menu, or remove endou under{' '}
        <a href="https://www.strava.com/settings/apps">My Apps on Strava</a>. Either revokes our access and deletes your
        Strava connection (athlete id, name and tokens) straight away; your endou account stays. Strava also notifies us
        when you revoke access or delete an activity or account. <b>Delete account</b> in the account menu deletes your
        account, Strava connection and preferences here and at WorkOS. To request deletion, or a copy of anything we
        hold about you, email {MAIL}. We act within 30 days and confirm in writing.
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
