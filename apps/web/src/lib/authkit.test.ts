// AuthKit's own client (PKCE, token refresh) against a fake WorkOS API: no network, no cookies, no DOM.
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { convexToken, createWebAuth, signInUrl } from './authkit';
import { SITE_ORIGIN, webOrigin } from './site';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function storage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
  };
}

const ACCESS_TOKEN_SECONDS = 300;
/** A WorkOS-shaped access token; AuthKit only reads its claims. */
const token = (n: number) =>
  `e30.${btoa(JSON.stringify({ iat: 0, exp: ACCESS_TOKEN_SECONDS, sid: 'session_test' }))}.${n}`;

type Grant = Record<string, string>;

/** A browser on `href` with a fake WorkOS API. `fail` makes the next refresh answer with that status. */
function browser(href: string) {
  vi.stubEnv('VITE_VERCEL_ENV', 'preview');
  const location = new URL(href);
  const sessionStorage = storage();
  const localStorage = storage();
  const history = { replaceState: vi.fn((_: unknown, __: string, url: URL) => void (location.href = String(url))) };
  vi.stubGlobal('location', location);
  vi.stubGlobal('sessionStorage', sessionStorage);
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { location, sessionStorage, localStorage, history, origin: location.origin });
  vi.stubGlobal('document', { cookie: '' });
  vi.stubGlobal('navigator', { locks: { request: (_: string, _opts: unknown, run: () => unknown) => run() } });

  const api = { grants: [] as Grant[], fail: 0 };
  vi.stubGlobal('fetch', (url: string | URL, init: RequestInit) => {
    expect(String(url)).toBe('https://api.workos.com/user_management/authenticate');
    // Tokens, never cookies: the refresh token travels in the body.
    expect(init.credentials).not.toBe('include');
    const grant = JSON.parse(init.body as string) as Grant;
    api.grants.push(grant);
    if (grant.grant_type === 'refresh_token' && api.fail) {
      const status = api.fail;
      api.fail = 0;
      return Promise.resolve(Response.json({ error: 'invalid_grant', error_description: 'expired' }, { status }));
    }
    const n = api.grants.length;
    return Promise.resolve(
      Response.json({
        user: { id: 'user_test', email: 'test@example.org', first_name: 'Test' },
        access_token: token(n),
        refresh_token: `refresh-${n}`,
      }),
    );
  });
  const navigate = (next: string) => (location.href = next);
  return { location, sessionStorage, localStorage, api, navigate };
}

/** Sign in all the way through the PKCE redirect; returns the signed-in client. */
async function signIn(b: ReturnType<typeof browser>, onChange = vi.fn()) {
  const start = await createWebAuth('client_test', vi.fn());
  const url = new URL(await signInUrl(start, null));
  start.dispose();
  b.navigate(`https://preview.example.org/auth/callback?code=login-code&state=${url.searchParams.get('state') ?? ''}`);
  return createWebAuth('client_test', onChange);
}

test('production uses the shared website origin', () => {
  vi.stubEnv('VITE_VERCEL_ENV', 'production');
  expect(webOrigin()).toBe(SITE_ORIGIN);
});

test('the sign-in URL is a PKCE request back to this origin; Apple and Google skip the chooser', async () => {
  browser('https://preview.example.org/auth/sign-in');
  const client = await createWebAuth('client_test', vi.fn());
  for (const [choice, provider] of [
    ['apple', 'AppleOAuth'],
    ['google', 'GoogleOAuth'],
    ['unknown', 'authkit'],
    [null, 'authkit'],
  ] as const) {
    const { searchParams } = new URL(await signInUrl(client, choice));
    expect(searchParams.get('client_id')).toBe('client_test');
    expect(searchParams.get('redirect_uri')).toBe('https://preview.example.org/auth/callback');
    expect(searchParams.get('response_type')).toBe('code');
    expect(searchParams.get('provider')).toBe(provider);
    expect(searchParams.get('code_challenge_method')).toBe('S256');
    expect(searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
  }
  client.dispose();
});

test('the callback exchanges the code with the verifier that made the challenge, then cleans the URL', async () => {
  const b = browser('https://preview.example.org/auth/sign-in');
  const start = await createWebAuth('client_test', vi.fn());
  const challenge = new URL(await signInUrl(start, 'google')).searchParams.get('code_challenge');
  start.dispose();

  b.navigate('https://preview.example.org/auth/callback?code=login-code');
  const client = await createWebAuth('client_test', vi.fn());
  expect(b.api.grants).toEqual([
    expect.objectContaining({ grant_type: 'authorization_code', code: 'login-code', client_id: 'client_test' }),
  ]);
  const verifier = b.api.grants[0].code_verifier;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  expect(
    btoa(String.fromCharCode(...digest))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, ''),
  ).toBe(challenge);
  expect(client.getUser()).toMatchObject({ id: 'user_test', email: 'test@example.org' });
  // The verifier is single-use, and the code leaves the address bar.
  expect(b.sessionStorage.items.size).toBe(0);
  expect(b.location.searchParams.has('code')).toBe(false);
  // The refresh token is kept in localStorage, not a cookie, so it survives the Strava round trip.
  expect([...b.localStorage.items.values()]).toEqual(['refresh-1']);
  client.dispose();
});

test('a callback without the verifier this tab stored is refused (login CSRF)', async () => {
  const b = browser('https://preview.example.org/auth/callback?code=someone-elses-code');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const client = await createWebAuth('client_test', vi.fn());
  expect(b.api.grants).toEqual([]);
  expect(client.getUser()).toBeNull();
  expect(await convexToken(null, false)).toBeNull();
  client.dispose();
});

test('Convex gets the cached token, a refreshed one when forced, and a refreshed one once it expires', async () => {
  const b = browser('https://preview.example.org/auth/sign-in');
  const client = await signIn(b);
  expect(await convexToken(client, false)).toBe(token(1));
  expect(b.api.grants).toHaveLength(1);

  expect(await convexToken(client, true)).toBe(token(2));
  expect(b.api.grants[1]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });

  // Past expiry (less AuthKit's 10 s buffer) an unforced call refreshes too, with the rotated refresh token.
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + (ACCESS_TOKEN_SECONDS - 5) * 1000);
  expect(await convexToken(client, false)).toBe(token(3));
  expect(b.api.grants[2]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-2' });
  client.dispose();
});

test('AuthKit refreshes on its own before expiry and tells the app', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const b = browser('https://preview.example.org/auth/sign-in');
  const onChange = vi.fn();
  const client = await signIn(b, onChange);
  onChange.mockClear();
  await vi.advanceTimersByTimeAsync((ACCESS_TOKEN_SECONDS - 5) * 1000);
  expect(b.api.grants.at(-1)).toMatchObject({ grant_type: 'refresh_token' });
  expect(onChange).toHaveBeenCalled();
  expect(await convexToken(client, false)).toBe(token(b.api.grants.length));
  client.dispose();
});

test('a reload, or the return from Strava, restores the session from the refresh token and leaves Strava’s code alone', async () => {
  const b = browser('https://preview.example.org/auth/sign-in');
  (await signIn(b)).dispose();

  b.navigate('https://preview.example.org/auth/strava/callback?code=strava-code&state=strava-state&scope=read');
  const restored = await createWebAuth('client_test', vi.fn());
  expect(b.api.grants).toHaveLength(2);
  expect(b.api.grants[1]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });
  expect(restored.getUser()).toMatchObject({ id: 'user_test' });
  expect(await convexToken(restored, false)).toBe(token(2));
  expect(b.location.search).toBe('?code=strava-code&state=strava-state&scope=read');
  restored.dispose();
});

test('a refresh token WorkOS rejects signs out: no Convex token, nothing left stored, the app is told', async () => {
  const b = browser('https://preview.example.org/auth/sign-in');
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  const onChange = vi.fn();
  const client = await signIn(b, onChange);
  onChange.mockClear();

  b.api.fail = 400;
  expect(await convexToken(client, true)).toBeNull();
  expect(onChange).toHaveBeenCalled();
  expect(client.getUser()).toBeNull();
  expect(b.localStorage.items.size).toBe(0);
  client.dispose();

  // The next page load starts signed out without calling WorkOS.
  b.navigate('https://preview.example.org/');
  const next = await createWebAuth('client_test', vi.fn());
  expect(b.api.grants).toHaveLength(2);
  expect(next.getUser()).toBeNull();
  next.dispose();
});

test('a WorkOS outage keeps the session: Convex gets no token now, a later refresh works', async () => {
  const b = browser('https://preview.example.org/auth/sign-in');
  vi.spyOn(console, 'debug').mockImplementation(() => {});
  const client = await signIn(b);
  b.api.fail = 503;
  expect(await convexToken(client, true)).toBeNull();
  expect(b.localStorage.items.size).toBe(1);
  expect(await convexToken(client, true)).toBe(token(3));
  client.dispose();
});

test('no Convex token when signed out or when the token call throws', async () => {
  expect(await convexToken(null, false)).toBeNull();
  expect(await convexToken({ getAccessToken: vi.fn().mockRejectedValue(new Error('expired')) }, true)).toBeNull();
});
