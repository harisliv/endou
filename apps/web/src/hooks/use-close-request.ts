import { useEffect, useEffectEvent } from 'react';

type CloseWatcher = EventTarget & { destroy: () => void };

/**
 * Android's back button or gesture closes what is open instead of leaving the page behind it. Android only, as in Base
 * UI's Drawer, which does this by itself: elsewhere a close watcher also answers Escape, which Base UI handles.
 */
export function useCloseRequest(open: boolean, onClose: () => void) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const Watcher = (window as { CloseWatcher?: new () => CloseWatcher }).CloseWatcher;
    if (!open || !Watcher || !/Android/.test(navigator.userAgent)) return;
    const watcher = new Watcher();
    watcher.addEventListener('close', () => close());
    return () => watcher.destroy();
  }, [open]);
}
