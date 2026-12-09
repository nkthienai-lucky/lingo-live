import { useLayoutEffect } from 'react';
import { useUiEphemeralStore } from '../../state/uiEphemeralStore';

function scrollWindowTo(top: number): void {
  if (
    typeof window === 'undefined' ||
    typeof window.scrollTo !== 'function' ||
    /jsdom/i.test(navigator.userAgent)
  ) {
    return;
  }
  window.scrollTo({ top, behavior: 'instant' });
}

/**
 * Restores the window scroll position a tab screen had when it was last left and records it again
 * on unmount (`UX-NAV-07`). Session-only memory: nothing is written to IndexedDB.
 *
 * The cleanup reads `scrollY` in a layout-effect cleanup, i.e. before React detaches the screen's
 * DOM, so the browser has not yet clamped the offset to the shorter next page.
 */
export function useRememberedScroll(screen: 'explore' | 'review'): void {
  useLayoutEffect(() => {
    scrollWindowTo(useUiEphemeralStore.getState().scrollY[screen] ?? 0);
    return () => {
      useUiEphemeralStore.getState().setScrollY(screen, window.scrollY);
    };
  }, [screen]);
}
