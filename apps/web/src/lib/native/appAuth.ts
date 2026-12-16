// Sign-in in the iOS and Android apps: the same AuthKit PKCE flow authkit-js runs on the website, against
// the same public endpoints, with three differences:
//   - the sign-in page opens in the system sheet and returns to endou://<domain>/auth/callback;
//   - the token requests go through native HTTP (no CORS origin to register for capacitor://localhost);
//   - the refresh token lives in the Keychain / Android Keystore, not in localStorage.
// No DOM, no React: plain TypeScript the native app's future code can reuse.

import type { User } from '@workos-inc/authkit-js';
import type { AuthSessionOptions, EndouNative, Http } from './plugin';

export const REFRESH_KEY = 'workos.refreshToken';
/** Refresh a little before the access token expires, so Convex never gets one that dies in flight. */
const EARLY_S = 60;

export type AppAuthOptions = {
  clientId: string;
  /** https://api.workos.com, or a mock server in CI. */
  apiOrigin: string;
  /** endou://<domain>/auth/callback; must be a redirect URI in the WorkOS dashboard. */
  redirectUri: string;
  native: EndouNative;
  http: Http;
  /** Called whenever the user signs in, out, or the session ends. */
  onChange?: () => void;
  ephemeral?: boolean;
  now?: () => number;
  random?: (bytes: number) => Uint8Array;
};

export class SignInError extends Error {
  constructor(
    message: string,
    readonly reason: 'cancelled' | 'denied' | 'state' | 'exchange' | 'network',
  ) {
    super(message);
  }
}

type TokenResponse = {
  user: Record<string, unknown>;
  access_token: string;
  refresh_token: string;
};

/** The plugin rejects with code CANCELLED when the athlete closes the sheet. */
export const isCancelled = (e: unknown) => (e as { code?: string } | null)?.code === 'CANCELLED';

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export async function pkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Seconds since the epoch when the JWT expires, or 0 if it can't be read. */
export function jwtExpiry(token: string): number {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const exp = (JSON.parse(atob(payload)) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp : 0;
  } catch {
    return 0;
  }
}

/** WorkOS's snake_case user, in authkit-js's shape, so the rest of the app reads one User. */
export function toUser(u: Record<string, unknown>): User {
  const s = (k: string) => (typeof u[k] === 'string' ? (u[k] as string) : null);
  return {
    object: 'user',
    id: s('id') ?? '',
    email: s('email') ?? '',
    emailVerified: u.email_verified === true,
    profilePictureUrl: s('profile_picture_url'),
    firstName: s('first_name'),
    lastName: s('last_name'),
    lastSignInAt: s('last_sign_in_at'),
    externalId: s('external_id') ?? undefined,
    createdAt: s('created_at') ?? '',
    updatedAt: s('updated_at') ?? '',
  };
}

/** The AuthKit URL for one provider: the chooser, or straight to Apple or Google (as signInUrl does on the web). */
export function authorizeUrl(
  o: Pick<AppAuthOptions, 'apiOrigin' | 'clientId' | 'redirectUri'>,
  pkce: { challenge: string; state: string },
  provider: string | null,
) {
  const url = new URL('/user_management/authorize', o.apiOrigin);
  const social = provider === 'apple' ? 'AppleOAuth' : provider === 'google' ? 'GoogleOAuth' : null;
  url.search = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: o.redirectUri,
    response_type: 'code',
    state: pkce.state,
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256',
    provider: social ?? 'authkit',
    ...(social ? {} : { screen_hint: 'sign-in' }),
  }).toString();
  return url.href;
}

export type AppAuth = ReturnType<typeof createAppAuth>;

export function createAppAuth(o: AppAuthOptions) {
  const now = o.now ?? (() => Date.now());
  const random = o.random ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n)));
  const endpoint = new URL('/user_management/authenticate', o.apiOrigin).href;
  let user: User | null = null;
  let access: string | null = null;
  let refreshing: Promise<string> | null = null;

  const changed = () => o.onChange?.();

  async function accept(data: TokenResponse) {
    if (!data?.access_token || !data.refresh_token || !data.user)
      throw new SignInError('Bad token response', 'exchange');
    // Keychain first: a token we could not keep is a session we would lose on the next launch.
    await o.native.setSecret({ key: REFRESH_KEY, value: data.refresh_token });
    access = data.access_token;
    user = toUser(data.user);
  }

  async function forget() {
    access = null;
    user = null;
    await o.native.removeSecret({ key: REFRESH_KEY }).catch(() => {});
  }

  async function refresh(): Promise<string> {
    const { value } = await o.native.getSecret({ key: REFRESH_KEY });
    if (!value) {
      const had = !!user;
      await forget();
      if (had) changed();
      throw new SignInError('Not signed in', 'denied');
    }
    let res: { status: number; data: unknown };
    try {
      res = await o.http(endpoint, { client_id: o.clientId, grant_type: 'refresh_token', refresh_token: value });
    } catch {
      // Offline: keep the refresh token for the next try.
      throw new SignInError('Could not reach sign-in', 'network');
    }
    if (res.status >= 200 && res.status < 300) {
      const before = user?.id;
      await accept(res.data as TokenResponse);
      if (before !== user?.id) changed();
      return access!;
    }
    if (res.status === 408 || res.status === 429 || res.status >= 500)
      throw new SignInError('Sign-in is busy', 'network');
    // Revoked, expired or reused: the session is over.
    await forget();
    changed();
    throw new SignInError('Session ended', 'denied');
  }

  return {
    getUser: () => user,

    /** Restores the session the Keychain kept, if any. Never throws. */
    async init() {
      try {
        await refresh();
      } catch {
        /* signed out, or offline: the start screen */
      }
    },

    async getAccessToken(options?: { forceRefresh?: boolean }): Promise<string> {
      if (!options?.forceRefresh && access && jwtExpiry(access) - EARLY_S > now() / 1000) return access;
      // One refresh at a time: WorkOS rotates the refresh token, so two in parallel would end the session.
      refreshing ??= refresh().finally(() => (refreshing = null));
      return refreshing;
    },

    /** Opens AuthKit in the system sheet; resolves signed in, or throws SignInError. */
    async signIn(provider: string | null = null): Promise<User> {
      const verifier = base64url(random(32));
      const state = base64url(random(16));
      const url = authorizeUrl(o, { challenge: await pkceChallenge(verifier), state }, provider);
      const session: AuthSessionOptions = {
        url,
        callbackScheme: new URL(o.redirectUri).protocol.slice(0, -1),
        ephemeral: o.ephemeral ?? true,
      };
      let back: URL;
      try {
        back = new URL((await o.native.openAuthSession(session)).url);
      } catch (e) {
        throw new SignInError(isCancelled(e) ? 'Sign-in was cancelled' : 'Sign-in failed', 'cancelled');
      }
      const params = back.searchParams;
      if (params.get('state') !== state) throw new SignInError('Sign-in came back for another request', 'state');
      const code = params.get('code');
      if (params.has('error') || !code) throw new SignInError(params.get('error') ?? 'No code', 'denied');
      let res: { status: number; data: unknown };
      try {
        res = await o.http(endpoint, {
          client_id: o.clientId,
          grant_type: 'authorization_code',
          code,
          code_verifier: verifier,
        });
      } catch {
        throw new SignInError('Could not reach sign-in', 'network');
      }
      if (res.status < 200 || res.status >= 300)
        throw new SignInError(`Code exchange failed (${res.status})`, 'exchange');
      await accept(res.data as TokenResponse);
      changed();
      return user!;
    },

    /** Forgets the session on this device. */
    async signOut() {
      await forget();
      changed();
    },
  };
}
