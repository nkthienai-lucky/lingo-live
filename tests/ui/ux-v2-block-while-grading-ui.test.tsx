import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';

const key: ApiKeyProfile = {
  id: 'key-1',
  label: 'Key',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['gemini-4-live'],
  discoveredEvalModels: ['gemini-4-flash'],
  updatedAt: 1,
};

describe('Home hero start button while grading in background (WP-2.3 delta)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({ isSecureContext: true, apiKeys: [key], activeKeyId: key.id });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('is aria-disabled (not disabled) with a reason label, and does not navigate', async () => {
    const startSession = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    useSessionStore.setState({ sessionState: 'Evaluating', startSession });
    useAppStore.setState({ setActiveScreen });

    render(<HomeScreen />);

    const btn = await screen.findByTestId('start-session-btn');
    expect(btn).not.toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveTextContent(/Đang chấm bài trước/);

    fireEvent.click(btn);
    expect(setActiveScreen).not.toHaveBeenCalled();
  });

  it('is a normal enabled button when idle', async () => {
    useSessionStore.setState({ sessionState: 'Idle' });
    render(<HomeScreen />);
    const btn = await screen.findByTestId('start-session-btn');
    expect(btn).not.toHaveAttribute('aria-disabled');
    expect(btn).toHaveTextContent(/Nói ngay/);
  });
});
