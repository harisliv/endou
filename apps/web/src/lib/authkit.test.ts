import { afterEach, expect, test, vi } from 'vite-plus/test';
import { convexToken, createWebAuth, signInUrl } from './authkit';
import { SITE_ORIGIN, webOrigin } from './site';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function storage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  };
}

test('production uses the shared website origin', () => {
  vi.stubEnv('VITE_VERCEL_ENV', 'production');
  expect(webOrigin()).toBe(SITE_ORIGIN);
});

test('AuthKit exchanges PKCE, refreshes for Convex and restores tokens on a Strava return without cookies', async () => {
  vi.stubEnv('VITE_VERCEL_ENV', 'preview');
  const location = new URL('https://preview.example.org/auth/sign-in');
  const sessionStorage = storage();
  const localStorage = storage();
  vi.stubGlobal('location', location);
  vi.stubGlobal('sessionStorage', sessionStorage);
  vi.stubGlobal('window', { location, sessionStorage, localStorage, history: { replaceState: vi.fn() } });
  vi.stubGlobal('document', { cookie: '' });
  vi.stubGlobal('navigator', { locks: { request: (_: string, _opts: unknown, run: () => void) => run() } });

  const grants: Record<string, string>[] = [];
  const token = (n: number) => `e30.${btoa(JSON.stringify({ exp: 3600, iat: 0, sid: 's' }))}.${n}`;
  vi.stubGlobal('fetch', (_url: URL, init: RequestInit) => {
    expect(init.credentials).not.toBe('include');
    grants.push(JSON.parse(String(init.body)));
    return Promise.resolve(
      Response.json({
        user: { id: 'user_test', email: 'test@example.org' },
        access_token: token(grants.length),
        refresh_token: 'refresh-' + grants.length,
      }),
    );
  });

  const signIn = await createWebAuth('client_test', vi.fn());
  for (const [choice, provider] of [
    ['apple', 'AppleOAuth'],
    ['google', 'GoogleOAuth'],
    ['unknown', 'authkit'],
  ]) {
    const { searchParams } = new URL(await signInUrl(signIn, choice));
    expect(searchParams.get('redirect_uri')).toBe('https://preview.example.org/auth/callback');
    expect(searchParams.get('provider')).toBe(provider);
    expect(searchParams.get('code_challenge_method')).toBe('S256');
    expect(searchParams.get('code_challenge')).toBeTruthy();
  }
  signIn.dispose();

  location.href = 'https://preview.example.org/auth/callback?code=login';
  const client = await createWebAuth('client_test', vi.fn());
  expect(grants).toEqual([
    expect.objectContaining({ grant_type: 'authorization_code', code: 'login', code_verifier: expect.any(String) }),
  ]);
  expect(await convexToken(client, false)).toBe(token(1));
  expect(await convexToken(client, true)).toBe(token(2));
  expect(grants[1]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-1' });
  client.dispose();

  location.href = 'https://preview.example.org/auth/strava/callback?code=strava&state=123';
  const restored = await createWebAuth('client_test', vi.fn());
  expect(grants[2]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'refresh-2' });
  expect(await convexToken(restored, false)).toBe(token(3));
  expect(location.searchParams.get('code')).toBe('strava');
  restored.dispose();
});

test('no Convex token when signed out or refresh fails', async () => {
  expect(await convexToken(null, false)).toBeNull();
  expect(await convexToken({ getAccessToken: vi.fn().mockRejectedValue(new Error('expired')) }, true)).toBeNull();
});
