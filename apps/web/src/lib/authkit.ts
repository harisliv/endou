import { webOrigin } from './site';
import { createClient } from '@workos-inc/authkit-js';

export type AuthKit = Awaited<ReturnType<typeof createClient>>;

export function createWebAuth(clientId: string, onChange: () => void) {
  return createClient(clientId, {
    redirectUri: `${webOrigin()}/auth/callback`,
    // AuthKit calls its token-only transport devMode. Even on HTTPS we need the refresh
    // token to survive the Strava round trip without a cookie. The SDK keeps it in localStorage.
    devMode: true,
    onRefresh: onChange,
    onRefreshFailure: onChange,
  });
}

export async function signInUrl(client: Pick<AuthKit, 'getSignInUrl'>, provider: string | null) {
  // Start with the SDK's PKCE URL and verifier. Only the two social buttons bypass the chooser.
  const url = new URL(await client.getSignInUrl());
  if (provider === 'apple' || provider === 'google') {
    url.searchParams.set('provider', provider === 'apple' ? 'AppleOAuth' : 'GoogleOAuth');
    url.searchParams.delete('screen_hint');
  }
  return url.href;
}

export async function convexToken(client: Pick<AuthKit, 'getAccessToken'> | null, forceRefreshToken: boolean) {
  if (!client) return null;
  try {
    return await client.getAccessToken({ forceRefresh: forceRefreshToken });
  } catch {
    // Convex expects null when the provider can't supply a valid token.
    return null;
  }
}
