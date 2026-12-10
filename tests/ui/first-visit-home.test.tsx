import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { markReturningVisitor } from '../../src/state/returningVisitor';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';

function bootNever() {
  useAppStore.setState({
    bootstrapped: false,
    apiKeys: [],
    activeScreen: 'home',
    bootstrap: vi.fn(() => new Promise<void>(() => undefined)),
  });
}

describe('first visit paints the first-run card before boot finishes', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the first-run card with inert actions for a brand-new visitor', () => {
    bootNever();
    render(<App />);
    expect(screen.getByTestId('home-first-run')).toBeInTheDocument();
    expect(screen.queryByTestId('app-boot-skeleton')).toBeNull();
    expect(screen.getByTestId('first-run-wizard-btn')).toBeDisabled();
    expect(screen.getByTestId('try-without-key-btn')).toBeDisabled();
  });

  it('keeps the skeleton (no "no key yet" flash) for a returning visitor', () => {
    markReturningVisitor();
    bootNever();
    render(<App />);
    expect(screen.getByTestId('app-boot-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('home-first-run')).toBeNull();
  });

  it('hands over to the real Home with enabled actions once booted', async () => {
    bootNever();
    render(<App />);
    act(() => {
      useAppStore.setState({ bootstrapped: true });
    });
    expect(await screen.findByTestId('first-run-wizard-btn')).toBeEnabled();
    expect(screen.queryByTestId('app-boot-skeleton')).toBeNull();
  });
});
