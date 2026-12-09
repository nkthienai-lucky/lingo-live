import { useSessionStore } from '../../state/sessionStore';

/** `BR-31`: the PWA may only be (re)loaded while no live session is in progress. */
export function canReloadNow(): boolean {
  const state = useSessionStore.getState().sessionState;
  return state === 'Idle' || state === 'Debrief';
}

/** Reloads the page when `BR-31` allows it; resolves `false` (and does nothing) otherwise. */
export function reloadApp(): boolean {
  if (!canReloadNow()) {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload();
    return true;
  }
  return false;
}
