// The apps' sign-in (PKCE in the system sheet, refresh token in the Keychain) against a fake plugin and a
// fake WorkOS that checks the PKCE proof and rotates refresh tokens the way WorkOS does.
import { expect, test } from 'vite-plus/test';
import { authorizeUrl, createAppAuth, jwtExpiry, pkceChallenge, REFRESH_KEY, SignInError } from './appAuth';
import type { AuthSessionOptions, EndouNative } from './plugin';

const API = 'https://api.workos.test';
const REDIRECT = 'endou://endou.vercel.app/auth/callback';
const jwt = (exp: number) => `e30.${btoa(JSON.stringify({ exp, sid: 's' })).replace(/=+$/, '')}.sig`;

function fakeDevice() {
  const secrets = new Map<string, string>();
  const sessions: AuthSessionOptions[] = [];
  let answer: (url: string) => string | Error = () => new Error('no sheet');
  const native: EndouNative = {
    openAuthSession: async (o) => {
      sessions.push(o);
      const r = answer(o.url);
      if (r instanceof Error) throw r;
      return { url: r };
    },
    getSecret: async ({ key }) => ({ value: secrets.get(key) ?? null }),
    setSecret: async ({ key, value }) => void secrets.set(key, value),
    removeSecret: async ({ key }) => void secrets.delete(key),
  };
  return { native, secrets, sessions, sheet: (f: typeof answer) => (answer = f) };
}

function fakeWorkOS(now: () => number) {
  const challenges = new Map<string, string>();
  const live = new Set<string>();
  const calls: Record<string, string>[] = [];
  let n = 0;
  let down = 0;
  const issue = () => {
    const refresh = `refresh-${++n}`;
    live.add(refresh);
    return {
      status: 200,
      data: {
        user: { id: 'user_1', email: 'a@example.org', first_name: 'Ann', last_name: null },
        access_token: jwt(Math.floor(now() / 1000) + 300),
        refresh_token: refresh,
      },
    };
  };
  return {
    calls,
    live,
    challenges,
    outage: (times: number) => (down = times),
    /** What the sign-in page does: remember the challenge, send the code back to the app. */
    authorize(url: string) {
      const u = new URL(url);
      expect(u.origin + u.pathname).toBe(`${API}/user_management/authorize`);
      expect(u.searchParams.get('code_challenge_method')).toBe('S256');
      expect(u.searchParams.get('redirect_uri')).toBe(REDIRECT);
      const code = `code-${challenges.size + 1}`;
      challenges.set(code, u.searchParams.get('code_challenge')!);
      return `${REDIRECT}?code=${code}&state=${u.searchParams.get('state')}`;
    },
    http: async (url: string, body: Record<string, string>) => {
      expect(url).toBe(`${API}/user_management/authenticate`);
      calls.push(body);
      if (down) {
        down--;
        throw new Error('offline');
      }
      if (body.grant_type === 'authorization_code') {
        const challenge = challenges.get(body.code);
        challenges.delete(body.code);
        if (!challenge || (await pkceChallenge(body.code_verifier)) !== challenge)
          return { status: 400, data: { error: 'invalid_grant' } };
        return issue();
      }
      // Rotation: each refresh token works once.
      if (!live.delete(body.refresh_token)) return { status: 400, data: { error: 'invalid_grant' } };
      return issue();
    },
  };
}

function setup() {
  let clock = 1_000_000_000_000;
  const device = fakeDevice();
  const api = fakeWorkOS(() => clock);
  let changes = 0;
  const make = () =>
    createAppAuth({
      clientId: 'client_test',
      apiOrigin: API,
      redirectUri: REDIRECT,
      native: device.native,
      http: api.http,
      now: () => clock,
      onChange: () => changes++,
    });
  return { device, api, make, tick: (ms: number) => (clock += ms), changes: () => changes };
}

test('signs in with PKCE in the system sheet and keeps only the refresh token, in the Keychain', async () => {
  const { device, api, make, changes } = setup();
  device.sheet((url) => api.authorize(url));
  const auth = make();
  const user = await auth.signIn();
  expect(user).toMatchObject({ id: 'user_1', email: 'a@example.org', firstName: 'Ann', lastName: null });
  expect(device.sessions[0]).toMatchObject({ callbackScheme: 'endou', ephemeral: true });
  expect(api.calls[0]).toMatchObject({ grant_type: 'authorization_code', client_id: 'client_test', code: 'code-1' });
  expect(device.secrets.get(REFRESH_KEY)).toBe('refresh-1');
  expect(jwtExpiry(await auth.getAccessToken())).toBeGreaterThan(0);
  expect(api.calls).toHaveLength(1);
  expect(changes()).toBe(1);
});

test('a new launch restores the session from the Keychain, and refreshes rotate the stored token', async () => {
  const { device, api, make, tick } = setup();
  device.sheet((url) => api.authorize(url));
  await make().signIn();

  const relaunched = make();
  await relaunched.init();
  expect(relaunched.getUser()?.id).toBe('user_1');
  expect(device.secrets.get(REFRESH_KEY)).toBe('refresh-2');

  const first = await relaunched.getAccessToken();
  tick(250_000); // within a minute of expiry
  const [a, b] = await Promise.all([relaunched.getAccessToken(), relaunched.getAccessToken()]);
  expect(a).toBe(b);
  expect(a).not.toBe(first);
  // One refresh for the two callers: a second would have used a dead token and ended the session.
  expect(api.calls.filter((c) => c.grant_type === 'refresh_token')).toHaveLength(2);
  expect(device.secrets.get(REFRESH_KEY)).toBe('refresh-3');
});

test('the PKCE proof and the state are checked', async () => {
  const { device, api, make } = setup();
  // A callback for another sign-in (a different state) is refused before any code exchange.
  device.sheet((url) => api.authorize(url).replace(/state=[^&]+/, 'state=forged'));
  await expect(make().signIn()).rejects.toMatchObject({ reason: 'state' });
  expect(api.calls).toHaveLength(0);

  // A code issued to another sign-in (another app holding the scheme) can't be exchanged without its verifier.
  api.challenges.set('code-elsewhere', await pkceChallenge('someone-elses-verifier'));
  device.sheet((url) => `${REDIRECT}?code=code-elsewhere&state=${new URL(url).searchParams.get('state')}`);
  await expect(make().signIn()).rejects.toMatchObject({ reason: 'exchange' });
  expect(api.calls).toHaveLength(1);
});

test('closing the sheet or denying leaves the athlete signed out', async () => {
  const { device, api, make } = setup();
  device.sheet(() => Object.assign(new Error('closed'), { code: 'CANCELLED' }));
  const auth = make();
  const err = await auth.signIn().catch((e: unknown) => e);
  expect(err).toBeInstanceOf(SignInError);
  expect(err).toMatchObject({ reason: 'cancelled' });
  device.sheet((url) => `${REDIRECT}?error=access_denied&state=${new URL(url).searchParams.get('state')}`);
  await expect(auth.signIn()).rejects.toMatchObject({ reason: 'denied' });
  expect(auth.getUser()).toBeNull();
  expect(api.calls).toHaveLength(0);
});

test('offline keeps the session; a revoked refresh token ends it', async () => {
  const { device, api, make, changes } = setup();
  device.sheet((url) => api.authorize(url));
  const auth = make();
  await auth.signIn();

  api.outage(1);
  await expect(auth.getAccessToken({ forceRefresh: true })).rejects.toMatchObject({ reason: 'network' });
  expect(device.secrets.get(REFRESH_KEY)).toBe('refresh-1');
  expect(auth.getUser()).not.toBeNull();

  api.live.clear(); // revoked at WorkOS
  await expect(auth.getAccessToken({ forceRefresh: true })).rejects.toMatchObject({ reason: 'denied' });
  expect(device.secrets.has(REFRESH_KEY)).toBe(false);
  expect(auth.getUser()).toBeNull();
  expect(changes()).toBe(2);
});

test('sign-out forgets the session on the device', async () => {
  const { device, api, make } = setup();
  device.sheet((url) => api.authorize(url));
  const auth = make();
  await auth.signIn();
  await auth.signOut();
  expect(device.secrets.size).toBe(0);
  expect(auth.getUser()).toBeNull();
  await expect(auth.getAccessToken()).rejects.toBeInstanceOf(SignInError);
  const relaunched = make();
  await relaunched.init();
  expect(relaunched.getUser()).toBeNull();
});

test('Apple and Google skip the chooser, as on the website', () => {
  const pkce = { challenge: 'c', state: 's' };
  const o = { apiOrigin: API, clientId: 'client_test', redirectUri: REDIRECT };
  const chooser = new URL(authorizeUrl(o, pkce, null)).searchParams;
  expect(chooser.get('provider')).toBe('authkit');
  expect(chooser.get('screen_hint')).toBe('sign-in');
  const apple = new URL(authorizeUrl(o, pkce, 'apple')).searchParams;
  expect(apple.get('provider')).toBe('AppleOAuth');
  expect(apple.has('screen_hint')).toBe(false);
  expect(new URL(authorizeUrl(o, pkce, 'google')).searchParams.get('provider')).toBe('GoogleOAuth');
});
