import { useEffect, useMemo, useState } from 'react';
import type { Activity } from '../model';
import { formatClock, formatDistance } from '../story/format';
import { fetchActivities, fetchMe, fetchStreams } from './api';
import { buildActivity, byStart, chainProblem, legKindOf, sportLabel } from './group';
import type { StravaActivity, StravaMe } from './types';

const CALLBACK_MESSAGES: Record<string, string> = {
  denied: 'Strava connection was cancelled.',
  scope: 'Allow access to your activities on the Strava screen to use them here.',
  error: 'Could not connect to Strava. Try again.',
};

/** A story's activity, with what the stage shows about it and the Strava ids it came from. */
export type Picked = { activity: Activity; name: string; title: string; ids: number[] };

/** The signed-in athlete, fetched once for the whole app (the list and the account panel). */
export function useStravaMe() {
  const [me, setMe] = useState<StravaMe | null>(null);
  useEffect(() => {
    fetchMe()
      .then(setMe)
      .catch(() => setMe({ configured: false }));
  }, []);
  return [me, setMe] as const;
}

/**
 * Recent Strava activities. A tap opens one as a story straight away; with Multisport on,
 * back-to-back activities are ticked and joined into one race instead.
 */
export function StravaPanel({
  me,
  onMe,
  notice,
  onPick,
}: {
  me: StravaMe | null;
  onMe: (me: StravaMe) => void;
  /** Shown on the connect screen, e.g. the confirmation after Disconnect. */
  notice: string | null;
  onPick: (key: string, load: Promise<Picked>) => void;
}) {
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [multisport, setMultisport] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  /** The activity (or joined ids) shown in the story. */
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get('strava');
    if (result) {
      if (CALLBACK_MESSAGES[result]) setError(CALLBACK_MESSAGES[result]);
      params.delete('strava');
      history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`);
    }
  }, []);

  const loadPage = async (next: number) => {
    setBusy('Loading activities…');
    setError(null);
    try {
      const res = await fetchActivities(next);
      setActivities((prev) => (next === 1 ? res.activities : [...prev, ...res.activities]));
      setHasMore(res.hasMore);
      setPage(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      if (e instanceof Error && /connect again/i.test(e.message)) onMe({ configured: true, connected: false });
    } finally {
      setBusy(null);
    }
  };

  const connected = me?.configured && me.connected;
  useEffect(() => {
    if (connected) loadPage(1);
    else {
      // Signed out (Disconnect in the account panel): drop everything from the old session.
      setActivities([]);
      setSelected([]);
      setCurrent(null);
    }
  }, [connected]);

  const chosen = useMemo(() => activities.filter((a) => selected.includes(a.id)).sort(byStart), [activities, selected]);

  /** Reason each unselected activity cannot join the current selection. */
  const blocked = useMemo(() => {
    const out = new Map<number, string>();
    if (chosen.length === 0) return out;
    for (const a of activities) {
      if (selected.includes(a.id)) continue;
      const problem = chainProblem([...chosen, a]);
      if (problem) out.set(a.id, problem);
    }
    return out;
  }, [activities, chosen, selected]);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const open = (list: StravaActivity[]) => {
    const key = list.map((a) => a.id).join('+');
    setCurrent(key);
    setError(null);
    const load = (async () => {
      const streams = await Promise.all(list.map((a) => fetchStreams(a.id)));
      const activity = buildActivity(list.map((summary, i) => ({ summary, streams: streams[i] })));
      const title = list.length > 1 ? list.map((a) => sportLabel(a.sportType)).join(' → ') : list[0].name;
      return { activity, name: `strava-${list[0].start.slice(0, 10)}`, title, ids: list.map((a) => a.id) };
    })();
    load.catch((e) => {
      if (e instanceof Error && /connect again/i.test(e.message)) onMe({ configured: true, connected: false });
    });
    onPick(key, load);
  };

  const toggleMultisport = () => {
    setMultisport((m) => !m);
    setSelected([]);
  };

  if (!me) return null;
  if (!me.configured) {
    return import.meta.env.DEV ? (
      <p className="status">Strava is off. Add STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and SESSION_SECRET to .env.local and restart the dev server.</p>
    ) : null;
  }

  if (!me.connected) {
    return (
      <div className="strava connect">
        <h1>Your runs, rides and swims as a 30-second story.</h1>
        <span className="status">Connect Strava, tap an activity, share it to Instagram. Join a swim, ride and run into one race story.</span>
        {/* Official button artwork from Strava's brand guidelines; it must link to their OAuth page. */}
        <a className="strava-connect" href="/api/strava/login">
          <img src="/brand/btn_strava_connect_with_orange.svg" alt="Connect with Strava" width={237} height={48} />
        </a>
        {/* Strava API Policy 2.1: what we collect, how, and how to withdraw or delete, before connecting. */}
        <p className="consent">
          Connecting lets endou read your activity list and, for the activities you pick, the time, distance, GPS track, speed, heart rate,
          power and laps, plus your name and the recording device. It is fetched from Strava only when you make a story, used only to build your
          video on your device, and never stored by us. Privacy zones and "Only You" activities are never fetched. You can withdraw any time with
          Disconnect in the account menu (top right) or under <a href="https://www.strava.com/settings/apps" target="_blank" rel="noreferrer">My Apps on Strava</a>; to ask
          for deletion or a copy of your data, email <a href="mailto:harislivieratos@gmail.com">harislivieratos@gmail.com</a> and we confirm in
          writing. See the <a href="/privacy.html">privacy policy</a>.
        </p>
        {notice && <p className="status">{notice}</p>}
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="strava">
      <div className="strava-mode">
        <div className="strava-title">
          <h1>Your activities</h1>
          <span className="status">{multisport ? 'Tick back-to-back activities, at most 30 min and 2 km apart.' : 'Tap one to make its story.'}</span>
        </div>
        <label className="switch">
          <input type="checkbox" role="switch" checked={multisport} onChange={toggleMultisport} />
          <span aria-hidden="true" />
          Multisport
        </label>
      </div>

      <ul className="strava-list">
        {activities.map((a) => {
          const reason = multisport ? blocked.get(a.id) : undefined;
          const kind = legKindOf(a.sportType);
          const d = formatDistance(a.distance);
          const ticked = selected.includes(a.id);
          const info = (
            <>
              <span className={`chip ${kind}`}>{sportLabel(a.sportType)}</span>
              <span className="strava-name">
                {a.name}
                <small>
                  {new Date(a.start).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} ·{' '}
                  {formatClock(a.elapsed)} · {d.value} {d.unit}
                  {reason && ` · ${reason}`}
                </small>
              </span>
            </>
          );
          return (
            <li key={a.id} className={`${(multisport ? ticked : current === String(a.id)) ? 'selected' : ''} ${reason ? 'blocked' : ''}`}>
              {multisport ? (
                <label>
                  <input type="checkbox" checked={ticked} disabled={!!reason} onChange={() => toggle(a.id)} />
                  {info}
                </label>
              ) : (
                <button type="button" className="strava-row" aria-current={current === String(a.id) || undefined} onClick={() => open([a])}>
                  {info}
                </button>
              )}
              <StravaLink id={a.id} />
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <button type="button" disabled={!!busy} onClick={() => loadPage(page + 1)}>
          Load more
        </button>
      )}

      {multisport && (
        <div className="strava-actions">
          <button type="button" className="primary" disabled={chosen.length < 2} onClick={() => open(chosen)}>
            {chosen.length > 1 ? `Make story: ${chosen.map((a) => sportLabel(a.sportType)).join(' → ')}` : 'Tick at least two'}
          </button>
          {selected.length > 0 && (
            <button type="button" onClick={() => setSelected([])}>
              Clear
            </button>
          )}
        </div>
      )}
      {busy && <p className="status">{busy}</p>}
      {error && <p className="error">{error}</p>}
      <p className="powered">Powered by Strava</p>
    </div>
  );
}

/**
 * Link back to an activity on Strava (API Policy 2.4), as an icon in the list.
 * The orange square stands in for Strava's official logo mark: swap the SVG here for their asset.
 */
export function StravaLink({ id }: { id: number }) {
  return (
    <a className="strava-icon" href={`https://www.strava.com/activities/${id}`} target="_blank" rel="noreferrer" aria-label="View on Strava" title="View on Strava">
      <span>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 16L16 8M9 8h7v7" />
        </svg>
      </span>
    </a>
  );
}
