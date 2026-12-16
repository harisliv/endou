// Development and preview builds of the apps only: drives the real sign-in plugin and Connect Strava's sheet
// against a mock OAuth server (lab/capacitor/mock-oauth.mjs), with no taps, and reports what happened.
// CI opens it with a link: endou://<domain>/native-lab?step=signin&mock=http://localhost:8790

import { createFileRoute, notFound } from '@tanstack/react-router';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { createAppAuth, jwtExpiry, REFRESH_KEY } from '../lib/native/appAuth';
import { openStravaInApp } from '../lib/native/app';
import { appSignInRedirect, appStravaRedirect } from '../lib/native/links';
import { EndouAuth, isNativeApp, nativePost } from '../lib/native/plugin';
import { finishConnect } from '../lib/stravaCallback';
import { SITE_DOMAIN } from '../lib/site';

const allowed = import.meta.env.DEV || import.meta.env.VITE_VERCEL_ENV === 'preview';

export const Route = createFileRoute('/native-lab')({
  beforeLoad: () => {
    if (!allowed || !isNativeApp()) throw notFound();
  },
  component: NativeLab,
});

type Line = Record<string, unknown>;

async function run(step: string, mock: string, say: (l: Line) => Promise<void>) {
  const auth = createAppAuth({
    clientId: 'client_mock',
    apiOrigin: mock,
    redirectUri: appSignInRedirect(),
    native: EndouAuth,
    http: nativePost,
  });
  const keychain = async () => (await EndouAuth.getSecret({ key: REFRESH_KEY })).value;

  if (step === 'signin') {
    await EndouAuth.removeSecret({ key: REFRESH_KEY });
    const user = await auth.signIn(null);
    const token = await auth.getAccessToken();
    await say({
      test: 'signin',
      ok: user.id === 'user_mock' && jwtExpiry(token) > 0,
      user: user.email,
      keychain: await keychain(),
    });
  } else if (step === 'restore') {
    // A fresh launch: nothing in memory, only what the Keychain / Keystore kept.
    const before = await keychain();
    await auth.init();
    const user = auth.getUser();
    const after = await keychain();
    await say({
      test: 'restore',
      ok: !!user && !!before && !!after && before !== after,
      user: user?.email,
      before,
      after,
    });
    await auth.signOut();
    const gone = await keychain();
    await say({ test: 'signout', ok: gone === null, keychain: gone });
  } else if (step === 'strava') {
    // The production path: the system sheet, back on endou://<domain>/auth/strava/callback, into the callback route.
    const authorize = `${mock}/oauth/authorize?client_id=1&response_type=code&scope=read,activity:read&state=state-lab&redirect_uri=${encodeURIComponent(appStravaRedirect())}`;
    const route = await openStravaInApp(authorize);
    let sent: Line | null = null;
    const result = await finishConnect(new URL(route, location.origin).search, async (args) => {
      sent = args;
      return { result: 'connected' };
    });
    await say({
      test: 'strava-scheme',
      ok: result.result === 'connected' && (sent as Line | null)?.state === 'state-lab',
      route,
      completeConnect: sent,
    });
  } else if (step === 'premium') {
    // The RevenueCat plugin is in the app and answers over the bridge. A made-up key: configure and the app user
    // id work offline; offerings come back as RevenueCat's own error (invalid key), which still proves the native
    // half ran. Purchases need the owner's RevenueCat project (docs/launch/payments.md).
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    const ios = Capacitor.getPlatform() === 'ios';
    const before = (await Purchases.isConfigured()).isConfigured;
    await Purchases.configure({ apiKey: ios ? 'appl_ci_not_a_key' : 'goog_ci_not_a_key', appUserID: 'user_lab' });
    const after = (await Purchases.isConfigured()).isConfigured;
    const appUserID = (await Purchases.getAppUserID()).appUserID;
    const offerings = await Promise.race([
      Purchases.getOfferings().then(
        (o) => ({ answered: true, current: o.current?.identifier ?? null }),
        (e: unknown) => ({
          answered: true,
          code: (e as { code?: string })?.code,
          error: String((e as Error)?.message ?? e),
        }),
      ),
      new Promise<Line>((ok) => setTimeout(() => ok({ answered: false }), 20_000)),
    ]);
    await say({
      test: 'premium-plugin',
      ok: !before && after && appUserID === 'user_lab' && offerings.answered === true,
      platform: Capacitor.getPlatform(),
      appUserID,
      offerings,
    });
  } else if (step === 'strava-https') {
    // The alternative: an https universal link / App Link on the callback domain. Needs the domain's
    // apple-app-site-association / assetlinks.json to name this app, so it is expected to time out until then.
    const authorize = `${mock}/oauth/authorize?state=state-https&redirect_uri=${encodeURIComponent(`https://${SITE_DOMAIN}/auth/strava/app-callback`)}`;
    const opened = EndouAuth.openAuthSession({
      url: authorize,
      httpsHost: SITE_DOMAIN,
      httpsPath: '/auth/strava/app-callback',
    }).then(
      (r) => ({ ok: true, url: r.url }),
      (e: unknown) => ({ ok: false, error: String((e as Error)?.message ?? e), code: (e as { code?: string })?.code }),
    );
    const timeout = new Promise<Line>((ok) =>
      setTimeout(() => ok({ ok: false, error: 'no callback within 25 s' }), 25_000),
    );
    await say({ test: 'strava-https', ...(await Promise.race([opened, timeout])) });
  }
}

function NativeLab() {
  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const step = q.get('step') ?? 'signin';
    const tag = q.get('tag') ?? step;
    const mock = q.get('mock') ?? 'http://localhost:8790';
    const say = async (l: Line) => {
      const line = { step, tag, platform: navigator.userAgent, at: Date.now(), ...l };
      setLines((all) => [...all, line]);
      await CapacitorHttp.post({
        url: `${mock}/report`,
        headers: { 'Content-Type': 'application/json' },
        data: line,
      }).catch(() => {});
    };
    void run(step, mock, say).catch((e: unknown) =>
      say({
        test: step,
        ok: false,
        error: String((e as Error)?.message ?? e),
        reason: (e as { reason?: string })?.reason,
      }),
    );
  }, []);
  return (
    <main className="p-6 font-mono text-sm text-white">
      <h1 className="mb-4 text-lg">native lab</h1>
      {lines.map((l, i) => (
        <p key={i} className={l.ok ? 'text-green-400' : 'text-red-400'}>
          {String(l.test)}: {l.ok ? 'ok' : 'FAILED'} {typeof l.error === 'string' ? l.error : ''}
        </p>
      ))}
    </main>
  );
}
