import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { QuickSetupBar } from '../../src/ui/components/QuickSetupBar';

describe('QuickSetupBar band picker marks a user band edit (WP-1.5c)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  afterEach(() => {
    cleanup();
  });

  it('passes bandEditedByUser so the self journey anchor may follow it', () => {
    const selectSetupAxis = vi.fn(async () => undefined);
    useAppStore.setState({
      selectSetupAxis,
      settings: {
        ...useAppStore.getState().settings,
        preferredLanguage: 'en',
        preferredTrack: 'everyday',
        preferredBand: 'B1',
      },
    });

    render(<QuickSetupBar />);
    fireEvent.change(screen.getByLabelText(/Trình độ mục tiêu/i), { target: { value: 'B2' } });

    expect(selectSetupAxis).toHaveBeenCalledWith({ band: 'B2', bandEditedByUser: true });
  });
});
