import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const getSnapshot = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;
const getServerSnapshot = (): boolean => true;

/** Reactive `navigator.onLine` (`UX-XC-33`, `UX-NAV-50`). */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
