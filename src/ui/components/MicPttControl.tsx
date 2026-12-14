import { AlertCircle, Lock, Mic, MicOff, Play, RefreshCw, Send } from 'lucide-react';
import {
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { canOpenAppSettings, openAppSettings } from '../../adapters/shared/appSettings';
import '../../locales/lazy/platform';
import { t } from '../../locales';
import { selectMicUiState } from '../../state/selectMicUiState';
import { useSessionStore } from '../../state/sessionStore';
import { useToastStore } from '../../state/toastStore';
import { useHoldPttPointer } from '../hooks/useHoldPttPointer';
import { detectMicGuidancePlatform, useMicPermissionState } from '../utils/micGuidance';
import { MicModeSwitchConfirm } from './stage/MicModeSwitchConfirm';
import { SegmentedControl, type SegmentedOption } from './ui/SegmentedControl';

type MicModeOptionValue = 'hands_free' | 'ptt_hold' | 'ptt_toggle';

const MIC_MODE_LABEL_KEYS: Record<MicModeOptionValue, () => string> = {
  hands_free: () => t('uxMic.micModes.handsFree'),
  ptt_hold: () => t('uxMic.micModes.pttHold'),
  ptt_toggle: () => t('uxMic.micModes.pttToggle'),
};

/** Touch/pen must hold this long to interrupt the AI, so a stray tap while it talks does nothing. */
const BARGE_IN_TOUCH_HOLD_MS = 300;

export interface MicModeMenuItem {
  id: string;
  label: string;
  checked: boolean;
  testId: string;
  onSelect: () => void;
}

export interface MicPttControlProps {
  leftSlot?: ReactNode;
  /** Receives the mic-mode choices when `modeSwitch="menu"` so the dock's `⋯` menu can list them. */
  rightSlot?: ReactNode | ((micModeItems: ReadonlyArray<MicModeMenuItem>) => ReactNode);
  /** `inline` shows the segmented switch under the mic; `menu` moves it into the `⋯` menu (`UX-STG-12`). */
  modeSwitch?: 'inline' | 'menu';
}

/**
 * Primary microphone / Push-to-Talk control (`SPEC-UX-01` §3–§4, `TC-09`, `TC-10`, `TC-27`).
 * Guarantees `>= 64x64px` touch target (`min-w-16 min-h-16`) and handles Hold-PTT,
 * A11y Tap-to-Toggle PTT, Hands-Free pause/resume, and mic permission recovery.
 */
export function MicPttControl({
  leftSlot,
  rightSlot: rightSlotProp,
  modeSwitch = 'inline',
}: MicPttControlProps = {}) {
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
  const restartMicCapture = useSessionStore((s) => s.restartMicCapture);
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
  const subStatusId = useId();
  const pressRef = useRef<{ at: number; type: string } | null>(null);
  const [pendingMicMode, setPendingMicMode] = useState<MicModeOptionValue | null>(null);

  const {
    handlePointerDown: handleHoldPointerDown,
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

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    pressRef.current = { at: Date.now(), type: event.pointerType };
    handleHoldPointerDown(event);
  };

  // Tapping the mic while the AI talks interrupts it (`UX-STG-01`, `UX-BM-09`). Keyboard and mouse act
  // at once; touch/pen need a short hold so a stray tap does not cut the AI off.
  const handleMicClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!micUi.canBargeIn) {
      handleClick(event);
      return;
    }
    const press = pressRef.current;
    pressRef.current = null;
    const isTouch = press !== null && (press.type === 'touch' || press.type === 'pen');
    if (isTouch && Date.now() - press.at < BARGE_IN_TOUCH_HOLD_MS) {
      useToastStore.getState().push({ tone: 'info', message: t('uxMic.bargeInHoldHint') });
      return;
    }
    bargeInAndSpeak?.();
  };

  // Enter toggles hold-PTT for keyboard / switch-access users (`UX-STG-25`); Space is handled globally.
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' && isHoldPtt && !isHardDisabled && !event.repeat) {
      event.preventDefault();
      setPttPressed(!isPttPressed);
    }
  };

  const isMicError =
    sessionState !== 'ErrorFallback' &&
    (error?.code === 'LL-AUD-302' || error?.code === 'LL-AUD-303');
  const isMicLost = sessionState === 'Ready' && error?.code === 'LL-AUD-306';
  const permissionState = useMicPermissionState(isMicError && error?.code === 'LL-AUD-302');
  // The WebView Permissions API is unreliable in native shells, where a refusal cannot be re-asked
  // either: treat LL-AUD-302 as "denied" there so the app-settings shortcut is offered (`UX-XC-28`).
  const isPermissionDenied =
    error?.code === 'LL-AUD-302' && (permissionState === 'denied' || canOpenAppSettings());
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
      : micUi.kind === 'ai_speaking' || micUi.kind === 'ai_finishing'
        ? 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
        : isMicPausedUi
          ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
          : !effectivePttMode
            ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)] ring-2 ring-[var(--state-success)]/40'
            : 'border-[var(--sticker-border-color)] bg-[var(--surface-control)] text-[var(--text-primary)] [box-shadow:var(--shadow-sticker)] hover:bg-[var(--tint-brand-bg)]';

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
      label: t('uxMic.micModes.handsFree'),
      testId: 'mic-mode-hands-free',
      disabled: isMicModeSelectorLocked,
    },
    {
      value: 'ptt_hold',
      label: t('uxMic.micModes.pttHold'),
      testId: 'mic-mode-ptt-hold',
      disabled: isMicModeSelectorLocked,
    },
    {
      value: 'ptt_toggle',
      label: t('uxMic.micModes.pttToggle'),
      testId: 'mic-mode-ptt-toggle',
      disabled: isMicModeSelectorLocked,
    },
  ];

  const applyMicMode = (next: MicModeOptionValue) => {
    if (next === 'hands_free') {
      setLiveMicMode({ micMode: 'hands_free', tapToToggle: false });
      return;
    }
    setLiveMicMode({ micMode: 'push_to_talk', tapToToggle: next === 'ptt_toggle' });
  };

  // Hands-free <-> push-to-talk resets the Live transport (~1s), so it asks first (`UX-STG-12`).
  const handleMicModeChange = (next: MicModeOptionValue) => {
    const crossesVadMode = (next === 'hands_free') !== (micMode === 'hands_free');
    if (crossesVadMode && sessionState === 'Ready') {
      setPendingMicMode(next);
      return;
    }
    applyMicMode(next);
  };

  const micModeMenuItems: ReadonlyArray<MicModeMenuItem> =
    modeSwitch === 'menu' && !isMicModeSelectorLocked
      ? micModeOptions.map((option) => ({
          id: option.testId ?? option.value,
          label: t('uxMic.micModes.menuItem', { mode: MIC_MODE_LABEL_KEYS[option.value]() }),
          checked: option.value === currentMicModeValue,
          testId: option.testId ?? option.value,
          onSelect: () => handleMicModeChange(option.value),
        }))
      : [];
  const rightSlot =
    typeof rightSlotProp === 'function' ? rightSlotProp(micModeMenuItems) : rightSlotProp;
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
        // The label already states the action in hands-free ("Tạm dừng Micro"), so no aria-pressed there.
        aria-pressed={effectivePttMode ? isPttPressed : undefined}
        aria-label={controlLabel}
        aria-describedby={subStatus ? subStatusId : undefined}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        onLostPointerCapture={releaseHeldPointerPtt}
        onContextMenu={handleContextMenu}
        onClick={handleMicClick}
        className={`lingo-press lingo-focusable lingo-hold-surface relative flex min-h-16 min-w-16 items-center justify-center rounded-full border-2 p-3.5 disabled:cursor-not-allowed sm:p-4 ${buttonColorClass}`}
      >
        {micUi.showLock ? (
          <Lock className="h-7 w-7" aria-hidden="true" />
        ) : isMicPausedUi || micUi.kind === 'ai_speaking' || micUi.kind === 'ai_finishing' ? (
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
    <div className="flex w-full min-w-0 select-none flex-col items-center gap-1.5 lg:flex-1 lg:flex-row lg:flex-wrap lg:justify-center lg:gap-x-6 lg:gap-y-2">
      {hasSideSlots ? (
        <div className="grid w-full max-w-md grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 lg:w-auto lg:max-w-none">
          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">{leftSlot}</div>
          {micOrb}
          <div className="flex min-w-0 items-center justify-start gap-1.5 sm:gap-2">
            {rightSlot}
          </div>
        </div>
      ) : (
        <div className="flex w-full items-center justify-center lg:w-auto">{micOrb}</div>
      )}

      <div className="flex w-full max-w-sm flex-col items-center gap-1 lg:w-56">
        <span className="max-w-full truncate text-center text-xs font-medium leading-tight text-[var(--text-primary)]">
          {controlLabel}
        </span>

        {subStatus && (
          <span
            id={subStatusId}
            className="max-w-full truncate text-center text-2xs leading-tight text-[var(--text-secondary)]"
          >
            {subStatus}
          </span>
        )}

        {showFlushTurnButton && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <button
              type="button"
              data-testid="mic-flush-turn-btn"
              onClick={() => flushUserTurnNow?.()}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-text)] hover:opacity-95"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>{t('uxMic.flushTurn')}</span>
            </button>
          </div>
        )}
      </div>

      {modeSwitch === 'inline' && (
        <SegmentedControl
          ariaLabel={t('uxMic.micModes.label')}
          testId="mic-mode-pill-group"
          size="sm"
          variant="accent"
          fullWidth
          options={micModeOptions}
          value={currentMicModeValue}
          onChange={handleMicModeChange}
          className="max-w-sm rounded-full lg:w-auto lg:max-w-xs [&>span]:rounded-full min-h-11 [&_button]:min-h-11 [&_button]:rounded-full [&_button]:px-1.5 [&_button]:text-2xs sm:[&_button]:px-2.5 sm:[&_button]:text-xs"
        />
      )}

      {isMicLost && (
        <div
          role="alert"
          className="flex w-full max-w-md flex-col gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-xs"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-waiting)]"
              aria-hidden="true"
            />
            <p className="text-[var(--text-primary)]">{t('uxMic.micLost.message')}</p>
          </div>
          <button
            type="button"
            onClick={() => restartMicCapture()}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto sm:self-end"
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxMic.micLost.restart')}</span>
          </button>
        </div>
      )}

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
          {isPermissionDenied && (
            <div
              data-testid="mic-permission-steps"
              className="rounded-lg bg-[var(--bg-surface)] p-2 text-[var(--text-primary)]"
            >
              <p className="font-medium">{t('uxMic.permission.deniedIntro')}</p>
              <p className="mt-1">
                {t(`uxMic.permission.${detectMicGuidancePlatform(navigator.userAgent)}`)}
              </p>
            </div>
          )}
          <div className="flex flex-col justify-end gap-2 sm:flex-row">
            {isPermissionDenied && canOpenAppSettings() && (
              <button
                type="button"
                data-testid="mic-open-app-settings-btn"
                onClick={() => {
                  void openAppSettings();
                }}
                className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
              >
                <span>{t('uxPlatform.openSettings')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void reconnectSession();
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isPermissionDenied
                  ? t('uxMic.permission.retry')
                  : t('components.micPttControl.grantMicBtn')}
              </span>
            </button>
          </div>
        </div>
      )}

      <MicModeSwitchConfirm
        isOpen={pendingMicMode !== null}
        onCancel={() => setPendingMicMode(null)}
        onConfirm={() => {
          const next = pendingMicMode;
          setPendingMicMode(null);
          if (next) {
            applyMicMode(next);
          }
        }}
      />
    </div>
  );
}
