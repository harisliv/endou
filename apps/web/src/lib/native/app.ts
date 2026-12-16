// What only the iOS and Android apps run: their sign-in client, Connect Strava in the system sheet, and links
// that open the app. The website never calls these (auth.tsx and useSession.tsx check isNativeApp()).

import { App } from '@capacitor/app';
import { createAppAuth, isCancelled } from './appAuth';
import { APP_SCHEME, appSignInRedirect, routeForLink, stravaCallbackRoute } from './links';
import { EndouAuth, nativePost } from './plugin';

export const WORKOS_API = 'https://api.workos.com';

export function createNativeAuth(clientId: string, onChange: () => void) {
  return createAppAuth({
    clientId,
    apiOrigin: WORKOS_API,
    redirectUri: appSignInRedirect(),
    native: EndouAuth,
    http: nativePost,
    onChange,
  });
}

let stravaOpen = false;

/**
 * Connect Strava in the system sheet. Returns the in-app callback route to go to, which calls
 * strava.completeConnect like the website's /auth/strava/callback does.
 */
export async function openStravaInApp(authorizeUrl: string): Promise<string> {
  stravaOpen = true;
  try {
    const { url } = await EndouAuth.openAuthSession({ url: authorizeUrl, callbackScheme: APP_SCHEME, ephemeral: true });
    return stravaCallbackRoute(url);
  } catch (e) {
    return `/auth/strava/callback?error=${isCancelled(e) ? 'access_denied' : 'failed'}`;
  } finally {
    // On Android the same link also reaches appUrlOpen; let that copy pass by first.
    setTimeout(() => (stravaOpen = false), 2000);
  }
}

const LAUNCH_KEY = 'endou.launchLink';

/**
 * Links that open the app (endou://<domain>/…): a Strava callback after Android closed the app while the
 * sheet was open, or ?demo in CI. `go` gets the in-app route.
 */
export function listenForAppLinks(go: (route: string) => void) {
  const open = (link: string) => {
    if (stravaOpen && link.includes('/auth/strava/')) return;
    const route = routeForLink(link);
    if (route) go(route);
  };
  void App.addListener('appUrlOpen', ({ url }) => open(url));
  void App.getLaunchUrl().then((launch) => {
    if (!launch?.url) return;
    // The launch link stays the same for the life of the app, so follow it once, not on every reload.
    try {
      if (sessionStorage.getItem(LAUNCH_KEY) === launch.url) return;
      sessionStorage.setItem(LAUNCH_KEY, launch.url);
    } catch {
      /* no storage: follow it */
    }
    open(launch.url);
  });
}
