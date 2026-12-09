import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import type { InvalidReason } from '../setup/useSetupAxes';

/**
 * Why "Nói ngay" cannot start right now. The CTA is never disabled (`UX-NAV-19`): each reason maps
 * to an explanation or a fix instead (`busy` is explained by the store's own toast).
 */
export type StartBlock =
  | { kind: 'busy' }
  | { kind: 'no_key' }
  | { kind: 'insecure' }
  | { kind: 'offline' }
  | { kind: 'invalid'; reason: InvalidReason };

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Reads the live stores (not render-time props) so the answer is right at click time. */
export function getStartBlock(invalidReason: InvalidReason | null): StartBlock | null {
  if (useSessionStore.getState().sessionState === 'Evaluating') {
    return { kind: 'busy' };
  }
  const app = useAppStore.getState();
  const hasKey = app.apiKeys.some((key) => key.id === app.activeKeyId || key.isActive);
  if (!hasKey) {
    return { kind: 'no_key' };
  }
  if (!app.isSecureContext) {
    return { kind: 'insecure' };
  }
  if (!isOnline()) {
    return { kind: 'offline' };
  }
  if (invalidReason) {
    return { kind: 'invalid', reason: invalidReason };
  }
  return null;
}

/**
 * Unlocks the AudioContext inside the user gesture (`ADR-002`, iOS Safari). Must be the first
 * thing a start handler does, before any `await`.
 */
export function unlockAudioOnGesture(): void {
  const app = useAppStore.getState();
  if (!app.isSecureContext) {
    return;
  }
  void app.adapters?.audio.initOnUserGesture().catch(() => undefined);
}
