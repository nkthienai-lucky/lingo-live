import { AlertCircle, Hand, Lock, Mic, MicOff, Play, RefreshCw, Send } from 'lucide-react';
import type { ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { t } from '../../locales';
import { selectMicUiState } from '../../state/selectMicUiState';
import { useSessionStore } from '../../state/sessionStore';
import { useHoldPttPointer } from '../hooks/useHoldPttPointer';
import { SegmentedControl, type SegmentedOption } from './ui/SegmentedControl';

type MicModeOptionValue = 'hands_free' | 'ptt_hold' | 'ptt_toggle';

export interface MicPttControlProps {
  leftSlot?: ReactNode;
  rightSlot?: ReactNode;
}

/**
 * Primary microphone / Push-to-Talk control (`SPEC-UX-01` §3–§4, `TC-09`, `TC-10`, `TC-27`).
 * Guarantees `>= 64x64px` touch target (`min-w-16 min-h-16`) and handles Hold-PTT,
 * A11y Tap-to-Toggle PTT, Hands-Free pause/resume, and mic permission recovery.
 */
export function MicPttControl({ leftSlot, rightSlot }: MicPttControlProps = {}) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const micMode = useSessionStore((s) => s.micMode);
  const isPttPressed = useSessionStore((s) => s.isPttPressed);
  const a11yTapToTogglePtt = useSessionStore((s) => s.a11yTapToTogglePtt);
  const examState = useSessionStore((s) => s.examState);
  const retellPhase = useSessionStore((s) => s.retellState?.phase ?? null);
  const error = useSessionStore((s) => s.error);
  const micUi = useSessionStore(useShallow((s) => selectMicUiState(s)));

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
  const isShadowing = activeMode === 'shadowing';
  const isPronunciation = activeMode === 'pronunciation';
  const isRetell = activeMode === 'retell';
  const isRetellUserSpeaking = isRetell && retellPhase === 'user_retell';
  const isRetellListenLocked = isRetell && (retellPhase === null || retellPhase === 'listen_story');

  const isHardDisabled = !micUi.interactive;
  const isExamRecording = micUi.kind === 'exam_recording';
  const effectivePttMode = micUi.control === 'hold' || micUi.control === 'toggle';
  const isHoldPtt = micUi.control === 'hold';
  const isTogglePtt = micUi.control === 'toggle';
  const isSpeakingActive = micUi.kind === 'user_speaking' || isExamRecording;
  const isMicPausedUi = micUi.kind === 'paused';
  const controlLabel = t(micUi.labelKey);
  const subStatus = micUi.subLabelKey ? t(micUi.subLabelKey) : null;

  const {
    handlePointerDown,
    handlePointerRelease,
    releaseHeldPointerPtt,
    handleClick,
    handleContextMenu,
  } = useHoldPttPointer({
    isEnabled: !isHardDisabled,
    isHoldMode: isHoldPtt,
    isToggleMode: isTogglePtt,
    isPttPressed,
    onSetPttPressed: setPttPressed,
    onTogglePtt: toggleA11yPtt,
    onHandsFreeToggle: toggleHandsFreePause,
  });

  const isMicError =
    sessionState !== 'ErrorFallback' &&
    (error?.code === 'LL-AUD-302' || error?.code === 'LL-AUD-303');
  const micErrorGuidance =
    error?.code === 'LL-AUD-302'
      ? t('components.micPttControl.micPermissionDenied')
      : error?.code === 'LL-AUD-303'
        ? t('components.micPttControl.micNotFound')
        : null;

  const buttonColorClass = isSpeakingActive
    ? 'border-[var(--accent-coral)] bg-[var(--state-recording-btn)] text-white ring-4 ring-[var(--accent-coral)]/35 ring-offset-2 ring-offset-[var(--bg-surface)]'
    : isHardDisabled
      ? 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] opacity-60'
      : micUi.kind === 'ai_speaking'
        ? 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
        : isMicPausedUi
          ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
          : !effectivePttMode
            ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)] ring-2 ring-[var(--state-success)]/40'
            : 'border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:border-[var(--accent-text)] hover:bg-[var(--tint-brand-bg)]';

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

  const currentMicModeValue: MicModeOptionValue =
    micMode === 'hands_free' ? 'hands_free' : a11yTapToTogglePtt ? 'ptt_toggle' : 'ptt_hold';

  const micModeOptions: ReadonlyArray<SegmentedOption<MicModeOptionValue>> = [
    {
      value: 'hands_free',
      label: 'Rảnh tay',
      testId: 'mic-mode-hands-free',
      disabled: isMicModeSelectorLocked,
    },
    {
      value: 'ptt_hold',
      label: 'Nhấn giữ',
      testId: 'mic-mode-ptt-hold',
      disabled: isMicModeSelectorLocked,
    },
    {
      value: 'ptt_toggle',
      label: 'Chạm bật-tắt',
      testId: 'mic-mode-ptt-toggle',
      disabled: isMicModeSelectorLocked,
    },
  ];

  const handleMicModeChange = (next: MicModeOptionValue) => {
    if (next === 'hands_free') {
      setLiveMicMode({ micMode: 'hands_free', tapToToggle: false });
      return;
    }
    setLiveMicMode({ micMode: 'push_to_talk', tapToToggle: next === 'ptt_toggle' });
  };

  const hasSideSlots = Boolean(leftSlot || rightSlot);
  const micOrb = (
    <div className="relative inline-flex items-center justify-center">
      {isSpeakingActive && (
        <span
          aria-hidden="true"
          className="lingo-orb-halo pointer-events-none absolute -inset-2 rounded-full border border-[var(--accent-coral)]/70 bg-[var(--accent-coral)]/15 motion-reduce:hidden"
        />
      )}
      <button
        type="button"
        data-testid="mic-ptt-button"
        data-mic-state={micUi.kind}
        disabled={isHardDisabled}
        draggable={false}
        aria-disabled={isHardDisabled}
        aria-pressed={
          effectivePttMode
            ? isPttPressed
            : micUi.control === 'hands_free'
              ? !isMicPausedUi
              : undefined
        }
        aria-label={controlLabel}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        onLostPointerCapture={releaseHeldPointerPtt}
        onContextMenu={handleContextMenu}
        onClick={handleClick}
        className={`lingo-press lingo-focusable lingo-hold-surface relative flex min-h-16 min-w-16 items-center justify-center rounded-full border-2 p-3.5 disabled:cursor-not-allowed sm:p-4 ${buttonColorClass}`}
      >
        {micUi.showLock ? (
          <Lock className="h-7 w-7" aria-hidden="true" />
        ) : isMicPausedUi || micUi.kind === 'ai_speaking' ? (
          <MicOff className="h-7 w-7" aria-hidden="true" />
        ) : isTogglePtt && isPttPressed ? (
          <Play className="h-7 w-7" aria-hidden="true" />
        ) : (
          <Mic className="h-7 w-7" aria-hidden="true" />
        )}
      </button>
    </div>
  );

  return (
    <div className="flex w-full min-w-0 select-none flex-col items-center gap-1.5">
      {hasSideSlots ? (
        <div className="grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 lg:max-w-3xl">
          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">{leftSlot}</div>
          {micOrb}
          <div className="flex min-w-0 items-center justify-start gap-1.5 sm:gap-2">
            {rightSlot}
          </div>
        </div>
      ) : (
        <div className="flex w-full items-center justify-center">{micOrb}</div>
      )}

      <div className="flex w-full max-w-sm flex-col items-center gap-1">
        <span className="max-w-full truncate text-center text-xs font-medium leading-tight text-[var(--text-primary)]">
          {controlLabel}
        </span>

        {subStatus && (
          <span className="max-w-full truncate text-center text-[11px] leading-tight text-[var(--text-secondary)]">
            {subStatus}
          </span>
        )}

        {(showBargeInButton || showFlushTurnButton) && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            {showBargeInButton && (
              <button
                type="button"
                data-testid="mic-barge-in-btn"
                onClick={() => bargeInAndSpeak?.()}
                className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-full border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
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
                className="lingo-press lingo-focusable min-h-10 inline-flex items-center gap-1 rounded-full border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] hover:opacity-95"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gửi AI ngay</span>
              </button>
            )}
          </div>
        )}
      </div>

      <SegmentedControl
        ariaLabel="Chế độ micro"
        testId="mic-mode-pill-group"
        size="sm"
        variant="accent"
        fullWidth
        options={micModeOptions}
        value={currentMicModeValue}
        onChange={handleMicModeChange}
        className="max-w-sm rounded-full [&>span]:rounded-full [&_button]:min-h-8 [&_button]:rounded-full [&_button]:px-1.5 [&_button]:text-[11px] sm:[&_button]:px-2.5 sm:[&_button]:text-xs"
      />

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
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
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
