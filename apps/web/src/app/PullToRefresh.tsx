// The scrolling part of the browse layer. Pulling it down draws a lap of a running track; let go once the lap is
// closed and it keeps lapping until the refresh is done. The Refresh button opens the same track.
// Written for touch because an installed iPhone app has neither a reload button nor Safari's own pull to refresh.

import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react';

/** How far the list moves before letting go refreshes, and where it waits meanwhile. */
const TRIGGER = 64;
const HOLD = 56;
/** The furthest it can be pulled; it gets heavier on the way. */
const MAX = 120;

const TRACK = 'M11 3H25A9 9 0 0 1 25 21H11A9 9 0 0 1 11 3Z';

export function PullToRefresh({
  refreshing,
  onRefresh,
  className,
  children,
}: {
  refreshing: boolean;
  /** Starts a refresh and says whether it did; null when there is nothing to refresh. */
  onRefresh: (() => boolean) | null;
  className: string;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const lap = useRef<SVGPathElement>(null);

  // Written straight to the elements, so the list doesn't render again on every move of the finger.
  const place = (y: number, dragging: boolean) => {
    if (!content.current || !track.current || !lap.current) return;
    content.current.style.transition = dragging ? 'none' : '';
    content.current.style.transform = y ? `translateY(${y}px)` : '';
    track.current.style.opacity = String(Math.min(1, y / 24));
    lap.current.style.strokeDashoffset = String(100 - Math.min(100, (y / TRIGGER) * 100));
  };

  const settle = useEffectEvent((fired: boolean) => {
    const started = fired && !!onRefresh?.();
    place(started ? HOLD : 0, false);
  });
  const canPull = useEffectEvent(() => !!onRefresh && !refreshing);

  useEffect(() => place(refreshing ? HOLD : 0, false), [refreshing]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let from: { x: number; y: number } | null = null;
    /** Null until the finger's first move shows that this is a pull, not a scroll. */
    let pull: number | null = null;

    const onStart = (e: TouchEvent) => {
      if (pull !== null) return;
      const [t] = e.touches;
      from = e.touches.length === 1 && el.scrollTop <= 0 && canPull() ? { x: t.clientX, y: t.clientY } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!from) return;
      const dx = e.touches[0].clientX - from.x;
      const dy = e.touches[0].clientY - from.y;
      if (pull === null) {
        if (!dx && !dy) return;
        if (dy <= Math.abs(dx) || !e.cancelable) {
          from = null;
          return;
        }
      }
      // Keeps the browser from scrolling or bouncing the list as well.
      if (e.cancelable) e.preventDefault();
      pull = MAX * (1 - Math.exp(-Math.max(0, dy) / (MAX * 1.4)));
      place(pull, true);
    };
    const onEnd = (e: TouchEvent) => {
      if (pull !== null) settle(e.type === 'touchend' && pull >= TRIGGER);
      from = null;
      pull = null;
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  return (
    <div ref={scroller} className={className}>
      <div
        ref={content}
        className="relative flex shrink-0 grow flex-col transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      >
        <div
          ref={track}
          className={`lap-track pointer-events-none absolute inset-x-0 -top-[42px] flex justify-center opacity-0 transition-opacity duration-300 ${refreshing ? 'lapping' : ''}`}
        >
          <svg viewBox="0 0 36 24" className="h-7 w-[42px]" fill="none" aria-hidden="true">
            <path d={TRACK} stroke="rgba(5,7,11,0.55)" strokeWidth="6" />
            <path d={TRACK} stroke="rgba(255,255,255,0.3)" strokeWidth="3" />
            <path ref={lap} className="lap" d={TRACK} pathLength={100} stroke="var(--swim)" strokeWidth="3" />
          </svg>
        </div>
        <span role="status" className="sr-only">
          {refreshing ? 'Refreshing activities' : ''}
        </span>
        {children}
      </div>
    </div>
  );
}
