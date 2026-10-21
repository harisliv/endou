// Server routes call Convex as the signed-in user, with the WorkOS access token from the session cookie.

import { getAuth } from '@workos/authkit-tanstack-react-start';
import { ConvexHttpClient } from 'convex/browser';

export async function convexAsUser(): Promise<ConvexHttpClient | null> {
  const auth = await getAuth();
  if (!auth.user) return null;
  const client = new ConvexHttpClient(import.meta.env.VITE_CONVEX_URL);
  client.setAuth(auth.accessToken);
  return client;
}

export const redirectTo = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });
