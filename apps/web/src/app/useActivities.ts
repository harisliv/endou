// The athlete's activities, newest first and loaded a page at a time. Kept by the app rather than the list, so the
// screen after an export can open the previous activity without asking Strava again.

import type { StravaActivity } from '@endou/core/strava/types';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ActivityFeed } from './feed';

/** Long enough to see that a refresh ran, and to stop waiting for a connection that is gone. */
const REFRESH_MIN_MS = 700;
const REFRESH_MAX_MS = 20_000;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function useActivities(feed: ActivityFeed | null) {
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Answers for an earlier feed (before a sign-out or a new account) are thrown away.
  const feedRef = useRef(feed);

  const loadPage = async (next: number): Promise<StravaActivity[]> => {
    if (!feed) return [];
    setBusy(true);
    setError(null);
    try {
      const res = await feed.list(next);
      if (feedRef.current !== feed) return [];
      setActivities((prev) => (next === 1 ? res.activities : [...prev, ...res.activities]));
      setHasMore(res.hasMore);
      setPage(next);
      return res.activities;
    } catch (e) {
      if (feedRef.current === feed) setError(e instanceof Error ? e.message : String(e));
      return [];
    } finally {
      if (feedRef.current === feed) setBusy(false);
    }
  };

  /**
   * Asks Strava for the newest page again, for the athlete who has just finished an activity. The list stays on screen
   * meanwhile. False when another read is still running.
   */
  const refresh = (): boolean => {
    if (!feed || busy) return false;
    const newest = async () => {
      // Convex would wait for the connection to come back.
      if (!navigator.onLine) throw new Error('You’re offline. Refresh again once you’re connected.');
      return Promise.race([
        feed.list(1),
        wait(REFRESH_MAX_MS).then(() => {
          throw new Error('Strava is taking too long. Refresh again in a moment.');
        }),
      ]);
    };
    setBusy(true);
    setRefreshing(true);
    void Promise.allSettled([newest(), wait(REFRESH_MIN_MS)]).then(([res]) => {
      if (feedRef.current !== feed) return;
      setBusy(false);
      setRefreshing(false);
      if (res.status === 'rejected') {
        toast.error(res.reason instanceof Error ? res.reason.message : String(res.reason));
        return;
      }
      const { activities: found, hasMore: more } = res.value;
      setError(null);
      // With nothing new or gone the pages after it still follow on; otherwise they have all shifted.
      if (page > 1 && found.length && found.every((a, i) => activities[i]?.id === a.id)) {
        setActivities([...found, ...activities.slice(found.length)]);
      } else {
        setActivities(found);
        setHasMore(more);
        setPage(1);
      }
    });
    return true;
  };

  // Loaded once per feed, so going back to the list never refetches (Strava's quota is shared by everyone).
  useEffect(() => {
    feedRef.current = feed;
    setActivities([]);
    setHasMore(false);
    setBusy(false);
    setRefreshing(false);
    setError(null);
    void loadPage(1);
    // A new feed (sign-in, sign-out) starts the list over.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [feed]);

  return {
    activities,
    hasMore,
    busy,
    refreshing,
    error,
    refresh,
    loadMore: () => loadPage(page + 1),
    /** The activity before these ones; 'more' when it is on a page not loaded yet, null when there is none. */
    previousOf: (ids: number[]): StravaActivity | 'more' | null => {
      const last = activities.findLastIndex((a) => ids.includes(a.id));
      if (last < 0) return null;
      return activities[last + 1] ?? (hasMore ? 'more' : null);
    },
  };
}

export type Activities = ReturnType<typeof useActivities>;
