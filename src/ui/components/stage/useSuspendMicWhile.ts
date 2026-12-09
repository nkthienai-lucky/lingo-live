import { useEffect } from 'react';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Keeps the capture gate closed while an overlay is open (`UX-STG-08`, `suspendMicGate`). It can only
 * close the gate, never open it, so BR-07 still holds; the hold is released when the overlay closes.
 */
export function useSuspendMicWhile(isOpen: boolean, reason: string): void {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const release = useSessionStore.getState().suspendMicGate(reason);
    return release;
  }, [isOpen, reason]);
}
