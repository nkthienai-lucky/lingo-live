import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { RetellRuntimeState } from '../../src/state/sessionTypes';
import { useStageShortcuts } from '../../src/ui/hooks/useStageShortcuts';

function mountShortcuts() {
  return renderHook(() =>
    useStageShortcuts({
      hasBlockingDialog: false,
      isHintOpen: false,
      onToggleHint: vi.fn(),
      onCloseActiveModal: vi.fn(),
      onRequestEndSession: vi.fn(),
    }),
  );
}

describe('useStageShortcuts reads selectMicUiState (HF-04 / UX-STG-02)', () => {
  const setPttPressed = vi.fn();
  const toggleHandsFreePause = vi.fn();

  beforeEach(() => {
    setPttPressed.mockReset();
    toggleHandsFreePause.mockReset();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      a11yTapToTogglePtt: false,
      setPttPressed,
      toggleHandsFreePause,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('Space toggles hands-free pause (not PTT) in diary monologue even when micMode is push_to_talk, matching the gate', () => {
    useSessionStore.setState({
      activeMode: 'diary',
      micMode: 'push_to_talk',
      diaryState: { phase: 'monologue' } as never,
    });
    mountShortcuts();
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).not.toHaveBeenCalled();
    expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);
  });

  it('Space holds PTT in Retell Q&A under hands-free', () => {
    useSessionStore.setState({
      activeMode: 'retell',
      retellState: { phase: 'qa', isSpeakingRetell: false } as unknown as RetellRuntimeState,
    });
    mountShortcuts();
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).toHaveBeenCalledWith(true);
    fireEvent.keyUp(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).toHaveBeenLastCalledWith(false);
  });

  it('Space is ignored between 4-3-2 drill rounds when the gate is closed', () => {
    useSessionStore.setState({
      activeMode: 'drill_432',
      drill432State: { phase: 'inter_round_tip' } as never,
    });
    mountShortcuts();
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).not.toHaveBeenCalled();
    expect(toggleHandsFreePause).not.toHaveBeenCalled();
  });
});
