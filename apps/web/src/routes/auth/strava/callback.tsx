import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useAction, useConvexAuth } from 'convex/react';
import { useEffect, useRef } from 'react';
import { api } from '../../../../convex/_generated/api';
import { finishConnect, type ConnectNotice } from '../../../lib/stravaCallback';

declare module '@tanstack/react-router' {
  interface HistoryState {
    strava?: ConnectNotice;
  }
}

export const Route = createFileRoute('/auth/strava/callback')({ component: Callback });

function Callback() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const complete = useAction(api.strava.completeConnect);
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    if (isLoading || started.current) return;
    started.current = true;
    // Keep opaque OAuth parameters as strings, and the masked account hint out of the URL.
    void finishConnect(location.search, isAuthenticated ? complete : null).then((strava) =>
      navigate({ to: '/', replace: true, state: { strava } }),
    );
  }, [isLoading, isAuthenticated, complete, navigate]);

  return <p className="p-6">Connecting Strava…</p>;
}
