import type { ConnectResult } from '../../convex/strava';
import { appStravaRedirect } from './native/links';
import { isNativeApp } from './native/plugin';
import { webOrigin } from './site';

/**
 * Where Strava sends the athlete back: this client route on the site's origin, or in the apps
 * endou://<domain>/auth/strava/callback (Strava allows one callback domain; the scheme's host is that domain).
 */
export const stravaRedirectUri = () => (isNativeApp() ? appStravaRedirect() : `${webOrigin()}/auth/strava/callback`);

export type ConnectNotice = ConnectResult | { result: 'denied' };
type Complete = (args: { code: string; state: string; scope: string }) => Promise<ConnectResult>;

export async function finishConnect(search: string, complete: Complete | null): Promise<ConnectNotice> {
  const params = new URLSearchParams(search);
  if (params.has('error')) return { result: 'denied' };
  const code = params.get('code');
  const state = params.get('state');
  if (!complete || !code || !state || ['code', 'state', 'scope'].some((key) => params.getAll(key).length > 1)) {
    return { result: 'error' };
  }
  try {
    // Convex consumes the single-use state before checking for missing permissions.
    return await complete({ code, state, scope: params.get('scope') ?? '' });
  } catch {
    return { result: 'error' };
  }
}
