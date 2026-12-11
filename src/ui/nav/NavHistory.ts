import type { AppScreen } from '../../state/appStore';
import type { SessionState } from '../../state/sessionStore';
import { closeTopModal } from '../components/ModalShell';
import { canonicalScreen, isNavTab } from './navScreens';

interface HistoryEntry {
  llScreen: AppScreen;
  llDepth: number;
}

export interface NavHistoryDeps {
  getScreen: () => AppScreen;
  /** Navigates like a tab tap (resets a finished/failed session first); must not push history. */
  goTo: (screen: AppScreen) => void;
  getSessionState: () => SessionState;
  /** Closes the topmost dialog/sheet; `true` when one was closed. Defaults to the `useDialogFocus` stack. */
  closeTopDialog?: () => boolean;
  /** Opens the end-session confirmation. Never ends the session itself (`BR-31`). */
  requestEndSession: () => void;
}

const LIVE_STATES: ReadonlySet<SessionState> = new Set([
  'Connecting',
  'SetupPending',
  'Ready',
  'Reconnecting',
]);

function readEntry(state: unknown): HistoryEntry | null {
  const entry = state as Partial<HistoryEntry> | null;
  return entry && typeof entry.llScreen === 'string'
    ? { llScreen: entry.llScreen, llDepth: entry.llDepth ?? 0 }
    : null;
}

/**
 * Lightweight navigation history (no router): top-level screens map to `history` entries so the
 * browser/PWA/Android Back works (`UX-NAV-01`, `UX-XC-40`).
 *
 * - Home -> another tab pushes one entry; tab -> tab replaces it, so Back from any tab lands on
 *   "Nói" (Home); Stage, Warmup and Debrief push their own entry.
 * - Back priority: close the top dialog -> confirm ending a live session -> previous screen.
 *   A cancelled Back re-pushes the entry, so the URL/stack never drift from the visible screen.
 * - Back never ends a session or reloads the page (`BR-31`); it only asks.
 */
export function createNavHistory(deps: NavHistoryDeps) {
  let depth = 0;
  const closeTopDialog = deps.closeTopDialog ?? closeTopModal;

  const write = (mode: 'push' | 'replace', screen: AppScreen, nextDepth: number) => {
    depth = nextDepth;
    const entry: HistoryEntry = { llScreen: screen, llDepth: nextDepth };
    if (mode === 'push') {
      window.history.pushState(entry, '');
    } else {
      window.history.replaceState(entry, '');
    }
  };

  /** Mirrors a screen change (made by anything) into history. */
  const sync = (screen: AppScreen) => {
    const next = canonicalScreen(screen);
    const current = readEntry(window.history.state);
    if (current?.llScreen === next) {
      depth = current.llDepth;
      return;
    }
    if (next === 'home' && current && isNavTab(current.llScreen) && current.llDepth > 0) {
      // Tapping "Nói" from a tab pops its entry instead of stacking a second Home.
      window.history.back();
      return;
    }
    if (
      isNavTab(next) &&
      next !== 'home' &&
      current &&
      isNavTab(current.llScreen) &&
      current.llScreen !== 'home'
    ) {
      write('replace', next, current.llDepth);
      return;
    }
    write('push', next, (current?.llDepth ?? depth) + 1);
  };

  const restoreCurrent = (screen: AppScreen, entryDepth: number) =>
    write('push', canonicalScreen(screen), entryDepth);

  const onPopState = (event: PopStateEvent) => {
    const target = readEntry(event.state);
    if (!target) {
      return;
    }
    const current = canonicalScreen(deps.getScreen());
    const state = deps.getSessionState();
    // The pop already moved the browser one entry back; re-push the entry we are staying on.
    const stay = () => restoreCurrent(current, depth);

    if (closeTopDialog()) {
      stay();
      return;
    }
    if (LIVE_STATES.has(state)) {
      stay();
      deps.requestEndSession();
      return;
    }
    if (state === 'Evaluating') {
      stay();
      return;
    }
    const screen = isNavTab(target.llScreen) ? target.llScreen : 'home';
    depth = target.llDepth;
    if (screen !== target.llScreen) {
      window.history.replaceState({ llScreen: screen, llDepth: target.llDepth }, '');
    }
    if (screen !== current) {
      deps.goTo(screen);
    }
  };

  /** Native hardware Back (Capacitor): same priority list, falling back to `history.back()`. */
  const onNativeBack = (canGoBack: boolean, exitApp: () => void) => {
    if (closeTopDialog()) {
      return;
    }
    if (LIVE_STATES.has(deps.getSessionState())) {
      deps.requestEndSession();
      return;
    }
    if (canGoBack) {
      window.history.back();
    } else {
      exitApp();
    }
  };

  const attach = () => {
    const screen = canonicalScreen(deps.getScreen());
    if (isNavTab(screen) && screen !== 'home') {
      // Opened straight on a tab (deep link): keep Home underneath so Back leads there.
      write('replace', 'home', 0);
      write('push', screen, 1);
    } else {
      write('replace', screen, 0);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  };

  return { attach, sync, onNativeBack };
}

export type NavHistory = ReturnType<typeof createNavHistory>;
