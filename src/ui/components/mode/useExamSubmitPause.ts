import { useEffect } from 'react';
import { setExamClockPausedByModal } from '../../../state/examRunner';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Practice exams stand still while the early-submit dialog is open: the clock holds and the mic gate
 * is closed (`UX-MODE-08`, `suspendMicGate` can only close it). A strict exam keeps running, as in
 * the real test room, so the hook does nothing there.
 */
export function useExamSubmitPause(isOpen: boolean, strict: boolean): void {
  useEffect(() => {
    if (!isOpen || strict) {
      return;
    }
    setExamClockPausedByModal(true);
    const releaseMic = useSessionStore.getState().suspendMicGate('exam_submit_confirm');
    return () => {
      setExamClockPausedByModal(false);
      releaseMic();
    };
  }, [isOpen, strict]);
}
