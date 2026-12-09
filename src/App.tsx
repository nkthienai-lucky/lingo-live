import { BookOpen, Home, LogIn, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAppError,
  LingoAppError,
  type AppError,
  type RecoveryAction,
} from './core/errors/AppError';
import { createPlatformAdapters } from './adapters';
import type { PlatformAdapters } from './core/storage/ports';
import { t } from './locales';
import { useAppStore, type AppScreen } from './state/appStore';
import { useSessionStore, type SessionState } from './state/sessionStore';
import { AppErrorBoundary } from './ui/components/AppErrorBoundary';
import { LazyPanelBoundary } from './ui/components/LazyPanelBoundary';
import { PwaUpdateBanner } from './ui/components/PwaUpdateBanner';
import { ErrorSurface, isRecoveryActionAvailable } from './ui/components/ui/ErrorSurface';
import { InlineAlert } from './ui/components/ui/InlineAlert';
import { ToastRegion } from './ui/components/ui/ToastRegion';
import { useToastStore } from './state/toastStore';
import { useDocumentTitle } from './ui/hooks/useDocumentTitle';
import { useOnlineStatus } from './ui/hooks/useOnlineStatus';
import { HomeScreen } from './ui/screens/HomeScreen';
import { isPrefetchInFlight, prefetchNow, prefetchOnIdle } from './ui/utils/prefetch';
import { canReloadNow, reloadApp } from './ui/utils/reloadApp';

const loadKeyVault = () => import('./ui/components/KeyVaultModal');
const loadStage = () => import('./ui/screens/StageScreen');
const loadWarmup = () => import('./ui/screens/WarmupScreen');
const loadLibrary = () => import('./ui/screens/LibraryScreen');
const loadSettings = () => import('./ui/screens/SettingsScreen');

const KeyVaultModal = lazy(loadKeyVault);

declare global {
  var __LINGO_TEST_ADAPTERS__: Partial<PlatformAdapters> | undefined;
}

const StageScreen = lazy(() => loadStage().then((mod) => ({ default: mod.StageScreen })));
const WarmupScreen = lazy(() => loadWarmup().then((mod) => ({ default: mod.WarmupScreen })));
const DebriefScreen = lazy(() => import('./ui/screens/DebriefScreen'));
const LibraryScreen = lazy(loadLibrary);
const SettingsScreen = lazy(loadSettings);

const THEME_MIRROR_KEY = 'lingo.theme.v1';
const CANVAS_FALLBACK = { dark: '#090b10', light: '#f6f7fa' } as const;

function isStageSessionState(
  state: SessionState,
  evaluatingOrigin: 'stage' | 'debrief' | null,
): boolean {
  // Evaluating belongs to the Debrief screen (real progress, `UX-DBF-16`), whatever the origin.
  void evaluatingOrigin;
  return (
    state === 'Connecting' ||
    state === 'SetupPending' ||
    state === 'Ready' ||
    state === 'Reconnecting' ||
    state === 'ErrorFallback'
  );
}

function SkeletonBlock({ className }: { className: string }) {
  return <div className={`lingo-shimmer rounded-xl ${className}`} aria-hidden="true" />;
}

/**
 * Screen-shaped placeholder shown while data (`!bootstrapped`) or a lazy chunk is loading, so a late
 * Home never flashes "no key yet" and CLS stays low (`UX-NAV-16`, `UX-NAV-52`, `UX-XC-39`).
 */
function ScreenSkeleton({ screen, testId }: { screen: AppScreen; testId: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6"
    >
      <span className="sr-only">{t('uxShell.loadingScreen')}</span>
      {screen === 'library' ? (
        <>
          <SkeletonBlock className="h-11 w-full max-w-md" />
          <SkeletonBlock className="h-28 w-full" />
          <SkeletonBlock className="h-28 w-full" />
          <SkeletonBlock className="h-28 w-full" />
        </>
      ) : screen === 'settings' ? (
        <>
          <SkeletonBlock className="h-40 w-full" />
          <SkeletonBlock className="h-40 w-full" />
          <SkeletonBlock className="h-40 w-full" />
        </>
      ) : (
        <>
          <SkeletonBlock className="h-36 w-full" />
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonBlock className="h-36" />
            <SkeletonBlock className="h-36" />
          </div>
        </>
      )}
    </div>
  );
}

const SCREEN_TITLE_KEY = {
  home: 'uxShell.title.home',
  warmup: 'uxShell.title.warmup',
  stage: 'uxShell.title.stage',
  debrief: 'uxShell.title.debrief',
  library: 'uxShell.title.library',
  settings: 'uxShell.title.settings',
  explore: 'uxShell.title.explore',
  review: 'uxShell.title.review',
} as const;

/** Rebuilds a failed boot error as a retry-only fatal block: nothing else works before bootstrap. */
function toBootRetryError(err: AppError): LingoAppError {
  return new LingoAppError(err.code, {
    severity: 'FATAL',
    recoveryAction: 'RETRY',
    userMessageVi: err.userMessageVi,
    ...(err.httpStatus !== undefined ? { httpStatus: err.httpStatus } : {}),
  });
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
  const motionPreference = useAppStore((s) => s.settings.motionPreference);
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
  const [bootAttempt, setBootAttempt] = useState(0);
  const [chunkFailed, setChunkFailed] = useState(false);
  const [keyVaultAttempt, setKeyVaultAttempt] = useState(0);
  // A rejected `lazy()` stays rejected, so a retry needs a fresh component.
  const KeyVaultLazy = useMemo(
    () => (keyVaultAttempt === 0 ? KeyVaultModal : lazy(loadKeyVault)),
    [keyVaultAttempt],
  );
  const isOnline = useOnlineStatus();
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
  }, [bootstrap, bootstrapped, bootAttempt]);

  useEffect(() => {
    // "Giảm chuyển động" (Settings): `tokens.css` reduces animation under `data-motion="reduce"`.
    const root = document.documentElement;
    if (motionPreference === 'reduce') {
      root.dataset.motion = 'reduce';
    } else {
      delete root.dataset.motion;
    }
  }, [motionPreference]);

  useEffect(() => {
    if (!bootstrapped && theme === 'system') {
      // The store default must not clobber the theme the pre-paint script in index.html applied
      // before the saved settings load; an explicit choice (header button) still applies at once.
      return;
    }
    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null;

    const applyTheme = () => {
      const root = document.documentElement;
      if (theme === 'dark' || theme === 'light') {
        root.dataset.theme = theme;
      } else {
        delete root.dataset.theme;
      }
      const resolvedIsLight = theme === 'light' || (theme === 'system' && Boolean(mql?.matches));
      const canvas =
        getComputedStyle(root).getPropertyValue('--bg-canvas').trim() ||
        CANVAS_FALLBACK[resolvedIsLight ? 'light' : 'dark'];
      document
        .querySelectorAll('meta[name="theme-color"]')
        .forEach((meta) => meta.setAttribute('content', canvas));
    };

    applyTheme();
    try {
      // Cheap mirror read by the pre-paint script so a saved choice never flashes (`UX-DS-10`).
      window.localStorage.setItem(THEME_MIRROR_KEY, theme);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this visit.
    }
    if (theme !== 'system' || !mql) {
      return;
    }
    mql.addEventListener?.('change', applyTheme);
    return () => mql.removeEventListener?.('change', applyTheme);
  }, [theme, bootstrapped]);

  useEffect(() => {
    // `vite:preloadError` fires when a lazy chunk fails (new deploy, flaky network). Never reload
    // here: inside a live session that would drop it (`BR-31`); just report and let the user choose.
    // Do NOT `preventDefault()`: Vite would then swallow the error and `import()` would resolve to
    // `undefined`, crashing `lazy()`. Left alone, the rejection reaches the error boundaries.
    const onPreloadError = () => {
      if (isPrefetchInFlight()) {
        // A background prefetch missed; it swallows its own error and the user did nothing.
        return;
      }
      setChunkFailed(true);
    };
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => window.removeEventListener('vite:preloadError', onPreloadError);
  }, []);

  useEffect(() => {
    if (!bootstrapped) {
      return;
    }
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
      ?.saveData;
    if (saveData) {
      return;
    }
    return prefetchOnIdle([loadKeyVault, loadWarmup, loadStage]);
  }, [bootstrapped]);

  useDocumentTitle(t(SCREEN_TITLE_KEY[activeScreen]));

  useEffect(() => {
    const prev = prevSessionRef.current;
    prevSessionRef.current = { state: sessionState, origin: evaluatingOrigin };
    const isNowStage = isStageSessionState(sessionState, evaluatingOrigin);
    const wasStage = isStageSessionState(prev.state, prev.origin);
    if (isNowStage && !wasStage) {
      setActiveScreen('stage');
    } else if (sessionState === 'Evaluating' && prev.state !== 'Evaluating') {
      setActiveScreen('debrief');
    } else if (sessionState === 'Debrief' && prev.state !== 'Debrief') {
      const current = useAppStore.getState().activeScreen;
      if (prev.state === 'Evaluating' && current !== 'debrief' && current !== 'stage') {
        // The learner left while grading ran in the background: notify instead of yanking them.
        useToastStore
          .getState()
          .push({ tone: 'success', message: t('uxDebrief.toast.evalDoneInBackground') });
      } else {
        setActiveScreen('debrief');
      }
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
    if (
      typeof window !== 'undefined' &&
      typeof window.scrollTo === 'function' &&
      !/jsdom/i.test(navigator.userAgent)
    ) {
      window.scrollTo({ top: 0, behavior: 'instant' });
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

  const isBusyLiveSession =
    sessionState === 'Connecting' ||
    sessionState === 'SetupPending' ||
    sessionState === 'Ready' ||
    sessionState === 'Reconnecting' ||
    sessionState === 'Evaluating';
  // Home stays reachable while grading runs in the background (`UX-DBF-16`); other screens could
  // start a session and discard the in-flight evaluation, so they stay locked.
  const isHomeLocked = isBusyLiveSession && sessionState !== 'Evaluating';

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
      ? t('uxShell.themeToLight')
      : theme === 'light'
        ? t('uxShell.themeToSystem')
        : t('uxShell.themeToDark');

  const retryBoot = () => {
    clearLastError();
    bootStartedRef.current = false;
    setBootAttempt((n) => n + 1);
  };

  const handleErrorAction = (action: RecoveryAction) => {
    if (!isRecoveryActionAvailable(action)) {
      return;
    }
    switch (action) {
      case 'SWITCH_KEY':
      case 'SELECT_MODEL':
        setIsKeyVaultOpen(true);
        break;
      case 'EXPORT_BACKUP':
      case 'CONFIGURE_SYNC':
        clearLastError();
        navigateTopNav('settings');
        break;
      case 'OPEN_HTTPS':
        window.location.assign(window.location.href.replace(/^http:/, 'https:'));
        break;
      case 'RELOAD_PWA':
        reloadApp();
        break;
      case 'REQUEST_MIC': {
        // Call synchronously inside the click so the browser prompt keeps its user gesture (`ADR-002`).
        const audio = useAppStore.getState().adapters?.audio;
        if (!audio?.requestPermission) {
          clearLastError();
          break;
        }
        void audio
          .requestPermission()
          .then((granted) => {
            if (granted) {
              clearLastError();
            }
          })
          .catch(() => undefined);
        break;
      }
      case 'RETRY':
      default:
        clearLastError();
        break;
    }
  };

  const skipToMain = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const main = screenShellRef.current?.querySelector<HTMLElement>('main');
    if (main) {
      if (!main.hasAttribute('tabindex')) {
        main.setAttribute('tabindex', '-1');
      }
      main.focus();
    }
  };

  const chunkReloadable = canReloadNow();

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
    <div className="lingo-canvas-ambient min-h-screen text-[var(--text-primary)]">
      <div inert={isKeyVaultOpen ? true : undefined} aria-hidden={isKeyVaultOpen || undefined}>
        <a
          href="#main-content"
          onClick={skipToMain}
          className="lingo-focusable sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-[var(--accent-solid-bg)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          {t('uxShell.skipToContent')}
        </a>
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-[var(--safe-top,env(safe-area-inset-top,0px))] [box-shadow:0_1px_0_var(--border-subtle)] sm:bg-[var(--bg-surface)]/92 sm:backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl flex-nowrap items-center justify-between gap-2 px-[max(1rem,var(--safe-left,env(safe-area-inset-left,0px)))] pr-[max(1rem,var(--safe-right,env(safe-area-inset-right,0px)))]">
            <button
              type="button"
              aria-label={t('app.name')}
              disabled={isHomeLocked}
              onClick={() => navigateTopNav('home')}
              className="lingo-press lingo-focusable min-h-10 sm:min-h-11 order-1 inline-flex shrink-0 items-center gap-2 rounded-xl px-1.5 py-1 text-base font-bold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)] ring-1 ring-inset ring-white/10">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M5 10v4" />
                  <path d="M12 5v14" />
                  <path d="M19 9v6" />
                </svg>
              </span>
              <span className="tracking-tight">{t('app.name')}</span>
            </button>

            <nav
              aria-label={t('uxShell.navLabel')}
              className={`${
                isCompactStageHeader
                  ? 'hidden md:inline-flex'
                  : 'inline-flex max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:grid max-sm:grid-cols-3 max-sm:gap-1 max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:border-t max-sm:border-[var(--border-subtle)] max-sm:bg-[var(--bg-surface)]/95 max-sm:px-2 max-sm:pt-1.5 max-sm:pb-[max(0.375rem,env(safe-area-inset-bottom))] max-sm:backdrop-blur-md'
              } order-2 items-center gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-1 sm:ml-auto`}
            >
              <button
                type="button"
                aria-label={t('nav.home')}
                disabled={isHomeLocked}
                aria-current={activeScreen === 'home' ? 'page' : undefined}
                onClick={() => navigateTopNav('home')}
                className={`lingo-press lingo-focusable min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'home'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/45 hover:text-[var(--text-primary)]'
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
                onPointerEnter={() => prefetchNow(loadLibrary)}
                onFocus={() => prefetchNow(loadLibrary)}
                className={`lingo-press lingo-focusable min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'library'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/45 hover:text-[var(--text-primary)]'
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
                onPointerEnter={() => prefetchNow(loadSettings)}
                onFocus={() => prefetchNow(loadSettings)}
                className={`lingo-press lingo-focusable min-h-11 sm:min-h-9 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] sm:px-3 sm:text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                  activeScreen === 'settings'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/45 hover:text-[var(--text-primary)]'
                }`}
              >
                <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('nav.settings')}</span>
              </button>
            </nav>

            <div className="order-3 flex shrink-0 items-center gap-1.5 sm:gap-2">
              {!isOnline && (
                <span
                  data-testid="offline-pill"
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] px-2 text-xs font-medium text-[var(--text-primary)]"
                >
                  {t('uxShell.offline.pill')}
                </span>
              )}
              {isGoogleSignedIn && googleUser ? (
                <button
                  type="button"
                  data-testid="header-google-profile-btn"
                  aria-label={t('uxShell.googleAccount', { name: googleUser.name })}
                  disabled={isBusyLiveSession}
                  onClick={() => navigateTopNav('settings')}
                  className="lingo-press lingo-focusable min-h-10 sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)]/50 px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--tint-success-bg)] disabled:opacity-50 sm:px-2.5"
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
                    aria-label={t('uxShell.signInGoogle')}
                    disabled={isBusyLiveSession}
                    onClick={() => signInWithGoogle('/?screen=settings')}
                    className="lingo-press lingo-focusable min-h-10 sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:border-[var(--border-control-hover)] hover:bg-[var(--surface-control-hover)] disabled:opacity-50"
                  >
                    <LogIn className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('uxShell.signIn')}</span>
                  </button>
                )
              )}

              <button
                type="button"
                aria-label={themeAriaLabel}
                title={themeAriaLabel}
                onClick={cycleTheme}
                className="lingo-press lingo-focusable min-h-10 min-w-10 sm:min-h-11 sm:min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] hover:border-[var(--border-control-hover)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
              >
                {theme === 'dark' ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : theme === 'light' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>

        {(showPwaBanner || Boolean(lastAppError) || !isOnline || chunkFailed) && (
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-[max(1rem,var(--safe-left,env(safe-area-inset-left,0px)))] pr-[max(1rem,var(--safe-right,env(safe-area-inset-right,0px)))] pt-3">
            <PwaUpdateBanner />

            {!isOnline && (
              <InlineAlert tone="info" data-testid="offline-banner">
                {t('uxShell.offline.banner')}
              </InlineAlert>
            )}

            {chunkFailed && (
              <InlineAlert
                tone="warning"
                data-testid="chunk-error"
                onDismiss={() => setChunkFailed(false)}
                actions={
                  chunkReloadable ? (
                    <button
                      type="button"
                      onClick={() => reloadApp()}
                      className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid-bg)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
                    >
                      {t('uxShell.chunk.reload')}
                    </button>
                  ) : null
                }
              >
                {chunkReloadable ? t('uxShell.chunk.reloadPrompt') : t('uxShell.chunk.unavailable')}
              </InlineAlert>
            )}

            {lastAppError && bootstrapped && (
              <ErrorSurface
                error={lastAppError}
                onAction={handleErrorAction}
                onDismiss={() => clearLastError()}
              />
            )}
          </div>
        )}

        <div ref={screenShellRef}>
          <AppErrorBoundary>
            {!bootstrapped ? (
              lastAppError ? (
                <div className="mx-auto max-w-3xl px-4 py-8">
                  <ErrorSurface error={toBootRetryError(lastAppError)} onAction={retryBoot} />
                </div>
              ) : (
                <ScreenSkeleton screen={activeScreen} testId="app-boot-skeleton" />
              )
            ) : (
              <Suspense
                fallback={<ScreenSkeleton screen={activeScreen} testId="screen-skeleton" />}
              >
                <div key={activeScreen} className="lingo-screen-in">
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
                  {activeScreen === 'debrief' && (
                    <DebriefScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                  )}
                  {activeScreen === 'library' && (
                    <LibraryScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                  )}
                  {activeScreen === 'settings' && <SettingsScreen />}
                </div>
              </Suspense>
            )}
          </AppErrorBoundary>
        </div>
      </div>

      {isKeyVaultOpen && (
        <LazyPanelBoundary
          onRetry={() => setKeyVaultAttempt((n) => n + 1)}
          onClose={() => setIsKeyVaultOpen(false)}
        >
          <Suspense fallback={null}>
            <KeyVaultLazy isOpen={isKeyVaultOpen} onClose={() => setIsKeyVaultOpen(false)} />
          </Suspense>
        </LazyPanelBoundary>
      )}
      <ToastRegion />
    </div>
  );
}

export default App;
