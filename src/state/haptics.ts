import { resolveUxSettings } from '../core/storage/uxSettingsDefaults';
import { useAppStore } from './appStore';

const PULSE_MS = 10;

/**
 * One short vibration for clear moments (mic opens/closes, barge-in) when "Rung phản hồi" is on.
 * A silent no-op without the Vibration API (desktop, iOS Safari) or when it is blocked.
 */
export function vibrateShort(): void {
  if (!resolveUxSettings(useAppStore.getState().settings).hapticsEnabled) {
    return;
  }
  try {
    navigator.vibrate?.(PULSE_MS);
  } catch {
    // Vibration may be blocked by the browser; haptics are purely optional.
  }
}
