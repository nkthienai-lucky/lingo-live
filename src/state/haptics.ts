import { lightImpact } from '../adapters/shared/haptics';
import { resolveUxSettings } from '../core/storage/uxSettingsDefaults';
import { useAppStore } from './appStore';

/**
 * One short cue for clear moments (mic opens/closes, barge-in) when "Rung phản hồi" is on. Uses the
 * platform haptic (`lightImpact`: native on Capacitor, `navigator.vibrate` on Android web) and is a
 * silent no-op where neither exists or the browser blocks it.
 */
export function vibrateShort(): void {
  lightImpact(resolveUxSettings(useAppStore.getState().settings).hapticsEnabled);
}
