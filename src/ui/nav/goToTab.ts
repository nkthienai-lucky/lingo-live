import { useAppStore, type AppScreen } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';

/** Top-level navigation: a finished/failed session is reset first so the PWA banner can show (`BR-31`). */
export function goToTab(screen: AppScreen): void {
  const current = useSessionStore.getState().sessionState;
  if (current === 'Warmup' || current === 'ErrorFallback' || current === 'Debrief') {
    useSessionStore.getState().resetToIdle();
  }
  useAppStore.getState().setActiveScreen(screen);
}
