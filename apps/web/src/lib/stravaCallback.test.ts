import { afterEach, expect, test, vi } from 'vite-plus/test';
import { SITE_ORIGIN } from './site';
import { finishConnect, stravaRedirectUri } from './stravaCallback';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('Strava returns to the client route: the public domain in production, the current origin elsewhere', () => {
  vi.stubGlobal('location', new URL('https://endou-git-app-spa.vercel.app/'));
  vi.stubEnv('VITE_VERCEL_ENV', 'production');
  expect(stravaRedirectUri()).toBe(`${SITE_ORIGIN}/auth/strava/callback`);
  vi.stubEnv('VITE_VERCEL_ENV', 'preview');
  expect(stravaRedirectUri()).toBe('https://endou-git-app-spa.vercel.app/auth/strava/callback');
});

test('forward the decoded strings exactly once and keep the masked account hint', async () => {
  const taken = { result: 'taken', email: 's•••@example.com' } as const;
  const complete = vi.fn().mockResolvedValue(taken);
  expect(await finishConnect('?code=a%2Bb%3D&state=0000123&scope=read%2Cactivity%3Aread', complete)).toEqual(taken);
  expect(complete).toHaveBeenCalledExactlyOnceWith({ code: 'a+b=', state: '0000123', scope: 'read,activity:read' });
});

test('Convex consumes the state even when the athlete declined activity access', async () => {
  const complete = vi.fn().mockResolvedValue({ result: 'scope' });
  expect(await finishConnect('?code=c&state=s', complete)).toEqual({ result: 'scope' });
  expect(complete).toHaveBeenCalledExactlyOnceWith({ code: 'c', state: 's', scope: '' });
});

test.each([
  ['?error=access_denied&code=c&state=s', 'denied'],
  ['?code=c', 'error'],
  ['?code=&state=s', 'error'],
  ['?code=c&state=s&state=t', 'error'],
  ['?code=c&code=d&state=s', 'error'],
  ['?code=c&state=s&scope=read&scope=activity:read', 'error'],
])('reject %s without exchanging a code', async (search, result) => {
  const complete = vi.fn();
  expect(await finishConnect(search, complete)).toEqual({ result });
  expect(complete).not.toHaveBeenCalled();
});

test('signed out and failed exchanges return a safe error', async () => {
  const search = '?code=c&state=s';
  expect(await finishConnect(search, null)).toEqual({ result: 'error' });
  expect(await finishConnect(search, vi.fn().mockRejectedValue(new Error('private')))).toEqual({ result: 'error' });
});
