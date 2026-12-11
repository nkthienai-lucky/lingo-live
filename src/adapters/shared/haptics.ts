/** How a haptic cue was delivered (`UX-XC-44`, `UX-BM-10`). `none` = disabled or nothing available. */
export type HapticOutcome = 'native' | 'vibrate' | 'visual' | 'none';

const VIBRATE_MS = 15;
const VISUAL_PULSE_MS = 110;

function prefersReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.motion === 'reduce') {
    return true;
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** iOS Safari/WKWebView has no Vibration API: a brief press-in on the control stands in for it. */
function visualPulse(target: Element | null | undefined): boolean {
  if (!target || typeof target.animate !== 'function' || prefersReducedMotion()) {
    return false;
  }
  target.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(0.94)' }, { transform: 'scale(1)' }],
    { duration: VISUAL_PULSE_MS, easing: 'ease-out' },
  );
  return true;
}

/**
 * One light haptic cue for a mic press. `enabled=false` does nothing at all. Capacitor builds use
 * `@capacitor/haptics` (dynamic import, so the web entry never references it); the web uses
 * `navigator.vibrate` when it exists and otherwise a visual pulse on `target`. No sound is played,
 * so nothing can leak into the Turn WAV (`ADR-002`).
 */
export function lightImpact(enabled: boolean, target?: Element | null): HapticOutcome {
  if (!enabled) {
    return 'none';
  }
  if (import.meta.env?.VITE_TARGET === 'capacitor') {
    void import('@capacitor/haptics')
      .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light }))
      .catch(() => undefined);
    return 'native';
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (navigator.vibrate(VIBRATE_MS)) {
        return 'vibrate';
      }
    } catch {
      // Vibration may be blocked by the browser; fall through to the visual cue.
    }
  }
  return visualPulse(target) ? 'visual' : 'none';
}
