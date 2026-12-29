// Who is here and where their activities come from: signed out (start screen), signed in without Strava
// (Connect Strava step) or connected (activities through Convex). Dev's ?demo (and a preview link's) swaps in the made-up activities.

import { useAuth } from '@workos/authkit-tanstack-react-start/client';
import { useAction, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ProgressActivity, StravaStreams } from '@endou/core/strava/types';
import { api } from '../../convex/_generated/api';
import type { Session } from './App';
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

/** Reads and clears the ?strava= result of the Connect Strava callback. */
function useConnectNotice(): string | null {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get('strava');
    if (!result) return;
    params.delete('strava');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
    if (result === 'connected') {
      toast.success('Strava connected.');
      return;
    }
    if (result === 'taken') {
      const match = document.cookie.match(/(?:^|; )strava_taken=([^;]*)/);
      document.cookie = 'strava_taken=; Path=/; Max-Age=0';
      const account = match ? ` (${decodeURIComponent(match[1])})` : '';
      setNotice(
        `This Strava account is connected to another endou account${account}. Sign in with that one, or disconnect it there first.`,
      );
      return;
    }
    setNotice(STRAVA_NOTICES[result] ?? STRAVA_NOTICES.error);
  }, []);
  return notice;
}

/** Convex wraps errors thrown in functions; the athlete should see just the message. */
const plain = <T,>(p: Promise<T>): Promise<T> =>
  p.catch((e: unknown) => {
    throw e instanceof ConvexError ? new Error(String(e.data)) : e;
  });

/** ?demo works in dev and on Vercel preview links, so unreleased stories can be tried there; never in production. */
const DEMO_ALLOWED = import.meta.env.DEV || import.meta.env.VITE_VERCEL_ENV === 'preview';

export function useSession(): Session {
  const demo = DEMO_ALLOWED && new URLSearchParams(location.search).has('demo');
  const { user, signOut } = useAuth();
  const { isAuthenticated } = useConvexAuth();
  const ensure = useMutation(api.users.ensure);
  const strava = useQuery(api.strava.me, isAuthenticated ? {} : 'skip');
  const list = useAction(api.strava.activities);
  const streams = useAction(api.strava.streams);
  const progress = useAction(api.strava.progress);
  const coverPhoto = useAction(api.strava.coverPhoto);
  const disconnect = useAction(api.strava.disconnect);
  const deleteAccount = useAction(api.users.deleteAccount);
  const notice = useConnectNotice();

  // The users row is created on the first authenticated call.
  useEffect(() => {
    if (isAuthenticated) void ensure();
  }, [isAuthenticated, ensure]);

  const connected = !!strava?.connected;
  const feed = useMemo<ActivityFeed | null>(
    () =>
      connected
        ? {
            list: (page) => plain(list({ page })),
            streams: (id) => plain(streams({ id })).then((s) => JSON.parse(s) as StravaStreams),
            progress: async (from, to) => {
              const all: ProgressActivity[] = [];
              for (let page = 1; ; page++) {
                const res = await plain(progress({ from, to, page }));
                all.push(...res.activities);
                if (!res.hasMore) return all;
              }
            },
            weather: openMeteoWeather,
            cover: (id) => plain(coverPhoto({ id })).then((c) => c && new Blob([c.bytes], { type: c.type })),
          }
        : null,
    [connected, list, streams, progress, coverPhoto],
  );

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
    gate: !user ? <StartScreen /> : strava === undefined ? null : <ConnectStrava notice={notice} />,
    actions: user
      ? {
          onSignOut: () => void signOut(),
          onDisconnect: async () => {
            await disconnect();
            // Strava API Policy 2.5: confirm the deletion to the athlete in writing.
            toast.success('Disconnected. Your Strava access is revoked and the connection deleted.');
          },
          onReplaceStrava: () => location.assign('/auth/strava/start?replace=1'),
          onDeleteAccount: async () => {
            await deleteAccount();
            toast.success('Your endou account and everything in it are deleted.');
            await signOut();
          },
        }
      : {},
  };
}
