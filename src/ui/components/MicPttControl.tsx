import { AlertCircle, Hand, Lock, Mic, MicOff, Play, RefreshCw, Send } from 'lucide-react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';
import { useHoldPttPointer } from '../hooks/useHoldPttPointer';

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
  const pronunciationState = useSessionStore((s) => s.pronunciationState);
  const retellState = useSessionStore((s) => s.retellState);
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
  const flushUserTurnNow = useSessionStore((s) => s.flushUserTurnNow);
  const setLiveMicMode = useSessionStore((s) => s.setLiveMicMode);
  const bargeInAndSpeak = useSessionStore(
    (s) => (s as typeof s & { bargeInAndSpeak?: () => void }).bargeInAndSpeak,
  );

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
  const isPronunciation = activeMode === 'pronunciation';
  const isPronunciationLocked = isPronunciation && pronunciationState?.phase !== 'user_speak';
  const isRetell = activeMode === 'retell';
  const isRetellListenLocked = isRetell && (!retellState || retellState.phase === 'listen_story');
  const isRetellUserSpeaking = isRetell && retellState?.phase === 'user_retell';

  const isHardDisabled =
    sessionState !== 'Ready' ||
    isExamLocked ||
    (isExamMode && !isFlexibleExam) ||
    isShadowingLocked ||
    isPronunciationLocked ||
    isRetellListenLocked;

  const effectivePttMode =
    (micMode === 'push_to_talk' && !isRetellUserSpeaking) ||
    isFlexibleExam ||
    isShadowing ||
    isPronunciation;
  const isHoldPtt = effectivePttMode && !a11yTapToTogglePtt;
  const isTogglePtt = effectivePttMode && a11yTapToTogglePtt;
  const isSpeakingActive =
    (effectivePttMode && isPttPressed) ||
    (!effectivePttMode &&
      !isMicPaused &&
      (readySubState === 'UserSpeaking' || isRetellUserSpeaking));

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
    if (isPronunciationLocked) {
      return pronunciationState?.phase === 'done'
        ? 'Đã hoàn thành lượt luyện'
        : 'Đang phát mẫu / nhận xét';
    }
    if (isRetellListenLocked) {
      return 'Đang nghe đoạn mẫu';
    }
    if (isExamAutoSpeak) {
      return t('components.micPttControl.lockedExamAutoSpeak');
    }
    if (isRetellUserSpeaking) {
      return isMicPaused
        ? 'Đã tạm dừng kể lại — Bấm để nói tiếp'
        : 'Đang kể lại 60–90s — Bấm để tạm dừng';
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
    if (isRetellUserSpeaking && !isHardDisabled) {
      return 'Pha 2: Kể lại liên tục — bấm Kể xong khi hoàn tất';
    }
    if (!effectivePttMode && !isHardDisabled) {
      return isMicPaused
        ? t('components.micPttControl.handsFreePaused')
        : t('components.micPttControl.handsFreeActive');
    }
    return null;
  };

  const { handlePointerDown, handlePointerRelease, releaseHeldPointerPtt, handleClick } =
    useHoldPttPointer({
      isEnabled: !isHardDisabled,
      isHoldMode: isHoldPtt,
      isToggleMode: isTogglePtt,
      isPttPressed,
      onSetPttPressed: setPttPressed,
      onTogglePtt: toggleA11yPtt,
      onHandsFreeToggle: toggleHandsFreePause,
    });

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
      : !effectivePttMode && isMicPaused
        ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
        : !effectivePttMode
          ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)] ring-2 ring-[var(--state-success)]/40'
          : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent-text)] hover:bg-[var(--tint-brand-bg)]';

  const subStatus = getSubStatus();

  const showBargeInButton =
    sessionState === 'Ready' &&
    micMode === 'hands_free' &&
    readySubState === 'AiSpeaking' &&
    !isHardDisabled &&
    !effectivePttMode;

  const showFlushTurnButton =
    sessionState === 'Ready' &&
    readySubState === 'UserSpeaking' &&
    !isExamMode &&
    !isShadowing &&
    !isPronunciation &&
    activeMode !== 'diary' &&
    activeMode !== 'drill_432' &&
    !isRetellUserSpeaking;

  const isMicModeSelectorLocked =
    sessionState !== 'Ready' ||
    isExamMode ||
    activeMode === 'diary' ||
    activeMode === 'drill_432' ||
    activeMode === 'interpret' ||
    isShadowing ||
    isPronunciation ||
    isRetellListenLocked ||
    isRetellUserSpeaking;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex flex-col items-center gap-1">
        <div className="relative inline-flex items-center justify-center gap-2">
          <div className="relative inline-flex items-center justify-center">
            {isSpeakingActive && !isHardDisabled && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-[var(--state-recording)] animate-[lingo-breathe_1.4s_ease-in-out_infinite] motion-reduce:hidden"
              />
            )}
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
              className={`relative flex min-h-16 min-w-16 items-center justify-center rounded-full border-2 p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed ${buttonColorClass}`}
            >
              {isHardDisabled ? (
                <Lock className="h-7 w-7" aria-hidden="true" />
              ) : !effectivePttMode && isMicPaused ? (
                <MicOff className="h-7 w-7" aria-hidden="true" />
              ) : isTogglePtt && isPttPressed ? (
                <Play className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Mic className="h-7 w-7" aria-hidden="true" />
              )}
            </button>
          </div>

          {showBargeInButton && (
            <button
              type="button"
              data-testid="mic-barge-in-btn"
              onClick={() => bargeInAndSpeak?.()}
              className="min-h-10 inline-flex items-center gap-1 rounded-full border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ngắt lời</span>
            </button>
          )}

          {showFlushTurnButton && (
            <button
              type="button"
              data-testid="mic-flush-turn-btn"
              onClick={() => flushUserTurnNow?.()}
              className="min-h-10 inline-flex items-center gap-1 rounded-full border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gửi AI ngay</span>
            </button>
          )}
        </div>

        <span className="max-w-[14rem] truncate text-center text-xs font-medium leading-tight text-[var(--text-primary)]">
          {getControlLabel()}
        </span>

        {subStatus && (
          <span className="max-w-[15rem] truncate text-center text-[11px] leading-tight text-[var(--text-secondary)]">
            {subStatus}
          </span>
        )}

        <div
          role="group"
          aria-label="Chế độ micro"
          data-testid="mic-mode-pill-group"
          className="inline-flex flex-wrap items-center justify-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-0.5"
        >
          <button
            type="button"
            data-testid="mic-mode-hands-free"
            disabled={isMicModeSelectorLocked}
            aria-pressed={micMode === 'hands_free'}
            onClick={() => setLiveMicMode({ micMode: 'hands_free', tapToToggle: false })}
            className={`min-h-9 max-sm:min-h-10 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
              micMode === 'hands_free'
                ? 'bg-[var(--accent-solid-bg)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Rảnh tay
          </button>
          <button
            type="button"
            data-testid="mic-mode-ptt-hold"
            disabled={isMicModeSelectorLocked}
            aria-pressed={micMode === 'push_to_talk' && !a11yTapToTogglePtt}
            onClick={() => setLiveMicMode({ micMode: 'push_to_talk', tapToToggle: false })}
            className={`min-h-9 max-sm:min-h-10 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
              micMode === 'push_to_talk' && !a11yTapToTogglePtt
                ? 'bg-[var(--accent-solid-bg)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Nhấn giữ
          </button>
          <button
            type="button"
            data-testid="mic-mode-ptt-toggle"
            disabled={isMicModeSelectorLocked}
            aria-pressed={micMode === 'push_to_talk' && a11yTapToTogglePtt}
            onClick={() => setLiveMicMode({ micMode: 'push_to_talk', tapToToggle: true })}
            className={`min-h-9 max-sm:min-h-10 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
              micMode === 'push_to_talk' && a11yTapToTogglePtt
                ? 'bg-[var(--accent-solid-bg)] text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Chạm bật-tắt
          </button>
        </div>
      </div>

      {isMicError && micErrorGuidance && (
        <div
          role="alert"
          className="flex w-full max-w-md flex-col gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-xs text-[var(--state-recording)]"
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
              className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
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
