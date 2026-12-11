import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { SetupSheet } from '../../src/ui/components/setup/SetupSheet';

// The QuickSetupBar target-level select moved into the SetupSheet (UX-2 lane B); the band the
// learner picks there is the only UI edit that marks `bandEditedByUser` (`WP-1.5c`).
describe('SetupSheet band picker marks a user band edit (WP-1.5c)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  afterEach(() => {
    cleanup();
  });

  function seed() {
    const selectSetupAxis = vi.fn(async () => undefined);
    useAppStore.setState({
      selectSetupAxis,
      updateSettings: vi.fn(async () => undefined),
      settings: {
        ...useAppStore.getState().settings,
        preferredLanguage: 'en',
        preferredTrack: 'everyday',
        preferredBand: 'B1',
      },
    });
    const onClose = vi.fn();
    render(<SetupSheet isOpen onClose={onClose} onChangeLesson={vi.fn()} onOpenAiExam={vi.fn()} />);
    return { selectSetupAxis, onClose };
  }

  it('passes bandEditedByUser so the self journey anchor may follow it', async () => {
    const { selectSetupAxis, onClose } = seed();
    fireEvent.change(screen.getByLabelText(/Trình độ mục tiêu/i), { target: { value: 'B2' } });
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    expect(selectSetupAxis).toHaveBeenCalledWith(
      expect.objectContaining({ band: 'B2', bandEditedByUser: true }),
    );
  });

  it('does not mark a band the draft reconciled from another axis', async () => {
    const { selectSetupAxis, onClose } = seed();
    fireEvent.change(screen.getByLabelText(/^Ngôn ngữ$/i), { target: { value: 'zh' } });
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    const patch = (
      selectSetupAxis.mock.calls as unknown as Array<[Record<string, unknown>]>
    )[0]![0];
    expect(patch.language).toBe('zh');
    expect(patch).not.toHaveProperty('bandEditedByUser');
  });
});
