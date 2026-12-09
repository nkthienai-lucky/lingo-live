import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import type { CatalogSituation, SessionRecord } from '../../src/core/storage/types';
import { t } from '../../src/locales';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { resetToastStoreForTesting } from '../../src/state/toastStore';
import {
  resetUiEphemeralStoreForTesting,
  useUiEphemeralStore,
} from '../../src/state/uiEphemeralStore';

vi.mock('../../src/ui/screens/StageScreen', () => ({
  StageScreen: () => (
    <main>
      <h1>stage-stub</h1>
    </main>
  ),
  default: () => (
    <main>
      <h1>stage-stub</h1>
    </main>
  ),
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

const catalog: CatalogSituation[] = [
  {
    id: 'en-a1-001',
    num: 1,
    language: 'en',
    level: 'A1',
    domain: 'daily_life',
    titleVi: 'Gọi cà phê',
    setting: 's',
    userRole: 'Khách',
    aiRole: 'Barista',
    goalVi: 'Gọi một ly cà phê',
    twists: ['a', 'b', 'c'],
    starterSentences: ['Hi', 'Hello', 'Hey'],
  },
];

function session(): SessionRecord {
  const now = Date.now();
  return {
    id: 's1',
    createdAt: now,
    updatedAt: now,
    endedAt: now,
    deletedAt: null,
    language: 'en',
    track: 'beginner',
    mode: 'roleplay',
    targetBand: 'A1',
    modelUsed: 'm',
    scenarioId: 'x',
    topicTitle: 'T',
    activeSpeakingSec: 90,
    totalWordCount: 40,
    speedMetric: 80,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
  } as SessionRecord;
}

function nav() {
  return screen.getByRole('navigation', { name: t('uxShell.navLabel') });
}

describe('App IA: 4 tabs, Back and deep links (WP-2.7)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetToastStoreForTesting();
    resetUiEphemeralStoreForTesting();
    stubAdapters();
    window.history.replaceState(null, '', '/');
    useAppStore.setState({
      bootstrapped: true,
      isSecureContext: true,
      activeScreen: 'home',
      catalogsByLanguage: { en: catalog },
      googleAuthStatus: 'signed_out',
    });
  });

  afterEach(() => {
    cleanup();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
    vi.restoreAllMocks();
  });

  it('shows exactly four tabs in order with labels of at least 12px (UX-NAV-03, UX-NAV-04)', () => {
    render(<App />);
    const buttons = within(nav()).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Nói',
      'Khám phá',
      'Ôn tập',
      'Cài đặt',
    ]);
    for (const button of buttons) {
      // `text-xs` = 12px; the old bar used `text-[11px]`.
      expect(button.className).toContain('text-xs');
      expect(button.className).not.toMatch(/text-\[1[01]px\]/);
    }
    expect(buttons[0]).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the header to logo + status: theme button is desktop-only, sign-in waits for a session (UX-NAV-05, UX-NAV-06)', () => {
    const { unmount } = render(<App />);
    expect(screen.queryByTestId('header-google-signin-btn')).toBeNull();
    const theme = screen.getByRole('button', { name: /giao diện/i });
    expect(theme.className).toContain('max-sm:hidden');
    unmount();

    useAppStore.setState({ sessions: [session()] });
    render(<App />);
    expect(screen.getByTestId('header-google-signin-btn')).toBeInTheDocument();
  });

  it('opens Khám phá and Ôn tập lazily and marks the active tab', async () => {
    render(<App />);
    fireEvent.click(within(nav()).getByRole('button', { name: 'Khám phá' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Khám phá/ })).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: 'Khám phá' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('tab', { name: 'Kho tình huống' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Lộ trình' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Đề thi' })).toBeInTheDocument();

    fireEvent.click(within(nav()).getByRole('button', { name: 'Ôn tập' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ôn tập' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('routes the old library screen name to Ôn tập (compat map)', async () => {
    useAppStore.setState({ activeScreen: 'library' });
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ôn tập' })).toBeInTheDocument();
    expect(within(nav()).getByRole('button', { name: 'Ôn tập' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(document.title).toContain(t('uxShell.title.review'));
  });

  it('lets Home ask for the catalog with setActiveScreen("explore") (contract with WP-2.8)', async () => {
    render(<App />);
    act(() => useAppStore.getState().setActiveScreen('explore'));
    expect(await screen.findByRole('heading', { level: 1, name: /Khám phá/ })).toBeInTheDocument();
  });

  it('pushes a history entry per move out of Nói and Back returns to Nói', async () => {
    render(<App />);
    // The history controller is a lazy chunk, so it attaches just after mount.
    await waitFor(() => expect(window.history.state).toMatchObject({ llScreen: 'home' }));
    fireEvent.click(within(nav()).getByRole('button', { name: 'Ôn tập' }));
    await screen.findByRole('heading', { level: 1, name: 'Ôn tập' });
    expect(window.history.state).toMatchObject({ llScreen: 'review' });

    fireEvent.click(within(nav()).getByRole('button', { name: 'Cài đặt' }));
    await waitFor(() => expect(window.history.state).toMatchObject({ llScreen: 'settings' }));

    // Back from any tab lands on Nói (tab-to-tab moves replaced the entry).
    act(() => {
      window.history.replaceState({ llScreen: 'home', llDepth: 0 }, '');
      window.dispatchEvent(
        new PopStateEvent('popstate', { state: { llScreen: 'home', llDepth: 0 } }),
      );
    });
    await waitFor(() => expect(useAppStore.getState().activeScreen).toBe('home'));
  });

  it('asks before leaving a live session on Back, without ending or reloading it (BR-31)', async () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({ sessionState: 'Ready', endSession });
    useAppStore.setState({ activeScreen: 'stage' });
    render(<App />);
    expect(await screen.findByText('stage-stub')).toBeInTheDocument();
    await waitFor(() => expect(window.history.state).toMatchObject({ llScreen: 'stage' }));

    act(() => {
      window.history.replaceState({ llScreen: 'home', llDepth: 0 }, '');
      window.dispatchEvent(
        new PopStateEvent('popstate', { state: { llScreen: 'home', llDepth: 0 } }),
      );
    });
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(endSession).not.toHaveBeenCalled();
    expect(useAppStore.getState().activeScreen).toBe('stage');
    expect(window.history.state).toMatchObject({ llScreen: 'stage' });

    // "Ở lại" keeps the session untouched.
    fireEvent.click(screen.getByTestId('back-confirm-stay-btn'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(endSession).not.toHaveBeenCalled();

    // Only the explicit confirmation ends it.
    act(() => {
      window.dispatchEvent(
        new PopStateEvent('popstate', { state: { llScreen: 'home', llDepth: 0 } }),
      );
    });
    fireEvent.click(await screen.findByTestId('back-confirm-end-btn'));
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it('applies ?tab=explore&level&q&situation as a pre-selection and never starts a session (ADR-002)', async () => {
    const startSession = vi.fn(async () => undefined);
    useSessionStore.setState({ startSession });
    window.history.replaceState(null, '', '/?tab=explore&level=A1&q=cafe&situation=en-a1-001');
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch;
    await useAppStore.getState().refreshGoogleAuth();

    expect(useAppStore.getState().activeScreen).toBe('explore');
    expect(useUiEphemeralStore.getState().catalog).toMatchObject({ levelKey: 'A1', query: 'cafe' });
    expect(useUiEphemeralStore.getState().pendingSituationId).toBe('en-a1-001');
    expect(window.location.search).toBe('');
    expect(startSession).not.toHaveBeenCalled();

    render(<App />);
    await screen.findByRole('heading', { level: 1, name: /Khám phá/ });
    expect(startSession).not.toHaveBeenCalled();
  });

  it('maps ?screen=library&tab=mistakes to the review tab with the right library tab', async () => {
    window.history.replaceState(null, '', '/?screen=library&tab=history');
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch;
    await useAppStore.getState().refreshGoogleAuth();
    expect(useAppStore.getState().activeLibraryTab).toBe('history');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Ôn tập' })).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: /Lịch sử/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('Explore / Review remember their scroll offset (UX-NAV-07)', () => {
  afterEach(() => cleanup());

  it('records scrollY when the screen unmounts and keeps it in the session-only store', async () => {
    resetAppStoreForTesting();
    resetUiEphemeralStoreForTesting();
    useAppStore.setState({ catalogsByLanguage: { en: catalog } });
    const { ExploreScreen } = await import('../../src/ui/screens/ExploreScreen');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 420 });
    const view = render(<ExploreScreen />);
    view.unmount();
    expect(useUiEphemeralStore.getState().scrollY.explore).toBe(420);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });
});
