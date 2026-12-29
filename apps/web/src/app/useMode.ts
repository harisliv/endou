// Which layer of the one screen shows. The story and the Progress page are each a step in the browser's history, so
// Android's back button and the swipe from the edge of an iPhone lead back to the activities, not out of the app.

import { useRouter } from '@tanstack/react-router';
import { addTransitionType, startTransition, useCallback, useEffect, useRef, useState } from 'react';

export type Mode = 'browse' | 'story' | 'progress';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The layer over the activities; none means the activities themselves. */
    layer?: Exclude<Mode, 'browse'>;
  }
}

/** `canLeave` is false while there are no activities to come from (signed out). */
export function useMode(canLeave: boolean) {
  const { history } = useRouter();
  const [mode, setMode] = useState<Mode>('browse');
  /** The mode asked for last, before React has shown it. */
  const modeRef = useRef<Mode>('browse');
  /** On the way back already: a second step would leave the app. */
  const leaving = useRef(false);

  const show = useCallback((next: Mode, animate = true) => {
    if (next === modeRef.current) return;
    modeRef.current = next;
    if (!animate) return setMode(next);
    startTransition(() => {
      addTransitionType(next === 'browse' ? 'to-browse' : 'to-story');
      setMode(next);
    });
  }, []);

  const go = useCallback(
    (next: Mode) => {
      if (next === modeRef.current) return;
      const { href, state } = history.location;
      if (next === 'browse' && state.layer) {
        // Shown once the browser is there (onPop), so a quick tap on the list can't land on the entry being left.
        if (!leaving.current) history.back();
        leaving.current = true;
        return;
      }
      if (next === 'browse') return show(next);
      if (state.layer) history.replace(href, { layer: next });
      else history.push(href, { layer: next });
      show(next);
    },
    [history, show],
  );

  useEffect(() => {
    // A reload starts at the activities, whatever was open.
    if (history.location.state.layer && modeRef.current === 'browse') history.replace(history.location.href, {});
  }, [history]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      leaving.current = false;
      const layer = (e.state as { layer?: Mode } | null)?.layer;
      // The swipe on an iPhone has already moved the page.
      show((canLeave && layer) || 'browse', !e.hasUAVisualTransition);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [canLeave, show]);

  return { mode, modeRef, go };
}
