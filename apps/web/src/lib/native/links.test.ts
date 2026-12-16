import { expect, test } from 'vite-plus/test';
import { appSignInRedirect, appStravaRedirect, routeForLink, stravaCallbackRoute } from './links';

const D = 'endou.vercel.app';

test('the app links use the endou scheme with the callback domain as host', () => {
  expect(appSignInRedirect(D)).toBe('endou://endou.vercel.app/auth/callback');
  expect(appStravaRedirect('endou.app')).toBe('endou://endou.app/auth/strava/callback');
});

test('links that open the app lead to an in-app route, and only ours', () => {
  expect(routeForLink(`endou://${D}/?demo`, D)).toBe('/?demo');
  expect(routeForLink(`endou://${D}/auth/strava/callback?code=a&state=b&scope=read`, D)).toBe(
    '/auth/strava/callback?code=a&state=b&scope=read',
  );
  // The universal link / App Link alternative lands on the same route.
  expect(routeForLink(`https://${D}/auth/strava/app-callback?code=a&state=b`, D)).toBe(
    '/auth/strava/callback?code=a&state=b',
  );
  // WorkOS's code is for the sign-in sheet that waits for it, never for a route.
  expect(routeForLink(`endou://${D}/auth/callback?code=a&state=b`, D)).toBeNull();
  expect(routeForLink('endou://evil.example/?demo', D)).toBeNull();
  expect(routeForLink(`other://${D}/`, D)).toBeNull();
  expect(routeForLink('not a url', D)).toBeNull();
});

test('a Strava sheet result keeps its parameters for the callback route', () => {
  expect(stravaCallbackRoute(`endou://${D}/auth/strava/callback?state=s&code=c&scope=read,activity:read`)).toBe(
    '/auth/strava/callback?state=s&code=c&scope=read,activity:read',
  );
  expect(stravaCallbackRoute(`endou://${D}/auth/strava/callback?error=access_denied&state=s`)).toBe(
    '/auth/strava/callback?error=access_denied&state=s',
  );
});
