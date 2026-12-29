// One phone screen holds the whole app. The story stage always plays underneath: dimmed behind the top bar
// and the activity list in browse mode, full with its controls in story mode. The Progress page covers it.

import type { StravaActivity } from '@endou/core/strava/types';
import { useCallback, useEffect, useRef, useState, ViewTransition, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { AccountPanel, initials, type AccountActions } from './AccountPanel';
import { ActivityList } from './ActivityList';
import { loadSample, pickActivities, SAMPLE_KEY, type ActivityFeed, type Picked } from './feed';
import { Icon } from './icons';
import type { Preferences } from './prefs';
import { ProgressScreen } from './ProgressScreen';
import { PullToRefresh } from './PullToRefresh';
import { useAppUpdate } from './pwa';
import { SportIcon } from './SportIcon';
import { Stage } from './Stage';
import { useActivities } from './useActivities';
import { useMode } from './useMode';
import { usePhotos } from './usePhotos';
import type { SetPreferences } from './usePreferences';
import { useProgress } from './useProgress';
import { useStory } from './useStory';
import { useWorkout } from './useWorkout';

export type Session = {
  account: { name: string; email: string } | null;
  strava: { name: string } | null;
  /** Where activities come from once Strava is connected; null shows `gate` instead of the list. */
  feed: ActivityFeed | null;
  /** The start screen or the Connect Strava step, shown over the sample story. */
  gate: ReactNode;
  actions: AccountActions;
};

export function App({ session, prefs, setPrefs }: { session: Session; prefs: Preferences; setPrefs: SetPreferences }) {
  const feed = session.feed;
  const { mode, modeRef, go } = useMode(!!feed);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const pickRef = useRef<string | null>(null);
  const workout = useWorkout(picked);
  const photos = usePhotos(picked);
  const s = useStory(picked, workout.labels, prefs, setPrefs, photos.chosen);

  const pick = useCallback(
    (key: string, load: Promise<Picked>) => {
      pickRef.current = key;
      setLoading(true);
      setError(null);
      // A tapped activity opens its story straight away; the sample only plays behind the list.
      if (key !== SAMPLE_KEY) go('story');
      load
        .then((p) => pickRef.current === key && setPicked(p))
        .catch((e) => pickRef.current === key && setError(e instanceof Error ? e.message : String(e)))
        .finally(() => pickRef.current === key && setLoading(false));
    },
    [go],
  );

  // Without a feed (signed out, or Strava not connected) the sample plays behind the gate, and the
  // athlete's story goes. Until an activity is picked, the sample plays behind the list too.
  const list = useActivities(feed);
  const progress = useProgress(feed, mode === 'progress', list.activities);
  useEffect(() => {
    if (!feed) {
      go('browse');
      pickRef.current = null;
    }
    if (!pickRef.current) pick(SAMPLE_KEY, loadSample());
  }, [feed, go, pick]);

  const update = useAppUpdate();

  const open = (chosen: StravaActivity[]) => {
    if (!feed) return;
    pick(chosen.map((a) => a.id).join('+'), pickActivities(feed, chosen));
  };

  // After an export: the activity before this one in the list, which may be on the next page.
  const previous = picked ? list.previousOf(picked.ids) : null;
  const openPrevious = async () => {
    if (previous !== 'more') return previous && open([previous]);
    const from = pickRef.current;
    const [first] = await list.loadMore();
    if (first && pickRef.current === from && modeRef.current === 'story') open([first]);
  };

  const sample = picked?.key === SAMPLE_KEY;
  const avatarName = session.strava?.name ?? session.account?.name ?? session.account?.email;

  return (
    <div className="device">
      <div className="screen" id="screen">
        <Stage
          mode={mode === 'story' ? 'story' : 'browse'}
          picked={picked}
          loading={loading}
          error={error}
          s={s}
          workout={workout}
          photos={photos}
          onBack={() => go('browse')}
          previous={
            previous && {
              name: previous === 'more' ? null : previous.name,
              loading: loading || list.busy,
              error: list.error,
              open: () => void openPrevious(),
            }
          }
        />

        {/* Hidden rather than unmounted in story mode, so the list keeps its activities. */}
        <ViewTransition default="browse">
          <div
            hidden={mode !== 'browse'}
            className="absolute inset-0 flex flex-col bg-gradient-to-b from-[rgba(5,7,11,0.45)] to-[rgba(5,7,11,0.6)]"
          >
            <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-[calc(76px+env(safe-area-inset-top))] items-center justify-between gap-2.5 bg-gradient-to-b from-[rgba(5,7,11,0.8)] from-40% to-transparent px-4 pb-4 pt-[env(safe-area-inset-top)] *:pointer-events-auto">
              <span className="flex flex-none items-center gap-2 text-[22px] font-extrabold tracking-[-0.02em]">
                <img src="/logo.svg" alt="" className="size-8" />
                endou
              </span>
              {sample && (
                <span className="glass ml-auto min-w-0 truncate rounded-full px-2.5 py-1 text-[11px] font-bold tracking-[0.06em] whitespace-nowrap uppercase">
                  Sample story
                </span>
              )}
              <button
                type="button"
                className={`glass flex size-10 flex-none items-center justify-center rounded-full text-sm font-bold text-white ${accountOpen ? 'border-2 border-swim' : ''}`}
                aria-label="Account"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((o) => !o)}
              >
                {avatarName ? initials(avatarName) : <Icon name="user" className="size-5" />}
              </button>
            </header>
            <PullToRefresh
              refreshing={list.refreshing}
              onRefresh={feed && list.refresh}
              // The story bar below keeps clear of the home indicator; without it the list has to.
              className={`no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pt-[calc(64px+env(safe-area-inset-top))] pb-[calc(16px+var(--edge))] ${picked && !sample ? '[--edge:0px]' : '[--edge:env(safe-area-inset-bottom)]'}`}
            >
              {/* In the list rather than a toast: it stays until used, and must not cover anything. */}
              {update && (
                <div className="glass mb-3 flex items-center gap-3 rounded-[18px] py-2 pr-2 pl-4">
                  <span role="status" className="flex-1 text-sm font-semibold">
                    A new version of endou is ready
                  </span>
                  <button
                    type="button"
                    className="pill border-transparent bg-swim text-primary-foreground"
                    onClick={() => location.reload()}
                  >
                    Reload
                  </button>
                </div>
              )}
              {/* The list stays mounted while signed in, so going back to it never refetches. */}
              {feed ? (
                <ActivityList
                  list={list}
                  current={picked && !sample ? picked.key : null}
                  onOpen={open}
                  onProgress={() => go('progress')}
                />
              ) : (
                session.gate
              )}
            </PullToRefresh>
            {picked && !sample && (
              <button
                type="button"
                className="glass-strong mx-3 mb-[calc(12px+env(safe-area-inset-bottom))] flex h-16 flex-none items-center gap-3 rounded-[20px] pr-2.5 pl-3 text-left shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
                onClick={() => go('story')}
              >
                <SportIcon icon={picked.icon} label={picked.title} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="truncate">{picked.title}</b>
                  <small className="text-xs text-soft">
                    {loading ? 'Getting your activity…' : 'Story playing behind · tap to edit'}
                  </small>
                </span>
                <span className="pill border-transparent bg-swim text-primary-foreground">Open</span>
              </button>
            )}
          </div>
        </ViewTransition>

        {mode === 'progress' && (
          <ViewTransition default="controls">
            <ProgressScreen p={progress} onBack={() => go('browse')} />
          </ViewTransition>
        )}

        <AccountPanel
          open={accountOpen}
          onOpenChange={setAccountOpen}
          account={session.account}
          strava={session.strava}
          actions={session.actions}
        />
        <Toaster
          position="top-center"
          offset={{ top: 'calc(24px + env(safe-area-inset-top))' }}
          mobileOffset={{ top: 'calc(16px + env(safe-area-inset-top))' }}
        />
      </div>
    </div>
  );
}
