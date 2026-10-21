// Connect Strava, step 2: Strava sends the athlete back here; Convex checks the state, exchanges the code
// and applies the linking rules as the signed-in user.

import { createFileRoute } from '@tanstack/react-router';
import { api } from '../../../../convex/_generated/api';
import { convexAsUser, redirectTo } from '../../../lib/convexServer';

export const Route = createFileRoute('/auth/strava/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('error')) return redirectTo('/?strava=denied');
        const convex = await convexAsUser();
        if (!convex) return redirectTo('/?strava=error');
        try {
          const outcome = await convex.action(api.strava.completeConnect, {
            code: params.get('code') ?? '',
            state: params.get('state') ?? '',
            scope: params.get('scope') ?? '',
          });
          const result =
            outcome.result === 'reconnected' || outcome.result === 'replaced' ? 'connected' : outcome.result;
          const res = redirectTo(`/?strava=${result}`);
          // The masked email of the account that has this athlete, for the notice; kept out of the URL.
          if (outcome.result === 'taken') {
            res.headers.append(
              'Set-Cookie',
              `strava_taken=${encodeURIComponent(outcome.email)}; Path=/; Max-Age=60; SameSite=Lax`,
            );
          }
          return res;
        } catch {
          return redirectTo('/?strava=error');
        }
      },
    },
  },
});
