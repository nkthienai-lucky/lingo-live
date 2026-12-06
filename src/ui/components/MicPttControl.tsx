import { AlertCircle, Lock, Mic, MicOff, Pause, Play, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

function vibrateLightly(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(15);
  }
}

/**
 * Primary microphone / Push-to-Talk control (`SPEC-UX-01` §3–§4, `TC-09`, `TC-10`, `TC-27`).
 * Guarantees `>= 64x64px` touch target (`min-w-16 min-h-16`) and handles Hold-PTT,
 * A11y Tap-to-Toggle PTT, Hands-Free pause/resume, and mic permission recovery.
 */
export function MicPttControl() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const shadowingPhase = useSessionStore((s) => s.shadowingPhase);
  const examState = useSessionStore((s) => s.examState);
  const micMode = useSessionStore((s) => s.micMode);
  const isPttPressed = useSessionStore((s) => s.isPttPressed);
  const isMicPaused = useSessionStore((s) => s.isMicPaused);
  const a11yTapToTogglePtt = useSessionStore((s) => s.a11yTapToTogglePtt);
  const error = useSessionStore((s) => s.error);

  const setPttPressed = useSessionStore((s) => s.setPttPressed);
  const toggleA11yPtt = useSessionStore((s) => s.toggleA11yPtt);
  const toggleHandsFreePause = useSessionStore((s) => s.toggleHandsFreePause);
  const reconnectSession = useSessionStore((s) => s.reconnectSession);

  const isExamMode = activeMode === 'exam_sim' || examState !== null;
  const currentExamQ = examState ? examState.questions[examState.questionIndex] : null;
  const isFlexibleExam =
    isExamMode && examState?.phase === 'speak' && currentExamQ?.turnControlMode === 'flexible_ptt';
  const isExamLocked =
    readySubState === 'ReadingPrompt' ||
    readySubState === 'ExamPrep' ||
    (isExamMode && examState !== null && examState.phase !== 'speak');
  const isExamAutoSpeak =
    sessionState === 'Ready' && isExamMode && !isExamLocked && !isFlexibleExam;
  const isShadowing = activeMode === 'shadowing';
  const isShadowingLocked = isShadowing && shadowingPhase !== 'ShadowingUser';

  const isHardDisabled =
    sessionState !== 'Ready' ||
    isExamLocked ||
    (isExamMode && !isFlexibleExam) ||
    isShadowingLocked;

  const effectivePttMode = micMode === 'push_to_talk' || isFlexibleExam || isShadowing;
  const isHoldPtt = effectivePttMode && !a11yTapToTogglePtt;
  const isTogglePtt = effectivePttMode && a11yTapToTogglePtt;
  const isSpeakingActive =
    (effectivePttMode && isPttPressed) ||
    (!effectivePttMode && !isMicPaused && readySubState === 'UserSpeaking');

  const getControlLabel = (): string => {
    if (sessionState === 'Connecting' || sessionState === 'SetupPending') {
      return t('components.micPttControl.waitingSetup');
    }
    if (sessionState === 'ErrorFallback') {
      return t('components.micPttControl.lockedErrorState');
    }
    if (isExamLocked) {
      return t('components.micPttControl.lockedExamPhase');
    }
    if (isShadowingLocked) {
      return t('components.micPttControl.lockedShadowingModel');
    }
    if (isExamAutoSpeak) {
      return t('components.micPttControl.lockedExamAutoSpeak');
    }
    if (isHoldPtt) {
      return isPttPressed
        ? t('components.micPttControl.pttActive')
        : t('components.micPttControl.holdToTalk');
    }
    if (isTogglePtt) {
      return isPttPressed
        ? t('components.micPttControl.tapActiveStop')
        : t('components.micPttControl.tapToToggle');
    }
    return isMicPaused
      ? t('components.micPttControl.resumeMic')
      : t('components.micPttControl.pauseMic');
  };

  const getSubStatus = (): string | null => {
    if (!effectivePttMode && !isHardDisabled) {
      return isMicPaused
        ? t('components.micPttControl.handsFreePaused')
        : t('components.micPttControl.handsFreeActive');
    }
    return null;
  };

  const pointerHeldRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);

  const releaseHeldPointerPtt = useCallback(() => {
    if (!isHoldPtt) {
      pointerHeldRef.current = false;
      activePointerIdRef.current = null;
      return;
    }
    if (pointerHeldRef.current || useSessionStore.getState().isPttPressed) {
      pointerHeldRef.current = false;
      activePointerIdRef.current = null;
      setPttPressed(false);
    }
  }, [isHoldPtt, setPttPressed]);

  useEffect(() => {
    const handleWindowBlur = () => {
      releaseHeldPointerPtt();
    };
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('blur', handleWindowBlur);
      if (pointerHeldRef.current) {
        pointerHeldRef.current = false;
        activePointerIdRef.current = null;
        setPttPressed(false);
      }
    };
  }, [releaseHeldPointerPtt, setPttPressed]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (isHardDisabled || !isHoldPtt) {
      return;
    }
    pointerHeldRef.current = true;
    activePointerIdRef.current = typeof event.pointerId === 'number' ? event.pointerId : null;
    if (typeof event.pointerId === 'number') {
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore synthetic pointerId capture failures in test/unsupported environments.
      }
    }
    vibrateLightly();
    setPttPressed(true);
  };

  const handlePointerRelease = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (
      activePointerIdRef.current !== null &&
      typeof event.pointerId === 'number' &&
      event.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    if (typeof event.pointerId === 'number') {
      try {
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        }
      } catch {
        // Ignore release errors when pointer capture was already dropped.
      }
    }
    releaseHeldPointerPtt();
  };

  const handleClick = () => {
    if (isHardDisabled || isHoldPtt) {
      return;
    }
    vibrateLightly();
    if (isTogglePtt) {
      toggleA11yPtt();
      return;
    }
    toggleHandsFreePause();
  };

  const isMicError = error?.code === 'LL-AUD-302' || error?.code === 'LL-AUD-303';
  const micErrorGuidance =
    error?.code === 'LL-AUD-302'
      ? t('components.micPttControl.micPermissionDenied')
      : error?.code === 'LL-AUD-303'
        ? t('components.micPttControl.micNotFound')
        : null;

  const buttonColorClass = isHardDisabled
    ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] opacity-60'
    : isSpeakingActive
      ? 'border-[var(--state-recording)] bg-[var(--state-recording-btn)] text-white shadow-lg ring-4 ring-[var(--state-recording)]/30'
      : micMode === 'hands_free' && isMicPaused
        ? 'border-[var(--state-waiting)] bg-[var(--bg-elevated)] text-[var(--state-waiting)]'
        : 'border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)]';

  const subStatus = getSubStatus();

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          data-testid="mic-ptt-button"
          disabled={isHardDisabled}
          aria-disabled={isHardDisabled}
          aria-pressed={
            effectivePttMode ? isPttPressed : !effectivePttMode ? !isMicPaused : undefined
          }
          aria-label={getControlLabel()}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onLostPointerCapture={releaseHeldPointerPtt}
          onClick={handleClick}
          className={`flex min-h-16 min-w-16 items-center justify-center rounded-full border-2 p-4 transition-all focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed ${buttonColorClass}`}
        >
          {isHardDisabled ? (
            <Lock className="h-7 w-7" aria-hidden="true" />
          ) : !effectivePttMode && isMicPaused ? (
            <MicOff className="h-7 w-7" aria-hidden="true" />
          ) : !effectivePttMode && !isSpeakingActive ? (
            <Pause className="h-7 w-7" aria-hidden="true" />
          ) : isTogglePtt && isPttPressed ? (
            <Play className="h-7 w-7" aria-hidden="true" />
          ) : (
            <Mic className="h-7 w-7" aria-hidden="true" />
          )}
        </button>

        <span className="text-center text-xs font-medium text-[var(--text-primary)]">
          {getControlLabel()}
        </span>

        {subStatus && (
          <span className="text-center text-xs text-[var(--text-secondary)]">{subStatus}</span>
        )}
      </div>

      {isMicError && micErrorGuidance && (
        <div
          role="alert"
          className="flex w-full max-w-md flex-col gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--state-recording)]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-[var(--text-primary)]">
              <span className="font-semibold text-[var(--state-recording)]">{error.code}: </span>
              {micErrorGuidance}
            </p>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                void reconnectSession();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('components.micPttControl.grantMicBtn')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
