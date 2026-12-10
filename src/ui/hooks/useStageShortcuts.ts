import { useEffect, useRef } from 'react';
import type { GlobalHotkeyAdapter } from '../../core/storage/ports';
import { selectMicUiState } from '../../state/selectMicUiState';
import { bargeInAndSpeak, useSessionStore } from '../../state/sessionStore';
import {
  DEFAULT_TAURI_PTT_SHORTCUT,
  notifyHotkeyUnavailable,
} from '../../adapters/tauri/TauriHotkeyAdapter';
import { resolveUxSettings } from '../../core/storage/uxSettingsDefaults';
import { useAppStore } from '../../state/appStore';

export interface UseStageShortcutsOptions {
  enabled?: boolean;
  hasBlockingDialog: boolean;
  isHintOpen: boolean;
  hotkeyAdapter?: GlobalHotkeyAdapter;
  onToggleHint: () => void;
  onCloseActiveModal: () => void;
  onRequestEndSession: () => void;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el instanceof HTMLElement && el.isContentEditable) {
    return true;
  }
  return Boolean(el.closest('[contenteditable="true"], [contenteditable=""]'));
}

/** `:focus-visible` is true for keyboard focus; unsupported selectors fall back to the old, safe answer. */
function isKeyboardFocused(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * True when Space belongs to a non-mic control the learner reached with the keyboard. A button that
 * only holds focus after a mouse/touch click (`UX-STG-09`) must not swallow Space: that would make
 * hold-to-talk silently dead right after tapping "Dịch VI" or "0.85x".
 */
function isInteractiveNonMicElement(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  const interactive = el.closest('button, a[href], summary, [role="button"], [role="tab"]');
  if (!interactive) {
    return false;
  }
  const testId = interactive.getAttribute('data-testid');
  if (testId === 'mic-ptt-button' || testId === 'shadowing-ptt-button') {
    return false;
  }
  return isKeyboardFocused(el);
}

/** A letter shortcut: bare key when single-key shortcuts are on, `Alt+<key>` otherwise (WCAG 2.1.4). */
function resolveLetterShortcut(event: KeyboardEvent, singleKeyEnabled: boolean): string | null {
  if (event.altKey) {
    // Alt can change the produced character (macOS), so read the physical key.
    return /^Key[A-Z]$/.test(event.code) ? event.code.slice(3).toLowerCase() : null;
  }
  return singleKeyEnabled ? event.key.toLowerCase() : null;
}

function hasModalDialogInDom(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

/**
 * True when the mic control is not user-drivable right now (exam auto phases, model playback,
 * between rounds…). Derived from `selectMicUiState` so it never drifts from the button/gate.
 */
function isExamAutoMicMode(): boolean {
  return !selectMicUiState(useSessionStore.getState()).interactive;
}

/** True when Space / the global hotkey drive Push-to-Talk (hold or tap-toggle) instead of HF pause. */
export function usesSpacePttControl(state: ReturnType<typeof useSessionStore.getState>): boolean {
  const { control } = selectMicUiState(state);
  return control === 'hold' || control === 'toggle';
}

/**
 * Binds Stage keyboard shortcuts (`Space`, `H`, `R`, `T`, `Esc`) following `SPEC-UX-01` §5:
 * single-key shortcuts are strictly suppressed while a blocking dialog is open or focus is
 * inside `INPUT`, `TEXTAREA`, `SELECT`, or `[contenteditable]`. `Esc` closes blocking dialogs
 * first, then the inline hint sheet, before requesting session end.
 */
export function useStageShortcuts({
  enabled = true,
  hasBlockingDialog,
  isHintOpen,
  hotkeyAdapter,
  onToggleHint,
  onCloseActiveModal,
  onRequestEndSession,
}: UseStageShortcutsOptions): void {
  const latestRef = useRef({
    hasBlockingDialog,
    isHintOpen,
    onToggleHint,
    onCloseActiveModal,
    onRequestEndSession,
  });

  latestRef.current = {
    hasBlockingDialog,
    isHintOpen,
    onToggleHint,
    onCloseActiveModal,
    onRequestEndSession,
  };

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const releasePttIfNeeded = () => {
      const state = useSessionStore.getState();
      if (usesSpacePttControl(state)) {
        state.setPttPressed(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const {
        hasBlockingDialog: blockingDialogOpen,
        isHintOpen: hintOpen,
        onToggleHint: toggleHint,
        onCloseActiveModal: closeModal,
        onRequestEndSession: requestEnd,
      } = latestRef.current;

      const editableFocused = isEditableElement(document.activeElement);

      if (event.key === 'Escape') {
        if (blockingDialogOpen || hintOpen) {
          event.preventDefault();
          closeModal();
          return;
        }
        // A dialog owned by a child component (e.g. the mic-mode switch) already handled this Esc
        // through `useDialogFocus`; it must not also end the session.
        if (editableFocused || event.defaultPrevented || hasModalDialogInDom()) {
          return;
        }
        event.preventDefault();
        requestEnd();
        return;
      }

      if (
        blockingDialogOpen ||
        hasModalDialogInDom() ||
        editableFocused ||
        event.ctrlKey ||
        event.metaKey
      ) {
        return;
      }

      const isSpace = event.code === 'Space' || event.key === ' ';
      if (event.altKey && isSpace) {
        return;
      }

      if (isSpace) {
        if (isInteractiveNonMicElement(document.activeElement)) {
          return;
        }
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        const state = useSessionStore.getState();
        if (state.sessionState !== 'Ready' || isExamAutoMicMode()) {
          return;
        }
        if (usesSpacePttControl(state)) {
          if (state.a11yTapToTogglePtt) {
            state.toggleA11yPtt();
          } else {
            state.setPttPressed(true);
          }
        } else if (state.micMode === 'hands_free' && state.readySubState === 'AiSpeaking') {
          bargeInAndSpeak();
        } else {
          state.toggleHandsFreePause();
        }
        return;
      }

      if (event.repeat) {
        return;
      }

      const singleKeyEnabled = resolveUxSettings(
        useAppStore.getState().settings,
      ).singleKeyShortcuts;
      const lowerKey = resolveLetterShortcut(event, singleKeyEnabled);
      if (lowerKey === null) {
        return;
      }
      if (lowerKey === 'h') {
        const mode = useSessionStore.getState().activeMode;
        if (
          mode !== 'interpret' &&
          mode !== 'diary' &&
          mode !== 'drill_432' &&
          mode !== 'reflex' &&
          mode !== 'pronunciation' &&
          mode !== 'retell'
        ) {
          event.preventDefault();
          toggleHint();
        }
        return;
      }

      if (lowerKey === 'r') {
        const state = useSessionStore.getState();
        if (state.sessionState !== 'Ready') {
          return;
        }
        if (state.activeMode === 'pronunciation') {
          event.preventDefault();
          state.playPronunciationModel(undefined, 0.85);
          return;
        }
        if (state.activeMode === 'retell') {
          if (state.retellState?.phase === 'listen_story') {
            event.preventDefault();
            state.replayRetellStory(0.85);
          }
          return;
        }
        if (
          state.activeMode !== 'exam_sim' &&
          state.activeMode !== 'interpret' &&
          state.activeMode !== 'diary' &&
          state.activeMode !== 'drill_432'
        ) {
          event.preventDefault();
          state.requestSlowRepeat();
        }
        return;
      }

      if (lowerKey === 't') {
        event.preventDefault();
        void useSessionStore.getState().cycleTranscriptLevel();
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') {
        return;
      }
      const state = useSessionStore.getState();
      if (!usesSpacePttControl(state) || state.a11yTapToTogglePtt) {
        return;
      }

      const { hasBlockingDialog: blockingDialogOpen } = latestRef.current;
      const editableFocused = isEditableElement(document.activeElement);

      const activeElTestId = document.activeElement?.getAttribute?.('data-testid');
      if (state.isPttPressed) {
        if (activeElTestId === 'exam-flexible-start-btn') {
          return;
        }
        if (!blockingDialogOpen && !editableFocused) {
          event.preventDefault();
        }
        state.setPttPressed(false);
        return;
      }

      if (!state.isPttPressed && isInteractiveNonMicElement(document.activeElement)) {
        return;
      }

      if (
        !blockingDialogOpen &&
        !editableFocused &&
        state.sessionState === 'Ready' &&
        !isExamAutoMicMode()
      ) {
        event.preventDefault();
        state.setPttPressed(false);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        releasePttIfNeeded();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releasePttIfNeeded);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releasePttIfNeeded);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !hotkeyAdapter) {
      return;
    }

    let cancelled = false;
    let unregister: (() => Promise<void> | void) | undefined;

    void hotkeyAdapter
      .registerPttToggle(DEFAULT_TAURI_PTT_SHORTCUT, () => {
        if (latestRef.current.hasBlockingDialog) {
          return;
        }
        const state = useSessionStore.getState();
        if (state.sessionState !== 'Ready' || isExamAutoMicMode()) {
          return;
        }
        if (usesSpacePttControl(state)) {
          if (state.a11yTapToTogglePtt) {
            state.toggleA11yPtt();
          } else {
            state.setPttPressed(!state.isPttPressed);
          }
        } else if (state.micMode === 'hands_free' && state.readySubState === 'AiSpeaking') {
          bargeInAndSpeak();
        } else {
          state.toggleHandsFreePause();
        }
      })
      .then((unsub) => {
        if (cancelled) {
          void unsub();
        } else {
          unregister = unsub;
        }
      })
      .catch(() => notifyHotkeyUnavailable(DEFAULT_TAURI_PTT_SHORTCUT));

    return () => {
      cancelled = true;
      if (unregister) {
        void unregister();
      }
    };
  }, [enabled, hotkeyAdapter]);
}
