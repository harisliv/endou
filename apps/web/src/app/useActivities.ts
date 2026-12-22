// The athlete's activities, newest first and loaded a page at a time. Kept by the app rather than the list, so the
// screen after an export can open the previous activity without asking Strava again.

import type { StravaActivity } from '@endou/core/strava/types';
import { useEffect, useRef, useState } from 'react';
import type { ActivityFeed } from './feed';

export function useActivities(feed: ActivityFeed | null) {
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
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

  // Loaded once per feed, so going back to the list never refetches (Strava's quota is shared by everyone).
  useEffect(() => {
    feedRef.current = feed;
    setActivities([]);
    setHasMore(false);
    setBusy(false);
    setError(null);
    void loadPage(1);
    // A new feed (sign-in, sign-out) starts the list over.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [feed]);

  return {
    activities,
    hasMore,
    busy,
    error,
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
