import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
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

describe('Space PTT when focus rests on another button (UX-STG-09)', () => {
  const setPttPressed = vi.fn();

  function focusOtherButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.textContent = 'Dịch VI';
    document.body.appendChild(btn);
    btn.focus();
    return btn;
  }

  function stubFocusVisible(value: boolean) {
    const original = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':focus-visible' ? value : original.call(this, selector);
    });
  }

  beforeEach(() => {
    setPttPressed.mockReset();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'push_to_talk',
      a11yTapToTogglePtt: false,
      setPttPressed,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('a mouse-focused (not :focus-visible) button no longer swallows Space: it holds PTT', () => {
    stubFocusVisible(false);
    focusOtherButton();
    mountShortcuts();
    const down = new KeyboardEvent('keydown', {
      code: 'Space',
      key: ' ',
      cancelable: true,
      bubbles: true,
    });
    window.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(setPttPressed).toHaveBeenCalledWith(true);
  });

  it('releases PTT on keyup even though focus is on another mouse-focused button', () => {
    stubFocusVisible(false);
    focusOtherButton();
    mountShortcuts();
    act(() => {
      useSessionStore.setState({ isPttPressed: true });
    });
    fireEvent.keyUp(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).toHaveBeenLastCalledWith(false);
  });

  it('a keyboard-focused (:focus-visible) button keeps Space for its own activation', () => {
    stubFocusVisible(true);
    focusOtherButton();
    mountShortcuts();
    const down = new KeyboardEvent('keydown', {
      code: 'Space',
      key: ' ',
      cancelable: true,
      bubbles: true,
    });
    window.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
    expect(setPttPressed).not.toHaveBeenCalled();
  });
});

describe('single-key shortcuts setting (UX-XC-03, WCAG 2.1.4)', () => {
  const onToggleHint = vi.fn();
  const requestSlowRepeat = vi.fn();
  const cycleTranscriptLevel = vi.fn(async () => undefined);

  function mountWithHint() {
    return renderHook(() =>
      useStageShortcuts({
        hasBlockingDialog: false,
        isHintOpen: false,
        onToggleHint,
        onCloseActiveModal: vi.fn(),
        onRequestEndSession: vi.fn(),
      }),
    );
  }

  beforeEach(() => {
    onToggleHint.mockReset();
    requestSlowRepeat.mockReset();
    cycleTranscriptLevel.mockReset();
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      requestSlowRepeat,
      cycleTranscriptLevel,
    });
  });

  afterEach(cleanup);

  function disableSingleKey() {
    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, singleKeyShortcuts: false },
    });
  }

  it('defaults to on: bare H, R and T work', () => {
    mountWithHint();
    fireEvent.keyDown(window, { key: 'h', code: 'KeyH' });
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    fireEvent.keyDown(window, { key: 't', code: 'KeyT' });
    expect(onToggleHint).toHaveBeenCalledTimes(1);
    expect(requestSlowRepeat).toHaveBeenCalledTimes(1);
    expect(cycleTranscriptLevel).toHaveBeenCalledTimes(1);
  });

  it('off: bare H, R and T do nothing', () => {
    disableSingleKey();
    mountWithHint();
    fireEvent.keyDown(window, { key: 'h', code: 'KeyH' });
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    fireEvent.keyDown(window, { key: 't', code: 'KeyT' });
    expect(onToggleHint).not.toHaveBeenCalled();
    expect(requestSlowRepeat).not.toHaveBeenCalled();
    expect(cycleTranscriptLevel).not.toHaveBeenCalled();
  });

  it('off: Alt+H, Alt+R and Alt+T work (also when Alt changes the produced character)', () => {
    disableSingleKey();
    mountWithHint();
    fireEvent.keyDown(window, { key: '˙', code: 'KeyH', altKey: true });
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR', altKey: true });
    fireEvent.keyDown(window, { key: 't', code: 'KeyT', altKey: true });
    expect(onToggleHint).toHaveBeenCalledTimes(1);
    expect(requestSlowRepeat).toHaveBeenCalledTimes(1);
    expect(cycleTranscriptLevel).toHaveBeenCalledTimes(1);
  });

  it('Space is not a single-character shortcut and keeps working when the setting is off', () => {
    disableSingleKey();
    const setPttPressed = vi.fn();
    useSessionStore.setState({ micMode: 'push_to_talk', setPttPressed });
    mountWithHint();
    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    expect(setPttPressed).toHaveBeenCalledWith(true);
  });
});
