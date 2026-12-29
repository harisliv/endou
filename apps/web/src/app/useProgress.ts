// What the Progress page shows: the period, the sport, the style and the activities behind them. Kept by the app, so
// leaving the page and coming back rarely asks Strava again: months are asked for three at a time and only once, except
// the latest one, which may have a new activity by the next visit.

import {
  addDays,
  MAX_SLOTS,
  missingMonths,
  monthStart,
  movePeriod,
  periodAt,
  PROGRESS_STYLES,
  progressActivities,
  progressLayout,
  progressSportOf,
  SPORT_STYLE,
  stepPeriod,
  type Period,
  type PeriodUnit,
  type ProgressSport,
} from '@endou/core/story/progress';
import type { ProgressActivity, StravaActivity } from '@endou/core/strava/types';
import { useEffect, useMemo, useState } from 'react';
import type { ActivityFeed } from './feed';

/** Stepping quickly through months only asks for the one it stops on. */
const SETTLE_MS = 350;

/** A month loaded before it was over is asked for again on a visit this long after. */
const FRESH_MS = 5 * 60_000;

function today(d = new Date()): string {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
}

type Loaded = {
  feed: ActivityFeed | null;
  /** When each month was loaded. */
  months: ReadonlyMap<string, number>;
  activities: ProgressActivity[];
};
const nothing = (feed: ActivityFeed | null): Loaded => ({ feed, months: new Map(), activities: [] });

export function useProgress(feed: ActivityFeed | null, open: boolean, recent: StravaActivity[]) {
  const [unit, setUnitState] = useState<PeriodUnit>('month');
  const [period, setPeriodState] = useState<Period>(() => periodAt('month', today()));
  const [picked, setPicked] = useState<ProgressSport | null>(null);
  const [styles, setStyles] = useState<Partial<Record<ProgressSport, string>>>({});
  const [loaded, setLoaded] = useState(() => nothing(feed));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opens on the sport done last.
  const sport = picked ?? recent.map((a) => progressSportOf(a.sportType)).find((s) => s !== null) ?? 'run';
  // Another account's activities are never shown.
  const { months, activities } = loaded.feed === feed ? loaded : nothing(feed);
  const missing = useMemo(() => missingMonths(period, months), [period, months]);

  useEffect(() => {
    setBusy(false);
    setError(null);
    setLoaded(nothing(feed));
    if (!feed) setPicked(null);
  }, [feed]);

  useEffect(() => {
    if (!open) return;
    setLoaded((was) => {
      const stale = [...was.months].filter(
        ([m, at]) => m >= monthStart(today(new Date(at))) && Date.now() - at > FRESH_MS,
      );
      if (!stale.length) return was;
      const months = new Map(was.months);
      for (const [m] of stale) months.delete(m);
      return {
        ...was,
        months,
        activities: was.activities.filter((a) => months.has(monthStart(a.startLocal.slice(0, 10)))),
      };
    });
  }, [open]);

  const wanted = open && !busy && !error ? missing?.join() : undefined;
  useEffect(() => {
    if (!feed || !wanted) return;
    const ask = wanted.split(',');
    const timer = window.setTimeout(() => {
      setBusy(true);
      // Before asking, so a month that ends while Strava answers still counts as unfinished.
      const at = Date.now();
      feed
        .progress(ask[0], addDays(monthStart(ask[ask.length - 1], 1), -1))
        .then((found) => {
          setLoaded((was) => {
            if (was.feed !== feed) return was;
            const all = new Map([...was.activities, ...found].map((a) => [a.id, a]));
            return {
              feed,
              months: new Map([...was.months, ...ask.map((m): [string, number] => [m, at])]),
              activities: [...all.values()],
            };
          });
        })
        .catch((e) => setError(e instanceof Error ? e.message : String(e)))
        .finally(() => setBusy(false));
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [feed, wanted]);

  const shown = useMemo(
    () => (missing ? null : progressActivities(activities, sport, period)),
    [missing, activities, sport, period],
  );
  const layout = useMemo(
    () => (shown?.length && shown.length <= MAX_SLOTS ? progressLayout(shown, sport) : null),
    [shown, sport],
  );
  const styleId = styles[sport] ?? SPORT_STYLE[sport];
  const styleAt = PROGRESS_STYLES.findIndex((s) => s.id === styleId);

  const setPeriod = (p: Period) => {
    setError(null);
    setPeriodState(p);
  };
  const now = today();

  return {
    unit,
    period,
    sport,
    style: PROGRESS_STYLES[styleAt],
    /** Null while loading, when there is nothing to show and when there is too much. */
    layout,
    /** How many activities the period has, or null while loading. */
    count: shown?.length ?? null,
    error,
    today: now,
    canGoForward: period.to < now,
    setUnit: (next: PeriodUnit) => {
      setUnitState(next);
      // Dates start from the period on screen; the others from its last day that has been.
      if (next !== 'dates') setPeriod(periodAt(next, period.to > now ? now : period.to));
      else if (period.to > now) setPeriod({ from: period.from, to: now });
    },
    step: (dir: -1 | 1) => unit !== 'dates' && setPeriod(stepPeriod(unit, period, dir)),
    moveDate: (end: 'from' | 'to', day: string) => setPeriod(movePeriod(period, end, day)),
    setSport: setPicked,
    nextStyle: () => setStyles((s) => ({ ...s, [sport]: PROGRESS_STYLES[(styleAt + 1) % PROGRESS_STYLES.length].id })),
    retry: () => setError(null),
  };
}

export type ProgressState = ReturnType<typeof useProgress>;
