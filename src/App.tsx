import { AlertCircle, BookOpen, Home, KeyRound, Sparkles, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createAppError, LingoAppError } from './core/errors/AppError';
import { createPlatformAdapters } from './adapters';
import type { PlatformAdapters } from './core/storage/ports';
import { t } from './locales';
import { useAppStore, type AppScreen } from './state/appStore';
import { useSessionStore, type SessionState } from './state/sessionStore';
import { AppErrorBoundary } from './ui/components/AppErrorBoundary';
import { PwaUpdateBanner } from './ui/components/PwaUpdateBanner';
import { HomeScreen } from './ui/screens/HomeScreen';
import { formatUiError } from './ui/utils/formatUiError';

const KeyVaultModal = lazy(() => import('./ui/components/KeyVaultModal'));

declare global {
  var __LINGO_TEST_ADAPTERS__: Partial<PlatformAdapters> | undefined;
}

const StageScreen = lazy(() =>
  import('./ui/screens/StageScreen').then((mod) => ({ default: mod.StageScreen })),
);
const WarmupScreen = lazy(() =>
  import('./ui/screens/WarmupScreen').then((mod) => ({ default: mod.WarmupScreen })),
);
const DebriefScreen = lazy(() => import('./ui/screens/DebriefScreen'));
const LibraryScreen = lazy(() => import('./ui/screens/LibraryScreen'));

function isStageSessionState(
  state: SessionState,
  evaluatingOrigin: 'stage' | 'debrief' | null,
): boolean {
  if (state === 'Evaluating' && evaluatingOrigin === 'debrief') {
    return false;
  }
  return (
    state === 'Connecting' ||
    state === 'SetupPending' ||
    state === 'Ready' ||
    state === 'Reconnecting' ||
    state === 'Evaluating' ||
    state === 'ErrorFallback'
  );
}

/**
 * Root LingoLive application shell (`SPEC-P1-M1`, `DOC-03` §1).
 * Owns adapter composition (`createPlatformAdapters()` or `__LINGO_TEST_ADAPTERS__`),
 * theme syncing, global Key Vault trigger, `BR-31` PWA banner, ErrorBoundary, and lazy screens.
 */
export function App() {
  const bootstrapped = useAppStore((s) => s.bootstrapped);
  const activeScreen = useAppStore((s) => s.activeScreen);
  const theme = useAppStore((s) => s.theme);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const lastAppError = useAppStore((s) => s.lastAppError);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const clearLastError = useAppStore((s) => s.clearLastError);

  const sessionState = useSessionStore((s) => s.sessionState);
  const evaluatingOrigin = useSessionStore((s) => s.evaluatingOrigin);

  const [isKeyVaultOpen, setIsKeyVaultOpen] = useState(false);
  const bootStartedRef = useRef(false);
  const prevSessionRef = useRef<{
    state: SessionState;
    origin: 'stage' | 'debrief' | null;
  }>({ state: sessionState, origin: evaluatingOrigin });
  const prevScreenRef = useRef<AppScreen>(activeScreen);
  const screenShellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (bootstrapped || bootStartedRef.current) {
      return;
    }
    bootStartedRef.current = true;
    let cancelled = false;
    const overrides = globalThis.__LINGO_TEST_ADAPTERS__;
    const hasAllOverrides = Boolean(
      overrides?.target &&
      overrides?.audio &&
      overrides?.localDb &&
      overrides?.keyStorage &&
      overrides?.cloudSync,
    );

    void (async () => {
      try {
        const adapters: PlatformAdapters = hasAllOverrides
          ? (overrides as PlatformAdapters)
          : overrides
            ? { ...(await createPlatformAdapters()), ...overrides }
            : await createPlatformAdapters();
        if (!cancelled) {
          await bootstrap(adapters);
        }
      } catch (err) {
        if (!cancelled) {
          const appErr =
            err instanceof LingoAppError
              ? err
              : createAppError('LL-DB-606', {
                  safeContext: { reason: 'adapter_init_failed' },
                });
          useAppStore.setState({ lastAppError: appErr });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bootstrap, bootstrapped]);

  useEffect(() => {
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.dataset.theme = theme;
    } else {
      delete document.documentElement.dataset.theme;
    }
  }, [theme]);

  useEffect(() => {
    const prev = prevSessionRef.current;
    prevSessionRef.current = { state: sessionState, origin: evaluatingOrigin };
    const isNowStage = isStageSessionState(sessionState, evaluatingOrigin);
    const wasStage = isStageSessionState(prev.state, prev.origin);
    if (isNowStage && !wasStage) {
      setActiveScreen('stage');
    } else if (sessionState === 'Debrief' && prev.state !== 'Debrief') {
      setActiveScreen('debrief');
    }
  }, [sessionState, evaluatingOrigin, setActiveScreen]);

  useEffect(() => {
    if (prevScreenRef.current === activeScreen) {
      return;
    }
    prevScreenRef.current = activeScreen;
    if (isKeyVaultOpen) {
      return;
    }

    const container = screenShellRef.current;
    if (!container) {
      return;
    }

    const focusLandmark = (): boolean => {
      const target = container.querySelector<HTMLElement>('main h1, main');
      if (!target) {
        return false;
      }
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus();
      return true;
    };

    if (focusLandmark()) {
      return;
    }

    const observer = new MutationObserver(() => {
      if (focusLandmark()) {
        observer.disconnect();
      }
    });
    observer.observe(container, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activeScreen, isKeyVaultOpen]);

  const activeKey = apiKeys.find((item) => item.id === activeKeyId || item.isActive) ?? null;
  const isBusyLiveSession =
    sessionState === 'Connecting' ||
    sessionState === 'SetupPending' ||
    sessionState === 'Ready' ||
    sessionState === 'Reconnecting' ||
    sessionState === 'Evaluating';

  const navigateTopNav = (screen: 'home' | 'library') => {
    const current = useSessionStore.getState().sessionState;
    if (current === 'Warmup' || current === 'ErrorFallback' || current === 'Debrief') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen(screen);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div inert={isKeyVaultOpen ? true : undefined} aria-hidden={isKeyVaultOpen || undefined}>
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusyLiveSession}
                onClick={() => navigateTopNav('home')}
                className="min-h-11 inline-flex items-center gap-2 rounded-xl px-2 py-1 text-base font-bold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Sparkles className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
                <span>{t('app.name')}</span>
              </button>
            </div>

            <nav aria-label={t('app.name')} className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'home' ? 'page' : undefined}
                onClick={() => navigateTopNav('home')}
                className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'home'
                    ? 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                <span>{t('nav.home')}</span>
              </button>

              <button
                type="button"
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'library' ? 'page' : undefined}
                onClick={() => navigateTopNav('library')}
                className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'library'
                    ? 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--state-ai-speaking)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>{t('nav.libraryAndSettings')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsKeyVaultOpen(true)}
                className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                <KeyRound
                  className={`h-4 w-4 ${
                    activeKey ? 'text-[var(--state-success)]' : 'text-[var(--state-waiting)]'
                  }`}
                  aria-hidden="true"
                />
                <span>{t('nav.keyVault')}</span>
                {activeKey && (
                  <span className="hidden rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs text-[var(--state-success)] sm:inline">
                    {activeKey.label}
                  </span>
                )}
              </button>
            </nav>
          </div>
        </header>

        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3">
          <PwaUpdateBanner />

          {lastAppError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm text-[var(--state-recording)]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formatUiError(lastAppError)}</span>
              </div>
              <button
                type="button"
                aria-label={t('nav.closeError')}
                onClick={() => clearLastError()}
                className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div ref={screenShellRef}>
          <AppErrorBoundary>
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-live="polite"
                  className="mx-auto max-w-5xl px-4 py-8 text-center text-sm text-[var(--text-secondary)]"
                >
                  {t('app.loading')}
                </div>
              }
            >
              {activeScreen === 'home' && (
                <HomeScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
              )}
              {activeScreen === 'warmup' && (
                <WarmupScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
              )}
              {activeScreen === 'stage' && (
                <StageScreen
                  isKeyVaultOpen={isKeyVaultOpen}
                  onOpenKeyVault={() => setIsKeyVaultOpen(true)}
                />
              )}
              {activeScreen === 'debrief' && <DebriefScreen />}
              {activeScreen === 'library' && (
                <LibraryScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
              )}
            </Suspense>
          </AppErrorBoundary>
        </div>
      </div>

      <Suspense fallback={null}>
        {isKeyVaultOpen && (
          <KeyVaultModal isOpen={isKeyVaultOpen} onClose={() => setIsKeyVaultOpen(false)} />
        )}
      </Suspense>
    </div>
  );
}

export default App;
