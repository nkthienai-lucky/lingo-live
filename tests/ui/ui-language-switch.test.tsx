import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { getLocale, loadLocale, t } from '../../src/locales';
import { LOCALE_MIRROR_KEY } from '../../src/locales/uiLanguage';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { resetToastStoreForTesting } from '../../src/state/toastStore';
import { useSettingsGroupsStore } from '../../src/ui/components/settings/groupsStore';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';

function stubAdapters() {
  globalThis.__LINGO_TEST_ADAPTERS__ = {
    target: 'web',
    audio: {} as never,
    localDb: {} as never,
    keyStorage: {} as never,
    cloudSync: {} as never,
  } as never;
}

function headings(): Array<string | null | undefined> {
  return screen
    .getAllByRole('heading', { level: 2 })
    .map((h) => h.querySelector('[id$="-name"]')?.textContent);
}

/** UI language switch (`WP-3.9`): the Settings selector, persistence, `<html lang>` and restore. */
describe('UI language selector (WP-3.9)', () => {
  beforeEach(async () => {
    await loadLocale('vi');
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetToastStoreForTesting();
    useSettingsGroupsStore.setState({ open: {}, initialized: true });
    localStorage.clear();
    document.documentElement.lang = 'vi';
  });
  afterEach(async () => {
    cleanup();
    await loadLocale('vi');
    localStorage.clear();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
    vi.restoreAllMocks();
  });

  // Runs first on purpose: the module keeps a successful `en` download for the whole file.
  it('keeps the current language and shows an error when the translation cannot load', async () => {
    const locales = await import('../../src/locales');
    const realEager = locales.LOCALE_LOADERS.en;
    locales.LOCALE_LOADERS.en = () => Promise.reject(new Error('offline'));
    try {
      render(<SettingsScreen />);
      fireEvent.click(screen.getByRole('radio', { name: 'English' }));
      await waitFor(() =>
        expect(
          screen.getByText('Không tải được bản dịch. Giữ nguyên ngôn ngữ hiện tại.'),
        ).toBeInTheDocument(),
      );
      expect(getLocale()).toBe('vi');
      expect(useAppStore.getState().settings.uiLanguage).toBeUndefined();
      expect(screen.getByRole('radio', { name: 'Tiếng Việt' })).toBeChecked();
    } finally {
      locales.LOCALE_LOADERS.en = realEager;
    }
  });

  it('switches Settings to English, persists the choice and offers the way back', async () => {
    stubAdapters();
    useAppStore.setState({ bootstrapped: true, activeScreen: 'settings' });
    render(<App />);
    const control = await screen.findByTestId('ui-language-control');
    expect(control).toHaveAttribute('role', 'radiogroup');
    expect(screen.getByRole('radio', { name: 'Tiếng Việt' })).toBeChecked();
    expect(headings()).toContain('Giao diện');

    fireEvent.click(screen.getByRole('radio', { name: 'English' }));

    await waitFor(() => expect(headings()).toContain('Appearance'));
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(useAppStore.getState().settings.uiLanguage).toBe('en');
    expect(localStorage.getItem(LOCALE_MIRROR_KEY)).toBe('en');
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked();
    expect(screen.getByText(/Changes the app's interface text only/)).toBeInTheDocument();
    // The whole page (the lazy Settings copy included) is English, with no raw keys or Vietnamese.
    expect(headings()).toEqual(expect.arrayContaining(['Connect AI', 'Speaking', 'Danger zone']));
    expect(document.body.textContent).not.toMatch(/\bux[A-Z]\w*\.\w+\.\w+/);
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Tiếng Việt' }));
    await waitFor(() => expect(headings()).toContain('Giao diện'));
    expect(useAppStore.getState().settings.uiLanguage).toBe('vi');
    expect(localStorage.getItem(LOCALE_MIRROR_KEY)).toBe('vi');
  });

  it('applies a saved English setting after bootstrap: html lang, nav labels and document title', async () => {
    globalThis.__LINGO_TEST_ADAPTERS__ = {
      target: 'web',
      audio: {} as never,
      localDb: {} as never,
      keyStorage: {} as never,
      cloudSync: {} as never,
    } as never;
    useAppStore.setState({
      bootstrapped: true,
      activeScreen: 'home',
      settings: { ...useAppStore.getState().settings, uiLanguage: 'en' },
    });
    render(<App />);
    expect(document.documentElement.lang).toBe('vi');

    await waitFor(() => expect(getLocale()).toBe('en'));
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(document.title).toBe(`${t('uxShell.title.home')} · LingoLive`);
    expect(document.title).toBe('Home · LingoLive');
  });

  it('follows a language that arrives later (sync pull or backup restore) and reverts when removed', async () => {
    useAppStore.setState({ bootstrapped: true, activeScreen: 'home' });
    globalThis.__LINGO_TEST_ADAPTERS__ = {
      target: 'web',
      audio: {} as never,
      localDb: {} as never,
      keyStorage: {} as never,
      cloudSync: {} as never,
    } as never;
    render(<App />);
    expect(getLocale()).toBe('vi');

    useAppStore.setState({ settings: { ...useAppStore.getState().settings, uiLanguage: 'en' } });
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));

    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, uiLanguage: undefined },
    });
    await waitFor(() => expect(document.documentElement.lang).toBe('vi'));
  });
});
