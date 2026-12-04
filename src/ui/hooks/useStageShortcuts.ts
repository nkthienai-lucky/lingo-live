import { useEffect, useRef } from 'react';
import { useSessionStore } from '../../state/sessionStore';

export interface UseStageShortcutsOptions {
  enabled?: boolean;
  hasOpenModal: boolean;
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

function isExamLockedPhase(): boolean {
  const state = useSessionStore.getState();
  return (
    state.activeMode === 'exam_sim' && state.examState !== null && state.examState.phase !== 'speak'
  );
}

/**
 * Binds Stage keyboard shortcuts (`Space`, `H`, `R`, `T`, `Esc`) following `SPEC-UX-01` §5:
 * single-key shortcuts are strictly suppressed while focus is inside `INPUT`, `TEXTAREA`,
 * `SELECT`, or `[contenteditable]`, allowing only `Esc` to close an open modal.
 */
export function useStageShortcuts({
  enabled = true,
  hasOpenModal,
  onToggleHint,
  onCloseActiveModal,
  onRequestEndSession,
}: UseStageShortcutsOptions): void {
  const latestRef = useRef({
    hasOpenModal,
    onToggleHint,
    onCloseActiveModal,
    onRequestEndSession,
  });

  latestRef.current = {
    hasOpenModal,
    onToggleHint,
    onCloseActiveModal,
    onRequestEndSession,
  };

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const {
        hasOpenModal: modalOpen,
        onToggleHint: toggleHint,
        onCloseActiveModal: closeModal,
        onRequestEndSession: requestEnd,
      } = latestRef.current;

      const editableFocused = isEditableElement(document.activeElement);

      if (event.key === 'Escape') {
        if (modalOpen) {
          event.preventDefault();
          closeModal();
          return;
        }
        if (editableFocused) {
          return;
        }
        event.preventDefault();
        requestEnd();
        return;
      }

      if (editableFocused || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        const state = useSessionStore.getState();
        if (state.sessionState !== 'Ready' || isExamLockedPhase()) {
          return;
        }
        if (state.micMode === 'push_to_talk') {
          if (state.a11yTapToTogglePtt) {
            state.toggleA11yPtt();
          } else {
            state.setPttPressed(true);
          }
        } else {
          state.toggleHandsFreePause();
        }
        return;
      }

      if (event.repeat) {
        return;
      }

      const lowerKey = event.key.toLowerCase();
      if (lowerKey === 'h') {
        event.preventDefault();
        toggleHint();
        return;
      }

      if (lowerKey === 'r') {
        const state = useSessionStore.getState();
        if (state.activeMode !== 'exam_sim') {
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
      if (isEditableElement(document.activeElement)) {
        return;
      }
      const state = useSessionStore.getState();
      if (
        state.micMode === 'push_to_talk' &&
        !state.a11yTapToTogglePtt &&
        state.sessionState === 'Ready' &&
        !isExamLockedPhase()
      ) {
        event.preventDefault();
        state.setPttPressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [enabled]);
}
