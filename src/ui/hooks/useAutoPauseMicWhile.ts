import { useEffect } from 'react';
import { useSessionStore } from '../../state/sessionStore';

/**
 * Keeps the capture mic gate closed while `active` is true (typing in the Hint translate box, word
 * lookup, ...) so keystrokes and Vietnamese mumbling never reach Live or the Turn WAV
 * (`UX-STG-07`, `BR-07`). Built on `suspendMicGate`, which can only close the gate; the hold is
 * released when `active` flips back, on unmount, or when the session leaves `Ready`.
 *
 * Timed exams are excluded: pausing there would cut into the fixed speaking window (`BR-05`).
 */
export function useAutoPauseMicWhile(active: boolean, reason: string): void {
  useEffect(() => {
    if (!active) {
      return;
    }
    const state = useSessionStore.getState();
    if (state.sessionState !== 'Ready' || state.activeMode === 'exam_sim') {
      return;
    }
    return state.suspendMicGate(reason);
  }, [active, reason]);
}
