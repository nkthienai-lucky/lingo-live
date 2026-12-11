import { useAppStore, type AppScreen } from '../../state/appStore';
import { sessionShellActions, useSessionPhase } from '../../state/sessionPhase';

/** Top-level navigation: a finished/failed session is reset first so the PWA banner can show (`BR-31`). */
export function goToTab(screen: AppScreen): void {
  const current = useSessionPhase.getState().sessionState;
  if (current === 'Warmup' || current === 'ErrorFallback' || current === 'Debrief') {
    sessionShellActions.resetToIdle();
  }
  useAppStore.getState().setActiveScreen(screen);
}
