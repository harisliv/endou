// Recent activities as a native-style inset-grouped list, one frosted-glass section per day over the playing story.
// A tap opens one as a story straight away; with Multisport on, back-to-back activities are ticked and joined into one race.

import { formatClock, formatDistance } from '@endou/core/story/format';
import { byStart, chainProblem, legKindOf, sportLabel } from '@endou/core/strava/group';
import type { StravaActivity } from '@endou/core/strava/types';
import { useEffect, useMemo, useState } from 'react';
import type { ActivityFeed } from './feed';
import { Icon } from './icons';

export function ActivityList({
  feed,
  current,
  onOpen,
}: {
  feed: ActivityFeed;
  /** Key of the activity (or joined ids) playing in the story. */
  current: string | null;
  onOpen: (list: StravaActivity[]) => void;
}) {
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [multisport, setMultisport] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPage = async (next: number) => {
    setBusy('Loading activities…');
    setError(null);
    try {
      const res = await feed.list(next);
      setActivities((prev) => (next === 1 ? res.activities : [...prev, ...res.activities]));
      setHasMore(res.hasMore);
      setPage(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  // The list stays mounted in story mode, so going back never refetches (Strava's quota is shared by everyone).
  useEffect(() => {
    setActivities([]);
    setSelected([]);
    void loadPage(1);
    // A new feed (sign-in, sign-out) starts the list over.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [feed]);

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

  return (
    <div className="flex flex-col gap-1.5">
      <header className="flex items-center justify-between gap-3 px-1">
        <h1 className="m-0 text-[34px] leading-tight font-extrabold tracking-[-0.025em] [text-shadow:0_1px_16px_rgba(0,0,0,0.45)]">
          Activities
        </h1>
        <button
          type="button"
          className="glass h-[34px] flex-none rounded-full px-3.5 text-sm font-semibold text-white aria-pressed:bg-white/92 aria-pressed:text-background"
          aria-pressed={multisport}
          onClick={() => {
            setMultisport((m) => !m);
            setSelected([]);
          }}
        >
          {multisport ? 'Cancel' : 'Multisport'}
        </button>
      </header>
      {multisport && (
        <p className="text-shadow mx-1 text-[13px] leading-snug text-soft">
          Pick back-to-back activities, at most 30 min and 2 km apart, to join them into one race story.
        </p>
      )}

      {byDay(activities).map(({ label, items }) => (
        <section key={label} className="mt-3.5 flex flex-col gap-1.5">
          <h2 className="text-shadow m-0 px-1.5 text-[13px] font-semibold text-soft">{label}</h2>
          <ul className="glass m-0 list-none overflow-hidden rounded-[18px] p-0">
            {items.map((a, k) => {
              const reason = multisport ? blocked.get(a.id) : undefined;
              const d = formatDistance(a.distance);
              const ticked = selected.includes(a.id);
              const playing = !multisport && current === String(a.id);
              const info = (
                <>
                  <SportIcon kind={legKindOf(a.sportType)} label={sportLabel(a.sportType)} />
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <b className={`truncate text-base font-semibold ${playing ? 'text-swim' : ''}`}>{a.name}</b>
                    <small className="text-[13px] text-soft tabular-nums">
                      {new Date(a.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                      {d.value} {d.unit} · {formatClock(a.elapsed)}
                      {reason && ` · ${reason}`}
                    </small>
                  </span>
                  {playing && <Playing />}
                </>
              );
              const row =
                'flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-3.5 text-left [-webkit-tap-highlight-color:transparent] focus-visible:rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-swim';
              return (
                <li
                  key={a.id}
                  className={`relative flex items-center transition-[background,transform] duration-150 active:scale-[0.99] active:bg-white/8 hover:bg-white/5 ${reason ? '[&>.row]:cursor-not-allowed [&>.row]:opacity-45' : ''}`}
                >
                  {/* Separators start under the text, as in native lists. */}
                  {k > 0 && (
                    <span
                      className={`absolute top-0 right-0 h-px bg-white/8 ${multisport ? 'left-[98px]' : 'left-[62px]'}`}
                      aria-hidden="true"
                    />
                  )}
                  {multisport ? (
                    <label className={`row ${row}`}>
                      <input
                        type="checkbox"
                        className="peer absolute size-px opacity-0"
                        checked={ticked}
                        disabled={!!reason}
                        onChange={() => toggle(a.id)}
                      />
                      <span
                        className={`flex size-6 flex-none items-center justify-center rounded-full border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-swim ${ticked ? 'border-swim bg-swim text-primary-foreground' : 'border-white/35 text-transparent'}`}
                        aria-hidden="true"
                      >
                        <Icon name="check" className="size-3.5" />
                      </span>
                      {info}
                    </label>
                  ) : (
                    <button
                      type="button"
                      className={`row ${row}`}
                      aria-current={playing || undefined}
                      onClick={() => onOpen([a])}
                    >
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
        <button
          type="button"
          className="glass mt-3.5 h-12 rounded-2xl font-semibold text-swim"
          disabled={!!busy}
          onClick={() => loadPage(page + 1)}
        >
          Load more
        </button>
      )}

      {busy && <p className="text-shadow px-1.5 pt-2 text-center text-soft">{busy}</p>}
      {error && <p className="text-shadow px-1.5 pt-2 text-center text-hr">{error}</p>}
      <p className="mt-3.5 text-center text-[11px] text-soft">Powered by Strava</p>

      {multisport && (
        <div className="glass-strong sticky bottom-0 mt-3 flex gap-2 rounded-[22px] p-2 shadow-[0_12px_32px_rgba(0,0,0,0.35)]">
          <button
            type="button"
            className="h-12 min-w-0 flex-1 truncate rounded-[15px] bg-swim px-3.5 font-semibold text-primary-foreground disabled:bg-white/10 disabled:text-soft"
            disabled={chosen.length < 2}
            onClick={() => onOpen(chosen)}
          >
            {chosen.length > 1
              ? `Make story: ${chosen.map((a) => sportLabel(a.sportType)).join(' → ')}`
              : 'Pick at least two'}
          </button>
          {selected.length > 0 && (
            <button type="button" className="h-12 rounded-[15px] bg-white/10 px-4" onClick={() => setSelected([])}>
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
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
}

const SPORT_GLYPHS: Record<string, string> = {
  run: 'M13.5 8L11 13.5l-3.5 1.5-2 4M11 13.5l3 2.5-.5 5M7 10.5l3-2.5h3.5l2.5 3 3 .5',
  bike: 'M5.5 17.5a3.5 3.5 0 1 0 0-.01M18.5 17.5a3.5 3.5 0 1 0 0-.01M5.5 17.5L9 10h6.5l3 7.5M9 10l3.5 7.5L15.5 10M7.5 7h3',
  swim: 'M2 18c2.5 0 2.5-1.5 5-1.5s2.5 1.5 5 1.5 2.5-1.5 5-1.5 2.5 1.5 5 1.5M4 13l5.5-3.5 3 2.5 3-1.5',
  other: 'M3 12h4l3-7 4 14 3-7h4',
};
const SPORT_HEADS: Record<string, [number, number]> = { run: [15.5, 4.5], swim: [18, 9] };
const SPORT_COLOR: Record<string, string> = { run: 'var(--run)', bike: 'var(--bike)', swim: 'var(--swim)' };

/** The sport as a tinted glyph, the way native fitness apps mark a workout. */
function SportIcon({ kind, label }: { kind: string; label: string }) {
  const glyph = SPORT_GLYPHS[kind] ?? SPORT_GLYPHS.other;
  const head = SPORT_HEADS[kind];
  const k = SPORT_COLOR[kind] ?? 'var(--muted-foreground)';
  return (
    <span
      className="flex size-9 flex-none items-center justify-center rounded-full"
      style={{ color: k, background: `color-mix(in srgb, ${k} 22%, transparent)` }}
      role="img"
      aria-label={label}
      title={label}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={glyph} />
        {head && <circle cx={head[0]} cy={head[1]} r={2} fill="currentColor" stroke="none" />}
      </svg>
    </span>
  );
}

/** Marks the activity whose story plays behind the list. */
function Playing() {
  return (
    <span className="flex h-3.5 flex-none items-end gap-0.5" role="img" aria-label="Playing">
      {[0, -0.3, -0.6].map((delay) => (
        <i
          key={delay}
          className="h-full w-[3px] origin-bottom rounded-[1px] bg-swim motion-safe:animate-[eq_0.9s_ease-in-out_infinite_alternate] motion-reduce:scale-y-70"
          style={{ animationDelay: `${delay}s` }}
        />
      ))}
    </span>
  );
}

/**
 * Link back to an activity on Strava (API Policy 2.4), as an icon in the list.
 * The orange square stands in for Strava's official logo mark: swap the SVG here for their asset.
 */
export function StravaLink({ id }: { id: number }) {
  return (
    <a
      className="flex size-12 flex-none items-center justify-center"
      href={`https://www.strava.com/activities/${id}`}
      target="_blank"
      rel="noreferrer"
      aria-label="View on Strava"
      title="View on Strava"
    >
      <span className="flex size-6 items-center justify-center rounded-md bg-strava text-white">
        <Icon name="out" className="size-3.5" />
      </span>
    </a>
  );
}
