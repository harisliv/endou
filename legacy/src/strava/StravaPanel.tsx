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
    <div className={`strava ${multisport ? 'selecting' : ''}`}>
      <header className="list-head">
        <h1>Activities</h1>
        <button type="button" className="text-button" aria-pressed={multisport} onClick={toggleMultisport}>
          {multisport ? 'Cancel' : 'Multisport'}
        </button>
      </header>
      {multisport && <p className="list-hint">Pick back-to-back activities, at most 30 min and 2 km apart, to join them into one race story.</p>}

      {byDay(activities).map(({ label, items }) => (
        <section key={label} className="group">
          <h2>{label}</h2>
          <ul className="rows">
            {items.map((a) => {
              const reason = multisport ? blocked.get(a.id) : undefined;
              const d = formatDistance(a.distance);
              const ticked = selected.includes(a.id);
              const playing = !multisport && current === String(a.id);
              const info = (
                <>
                  <SportIcon kind={legKindOf(a.sportType)} label={sportLabel(a.sportType)} />
                  <span className="row-text">
                    <b>{a.name}</b>
                    <small>
                      {new Date(a.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · {d.value} {d.unit} · {formatClock(a.elapsed)}
                      {reason && ` · ${reason}`}
                    </small>
                  </span>
                  {playing && <Playing />}
                </>
              );
              return (
                <li key={a.id} className={`${ticked && multisport ? 'ticked' : ''} ${playing ? 'playing' : ''} ${reason ? 'blocked' : ''}`}>
                  {multisport ? (
                    <label className="row">
                      <input type="checkbox" checked={ticked} disabled={!!reason} onChange={() => toggle(a.id)} />
                      <span className="tick" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M6 12.5l4 4 8-9" />
                        </svg>
                      </span>
                      {info}
                    </label>
                  ) : (
                    <button type="button" className="row" aria-current={playing || undefined} onClick={() => open([a])}>
                      {info}
                    </button>
                  )}
                  <StravaLink id={a.id} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {hasMore && (
        <button type="button" className="load-more" disabled={!!busy} onClick={() => loadPage(page + 1)}>
          Load more
        </button>
      )}

      {busy && <p className="status list-status">{busy}</p>}
      {error && <p className="error list-status">{error}</p>}
      <p className="powered">Powered by Strava</p>

      {multisport && (
        <div className="join-bar">
          <button type="button" className="primary" disabled={chosen.length < 2} onClick={() => open(chosen)}>
            {chosen.length > 1 ? `Make story: ${chosen.map((a) => sportLabel(a.sportType)).join(' → ')}` : 'Pick at least two'}
          </button>
          {selected.length > 0 && (
            <button type="button" onClick={() => setSelected([])}>
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Strava lists newest first; consecutive activities from one day share a section. */
function byDay(activities: StravaActivity[]) {
  const now = new Date();
  const out: { label: string; items: StravaActivity[] }[] = [];
  for (const a of activities) {
    const label = dayLabel(new Date(a.start), now);
    const last = out[out.length - 1];
    if (last?.label === label) last.items.push(a);
    else out.push({ label, items: [a] });
  }
  return out;
}

function dayLabel(d: Date, now: Date): string {
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}

const SPORT_GLYPHS: Record<string, string> = {
  run: 'M13.5 8L11 13.5l-3.5 1.5-2 4M11 13.5l3 2.5-.5 5M7 10.5l3-2.5h3.5l2.5 3 3 .5',
  bike: 'M5.5 17.5a3.5 3.5 0 1 0 0-.01M18.5 17.5a3.5 3.5 0 1 0 0-.01M5.5 17.5L9 10h6.5l3 7.5M9 10l3.5 7.5L15.5 10M7.5 7h3',
  swim: 'M2 18c2.5 0 2.5-1.5 5-1.5s2.5 1.5 5 1.5 2.5-1.5 5-1.5 2.5 1.5 5 1.5M4 13l5.5-3.5 3 2.5 3-1.5',
  other: 'M3 12h4l3-7 4 14 3-7h4',
};
const SPORT_HEADS: Record<string, [number, number]> = { run: [15.5, 4.5], swim: [18, 9] };

/** The sport as a tinted glyph, the way native fitness apps mark a workout. */
function SportIcon({ kind, label }: { kind: string; label: string }) {
  const glyph = SPORT_GLYPHS[kind] ?? SPORT_GLYPHS.other;
  const head = SPORT_HEADS[kind];
  return (
    <span className={`sport ${kind}`} role="img" aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d={glyph} />
        {head && <circle cx={head[0]} cy={head[1]} r={2} fill="currentColor" stroke="none" />}
      </svg>
    </span>
  );
}

/** Marks the activity whose story plays behind the list. */
function Playing() {
  return (
    <span className="playing-bars" role="img" aria-label="Playing">
      <i />
      <i />
      <i />
    </span>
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
