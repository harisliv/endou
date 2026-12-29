// Recent activities as a native-style inset-grouped list, one frosted-glass section per day over the playing story.
// A tap opens one as a story straight away; with Multisport on, back-to-back activities are ticked and joined into one race.

import { formatClock, formatDistance } from '@endou/core/story/format';
import { byStart, chainProblem, sportLabel } from '@endou/core/strava/group';
import type { StravaActivity } from '@endou/core/strava/types';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './icons';
import { SportIcon, sportIconOf } from './SportIcon';
import type { Activities } from './useActivities';

export function ActivityList({
  list,
  current,
  onOpen,
  onProgress,
}: {
  list: Activities;
  /** Key of the activity (or joined ids) playing in the story. */
  current: string | null;
  onOpen: (list: StravaActivity[]) => void;
  /** Opens the Progress image. */
  onProgress: () => void;
}) {
  const { activities, hasMore, busy, refreshing, error, refreshError } = list;
  const [multisport, setMultisport] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);

  // An emptied list (another account signed in) takes the ticks with it.
  useEffect(() => {
    if (!activities.length) setSelected([]);
  }, [activities]);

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
        {!multisport && (
          <button
            type="button"
            // Drawn as tall as its neighbour, with a finger's worth of room around it.
            className="glass relative ml-auto flex size-[34px] flex-none items-center justify-center rounded-full text-white after:absolute after:-inset-[5px] disabled:text-white/40"
            aria-label="Refresh activities"
            title="Refresh"
            disabled={busy}
            onClick={list.refresh}
          >
            <Icon name="refresh" className="size-4" />
          </button>
        )}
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
      {refreshError && (
        <p role="alert" className="text-shadow m-0 px-1 text-[13px] leading-snug text-rose-200">
          {refreshError}
        </p>
      )}
      {!multisport && (
        <button
          type="button"
          className="glass mt-1.5 flex min-h-16 items-center gap-3 rounded-[18px] px-3.5 py-2.5 text-left transition-transform active:scale-[0.99]"
          onClick={onProgress}
        >
          <span className="flex size-11 flex-none items-center justify-center text-swim">
            <Icon name="grid" className="size-6" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-px">
            <b className="text-base font-semibold">Progress</b>
            <small className="text-[13px] text-soft">Weeks or months in one image</small>
          </span>
          <Icon name="next" className="mr-1 size-4 flex-none text-soft" />
        </button>
      )}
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
                  <SportIcon icon={sportIconOf([a])} label={sportLabel(a.sportType)} />
                  <span className="flex min-w-0 flex-1 flex-col gap-px">
                    <b className={`truncate text-base font-semibold ${playing ? 'text-swim' : ''}`}>{a.name}</b>
                    <small className="text-[13px] text-soft tabular-nums">
                      {new Date(a.start).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                      {d.value} {d.unit} · {formatClock(a.moving)}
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
                      className={`absolute top-0 right-0 h-px bg-white/8 ${multisport ? 'left-[106px]' : 'left-[70px]'}`}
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
          disabled={busy}
          onClick={() => void list.loadMore()}
        >
          Load more
        </button>
      )}

      {busy && !refreshing && <p className="text-shadow px-1.5 pt-2 text-center text-soft">Loading activities…</p>}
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
