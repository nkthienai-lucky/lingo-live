import {
  AlertCircle,
  BookOpen,
  Home,
  KeyRound,
  LogIn,
  Monitor,
  Moon,
  Settings,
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
const SettingsScreen = lazy(() => import('./ui/screens/SettingsScreen'));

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
  const googleAuthStatus = useAppStore((s) => s.googleAuthStatus);
  const googleUser = useAppStore((s) => s.googleUser);
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const lastAppError = useAppStore((s) => s.lastAppError);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setTheme = useAppStore((s) => s.setTheme);
  const signInWithGoogle = useAppStore((s) => s.signInWithGoogle);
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

  const navigateTopNav = (screen: 'home' | 'library' | 'settings') => {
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

  const isCompactStageHeader =
    (activeScreen === 'stage' && isBusyLiveSession) || activeScreen === 'warmup';
  const showPwaBanner =
    pwaUpdateAvailable && (sessionState === 'Idle' || sessionState === 'Debrief');
  const isGoogleSignedIn = googleAuthStatus === 'signed_in' && googleUser !== null;
  const googleAvatarInitial = (
    googleUser?.name?.trim()[0] ||
    googleUser?.email?.[0] ||
    'G'
  ).toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div inert={isKeyVaultOpen ? true : undefined} aria-hidden={isKeyVaultOpen || undefined}>
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:bg-[var(--bg-surface)]/92 sm:backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl flex-nowrap items-center justify-between gap-2 px-3 sm:px-4">
            <button
              type="button"
              aria-label={t('app.name')}
              disabled={isBusyLiveSession}
              onClick={() => navigateTopNav('home')}
              className="min-h-10 sm:min-h-11 order-1 inline-flex shrink-0 items-center gap-2 rounded-xl px-1.5 py-1 text-base font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="tracking-tight">{t('app.name')}</span>
            </button>

            <nav
              aria-label={t('app.name')}
              className={`${
                isCompactStageHeader
                  ? 'hidden md:inline-flex'
                  : 'inline-flex max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:grid max-sm:grid-cols-3 max-sm:gap-1 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:border-t max-sm:border-[var(--border-subtle)] max-sm:bg-[var(--bg-surface)]/95 max-sm:px-2 max-sm:pt-1.5 max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))] max-sm:backdrop-blur-md'
              } order-2 items-center gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-1 sm:ml-auto`}
            >
              <button
                type="button"
                aria-label={t('nav.home')}
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'home' ? 'page' : undefined}
                onClick={() => navigateTopNav('home')}
                className={`min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'home'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('nav.home')}</span>
              </button>

              <button
                type="button"
                aria-label={t('nav.library')}
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'library' ? 'page' : undefined}
                onClick={() => navigateTopNav('library')}
                className={`min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'library'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('nav.library')}</span>
              </button>

              <button
                type="button"
                aria-label={t('nav.settings')}
                disabled={isBusyLiveSession}
                aria-current={activeScreen === 'settings' ? 'page' : undefined}
                onClick={() => navigateTopNav('settings')}
                className={`min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'settings'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('nav.settings')}</span>
              </button>
            </nav>

            <div className="order-3 flex shrink-0 items-center gap-1.5 sm:gap-2">
              {isGoogleSignedIn && googleUser ? (
                <button
                  type="button"
                  data-testid="header-google-profile-btn"
                  aria-label={`Tài khoản Google: ${googleUser.name}`}
                  disabled={isBusyLiveSession}
                  onClick={() => navigateTopNav('settings')}
                  className="min-h-10 sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)]/50 px-2 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--tint-success-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 sm:px-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-solid-bg)] text-[11px] font-bold text-white"
                  >
                    {googleAvatarInitial}
                  </span>
                  <span className="hidden max-w-[96px] truncate md:inline">
                    {googleUser.name.split(' ')[0]}
                  </span>
                </button>
              ) : (
                googleAuthStatus === 'signed_out' && (
                  <button
                    type="button"
                    data-testid="header-google-signin-btn"
                    aria-label="Đăng nhập Google"
                    disabled={isBusyLiveSession}
                    onClick={() => signInWithGoogle('/?screen=settings')}
                    className="min-h-10 sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span className="hidden sm:inline">Đăng nhập</span>
                  </button>
                )
              )}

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
              {activeScreen === 'settings' && (
                <SettingsScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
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
