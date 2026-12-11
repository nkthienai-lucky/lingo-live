import { useEffect } from 'react';
import { acquireKeepAwake, type KeepAwakeResult } from '../../adapters/shared/keepAwake';
import '../../locales/lazy/platform';
import { t } from '../../locales';
import type { SessionState } from '../../state/sessionTypes';
import { useToastStore } from '../../state/toastStore';

const WAKE_LOCK_STATES: ReadonlySet<SessionState> = new Set([
  'Connecting',
  'SetupPending',
  'Ready',
  'Reconnecting',
]);

/** True while a live session needs the screen on (`UX-XC-41`); Idle/Debrief/Evaluating do not. */
export function needsWakeLock(sessionState: SessionState): boolean {
  return WAKE_LOCK_STATES.has(sessionState);
}

/**
 * Keeps the screen awake during a live session so an Auto-Lock does not cut the mic or socket
 * (`LL-AUD-306`/`LL-NET-202`). Releases on Idle/Debrief and when the tab is hidden, re-acquires on
 * return. A refusal (battery saver) only shows one gentle toast per session; it never raises an error.
 */
export function useWakeLock(
  sessionState: SessionState,
  acquire: () => Promise<KeepAwakeResult> = acquireKeepAwake,
): void {
  const active = needsWakeLock(sessionState);
  useEffect(() => {
    if (!active) {
      return;
    }
    let cancelled = false;
    let held: Extract<KeepAwakeResult, { status: 'granted' }> | null = null;
    let pending = false;
    let notified = false;
    const isHidden = () => document.visibilityState === 'hidden';

    const release = () => {
      const current = held;
      held = null;
      void current?.release();
    };

    const request = async () => {
      if (pending || held || isHidden()) {
        return;
      }
      pending = true;
      try {
        const result = await acquire();
        if (result.status === 'granted') {
          if (cancelled || isHidden()) {
            void result.release();
          } else {
            held = result;
            result.onReleased?.(() => {
              // Dropped by the platform (our own release() clears `held` first): ask again.
              if (held === result) {
                held = null;
                if (!cancelled && !isHidden()) {
                  void request();
                }
              }
            });
          }
        } else if (result.status === 'denied' && !cancelled && !notified) {
          notified = true;
          useToastStore.getState().push({ tone: 'info', message: t('uxPlatform.wakeLock.denied') });
        }
      } finally {
        pending = false;
      }
    };

    const onVisibility = () => {
      if (isHidden()) {
        release();
      } else {
        void request();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void request();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [active, acquire]);
}
