import {
  AlertCircle,
  BookOpen,
  Home,
  KeyRound,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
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
 * theme syncing + meta theme-color sync, compact studio nav, global Key Vault trigger,
 * `BR-31` PWA banner, ErrorBoundary, and lazy screens.
 */
export function App() {
  const bootstrapped = useAppStore((s) => s.bootstrapped);
  const activeScreen = useAppStore((s) => s.activeScreen);
  const theme = useAppStore((s) => s.theme);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const lastAppError = useAppStore((s) => s.lastAppError);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setTheme = useAppStore((s) => s.setTheme);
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

    const prefersLight =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: light)').matches;
    const resolvedIsLight = theme === 'light' || (theme === 'system' && prefersLight);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedIsLight ? '#f5f7fb' : '#090d16');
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
    if (isKeyVaultOpen) {
      return;
    }
    if (prevScreenRef.current === activeScreen) {
      return;
    }
    prevScreenRef.current = activeScreen;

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

  const cycleTheme = () => {
    const nextTheme = theme === 'system' ? 'dark' : theme === 'dark' ? 'light' : 'system';
    setTheme(nextTheme);
  };

  const themeAriaLabel =
    theme === 'dark'
      ? 'Đang dùng giao diện Tối — bấm để chuyển Sáng'
      : theme === 'light'
        ? 'Đang dùng giao diện Sáng — bấm để theo Hệ thống'
        : 'Đang dùng giao diện Hệ thống — bấm để chuyển Tối';

  const isCompactStageHeader = activeScreen === 'stage' && isBusyLiveSession;
  const showPwaBanner =
    pwaUpdateAvailable && (sessionState === 'Idle' || sessionState === 'Debrief');

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div inert={isKeyVaultOpen ? true : undefined} aria-hidden={isKeyVaultOpen || undefined}>
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 backdrop-blur-md">
          <div className="mx-auto flex min-h-14 max-w-6xl flex-nowrap items-center justify-between gap-1.5 px-3 py-1 sm:gap-2 sm:px-4">
            <button
              type="button"
              aria-label={t('app.name')}
              disabled={isBusyLiveSession}
              onClick={() => navigateTopNav('home')}
              className="min-h-10 sm:min-h-11 order-1 inline-flex shrink-0 items-center gap-2 rounded-xl px-1 py-1 text-base font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="hidden tracking-tight sm:inline">{t('app.name')}</span>
            </button>

            <nav
              aria-label={t('app.name')}
              className={`${
                isCompactStageHeader ? 'hidden md:inline-flex' : 'inline-flex min-w-0 shrink'
              } order-2 items-center gap-0.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-0.5 sm:gap-1 sm:p-1 md:ml-auto`}
            >
              <button
                type="button"
                aria-label={t('nav.home')}
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'home' ? 'page' : undefined}
                onClick={() => navigateTopNav('home')}
                className={`min-h-9 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-sm sm:font-medium ${
                  activeScreen === 'home'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Home className="h-3.5 w-3.5 shrink-0 md:h-4 md:w-4" aria-hidden="true" />
                <span className="truncate">{t('nav.home')}</span>
              </button>

              <button
                type="button"
                aria-label={t('nav.libraryAndSettings')}
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'library' ? 'page' : undefined}
                onClick={() => navigateTopNav('library')}
                className={`min-h-9 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-sm sm:font-medium ${
                  activeScreen === 'library'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 md:h-4 md:w-4" aria-hidden="true" />
                <span className="sm:hidden">{t('nav.library')}</span>
                <span className="hidden truncate sm:inline">{t('nav.libraryAndSettings')}</span>
              </button>
            </nav>

            <div className="order-3 flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                aria-label={themeAriaLabel}
                title={themeAriaLabel}
                onClick={cycleTheme}
                className="min-h-10 min-w-10 sm:min-h-11 sm:min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                {theme === 'dark' ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : theme === 'light' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                aria-label="Quản lý API Key — Key Vault"
                onClick={() => setIsKeyVaultOpen(true)}
                className={`min-h-10 min-w-10 sm:min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] sm:px-3 ${
                  activeKey
                    ? 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                    : 'border-[var(--state-waiting)]/60 bg-[var(--tint-wait-bg)] text-[var(--state-waiting)] hover:opacity-95'
                }`}
              >
                <KeyRound
                  className={`h-4 w-4 shrink-0 ${
                    activeKey ? 'text-[var(--state-success)]' : 'text-[var(--state-waiting)]'
                  }`}
                  aria-hidden="true"
                />
                <span className="hidden whitespace-nowrap sm:inline">{t('nav.keyVault')}</span>
                {activeKey && (
                  <span className="hidden rounded-md bg-[var(--tint-success-bg)] px-1.5 py-0.5 text-xs font-medium text-[var(--state-success)] md:inline">
                    {activeKey.label}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        {(showPwaBanner || Boolean(lastAppError)) && (
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3">
            <PwaUpdateBanner />

            {lastAppError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-4 py-2.5 text-sm text-[var(--state-recording)]"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{formatUiError(lastAppError)}</span>
                </div>
                <button
                  type="button"
                  aria-label={t('nav.closeError')}
                  onClick={() => clearLastError()}
                  className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1.5 hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}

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
