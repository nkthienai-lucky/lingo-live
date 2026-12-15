import { BookOpen, Compass, LogIn, Mic, Monitor, Moon, Settings, Sun } from 'lucide-react';
import {
  Activity,
  lazy,
  Suspense,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  createAppError,
  LingoAppError,
  type AppError,
  type RecoveryAction,
} from './core/errors/AppError';
import { createPlatformAdapters } from './adapters';
import type { PlatformAdapters } from './core/storage/ports';
import { getLocale, getLocaleVersion, subscribeLocale, t } from './locales';
import { applyUiLanguage, resolveUiLanguage } from './locales/uiLanguage';
import { useAppStore, type AppScreen } from './state/appStore';
import { useSessionPhase } from './state/sessionPhase';
import type { SessionState } from './state/sessionTypes';
import { AppErrorBoundary } from './ui/components/AppErrorBoundary';
import { LazyPanelBoundary } from './ui/components/LazyPanelBoundary';
import { PwaUpdateBanner } from './ui/components/PwaUpdateBanner';
import { ErrorSurface, isRecoveryActionAvailable } from './ui/components/ui/ErrorSurface';
import { InlineAlert } from './ui/components/ui/InlineAlert';
import { ToastRegion } from './ui/components/ui/ToastRegion';
import { useToastStore } from './state/toastStore';
import { useDocumentTitle } from './ui/hooks/useDocumentTitle';
import { lazyWithRetry } from './ui/utils/lazyWithRetry';
import { goToTab } from './ui/nav/goToTab';
import { canonicalScreen } from './ui/nav/navScreens';
import { useOnlineStatus } from './ui/hooks/useOnlineStatus';
import { isReturningVisitor } from './state/returningVisitor';
import { afterFirstPaint } from './ui/utils/afterFirstPaint';
import { FirstVisitHome, HomeScreen } from './ui/screens/HomeScreen';
import { isPrefetchInFlight, prefetchNow, prefetchOnIdle } from './ui/utils/prefetch';
import { canReloadNow, reloadApp } from './ui/utils/reloadApp';

const loadKeyVault = () => import('./ui/components/KeyVaultModal');
const loadStage = () => import('./ui/screens/StageScreen');
const warmStagePanels = () => loadStage().then((mod) => mod.preloadStagePanels());
const loadWarmup = () => import('./ui/screens/WarmupScreen');
const loadExplore = () => import('./ui/screens/ExploreScreen');
const loadReview = () => import('./ui/screens/ReviewScreen');
const loadSettings = () => import('./ui/screens/SettingsScreen');

const KeyVaultModal = lazy(loadKeyVault);

declare global {
  var __LINGO_TEST_ADAPTERS__: Partial<PlatformAdapters> | undefined;
}

// Screens go through `lazyWithRetry`: the error boundary's "Thử lại" must be able to re-fetch a chunk.
const StageScreen = lazyWithRetry(() => loadStage().then((mod) => ({ default: mod.StageScreen })));
const WarmupScreen = lazyWithRetry(() =>
  loadWarmup().then((mod) => ({ default: mod.WarmupScreen })),
);
const DebriefScreen = lazyWithRetry(() => import('./ui/screens/DebriefScreen'));
const ExploreScreen = lazyWithRetry(loadExplore);
const ReviewScreen = lazyWithRetry(loadReview);
const NavLayer = lazy(() => import('./ui/nav/NavLayer'));
/** PWA install card is a browser concept; native shells never show it (`UX-XC-45`). */
const isNativeTarget =
  import.meta.env.VITE_TARGET === 'capacitor' || import.meta.env.VITE_TARGET === 'tauri';
const InstallPrompt = lazy(() => import('./ui/components/pwa/InstallPrompt'));
const SettingsScreen = lazyWithRetry(loadSettings);

/** Bottom bar / rail order: Nói · Khám phá · Ôn tập · Cài đặt (`OD-05`). */
const NAV_ITEMS = [
  { id: 'home', labelKey: 'nav.speakTab', Icon: Mic, load: undefined },
  { id: 'explore', labelKey: 'nav.explore', Icon: Compass, load: ExploreScreen.preload },
  { id: 'review', labelKey: 'nav.review', Icon: BookOpen, load: ReviewScreen.preload },
  { id: 'settings', labelKey: 'nav.settings', Icon: Settings, load: SettingsScreen.preload },
] as const;

/**
 * Screens whose code is already in memory render in the same frame as the tap; only a screen that
 * still has to load goes through the deferred path (`UX-PERF-01`). Home is in the entry chunk.
 */
const LAZY_SCREENS: Partial<Record<AppScreen, { isLoaded: () => boolean }>> = {
  warmup: WarmupScreen,
  stage: StageScreen,
  debrief: DebriefScreen,
  explore: ExploreScreen,
  review: ReviewScreen,
  settings: SettingsScreen,
};

const TAB_SCREENS = ['home', 'explore', 'review', 'settings'] as const;
type TabScreen = (typeof TAB_SCREENS)[number];

function isTabScreen(screen: AppScreen): screen is TabScreen {
  return (TAB_SCREENS as readonly AppScreen[]).includes(screen);
}

function isScreenReady(screen: AppScreen): boolean {
  return LAZY_SCREENS[screen]?.isLoaded() ?? true;
}

const THEME_MIRROR_KEY = 'lingo.theme.v1';
const CANVAS_FALLBACK = { dark: '#121829', light: '#f6f0e4' } as const;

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
/** Each screen's `<main>` column width, so the skeleton → screen swap does not move content. */
const SCREEN_MAX_WIDTH: Record<AppScreen, string> = {
  home: 'max-w-3xl',
  debrief: 'max-w-3xl',
  settings: 'max-w-2xl',
  warmup: 'max-w-4xl',
  stage: 'max-w-6xl',
  library: 'max-w-5xl',
  explore: 'max-w-5xl',
  review: 'max-w-5xl',
};

function ScreenSkeleton({ screen, testId }: { screen: AppScreen; testId: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`mx-auto flex w-full ${SCREEN_MAX_WIDTH[screen]} flex-col gap-4 px-4 py-6`}
    >
      <span className="sr-only">{t('uxShell.loadingScreen')}</span>
      {screen === 'review' || screen === 'explore' ? (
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
    ...(err.messageKey !== undefined ? { messageKey: err.messageKey } : {}),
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
  const hasSession = useAppStore((s) => s.sessions.some((session) => session.deletedAt == null));
  const theme = useAppStore((s) => s.theme);
  const motionPreference = useAppStore((s) => s.settings.motionPreference);
  const uiLanguage = useAppStore((s) => s.settings.uiLanguage);
  // Re-renders the shell (and, through the screen `key`, every screen) when the UI language changes
  // or its lazy strings arrive late (`WP-3.9`).
  const localeVersion = useSyncExternalStore(subscribeLocale, getLocaleVersion, getLocaleVersion);
  const googleAuthStatus = useAppStore((s) => s.googleAuthStatus);
  const googleUser = useAppStore((s) => s.googleUser);
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const lastAppError = useAppStore((s) => s.lastAppError);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const setTheme = useAppStore((s) => s.setTheme);
  const signInWithGoogle = useAppStore((s) => s.signInWithGoogle);
  const clearLastError = useAppStore((s) => s.clearLastError);

  const sessionState = useSessionPhase((s) => s.sessionState);
  const evaluatingOrigin = useSessionPhase((s) => s.evaluatingOrigin);

  const screen = canonicalScreen(activeScreen);
  // The nav highlight follows `screen` at once; the content follows `shownScreen`. While the next
  // screen's chunk loads, React keeps the current screen on view instead of swapping in a skeleton
  // and holding it for its 300 ms reveal throttle, so a tab tap never flashes or stalls (`UX-PERF-01`).
  const deferredScreen = useDeferredValue(screen);
  const shownScreen = isScreenReady(screen) ? screen : deferredScreen;
  const isScreenPending = shownScreen !== screen;
  // Tabs stay mounted (hidden) after their first visit, so going back to one only shows it again
  // instead of rebuilding its whole tree inside the tap (`UX-PERF-11`).
  // Entering a session flow drops them, so Warmup/Stage/Debrief run with the tabs unmounted.
  const [visitedTabs, setVisitedTabs] = useState<TabScreen[]>([]);
  if (isTabScreen(shownScreen)) {
    if (!visitedTabs.includes(shownScreen)) {
      setVisitedTabs([...visitedTabs, shownScreen]);
    }
  } else if (visitedTabs.length > 0) {
    setVisitedTabs([]);
  }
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
  // A brand-new visitor has no key, so Home can paint its first-run card before boot finishes.
  const [firstVisit] = useState(() => !globalThis.__LINGO_TEST_ADAPTERS__ && !isReturningVisitor());
  const bootStartedRef = useRef(false);
  const prevSessionRef = useRef<{
    state: SessionState;
    origin: 'stage' | 'debrief' | null;
  }>({ state: sessionState, origin: evaluatingOrigin });
  const prevScreenRef = useRef<AppScreen>(shownScreen);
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
        if (firstVisit) {
          // A brand-new visitor already sees the first-run card: let it paint before the adapter/database
          // chunks start downloading, so they do not delay the LCP element on a slow connection.
          await afterFirstPaint();
        }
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
    // Saved/synced/imported language wins once settings are loaded; boot already used the mirror.
    if (!bootstrapped) {
      return;
    }
    const wanted = resolveUiLanguage({ uiLanguage });
    if (wanted !== getLocale()) {
      void applyUiLanguage(wanted, { waitForLazy: false });
    }
  }, [bootstrapped, uiLanguage]);

  useEffect(() => {
    document.documentElement.lang = getLocale();
  }, [localeVersion]);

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
    if (!bootstrapped && theme === 'light') {
      // The store default ('light') must not clobber the theme the pre-paint script
      // (public/theme-boot.js) applied before the saved settings load; an explicit choice (header
      // button) still applies at once.
      return;
    }
    const mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      const root = document.documentElement;
      // Light is the `:root` default; `system` lets the dark-OS media query in tokens.css decide.
      root.dataset.theme = theme;
      const resolvedIsLight = theme === 'light' || (theme === 'system' && !mql?.matches);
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
    // Tabs first: their first tap must not wait on the network (`UX-PERF-02`).
    return prefetchOnIdle([
      ExploreScreen.preload,
      ReviewScreen.preload,
      SettingsScreen.preload,
      loadKeyVault,
      WarmupScreen.preload,
      StageScreen.preload,
      DebriefScreen.preload,
    ]);
  }, [bootstrapped]);

  // The next step of a session flow is warmed as soon as the current one is on screen, so tapping
  // "Vào nói" or "Kết thúc" never waits for a download and parse (`UX-PERF-14`).
  useEffect(() => {
    if (shownScreen === 'warmup') {
      prefetchNow(StageScreen.preload);
      prefetchNow(warmStagePanels);
    } else if (shownScreen === 'stage') {
      prefetchNow(DebriefScreen.preload);
    }
  }, [shownScreen]);

  useDocumentTitle(t(SCREEN_TITLE_KEY[screen]));

  // Back (browser, PWA and Android) follows `history`; it only ever asks before leaving a live
  // session and never ends it or reloads (`BR-31`, `UX-NAV-01`, `UX-XC-40`).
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
    if (prevScreenRef.current === shownScreen) {
      return;
    }
    prevScreenRef.current = shownScreen;
    if (
      // Explore/Review restore their own remembered offset (`UX-NAV-07`).
      shownScreen !== 'explore' &&
      shownScreen !== 'review' &&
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
      const active = container.querySelector<HTMLElement>('[data-screen-active]') ?? container;
      const target = active.querySelector<HTMLElement>('main h1, main');
      if (!target) {
        return false;
      }
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      // `preventScroll`: focusing the heading must not undo the remembered offset (`UX-NAV-07`).
      target.focus({ preventScroll: true });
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
  }, [shownScreen, isKeyVaultOpen]);

  const isBusyLiveSession =
    sessionState === 'Connecting' ||
    sessionState === 'SetupPending' ||
    sessionState === 'Ready' ||
    sessionState === 'Reconnecting' ||
    sessionState === 'Evaluating';
  // Home stays reachable while grading runs in the background (`UX-DBF-16`); other screens could
  // start a session and discard the in-flight evaluation, so they stay locked.
  const isHomeLocked = isBusyLiveSession && sessionState !== 'Evaluating';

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
        goToTab('settings');
        // Land on the control the error is about instead of the top of the page (`UX-XC-34`).
        useAppStore.setState({
          settingsFocusSection: action === 'EXPORT_BACKUP' ? 'backup' : 'sync',
        });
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

  // Keyed on the screen only: tying it to the session state flipped the rail on/off mid-stage
  // (hidden while connecting, back on ErrorFallback), shifting the whole Stage by 80px.
  const isCompactStageHeader = shownScreen === 'stage' || shownScreen === 'warmup';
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
          className="lingo-focusable sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-[var(--accent-solid-bg)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-on-accent"
        >
          {t('uxShell.skipToContent')}
        </a>
        <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-[var(--safe-top,env(safe-area-inset-top,0px))] [box-shadow:0_1px_0_var(--border-subtle)] sm:fine:bg-[var(--bg-surface)]/92 sm:fine:backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl flex-nowrap items-center justify-between gap-2 px-[max(1rem,var(--safe-left,env(safe-area-inset-left,0px)))] pr-[max(1rem,var(--safe-right,env(safe-area-inset-right,0px)))]">
            <button
              type="button"
              aria-label={t('app.name')}
              disabled={isHomeLocked}
              onClick={() => goToTab('home')}
              className="lingo-press lingo-focusable min-h-10 sm:min-h-11 order-1 inline-flex shrink-0 items-center gap-2 rounded-xl px-1.5 py-1 text-base font-bold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="inline-flex h-8 w-8 -rotate-6 items-center justify-center rounded-xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-accent-solid text-on-accent [box-shadow:var(--shadow-sticker-pressed)]">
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
              <span className="ll-display text-lg tracking-tight">{t('app.name')}</span>
            </button>

            <div className="order-3 ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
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
                  onClick={() => goToTab('settings')}
                  className="lingo-press lingo-focusable min-h-10 sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)]/50 px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--tint-success-bg)] disabled:opacity-50 sm:px-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent-solid-bg)] text-[11px] font-bold text-on-accent"
                  >
                    {googleAvatarInitial}
                  </span>
                  <span className="hidden max-w-[96px] truncate md:inline">
                    {googleUser.name.split(' ')[0]}
                  </span>
                </button>
              ) : (
                // Sign-in is optional (`BR-35`): hidden until the learner has a session, so it never
                // competes with the first-run "add an API key" CTA (`UX-NAV-05`).
                googleAuthStatus === 'signed_out' &&
                hasSession && (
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

              {/* Theme lives in Settings; the cycling shortcut stays on desktop only (`UX-NAV-06`). */}
              <button
                type="button"
                aria-label={themeAriaLabel}
                title={themeAriaLabel}
                onClick={cycleTheme}
                className="lingo-press lingo-focusable max-sm:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] hover:border-[var(--border-control-hover)] hover:bg-[var(--surface-control-hover)] hover:text-[var(--text-primary)]"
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

        {/* Bottom bar below `lg`, left rail from `lg` (`UX-NAV-03`, `UX-NAV-04`). */}
        <nav
          aria-label={t('uxShell.navLabel')}
          className={
            isCompactStageHeader
              ? 'hidden'
              : 'fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 gap-1 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:fine:bg-[var(--bg-surface)]/95 lg:fine:backdrop-blur-md lg:inset-x-auto lg:bottom-0 lg:left-0 lg:top-14 lg:flex lg:w-20 lg:flex-col lg:gap-1.5 lg:border-r lg:border-t-0 lg:px-2 lg:py-4'
          }
        >
          {NAV_ITEMS.map(({ id, labelKey, Icon, load }) => {
            const active = screen === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`nav-tab-${id}`}
                aria-label={t(labelKey)}
                disabled={id === 'home' ? isHomeLocked : isBusyLiveSession}
                aria-current={active ? 'page' : undefined}
                onClick={() => goToTab(id)}
                onPointerEnter={load ? () => prefetchNow(load) : undefined}
                onPointerDown={load ? () => prefetchNow(load) : undefined}
                onFocus={load ? () => prefetchNow(load) : undefined}
                className={`lingo-press lingo-focusable min-h-12 inline-flex flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-2xl border-[length:var(--border-sticker)] px-1 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'border-[var(--sticker-border-color)] bg-[var(--highlight)] font-bold text-[var(--ink)] [box-shadow:var(--shadow-sticker-pressed)]'
                    : 'border-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t(labelKey)}</span>
              </button>
            );
          })}
        </nav>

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
                      className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-xl bg-[var(--accent-solid-bg)] px-4 text-sm font-semibold text-on-accent hover:bg-[var(--accent-solid-hover)]"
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

        <div
          ref={screenShellRef}
          className={isCompactStageHeader ? undefined : 'sm:max-lg:pb-16 lg:pl-20'}
        >
          <AppErrorBoundary>
            {!bootstrapped ? (
              lastAppError ? (
                <div className="mx-auto max-w-3xl px-4 py-8">
                  <ErrorSurface error={toBootRetryError(lastAppError)} onAction={retryBoot} />
                </div>
              ) : firstVisit && screen === 'home' ? (
                <FirstVisitHome />
              ) : (
                <ScreenSkeleton screen={screen} testId="app-boot-skeleton" />
              )
            ) : (
              <Suspense fallback={<ScreenSkeleton screen={shownScreen} testId="screen-skeleton" />}>
                <div key={localeVersion} className="contents">
                  {TAB_SCREENS.map((id) =>
                    visitedTabs.includes(id) ? (
                      <Activity key={id} mode={shownScreen === id ? 'visible' : 'hidden'}>
                        <div
                          className="lingo-screen-in"
                          data-screen-id={id}
                          data-screen-active={shownScreen === id || undefined}
                          data-screen-pending={(shownScreen === id && isScreenPending) || undefined}
                          aria-busy={(shownScreen === id && isScreenPending) || undefined}
                        >
                          {id === 'home' && (
                            <HomeScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                          )}
                          {id === 'explore' && (
                            <ExploreScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                          )}
                          {id === 'review' && (
                            <ReviewScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                          )}
                          {id === 'settings' && <SettingsScreen />}
                        </div>
                      </Activity>
                    ) : null,
                  )}
                  {!isTabScreen(shownScreen) && (
                    <div
                      key={shownScreen}
                      className="lingo-screen-in"
                      data-screen-id={shownScreen}
                      data-screen-active
                      data-screen-pending={isScreenPending || undefined}
                      aria-busy={isScreenPending || undefined}
                    >
                      {shownScreen === 'warmup' && (
                        <WarmupScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                      )}
                      {shownScreen === 'stage' && (
                        <StageScreen
                          isKeyVaultOpen={isKeyVaultOpen}
                          onOpenKeyVault={() => setIsKeyVaultOpen(true)}
                        />
                      )}
                      {shownScreen === 'debrief' && (
                        <DebriefScreen onOpenKeyVault={() => setIsKeyVaultOpen(true)} />
                      )}
                    </div>
                  )}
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
      <Suspense fallback={null}>
        <NavLayer screen={screen} />
      </Suspense>
      {!isNativeTarget && (
        <Suspense fallback={null}>
          <InstallPrompt />
        </Suspense>
      )}
      <ToastRegion />
    </div>
  );
}

export default App;
