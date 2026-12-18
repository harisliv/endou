// Who is here and where their activities come from: signed out (start screen), signed in without Strava
// (Connect Strava step) or connected (activities through Convex). Dev's ?demo (and a preview link's) swaps in the made-up activities.

import { isNativeApp } from '../lib/native/plugin';
import { stravaRedirectUri } from '../lib/stravaCallback';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useAction, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { StravaStreams } from '@endou/core/strava/types';
import { api } from '../../convex/_generated/api';
import type { Session } from './App';
import { demo, useAuth } from './auth';
import { demoFeed, type ActivityFeed } from './feed';
import { ConnectStrava, StartScreen } from './Gate';
import { openMeteoWeather } from './useWeather';

const STRAVA_NOTICES: Record<string, string> = {
  denied: 'Strava connection was cancelled.',
  scope: 'Allow access to your activities on the Strava screen to use them here.',
  error: 'Could not connect to Strava. Try again.',
  different:
    'That is a different Strava account from the one connected. Use “Connect a different Strava account” in the account menu to switch.',
};

/** Consume the callback result once, including any masked email, without cookies or query parameters. */
function useConnectNotice() {
  const outcome = useLocation({ select: (location) => location.state.strava });
  const navigate = useNavigate();
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!outcome) return;
    void navigate({ to: '/', replace: true, state: {} });
    const { result } = outcome;
    if (result === 'connected' || result === 'reconnected' || result === 'replaced') {
      toast.success('Strava connected.');
      return;
    }
    const message =
      result === 'taken'
        ? `This Strava account is connected to another endou account (${outcome.email}). Sign in with that one, or disconnect it there first.`
        : STRAVA_NOTICES[result];
    setNotice(message);
  }, [outcome, navigate]);
  return notice;
}

/** Convex wraps errors thrown in functions; the athlete should see just the message. */
const plain = <T,>(p: Promise<T>): Promise<T> =>
  p.catch((e: unknown) => {
    throw e instanceof ConvexError ? new Error(String(e.data)) : e;
  });

export function useSession(): Session {
  const { user, client } = useAuth();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const router = useRouter();
  const signOut = async () => {
    try {
      // Clears the tokens, then (on the website) ends the WorkOS session and comes back to the start screen.
      await client?.signOut();
    } catch {
      // No access token in memory (the session already ended): just start over signed out.
      location.assign('/');
    }
  };
  const begin = useMutation(api.strava.beginConnect);
  const ensure = useMutation(api.users.ensure);
  const strava = useQuery(api.strava.me, isAuthenticated ? {} : 'skip');
  const list = useAction(api.strava.activities);
  const streams = useAction(api.strava.streams);
  const coverPhoto = useAction(api.strava.coverPhoto);
  const disconnect = useAction(api.strava.disconnect);
  const deleteAccount = useAction(api.users.deleteAccount);
  const notice = useConnectNotice();

  // The users row is created on the first authenticated call.
  useEffect(() => {
    if (isAuthenticated) void ensure();
  }, [isAuthenticated, ensure]);

  const connect = async (replace = false) => {
    try {
      await ensure();
      const url = await begin({ redirectUri: stravaRedirectUri(), replace });
      if (!isNativeApp()) return location.assign(url);
      // The apps open Strava in the system sheet and come back to the same callback route.
      const { openStravaInApp } = await import('../lib/native/app');
      await router.navigate({ href: await openStravaInApp(url), replace: true });
    } catch {
      toast.error(STRAVA_NOTICES.error);
    }
  };

  const connected = !!strava?.connected;
  const feed = useMemo<ActivityFeed | null>(
    () =>
      connected
        ? {
            list: (page) => plain(list({ page })),
            streams: (id) => plain(streams({ id })).then((s) => JSON.parse(s) as StravaStreams),
            weather: openMeteoWeather,
            cover: (id) => plain(coverPhoto({ id })).then((c) => c && new Blob([c.bytes], { type: c.type })),
          }
        : null,
    [connected, list, streams, coverPhoto],
  );

  // A failed replacement leaves the original feed visible, so the gate cannot display its notice.
  useEffect(() => {
    if (notice && !isLoading && (connected || !isAuthenticated)) toast.error(notice);
  }, [notice, connected, isAuthenticated, isLoading]);

  if (demo) {
    return {
      account: { name: 'Demo athlete', email: 'demo@endou.app' },
      strava: { name: 'Demo athlete' },
      feed: demoFeed,
      gate: null,
      actions: {},
    };
  }

  const account = user ? { name: [user.firstName, user.lastName].filter(Boolean).join(' '), email: user.email } : null;
  return {
    account,
    strava: connected ? { name: strava.athleteName ?? 'Strava athlete' } : null,
    feed,
    gate: isLoading ? null : !isAuthenticated ? (
      <StartScreen />
    ) : strava === undefined ? null : (
      <ConnectStrava notice={notice} onConnect={() => void connect()} />
    ),
    actions: user
      ? {
          onSignOut: () => void signOut(),
          onDisconnect: async () => {
            await disconnect();
            // Strava API Policy 2.5: confirm the deletion to the athlete in writing.
            toast.success('Disconnected. Your Strava access is revoked and the connection deleted.');
          },
          onReplaceStrava: () => void connect(true),
          onDeleteAccount: async () => {
            await deleteAccount();
            toast.success('Your endou account and everything in it are deleted.');
            void signOut();
          },
        }
      : {},
  };
}
