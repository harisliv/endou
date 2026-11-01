import { createStart } from '@tanstack/react-start';
import { authkitMiddleware } from '@workos/authkit-tanstack-react-start';

/**
 * AuthKit's middleware fails every request with a bare 500 when the WorkOS settings are missing, as they are on
 * preview deployments. Without them the app still loads, signed out, so `?demo` works there; sign-in doesn't.
 */
const workosConfigured =
  typeof process !== 'undefined' &&
  !!process.env.WORKOS_CLIENT_ID &&
  !!process.env.WORKOS_API_KEY &&
  !!process.env.WORKOS_COOKIE_PASSWORD;

export const startInstance = createStart(() => {
  return {
    requestMiddleware: workosConfigured ? [authkitMiddleware()] : [],
  };
});
