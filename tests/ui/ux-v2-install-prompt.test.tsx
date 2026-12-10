import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InstallPrompt, {
  COMPLETED_SESSIONS_KEY,
  INSTALL_SNOOZE_KEY,
  INSTALL_SNOOZE_MS,
  shouldOfferInstall,
} from '../../src/ui/components/pwa/InstallPrompt';
import {
  captureInstallEvent,
  clearInstallEvent,
  type BeforeInstallPromptEvent,
} from '../../src/ui/components/pwa/installEvent';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

captureInstallEvent();

function fireInstallEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
  event.prompt = vi.fn(async () => undefined);
  Object.defineProperty(event, 'userChoice', { value: Promise.resolve({ outcome }) });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe('shouldOfferInstall (UX-XC-45)', () => {
  const base = {
    sessionState: 'Idle' as const,
    completedSessions: 2,
    isStandalone: false,
    snoozedAt: null,
    now: 1_000_000_000,
    canInstall: true,
  };

  it('needs 2 completed sessions', () => {
    expect(shouldOfferInstall({ ...base, completedSessions: 1 })).toBe(false);
    expect(shouldOfferInstall(base)).toBe(true);
  });

  it('never offers during or right after a live session', () => {
    for (const sessionState of [
      'Connecting',
      'SetupPending',
      'Ready',
      'Reconnecting',
      'Evaluating',
      'Debrief',
      'Warmup',
    ] as const) {
      expect(shouldOfferInstall({ ...base, sessionState })).toBe(false);
    }
  });

  it('respects installed apps, missing install support and the snooze window', () => {
    expect(shouldOfferInstall({ ...base, isStandalone: true })).toBe(false);
    expect(shouldOfferInstall({ ...base, canInstall: false })).toBe(false);
    expect(shouldOfferInstall({ ...base, snoozedAt: base.now - 1000 })).toBe(false);
    expect(shouldOfferInstall({ ...base, snoozedAt: base.now - INSTALL_SNOOZE_MS })).toBe(true);
  });
});

describe('InstallPrompt', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetSessionStoreForTesting();
    clearInstallEvent();
  });
  afterEach(() => {
    cleanup();
    clearInstallEvent();
  });

  it('stays hidden before 2 completed sessions, then appears at Idle', () => {
    fireInstallEvent();
    window.localStorage.setItem(COMPLETED_SESSIONS_KEY, '1');
    const { rerender } = render(<InstallPrompt />);
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();

    // Reaching Debrief counts as a completed session; the card waits for Idle.
    act(() => useSessionStore.setState({ sessionState: 'Debrief' }));
    expect(window.localStorage.getItem(COMPLETED_SESSIONS_KEY)).toBe('2');
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();
    act(() => useSessionStore.setState({ sessionState: 'Idle' }));
    rerender(<InstallPrompt />);
    expect(screen.getByTestId('pwa-install-prompt')).toBeTruthy();
  });

  it('disappears the moment a session starts', () => {
    fireInstallEvent();
    window.localStorage.setItem(COMPLETED_SESSIONS_KEY, '3');
    render(<InstallPrompt />);
    expect(screen.getByTestId('pwa-install-prompt')).toBeTruthy();
    act(() => useSessionStore.setState({ sessionState: 'Connecting' }));
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();
  });

  it('remembers "Để sau"', () => {
    fireInstallEvent();
    window.localStorage.setItem(COMPLETED_SESSIONS_KEY, '2');
    const { unmount } = render(<InstallPrompt />);
    fireEvent.click(screen.getByTestId('pwa-install-later-btn'));
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();
    expect(window.localStorage.getItem(INSTALL_SNOOZE_KEY)).not.toBeNull();
    unmount();
    render(<InstallPrompt />);
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();
  });

  it('calls the browser prompt when the learner taps install', async () => {
    const event = fireInstallEvent('accepted');
    window.localStorage.setItem(COMPLETED_SESSIONS_KEY, '2');
    render(<InstallPrompt />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('pwa-install-btn'));
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pwa-install-prompt')).toBeNull();
  });
});
