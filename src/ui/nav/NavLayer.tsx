import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useAppStore, type AppScreen } from '../../state/appStore';
import { sessionShellActions, useSessionPhase } from '../../state/sessionPhase';
import { LazyPanelBoundary } from '../components/LazyPanelBoundary';
import { goToTab } from './goToTab';
import { createNavHistory, type NavHistory } from './NavHistory';
import { useBackButton } from './useBackButton';

const BackEndConfirm = lazy(() => import('./BackEndConfirm'));

function isLiveSession(state: string): boolean {
  return (
    state === 'Connecting' ||
    state === 'SetupPending' ||
    state === 'Ready' ||
    state === 'Reconnecting'
  );
}

/**
 * Back navigation (browser, installed PWA and Android hardware button): mirrors the visible screen
 * into `history`, closes dialogs first and, during a live session, only asks before leaving
 * (`UX-NAV-01`, `UX-XC-40`). Back never ends the session or reloads the page (`BR-31`): ending
 * happens only from the explicit confirmation below.
 *
 * Rendered by `App` as a lazy chunk so none of this ships in the entry bundle (`ADR-001`).
 */
export default function NavLayer({ screen }: { screen: AppScreen }) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const sessionState = useSessionPhase((s) => s.sessionState);
  const historyRef = useRef<NavHistory | null>(null);

  useEffect(() => {
    const history = createNavHistory({
      getScreen: () => useAppStore.getState().activeScreen,
      goTo: goToTab,
      getSessionState: () => useSessionPhase.getState().sessionState,
      requestEndSession: () => setIsConfirmOpen(true),
    });
    historyRef.current = history;
    const detach = history.attach();
    // Mirror the screen shown before this chunk arrived (e.g. a deep link) into history.
    history.sync(screen);
    return () => {
      historyRef.current = null;
      detach();
    };
    // Created once; later screen changes are mirrored by the next effect.
  }, []);
  useEffect(() => historyRef.current?.sync(screen), [screen]);
  useBackButton((canGoBack, exitApp) => historyRef.current?.onNativeBack(canGoBack, exitApp));

  // The session ended on its own (or the learner left through the UI): the question is moot.
  useEffect(() => {
    if (isConfirmOpen && !isLiveSession(sessionState)) {
      setIsConfirmOpen(false);
    }
  }, [isConfirmOpen, sessionState]);

  if (!isConfirmOpen) {
    return null;
  }
  return (
    <LazyPanelBoundary onRetry={() => undefined} onClose={() => setIsConfirmOpen(false)}>
      <Suspense fallback={null}>
        <BackEndConfirm
          isOpen
          onStay={() => setIsConfirmOpen(false)}
          onEnd={() => {
            setIsConfirmOpen(false);
            // The learner confirmed in the dialog; Back alone never gets here (`BR-31`).
            void sessionShellActions.endSession();
          }}
        />
      </Suspense>
    </LazyPanelBoundary>
  );
}
