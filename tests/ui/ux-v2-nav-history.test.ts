import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppScreen } from '../../src/state/appStore';
import type { SessionState } from '../../src/state/sessionStore';
import { parseDeepLink } from '../../src/ui/nav/deepLinks';
import { canonicalScreen, isNavTab } from '../../src/ui/nav/navScreens';
import { createNavHistory, type NavHistoryDeps } from '../../src/ui/nav/NavHistory';
import type { NativeBack } from '../../src/ui/nav/capacitorBack';
import { useBackButton } from '../../src/ui/nav/useBackButton';

interface Harness {
  deps: NavHistoryDeps;
  setScreen: (screen: AppScreen) => void;
  setState: (state: SessionState) => void;
  goTo: ReturnType<typeof vi.fn>;
  requestEndSession: ReturnType<typeof vi.fn>;
  closeTopDialog: ReturnType<typeof vi.fn>;
  history: ReturnType<typeof createNavHistory>;
}

function harness(initial: AppScreen = 'home'): Harness {
  let screen = initial;
  let state: SessionState = 'Idle';
  const goTo = vi.fn((next: AppScreen) => {
    screen = next;
  });
  const requestEndSession = vi.fn();
  const closeTopDialog = vi.fn(() => false);
  const deps: NavHistoryDeps = {
    getScreen: () => screen,
    goTo,
    getSessionState: () => state,
    closeTopDialog,
    requestEndSession,
  };
  return {
    deps,
    setScreen: (next) => {
      screen = next;
    },
    setState: (next) => {
      state = next;
    },
    goTo,
    requestEndSession,
    closeTopDialog,
    history: createNavHistory(deps),
  };
}

/** What the browser does on Back: the previous entry becomes current, then `popstate` fires. */
function pop(state: unknown) {
  window.history.replaceState(state, '');
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
}

const entry = (llScreen: string, llDepth: number) => ({ llScreen, llDepth });

describe('deepLinks (WP-2.7)', () => {
  it('maps the pre-v2 library screen to review and knows the four tabs', () => {
    expect(canonicalScreen('library')).toBe('review');
    expect(canonicalScreen('explore')).toBe('explore');
    expect(['home', 'explore', 'review', 'settings'].every(isNavTab)).toBe(true);
    expect(isNavTab('stage')).toBe(false);
  });

  it('keeps ?screen=settings and ?screen=library working', () => {
    expect(parseDeepLink('?screen=settings').screen).toBe('settings');
    expect(parseDeepLink('?screen=library').screen).toBe('library');
    expect(parseDeepLink('?screen=library&tab=mistakes')).toMatchObject({
      screen: 'library',
      libraryTab: 'mistakes',
    });
  });

  it('parses tab/level/q/situation links and only pre-selects (no start field exists)', () => {
    expect(parseDeepLink('?tab=explore&level=B1&q=phỏng%20vấn')).toEqual({
      screen: 'explore',
      libraryTab: null,
      level: 'B1',
      query: 'phỏng vấn',
      situationId: null,
    });
    expect(parseDeepLink('?situation=en-a1-042')).toMatchObject({
      screen: 'explore',
      situationId: 'en-a1-042',
    });
    expect(parseDeepLink('?tab=history')).toMatchObject({
      screen: 'review',
      libraryTab: 'history',
    });
    expect(parseDeepLink('?tab=speak').screen).toBe('home');
    expect(Object.keys(parseDeepLink('?situation=x'))).not.toContain('autoStart');
  });

  it('ignores unknown and prototype-ish values', () => {
    expect(parseDeepLink('?screen=nope').screen).toBeNull();
    expect(parseDeepLink('?screen=constructor').screen).toBeNull();
    expect(parseDeepLink('').screen).toBeNull();
  });
});

describe('PWA manifest shortcuts (UX-NAV-02)', () => {
  it('declares "Nói ngay" and "Ôn lỗi" with urls that parseDeepLink understands', () => {
    const source = readFileSync(resolve(__dirname, '../../vite.config.ts'), 'utf8');
    const shortcuts = [
      ...source.matchAll(/name: '([^']+)',\s+short_name: [^\n]+\n[^\n]*\n\s+url: '([^']+)'/g),
    ];
    expect(shortcuts.map((m) => m[1])).toEqual(['Nói ngay', 'Ôn lỗi']);
    const [speak, review] = shortcuts.map((m) =>
      parseDeepLink(new URL(m[2], 'https://x.test').search),
    );
    expect(speak.screen).toBe('home');
    expect(review).toMatchObject({ screen: 'review', libraryTab: 'mistakes' });
  });
});

describe('NavHistory (UX-NAV-01, UX-XC-40, BR-31)', () => {
  let detach: (() => void) | null = null;

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    detach?.();
    detach = null;
  });

  it('pushes one entry when leaving Home and replaces on tab-to-tab moves', () => {
    const h = harness();
    detach = h.history.attach();
    const base = window.history.length;

    h.setScreen('explore');
    h.history.sync('explore');
    expect(window.history.length).toBe(base + 1);
    expect(window.history.state).toEqual(entry('explore', 1));

    h.setScreen('review');
    h.history.sync('review');
    expect(window.history.length).toBe(base + 1);
    expect(window.history.state).toEqual(entry('review', 1));
  });

  it('does not duplicate an entry for the screen that is already current and maps library to review', () => {
    const h = harness();
    detach = h.history.attach();
    h.history.sync('library');
    const length = window.history.length;
    h.history.sync('review');
    expect(window.history.length).toBe(length);
    expect(window.history.state).toEqual(entry('review', 1));
  });

  it('restores the previous screen on popstate (Back from a tab lands on Nói)', () => {
    const h = harness();
    detach = h.history.attach();
    h.setScreen('explore');
    h.history.sync('explore');

    pop(entry('home', 0));
    expect(h.goTo).toHaveBeenCalledWith('home');
  });

  it('opens the deep-linked tab on top of Home so Back leads to Nói', () => {
    const h = harness('explore');
    detach = h.history.attach();
    expect(window.history.state).toEqual(entry('explore', 1));
    pop(entry('home', 0));
    expect(h.goTo).toHaveBeenCalledWith('home');
  });

  it('closes an open dialog first and stays on the screen', () => {
    const h = harness('review');
    detach = h.history.attach();
    h.history.sync('review');
    h.closeTopDialog.mockReturnValueOnce(true);

    pop(entry('home', 0));
    expect(h.closeTopDialog).toHaveBeenCalled();
    expect(h.goTo).not.toHaveBeenCalled();
    expect(window.history.state).toMatchObject({ llScreen: 'review' });
  });

  it.each(['Connecting', 'SetupPending', 'Ready', 'Reconnecting'] as const)(
    'asks to end instead of leaving while the session is %s (never ends it itself)',
    (state) => {
      const h = harness('home');
      detach = h.history.attach();
      h.setScreen('stage');
      h.setState(state);
      h.history.sync('stage');

      pop(entry('home', 0));
      expect(h.requestEndSession).toHaveBeenCalledTimes(1);
      expect(h.goTo).not.toHaveBeenCalled();
      // The Stage entry is back on top, so the stack still matches the visible screen.
      expect(window.history.state).toMatchObject({ llScreen: 'stage' });
    },
  );

  it('ignores Back while grading runs (Evaluating) without opening anything', () => {
    const h = harness('home');
    detach = h.history.attach();
    h.setScreen('debrief');
    h.setState('Evaluating');
    h.history.sync('debrief');

    pop(entry('stage', 1));
    expect(h.requestEndSession).not.toHaveBeenCalled();
    expect(h.goTo).not.toHaveBeenCalled();
    expect(window.history.state).toMatchObject({ llScreen: 'debrief' });
  });

  it('sends Back from Debrief to Nói instead of an empty Stage entry', () => {
    const h = harness('home');
    detach = h.history.attach();
    h.setScreen('debrief');
    h.setState('Debrief');
    h.history.sync('debrief');

    pop(entry('stage', 1));
    expect(h.goTo).toHaveBeenCalledWith('home');
  });

  it('never reloads the page', () => {
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, reload },
    });
    try {
      const h = harness('home');
      detach = h.history.attach();
      h.setScreen('stage');
      h.setState('Ready');
      h.history.sync('stage');
      pop(entry('home', 0));
      expect(reload).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });

  it('applies the same priority to the native hardware Back', () => {
    const h = harness('home');
    detach = h.history.attach();
    const exitApp = vi.fn();
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);

    h.closeTopDialog.mockReturnValueOnce(true);
    h.history.onNativeBack(true, exitApp);
    expect(back).not.toHaveBeenCalled();

    h.setState('Ready');
    h.history.onNativeBack(true, exitApp);
    expect(h.requestEndSession).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();

    h.setState('Idle');
    h.history.onNativeBack(true, exitApp);
    expect(back).toHaveBeenCalledTimes(1);
    h.history.onNativeBack(false, exitApp);
    expect(exitApp).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});

describe('useBackButton (native only)', () => {
  afterEach(() => cleanup());

  it('registers nothing on web (loader returns null)', () => {
    const onBack = vi.fn();
    const loader = vi.fn(() => null);
    renderHook(() => useBackButton(onBack, loader));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('registers the listener on native, forwards Back with exitApp and removes it on unmount', async () => {
    const remove = vi.fn();
    let fire: (canGoBack: boolean) => void = () => undefined;
    const exitApp = vi.fn();
    const native: NativeBack = {
      listen: vi.fn(async (cb) => {
        fire = cb;
        return remove;
      }),
      exitApp,
    };
    const onBack = vi.fn();
    const { unmount } = renderHook(() => useBackButton(onBack, () => Promise.resolve(native)));
    await waitFor(() => expect(native.listen).toHaveBeenCalledTimes(1));

    fire(true);
    expect(onBack).toHaveBeenCalledWith(true, exitApp);
    unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('removes a listener that resolves after unmount', async () => {
    const remove = vi.fn();
    let resolveListen: (off: () => void) => void = () => undefined;
    const native: NativeBack = {
      listen: () => new Promise((resolve) => (resolveListen = resolve)),
      exitApp: vi.fn(),
    };
    const { unmount } = renderHook(() => useBackButton(vi.fn(), () => Promise.resolve(native)));
    await Promise.resolve();
    unmount();
    resolveListen(remove);
    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });
});

describe('web entry stays free of @capacitor (ADR-001)', () => {
  it('only capacitorBack.ts mentions @capacitor under src/ui/nav and App.tsx', () => {
    const dir = resolve(__dirname, '../../src/ui/nav');
    const offenders = readdirSync(dir)
      .filter((name) => name !== 'capacitorBack.ts')
      .filter((name) => readFileSync(resolve(dir, name), 'utf8').includes('@capacitor'));
    expect(offenders).toEqual([]);
    expect(readFileSync(resolve(__dirname, '../../src/App.tsx'), 'utf8')).not.toContain(
      '@capacitor',
    );
  });
});
