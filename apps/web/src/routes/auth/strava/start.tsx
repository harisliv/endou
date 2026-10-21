// Connect Strava, step 1: a state bound to this user in Convex, then Strava's consent screen.

import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../../../convex/_generated/api';
import { convexAsUser, redirectTo } from '../../../lib/convexServer';

export const Route = createFileRoute('/auth/strava/start')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const convex = await convexAsUser();
        if (!convex) return redirectTo('/auth/sign-in');
        await convex.mutation(api.users.ensure, {});
        const url = new URL(request.url);
        const authorize = await convex.mutation(api.strava.beginConnect, {
          // Strava only redirects to its registered callback domain, which is where the WorkOS cookie lives too.
          redirectUri: `${url.origin}/auth/strava/callback`,
          replace: url.searchParams.get('replace') === '1' || undefined,
        });
        return redirectTo(authorize);
      },
    },
  },
});
