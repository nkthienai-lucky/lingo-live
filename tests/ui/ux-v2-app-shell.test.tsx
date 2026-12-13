import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { createAppError } from '../../src/core/errors/AppError';
import { t } from '../../src/locales';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { useSessionPhase } from '../../src/state/sessionPhase';
import { resetToastStoreForTesting } from '../../src/state/toastStore';
import { AppErrorBoundary } from '../../src/ui/components/AppErrorBoundary';
import { PwaUpdateBanner } from '../../src/ui/components/PwaUpdateBanner';
import { useOnlineStatus } from '../../src/ui/hooks/useOnlineStatus';
import { prefetchNow } from '../../src/ui/utils/prefetch';
import { reloadApp } from '../../src/ui/utils/reloadApp';

const keyVaultStub = vi.hoisted(() => ({ fail: false }));

vi.mock('../../src/ui/components/KeyVaultModal', () => ({
  default: function KeyVaultStub() {
    if (keyVaultStub.fail) {
      throw new Error('Failed to fetch dynamically imported module');
    }
    return <div role="dialog" aria-label="key-vault-stub" />;
  },
}));

vi.mock('../../src/ui/utils/reloadApp', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ui/utils/reloadApp')>()),
  reloadApp: vi.fn(() => true),
}));

function stubAdapters() {
  globalThis.__LINGO_TEST_ADAPTERS__ = {
    target: 'web',
    audio: {} as never,
    localDb: {} as never,
    keyStorage: {} as never,
    cloudSync: {} as never,
  } as never;
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

describe('App shell (WP-1.4)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetToastStoreForTesting();
    stubAdapters();
    setOnline(true);
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // storage may be unavailable
    }
    vi.mocked(reloadApp).mockClear();
  });

  afterEach(() => {
    cleanup();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a skeleton (and no "missing key" banner) until bootstrap finishes (UX-NAV-16)', () => {
    useAppStore.setState({
      bootstrapped: false,
      apiKeys: [],
      bootstrap: vi.fn(() => new Promise<void>(() => undefined)),
    });
    render(<App />);
    expect(screen.getByTestId('app-boot-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-key-vault-cta')).toBeNull();
    expect(screen.getByRole('navigation', { name: t('uxShell.navLabel') })).toBeInTheDocument();

    act(() => {
      useAppStore.setState({ bootstrapped: true });
    });
    expect(screen.queryByTestId('app-boot-skeleton')).toBeNull();
  });

  it('updates document.title per screen and exposes a skip link (UX-XC-13)', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    render(<App />);
    expect(document.title).toBe(`${t('uxShell.title.home')} · LingoLive`);
    act(() => {
      useAppStore.setState({ activeScreen: 'settings' });
    });
    expect(document.title).toBe(`${t('uxShell.title.settings')} · LingoLive`);
    expect(screen.getByRole('link', { name: t('uxShell.skipToContent') })).toHaveAttribute(
      'href',
      '#main-content',
    );
  });

  it('labels the main nav "Điều hướng chính" distinctly from the logo button (UX-DS-25)', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    render(<App />);
    expect(screen.getByRole('navigation', { name: 'Điều hướng chính' })).toBeInTheDocument();
  });

  it('shows a global offline indicator and reacts to online/offline events (UX-XC-33)', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    render(<App />);
    expect(screen.queryByTestId('offline-banner')).toBeNull();
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByTestId('offline-banner')).toHaveTextContent(t('uxShell.offline.banner'));
    expect(screen.getByTestId('offline-pill')).toHaveTextContent(t('uxShell.offline.pill'));
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByTestId('offline-banner')).toBeNull();
  });

  it('does not reload on vite:preloadError during a live session and reports the panel as unavailable (BR-31)', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    useSessionStore.setState({ sessionState: 'Ready' });
    render(<App />);
    const event = new Event('vite:preloadError', { cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    // Vite swallows the failure (and `import()` resolves to `undefined`) when the event is prevented.
    expect(event.defaultPrevented).toBe(false);
    expect(reloadApp).not.toHaveBeenCalled();
    expect(screen.getByTestId('chunk-error')).toHaveTextContent(t('uxShell.chunk.unavailable'));
    expect(screen.queryByRole('button', { name: t('uxShell.chunk.reload') })).toBeNull();
  });

  it('offers (but does not force) a reload on vite:preloadError when Idle', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    useSessionStore.setState({ sessionState: 'Idle' });
    render(<App />);
    act(() => {
      window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    });
    expect(reloadApp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.chunk.reload') }));
    expect(reloadApp).toHaveBeenCalledTimes(1);
  });

  it('ignores a vite:preloadError raised by a background prefetch (no banner, error not swallowed)', async () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    useSessionStore.setState({ sessionState: 'Idle' });
    render(<App />);
    let rejectLoad: (reason: unknown) => void = () => undefined;
    prefetchNow(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectLoad = reject;
        }),
    );
    const event = new Event('vite:preloadError', { cancelable: true });
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByTestId('chunk-error')).toBeNull();
    await act(async () => {
      rejectLoad(new Error('offline'));
    });
    // Once the prefetch settled, a navigation-triggered failure reports again.
    act(() => {
      window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    });
    expect(screen.getByTestId('chunk-error')).toBeInTheDocument();
  });

  describe('KeyVault chunk failure', () => {
    afterEach(() => {
      keyVaultStub.fail = false;
    });

    it('keeps the tree alive and offers retry/close when the KeyVault chunk throws', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      keyVaultStub.fail = true;
      useAppStore.setState({ bootstrapped: true, activeScreen: 'home', apiKeys: [] });
      render(<App />);
      fireEvent.click(await screen.findByTestId('empty-key-vault-cta'));
      expect(await screen.findByRole('alert')).toHaveTextContent(t('uxShell.chunk.unavailable'));
      // The app behind the panel is still mounted (masked, not unmounted).
      expect(
        screen.getByRole('navigation', { name: t('uxShell.navLabel'), hidden: true }),
      ).toBeInTheDocument();

      keyVaultStub.fail = false;
      fireEvent.click(screen.getByRole('button', { name: t('errors.retry') }));
      expect(await screen.findByRole('dialog', { name: 'key-vault-stub' })).toBeInTheDocument();
    });

    it('closes the failed KeyVault panel with the close action', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      keyVaultStub.fail = true;
      useAppStore.setState({ bootstrapped: true, activeScreen: 'home', apiKeys: [] });
      render(<App />);
      fireEvent.click(await screen.findByTestId('empty-key-vault-cta'));
      await screen.findByRole('alert');
      fireEvent.click(screen.getByRole('button', { name: t('uxShell.boundary.close') }));
      expect(screen.queryByText(t('uxShell.chunk.unavailable'))).toBeNull();
    });
  });

  it('applies Settings > motion preference as data-motion on <html> (P2-f)', () => {
    const root = document.documentElement;
    useAppStore.setState({
      bootstrapped: true,
      settings: { ...useAppStore.getState().settings, motionPreference: 'reduce' },
    });
    const { unmount } = render(<App />);
    expect(root.dataset.motion).toBe('reduce');

    act(() => {
      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, motionPreference: 'system' },
      });
    });
    expect(root.dataset.motion).toBeUndefined();

    act(() => {
      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, motionPreference: undefined },
      });
    });
    expect(root.dataset.motion).toBeUndefined();
    unmount();
  });

  it('follows the OS color scheme while theme=system and mirrors the theme to localStorage (UX-DS-10)', () => {
    const listeners: Array<() => void> = [];
    let dark = true;
    // jsdom has no matchMedia, so there is nothing to spy on: stub the global.
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          get matches() {
            return query.includes('light') ? !dark : dark;
          },
          media: query,
          addEventListener: (_type: string, cb: () => void) => listeners.push(cb),
          removeEventListener: (_type: string, cb: () => void) => {
            const idx = listeners.indexOf(cb);
            if (idx >= 0) listeners.splice(idx, 1);
          },
        }) as unknown as MediaQueryList,
    );
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', '#000000');
    document.head.appendChild(meta);
    useAppStore.setState({ bootstrapped: true, theme: 'system' });
    render(<App />);
    const darkColor = meta.getAttribute('content');
    expect(document.documentElement.dataset.theme).toBe('system');
    expect(listeners.length).toBeGreaterThan(0);
    act(() => {
      dark = false;
      listeners.forEach((cb) => cb());
    });
    expect(meta.getAttribute('content')).not.toBe(darkColor);
    expect(window.localStorage.getItem('lingo.theme.v1')).toBe('system');
    meta.remove();
  });

  it('keeps the pre-paint theme until bootstrap: the light store default does not clobber it (UX-1.5)', () => {
    document.documentElement.dataset.theme = 'dark';
    window.localStorage.setItem('lingo.theme.v1', 'dark');
    useAppStore.setState({
      bootstrapped: false,
      bootstrap: vi.fn(() => new Promise<void>(() => undefined)),
    });
    expect(useAppStore.getState().theme).toBe('light');
    render(<App />);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('lingo.theme.v1')).toBe('dark');

    act(() => {
      useAppStore.setState({ bootstrapped: true });
    });
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('lingo.theme.v1')).toBe('light');
    delete document.documentElement.dataset.theme;
  });

  it('renders a global lastAppError through ErrorSurface with its recovery CTA', () => {
    useAppStore.setState({
      bootstrapped: true,
      activeScreen: 'home',
      lastAppError: createAppError('LL-AUTH-102'),
    });
    render(<App />);
    const surface = screen.getByTestId('error-surface');
    expect(surface).toHaveTextContent(t('err.auth.invalid_key'));
    expect(
      screen.getByRole('button', { name: t('uxShell.errorCta.switchKey') }),
    ).toBeInTheDocument();
  });

  describe('REQUEST_MIC CTA', () => {
    async function renderWithMicError(requestPermission: () => Promise<boolean>) {
      useAppStore.setState({
        bootstrapped: true,
        activeScreen: 'home',
        adapters: { audio: { requestPermission } } as never,
      });
      render(<App />);
      // Home with stubbed adapters raises its own error on mount; let it settle, then set the mic error.
      await act(async () => undefined);
      act(() => {
        useAppStore.setState({ lastAppError: createAppError('LL-AUD-302') });
      });
    }

    it('asks for the mic permission synchronously in the click and clears the error once granted', async () => {
      let resolvePermission: (granted: boolean) => void = () => undefined;
      const requestPermission = vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            resolvePermission = resolve;
          }),
      );
      await renderWithMicError(requestPermission);
      fireEvent.click(screen.getByRole('button', { name: t('uxShell.errorCta.requestMic') }));
      expect(requestPermission).toHaveBeenCalledTimes(1);
      expect(useAppStore.getState().lastAppError?.code).toBe('LL-AUD-302');
      await act(async () => {
        resolvePermission(true);
      });
      expect(useAppStore.getState().lastAppError).toBeNull();
    });

    it('keeps the error when the permission is still denied', async () => {
      const requestPermission = vi.fn(async () => false);
      await renderWithMicError(requestPermission);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: t('uxShell.errorCta.requestMic') }));
      });
      expect(requestPermission).toHaveBeenCalledTimes(1);
      expect(useAppStore.getState().lastAppError?.code).toBe('LL-AUD-302');
    });
  });

  it('does not run EXPORT_BACKUP navigation while a live session runs and lets the user close it', () => {
    useAppStore.setState({
      bootstrapped: true,
      activeScreen: 'home',
      lastAppError: createAppError('LL-DB-607'),
    });
    useSessionStore.setState({ sessionState: 'Ready' });
    render(<App />);
    expect(screen.queryByRole('button', { name: t('uxShell.errorCta.exportBackup') })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.error.dismiss') }));
    expect(useAppStore.getState().lastAppError).toBeNull();
  });

  it('shows LL-DB-601 as a pill, not an error banner', () => {
    useAppStore.setState({
      bootstrapped: true,
      activeScreen: 'home',
      lastAppError: createAppError('LL-DB-601'),
    });
    render(<App />);
    expect(screen.getByTestId('error-surface')).toHaveAttribute('data-surface', 'pill');
  });

  it('keeps a failed bootstrap on a blocking error with a retry instead of a skeleton', () => {
    useAppStore.setState({
      bootstrapped: false,
      lastAppError: createAppError('LL-DB-607'),
      bootstrap: vi.fn(() => new Promise<void>(() => undefined)),
    });
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(t('err.db.missing_core_stores'));
    expect(screen.queryByTestId('app-boot-skeleton')).toBeNull();
  });
});

describe('Shell layout stability (no rail toggle / width jump)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetToastStoreForTesting();
    stubAdapters();
    setOnline(true);
  });

  afterEach(() => {
    cleanup();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
    useSessionPhase.setState({ sessionState: 'Idle', evaluatingOrigin: null });
  });

  const navOf = () => screen.getByTestId('nav-tab-home').closest('nav');

  it('keeps the nav rail hidden on Stage for every stage state, so the stage never jumps 80px', () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'stage' });
    useSessionPhase.setState({ sessionState: 'Connecting', evaluatingOrigin: null });
    render(<App />);
    expect(navOf()).toHaveClass('hidden');

    for (const state of [
      'SetupPending',
      'Ready',
      'Reconnecting',
      'ErrorFallback',
      'Idle',
    ] as const) {
      act(() => {
        useSessionPhase.setState({ sessionState: state, evaluatingOrigin: null });
      });
      expect(navOf(), state).toHaveClass('hidden');
    }
  });

  it.each([
    ['home', 'max-w-3xl'],
    ['debrief', 'max-w-3xl'],
    ['settings', 'max-w-2xl'],
    ['explore', 'max-w-5xl'],
    ['review', 'max-w-5xl'],
    ['warmup', 'max-w-4xl'],
    ['stage', 'max-w-6xl'],
  ] as const)('sizes the %s loading skeleton like the real screen (%s)', (activeScreen, width) => {
    useAppStore.setState({
      bootstrapped: false,
      activeScreen,
      bootstrap: vi.fn(() => new Promise<void>(() => undefined)),
    });
    render(<App />);
    expect(screen.getByTestId('app-boot-skeleton')).toHaveClass(width);
  });
});

describe('index.html boot skeleton', () => {
  const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');

  it('reserves the desktop nav rail and matches the Home column, so mounting React does not shift content', () => {
    expect(html).toMatch(/class="ll-boot-rail"/);
    const lg = html.match(/@media \(min-width: 1024px\) \{([\s\S]*?)\n {6}\}/)?.[1] ?? '';
    expect(lg).toMatch(/\.ll-boot-rail \{[^}]*display: block/);
    expect(lg).toMatch(/\.ll-boot-body \{[^}]*padding-left: 80px/);
    expect(html).toMatch(/\.ll-boot-main \{[^}]*max-width: 48rem/);
  });

  it('keeps the skeleton heading on the system font, so first paint requests no webfont', () => {
    expect(html).toMatch(/\.ll-boot-h1 \{[^}]*font-family: inherit;/);
  });
});

describe('useOnlineStatus', () => {
  afterEach(() => {
    cleanup();
    setOnline(true);
  });

  it('tracks navigator.onLine through online/offline events', () => {
    setOnline(true);
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(true);
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe(false);
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe(true);
  });
});

describe('AppErrorBoundary (UX-DS-26)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.mocked(reloadApp).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function Boom(): never {
    throw new Error('Failed to fetch dynamically imported module');
  }

  it('offers a primary reload and a "Về trang chủ" action, without the raw error text', () => {
    useSessionStore.setState({ sessionState: 'Idle' });
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).not.toHaveTextContent('Failed to fetch');
    const reload = screen.getByRole('button', { name: t('errors.reloadApp') });
    expect(reload.className).not.toMatch(/state-recording/);
    fireEvent.click(reload);
    expect(reloadApp).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: t('uxShell.boundary.home') })).toBeInTheDocument();
  });

  it('never reloads while a live session runs (BR-31); offers a retry render instead', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    );
    expect(screen.queryByRole('button', { name: t('errors.reloadApp') })).toBeNull();
    expect(screen.getByRole('button', { name: t('errors.retry') })).toBeInTheDocument();
  });

  it('lets the user end a live session from the error screen so they are never stuck', () => {
    function Fragile() {
      const state = useSessionStore((s) => s.sessionState);
      if (state !== 'Idle') {
        throw new Error('Failed to fetch dynamically imported module');
      }
      return <p>recovered</p>;
    }
    useSessionStore.setState({ sessionState: 'Ready' });
    useAppStore.setState({ activeScreen: 'stage' });
    const resetToIdle = vi.spyOn(useSessionStore.getState(), 'resetToIdle');
    useSessionStore.setState({ resetToIdle: useSessionStore.getState().resetToIdle });
    render(
      <AppErrorBoundary>
        <Fragile />
      </AppErrorBoundary>,
    );
    // A retry that fails again must not be the only way out.
    fireEvent.click(screen.getByRole('button', { name: t('errors.retry') }));
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.boundary.endSession') }));
    expect(resetToIdle).toHaveBeenCalled();
    expect(useSessionStore.getState().sessionState).toBe('Idle');
    expect(useAppStore.getState().activeScreen).toBe('home');
    expect(screen.getByText('recovered')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('PwaUpdateBanner (UX-DS-27, UX-XC-45)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    try {
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    useAppStore.setState({
      pwaUpdateAvailable: true,
      triggerPwaUpdate: vi.fn(async () => undefined),
    });
    useSessionStore.setState({ sessionState: 'Idle' });
  });
  afterEach(cleanup);

  it('wraps only the message in role=status and does not truncate it', () => {
    render(<PwaUpdateBanner />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(t('components.pwaUpdateBanner.message'));
    expect(status).not.toContainElement(screen.getByRole('button', { name: /Tải lại ngay/i }));
    expect(status.className).not.toMatch(/truncate/);
  });

  it('lets the user postpone with "Để sau" and remembers it for the browser session', () => {
    const { unmount } = render(<PwaUpdateBanner />);
    fireEvent.click(screen.getByRole('button', { name: t('uxShell.pwa.later') }));
    expect(screen.queryByText(t('components.pwaUpdateBanner.message'))).toBeNull();
    unmount();
    render(<PwaUpdateBanner />);
    expect(screen.queryByText(t('components.pwaUpdateBanner.message'))).toBeNull();
  });
});

describe('prefetchOnIdle (UX-XC-37)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs each loader once after idle, swallows failures and can be cancelled', async () => {
    vi.useFakeTimers();
    const { prefetchNow, prefetchOnIdle } = await import('../../src/ui/utils/prefetch');
    const ok = vi.fn(async () => undefined);
    const failing = vi.fn(async () => {
      throw new Error('offline');
    });
    prefetchOnIdle([ok, failing]);
    prefetchOnIdle([ok]);
    expect(ok).not.toHaveBeenCalled();
    // Prefetch must not compete with first-screen resources (Lighthouse LCP): it starts only
    // after the load event plus a quiet delay, never right after first paint.
    await vi.advanceTimersByTimeAsync(2_900);
    expect(ok).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(ok).toHaveBeenCalledTimes(1);
    expect(failing).toHaveBeenCalledTimes(1);

    const cancelled = vi.fn(async () => undefined);
    const cancel = prefetchOnIdle([cancelled]);
    cancel();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(cancelled).not.toHaveBeenCalled();

    const hover = vi.fn(async () => undefined);
    prefetchNow(hover);
    prefetchNow(hover);
    expect(hover).toHaveBeenCalledTimes(1);
  });

  it('skips background prefetch on data-saver or 2g connections but still allows hover prefetch', async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '4g' },
    });
    try {
      const { prefetchNow, prefetchOnIdle } = await import('../../src/ui/utils/prefetch');
      const skipped = vi.fn(async () => undefined);
      prefetchOnIdle([skipped]);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(skipped).not.toHaveBeenCalled();

      const hover = vi.fn(async () => undefined);
      prefetchNow(hover);
      expect(hover).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, 'connection');
    }
  });
});
