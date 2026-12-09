import { useSyncExternalStore } from 'react';

/** Matches Tailwind's `sm` breakpoint: below it the Debrief uses its phone-first layout. */
const COMPACT_QUERY = '(max-width: 639px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const query = window.matchMedia(COMPACT_QUERY);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(COMPACT_QUERY).matches
    : false;
}

/**
 * `true` on a phone-width viewport. The Debrief uses it to decide which blocks sit above the fold
 * (score, one main mistake, the next action) and which move below the CTA, so each block is
 * rendered once (no duplicated test ids / screen-reader text). Without `matchMedia` (jsdom, SSR)
 * it is `false`, i.e. the desktop layout.
 */
export function useCompactViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
