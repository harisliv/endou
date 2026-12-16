import { createStart } from '@tanstack/react-start';
import { authkitMiddleware } from '@workos/authkit-tanstack-react-start';
import { SITE_ORIGIN } from './lib/site';

/**
 * AuthKit's middleware fails every request with a bare 500 ("HTTPError") unless its required settings are all
 * there: the client id, the redirect URI and a cookie password of at least 32 characters (the API key is
 * optional). Preview deployments may have only some of them. Without the full set the app loads signed out,
 * so `?demo` works there; sign-in doesn't.
 */
const env = typeof process === 'undefined' ? {} : process.env;
const workosConfigured =
  !!env.WORKOS_CLIENT_ID && !!env.WORKOS_REDIRECT_URI && (env.WORKOS_COOKIE_PASSWORD ?? '').length >= 32;

export const startInstance = createStart(() => {
  return {
    requestMiddleware: workosConfigured
      ? [
          // Production signs in on the public domain (site.json), whatever WORKOS_REDIRECT_URI still says.
          authkitMiddleware(env.VERCEL_ENV === 'production' ? { redirectUri: `${SITE_ORIGIN}/auth/callback` } : {}),
        ]
      : [],
  };
});
