// Links back into the iOS and Android apps. Strava allows one Authorization Callback Domain, so the apps
// use a custom scheme whose host is that domain, as Strava support suggested: endou://<domain>/<path>.
// Tested against the https alternative (universal link / App Link) in apps/mobile/README.md.

import { SITE_DOMAIN } from '../site';

export const APP_SCHEME = 'endou';

/** endou://<domain><path>: what the system sheet returns to, and what the apps open from outside. */
export const appLink = (path: string, domain = SITE_DOMAIN) => `${APP_SCHEME}://${domain}${path}`;

/** WorkOS returns here after sign-in in the apps (add it to the WorkOS redirect URIs). */
export const appSignInRedirect = (domain = SITE_DOMAIN) => appLink('/auth/callback', domain);

/** Strava returns here after Connect Strava in the apps. */
export const appStravaRedirect = (domain = SITE_DOMAIN) => appLink('/auth/strava/callback', domain);

/**
 * The in-app route for a link that opened the app, or null to ignore it. Only our own scheme and domain
 * (or the https domain, for a universal link / App Link) lead anywhere, and WorkOS's sign-in callback never
 * does: it only means something to the sign-in sheet that is waiting for it.
 */
export function routeForLink(link: string, domain = SITE_DOMAIN): string | null {
  const app = `${APP_SCHEME}://`;
  const fromApp = link.slice(0, app.length).toLowerCase() === app;
  let url: URL;
  try {
    // Read endou:// links as https: WebViews before Chrome 130 (Android 14's built-in one is 113) give a
    // custom scheme no host or path, so endou://<domain>/<path> would match nothing there.
    url = new URL(fromApp ? `https://${link.slice(app.length)}` : link);
  } catch {
    return null;
  }
  if ((!fromApp && url.protocol !== 'https:') || url.hostname !== domain) return null;
  const path = !fromApp && url.pathname === '/auth/strava/app-callback' ? '/auth/strava/callback' : url.pathname || '/';
  if (path === '/auth/callback') return null;
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  return path + url.search;
}

/** The Strava callback route for a URL the system sheet returned: its code, state and scope, or error. */
export function stravaCallbackRoute(returned: string): string {
  const search = new URL(returned).search;
  return `/auth/strava/callback${search}`;
}
