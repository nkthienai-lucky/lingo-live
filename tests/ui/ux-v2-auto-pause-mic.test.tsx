import '@testing-library/jest-dom/vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { useAutoPauseMicWhile } from '../../src/ui/hooks/useAutoPauseMicWhile';

describe('useAutoPauseMicWhile (UX-STG-07)', () => {
  let release: Mock<() => void>;
  let suspend: Mock<(reason: string) => () => void>;
  let original: ReturnType<typeof useSessionStore.getState>['suspendMicGate'];

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    release = vi.fn<() => void>();
    suspend = vi.fn(() => release);
    original = useSessionStore.getState().suspendMicGate;
    useSessionStore.setState({ sessionState: 'Ready', activeMode: 'roleplay' });
    useSessionStore.setState({ suspendMicGate: suspend });
  });
  afterEach(() => {
    cleanup();
    useSessionStore.setState({ suspendMicGate: original });
  });

  it('holds the gate only while the condition is true and releases once afterwards', () => {
    const { rerender } = renderHook(({ on }) => useAutoPauseMicWhile(on, 'hint_typing'), {
      initialProps: { on: false },
    });
    expect(suspend).not.toHaveBeenCalled();

    rerender({ on: true });
    expect(suspend).toHaveBeenCalledTimes(1);
    expect(suspend).toHaveBeenCalledWith('hint_typing');
    expect(release).not.toHaveBeenCalled();

    rerender({ on: true });
    expect(suspend).toHaveBeenCalledTimes(1);

    rerender({ on: false });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases on unmount', () => {
    const { unmount } = renderHook(() => useAutoPauseMicWhile(true, 'word_lookup'));
    expect(suspend).toHaveBeenCalledTimes(1);
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('never holds outside a Ready session', () => {
    useSessionStore.setState({ sessionState: 'Idle' });
    renderHook(() => useAutoPauseMicWhile(true, 'hint_typing'));
    expect(suspend).not.toHaveBeenCalled();
  });

  it('never holds during a timed exam (the speak window must not lose audio)', () => {
    useSessionStore.setState({ activeMode: 'exam_sim' });
    renderHook(() => useAutoPauseMicWhile(true, 'hint_typing'));
    expect(suspend).not.toHaveBeenCalled();
  });
});
