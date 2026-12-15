import '../../locales/lazy/components';
import '../../locales/lazy/platform';
import '../../locales/lazy/stage';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lightbulb,
  LogOut,
  RotateCcw,
  Sparkles,
  Subtitles,
  X,
} from 'lucide-react';
import {
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { resolveExamStrictness } from '../../state/examHelpers';
import { useSessionStore } from '../../state/sessionStore';
import { ConfirmEndExamModal } from '../components/ConfirmEndExamModal';
import { HintRescueSheet } from '../components/HintRescueSheet';
import { MicPttControl, type MicModeMenuItem } from '../components/MicPttControl';
import { useExamSubmitPause } from '../components/mode/useExamSubmitPause';
import { SilenceNudgeBanner } from '../components/SilenceNudgeBanner';
import { ActiveClock } from '../components/stage/ActiveClock';
import { EndSessionConfirm } from '../components/stage/EndSessionConfirm';
import { StageDockMenu } from '../components/stage/StageDockMenu';
import { StageSceneHeader } from '../components/stage/StageSceneHeader';
import { TurnPill } from '../components/stage/TurnPill';
import { useSuspendMicWhile } from '../components/stage/useSuspendMicWhile';
import { TpmGuardMeter } from '../components/TpmGuardMeter';
import { TranscriptPane } from '../components/TranscriptPane';
import { WaveformStage } from '../components/WaveformStage';
import { WordLookupModal } from '../components/WordLookupModal';
import { InlineAlert } from '../components/ui/InlineAlert';
import { useBluetoothInputWarning } from '../hooks/useBluetoothInputWarning';
import { useStageShortcuts } from '../hooks/useStageShortcuts';
import { useWakeLock } from '../hooks/useWakeLock';
import { formatTrackLabel, formatTrainingModeLabel } from '../utils/languageHelpers';
import { formatUiError } from '../utils/formatUiError';
import { lazyPreload } from '../utils/lazyPreload';

/** Memoised so the Stage's own state (hint, dialogs) does not re-segment every transcript turn (`UX-XC-35`). */
const MemoTranscriptPane = memo(TranscriptPane);

const INFO_PILL_MS = 4_000;

const ShadowingStage = lazyPreload(() => import('../components/ShadowingStage'));
const ExamStagePanel = lazyPreload(() => import('../components/mode/ExamStagePanel'));
const GuidedTemplatesBar = lazyPreload(() => import('../components/GuidedTemplatesBar'));
const StageContextRail = lazyPreload(() => import('../components/stage/StageContextRail'));
const InterpretControls = lazyPreload(() => import('../components/m3/InterpretControls'));
const DiaryTimerBar = lazyPreload(() => import('../components/m3/DiaryTimerBar'));
const Drill432Panel = lazyPreload(() => import('../components/m3/Drill432Panel'));
const ReflexStageBar = lazyPreload(() => import('../components/m4/ReflexStageBar'));
const PronunciationDrillPanel = lazyPreload(
  () => import('../components/m4/PronunciationDrillPanel'),
);
const RetellPhaseBar = lazyPreload(() => import('../components/m4/RetellPhaseBar'));
const CoachRecastSpotlight = lazyPreload(() => import('../components/m4/CoachRecastSpotlight'));
const DebateStagePanel = lazyPreload(() => import('../components/m4/DebateStagePanel'));

/**
 * Warms the Stage's own panels while Warmup is on screen: plain `lazy()` showed a shimmer and then
 * popped the panel in on every first Stage entry, shifting the transcript and the mic (`UX-PERF-18`).
 */
export function preloadStagePanels(): void {
  for (const panel of [
    StageContextRail,
    GuidedTemplatesBar,
    CoachRecastSpotlight,
    ExamStagePanel,
    ShadowingStage,
    InterpretControls,
    DiaryTimerBar,
    Drill432Panel,
    ReflexStageBar,
    PronunciationDrillPanel,
    RetellPhaseBar,
    DebateStagePanel,
  ]) {
    void panel.preload();
  }
}

export interface StageScreenProps {
  isKeyVaultOpen?: boolean;
  onOpenKeyVault?: () => void;
}

/**
 * Screen 3: Live Speaking & TOEIC Exam Sim Stage (`SPEC-UX-01` §3, `DOC-03` §2.1–§2.2).
 * Responsive desktop 2-column split; on mobile a full-height column whose middle region scrolls
 * while the Mic dock stays as an in-flow (non-overlay) last row with safe-area padding.
 */
export function StageScreen({ isKeyVaultOpen = false, onOpenKeyVault }: StageScreenProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeTrack = useSessionStore((s) => s.activeTrack);
  const activeTargetBand = useSessionStore((s) => s.activeTargetBand);
  const activeMode = useSessionStore((s) => s.activeMode);
  // Primitive selectors only: the exam clock ticks every second and token usage updates with each
  // server message, and selecting those objects re-rendered the whole Stage each time (`UX-PERF-18`).
  const hasExam = useSessionStore((s) => s.examState !== null);
  const examQuestionIndex = useSessionStore((s) => s.examState?.questionIndex ?? 0);
  const examQuestionCount = useSessionStore((s) => s.examState?.questions.length ?? 0);
  const examPhase = useSessionStore((s) => s.examState?.phase ?? null);
  const examHasTimeLeft = useSessionStore((s) => (s.examState?.remainingSec ?? 0) > 0);
  const activeTwistApplied = useSessionStore((s) => s.activeTwistApplied);
  const twistRevealedOnStage = useSessionStore((s) => s.twistRevealedOnStage);
  const triggerMidSessionTwist = useSessionStore((s) => s.triggerMidSessionTwist);
  const error = useSessionStore((s) => s.error);
  const endSession = useSessionStore((s) => s.endSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const clearError = useSessionStore((s) => s.clearError);
  const retellPhase = useSessionStore((s) => s.retellState?.phase ?? null);
  const requestSlowRepeat = useSessionStore((s) => s.requestSlowRepeat);
  const playPronunciationModel = useSessionStore((s) => s.playPronunciationModel);
  const replayRetellStory = useSessionStore((s) => s.replayRetellStory);
  const cycleTranscriptLevel = useSessionStore((s) => s.cycleTranscriptLevel);
  const examStrictness = useSessionStore((s) => s.examStrictness);
  const isTpmHigh = useSessionStore((s) => s.tpmTokens / Math.max(1, s.tpmLimit) >= 0.75);
  const tpmWarning = useSessionStore((s) => s.tpmWarning);

  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const hotkeyAdapter = useAppStore((s) => s.adapters?.hotkey);
  const confirmEndSession = useAppStore((s) => s.settings.confirmEndSession !== false);
  const singleKeyShortcuts = useAppStore((s) => s.settings.singleKeyShortcuts !== false);

  const isExamLayout = activeMode === 'exam_sim';
  // Strict = the real test room: no hint, transcript, speaking clock or TPM noise (`UX-MODE-06`).
  const isStrictExam =
    isExamLayout && resolveExamStrictness({ examStrictness, activeTrack }) === 'strict';

  useWakeLock(sessionState);
  const [isBluetoothHintDismissed, setIsBluetoothHintDismissed] = useState(false);
  const bluetoothInput = useBluetoothInputWarning(
    sessionState === 'Ready' && !isBluetoothHintDismissed && !isStrictExam,
  );
  const [isHintOpen, setIsHintOpen] = useState(false);
  const [isConfirmEndOpen, setIsConfirmEndOpen] = useState(false);
  const [isEndSessionConfirmOpen, setIsEndSessionConfirmOpen] = useState(false);
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(false);
  const [lookupTarget, setLookupTarget] = useState<{
    phrase: string;
    contextSentence: string;
  } | null>(null);
  const autoPausedForLookupRef = useRef(false);
  const mainRef = useRef<HTMLElement>(null);
  const micDockRef = useRef<HTMLDivElement>(null);

  // Expose the dock height so mobile sheets (HintRescueSheet) can anchor right above it.
  useEffect(() => {
    const main = mainRef.current;
    const dock = micDockRef.current;
    if (!main || !dock) {
      return;
    }
    const apply = () => main.style.setProperty('--stage-dock-h', `${dock.offsetHeight}px`);
    apply();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(apply);
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const isLookupOpen = lookupTarget !== null;
    const st = useSessionStore.getState() as ReturnType<typeof useSessionStore.getState> & {
      setMicPaused?: (paused: boolean) => void;
    };
    if (isLookupOpen) {
      if (st.sessionState === 'Ready' && st.micMode === 'hands_free' && !st.isMicPaused) {
        autoPausedForLookupRef.current = true;
        if (typeof st.setMicPaused === 'function') {
          st.setMicPaused(true);
        } else {
          st.toggleHandsFreePause();
        }
      }
      return;
    }
    if (autoPausedForLookupRef.current) {
      autoPausedForLookupRef.current = false;
      if (st.sessionState === 'Ready' && st.micMode === 'hands_free' && st.isMicPaused) {
        if (typeof st.setMicPaused === 'function') {
          st.setMicPaused(false);
        } else {
          st.toggleHandsFreePause();
        }
      }
    }
  }, [lookupTarget]);

  useEffect(() => {
    return () => {
      if (autoPausedForLookupRef.current) {
        autoPausedForLookupRef.current = false;
        const st = useSessionStore.getState() as ReturnType<typeof useSessionStore.getState> & {
          setMicPaused?: (paused: boolean) => void;
        };
        if (st.sessionState === 'Ready' && st.micMode === 'hands_free' && st.isMicPaused) {
          if (typeof st.setMicPaused === 'function') {
            st.setMicPaused(false);
          } else {
            st.toggleHandsFreePause();
          }
        }
      }
    };
  }, []);

  useEffect(() => {
    if (sessionState === 'Debrief') {
      setActiveScreen('debrief');
    }
  }, [sessionState, setActiveScreen]);

  const isActiveLiveSession =
    sessionState === 'Connecting' ||
    sessionState === 'SetupPending' ||
    sessionState === 'Ready' ||
    sessionState === 'Reconnecting';

  const isExamIncomplete =
    isActiveLiveSession &&
    activeMode === 'exam_sim' &&
    hasExam &&
    (examQuestionIndex < examQuestionCount - 1 || examPhase !== 'speak' || examHasTimeLeft);

  const handleRequestEndSession = useCallback(() => {
    if (sessionState === 'ErrorFallback') {
      resetToIdle();
      setActiveScreen('home');
      return;
    }
    if (isExamIncomplete) {
      setIsConfirmEndOpen(true);
      return;
    }
    // Ending spends Evaluator quota and cannot be undone, so ask first once the learner may have
    // spoken (`UX-STG-10`). Exams have their own confirmation; Connecting has nothing to grade.
    if (
      confirmEndSession &&
      activeMode !== 'exam_sim' &&
      (sessionState === 'Ready' || sessionState === 'Reconnecting')
    ) {
      setIsEndSessionConfirmOpen(true);
      return;
    }
    void endSession();
  }, [
    sessionState,
    isExamIncomplete,
    confirmEndSession,
    activeMode,
    endSession,
    resetToIdle,
    setActiveScreen,
  ]);

  const handleCloseActiveModal = useCallback(() => {
    if (isKeyVaultOpen) {
      return;
    }
    if (lookupTarget) {
      setLookupTarget(null);
      return;
    }
    if (isConfirmEndOpen) {
      setIsConfirmEndOpen(false);
      return;
    }
    if (isEndSessionConfirmOpen) {
      setIsEndSessionConfirmOpen(false);
      return;
    }
    if (isHintOpen) {
      setIsHintOpen(false);
    }
  }, [isKeyVaultOpen, lookupTarget, isConfirmEndOpen, isEndSessionConfirmOpen, isHintOpen]);

  const handleToggleHint = useCallback(() => {
    if (isStrictExam) {
      return;
    }
    setIsHintOpen((prev) => !prev);
  }, [isStrictExam]);

  const handleWordClick = useCallback((phrase: string, contextSentence: string) => {
    setLookupTarget({ phrase, contextSentence });
  }, []);

  const handleToggleTranscriptExpanded = useCallback(() => {
    setIsTranscriptExpanded((prev) => !prev);
  }, []);

  const hasLocalModal = Boolean(lookupTarget) || isConfirmEndOpen || isEndSessionConfirmOpen;
  useSuspendMicWhile(isEndSessionConfirmOpen, 'end_session_confirm');
  useExamSubmitPause(isConfirmEndOpen, isStrictExam);

  useStageShortcuts({
    enabled: true,
    hasBlockingDialog: hasLocalModal || isKeyVaultOpen,
    isHintOpen,
    hotkeyAdapter,
    onToggleHint: handleToggleHint,
    onCloseActiveModal: handleCloseActiveModal,
    onRequestEndSession: handleRequestEndSession,
  });

  const modeLabel = formatTrainingModeLabel(activeMode);
  const isSpecializedMode =
    activeMode === 'interpret' ||
    activeMode === 'diary' ||
    activeMode === 'drill_432' ||
    activeMode === 'reflex' ||
    activeMode === 'pronunciation' ||
    activeMode === 'retell';
  // Phones (`UX-1.8`, §4.20): the Stage is one flat page that scrolls as a whole, with no pinned
  // layer. Conversation modes read conversation → mic → extras; timed modes put their panel (clock,
  // stepper, start button) first, then the transcript, then the mic. Goals and hints always come last.
  const hasModePanelFirst =
    isExamLayout || isSpecializedMode || activeMode === 'shadowing' || activeMode === 'debate';
  const MOBILE_ORDER = hasModePanelFirst
    ? {
        panels: 'max-lg:order-2',
        transcript: 'max-lg:order-3',
        dock: 'max-lg:order-4',
        support: 'max-lg:order-5',
      }
    : {
        panels: 'max-lg:order-4',
        transcript: 'max-lg:order-2',
        dock: 'max-lg:order-3',
        support: 'max-lg:order-5',
      };
  const showHintShortcut = !isSpecializedMode && !isStrictExam;
  const showGuidedTemplates =
    activeTrack === 'beginner' && activeMode !== 'exam_sim' && !isSpecializedMode;
  const showReplayShortcut =
    activeMode === 'pronunciation' ||
    activeMode === 'retell' ||
    activeMode === 'reflex' ||
    !isSpecializedMode;

  const showReplayButton = showReplayShortcut && !isExamLayout;
  const isReplayDisabled =
    sessionState !== 'Ready' || (activeMode === 'retell' && retellPhase !== 'listen_story');
  const handleReplayShortcut = () => {
    if (activeMode === 'pronunciation') {
      playPronunciationModel(undefined, 0.85);
      return;
    }
    if (activeMode === 'retell') {
      replayRetellStory(0.85);
      return;
    }
    requestSlowRepeat();
  };

  const replayShortcutLabel = t(
    singleKeyShortcuts ? 'shortcuts.replay' : 'uxMic.shortcuts.replayAlt',
  );
  const hintShortcutLabel = t(singleKeyShortcuts ? 'shortcuts.hint' : 'uxMic.shortcuts.hintAlt');
  const transcriptShortcutLabel = t(
    singleKeyShortcuts ? 'shortcuts.transcript' : 'uxMic.shortcuts.transcriptAlt',
  );

  const dockButtonClass =
    'lingo-press lingo-focusable min-h-11 min-w-11 inline-flex flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border border-[var(--border-control)]/80 bg-[var(--bg-elevated)]/80 px-2 py-1.5 text-2xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-xs';

  const replayDockButton = showReplayButton ? (
    <button
      type="button"
      disabled={isReplayDisabled}
      onClick={handleReplayShortcut}
      aria-label={replayShortcutLabel}
      title={replayShortcutLabel}
      className={dockButtonClass}
    >
      <RotateCcw className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
      <span>{t('stageMic.slowBtn')}</span>
    </button>
  ) : null;

  const hintDockButton = showHintShortcut ? (
    <button
      type="button"
      data-testid="stage-dock-hint-btn"
      aria-label={hintShortcutLabel}
      title={hintShortcutLabel}
      aria-haspopup="dialog"
      onClick={handleToggleHint}
      className={dockButtonClass}
    >
      <Lightbulb className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
      <span>{t('uxMode.dock.hint')}</span>
    </button>
  ) : null;

  const subtitlesDockButton = isStrictExam ? null : (
    <button
      type="button"
      onClick={() => {
        void cycleTranscriptLevel();
      }}
      aria-label={`${t('stageMic.subtitlesBtn')} (${transcriptShortcutLabel})`}
      title={transcriptShortcutLabel}
      className={`${dockButtonClass} lg:hidden`}
    >
      <Subtitles className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
      <span>{t('stageMic.subtitlesBtn')}</span>
    </button>
  );

  const dockMenuItems = [
    ...(isStrictExam
      ? []
      : [
          {
            id: 'subtitles',
            label: t('uxMode.dock.menuSubtitles'),
            onSelect: () => {
              void cycleTranscriptLevel();
            },
          },
        ]),
    ...(isExamLayout
      ? []
      : [{ id: 'end', label: t('uxMode.dock.menuEnd'), onSelect: handleRequestEndSession }]),
  ];

  const dockLeftSlot =
    replayDockButton || hintDockButton ? (
      <>
        {hintDockButton}
        {replayDockButton}
      </>
    ) : null;
  const renderDockRightSlot = (micModeItems: ReadonlyArray<MicModeMenuItem>) => (
    <>
      {subtitlesDockButton}
      <StageDockMenu
        items={[...micModeItems, ...dockMenuItems]}
        buttonClassName={dockButtonClass}
      />
    </>
  );

  const completedExamCount = hasExam ? examQuestionIndex : 0;
  const totalExamCount = hasExam ? examQuestionCount : 0;

  // Mic permission / lost-device errors are handled next to the mic itself (MicPttControl).
  const hasStageError =
    sessionState === 'Ready' &&
    error !== null &&
    error.code !== 'LL-AUD-302' &&
    error.code !== 'LL-AUD-303' &&
    error.code !== 'LL-AUD-306';
  const [hiddenInfoError, setHiddenInfoError] = useState<unknown>(null);
  const infoPillError =
    hasStageError && error.severity === 'INFO' && hiddenInfoError !== error ? error : null;
  const inlineReadyError = hasStageError && error.severity !== 'INFO' ? error : null;

  useEffect(() => {
    if (!infoPillError) {
      return;
    }
    const timer = setTimeout(() => {
      setHiddenInfoError(infoPillError);
      clearError();
    }, INFO_PILL_MS);
    return () => clearTimeout(timer);
  }, [infoPillError, clearError]);

  const panelFallback = (
    <div
      aria-hidden="true"
      className="h-24 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lingo-shimmer"
    />
  );

  const mobileTranscriptExpandBtn = useMemo(
    () => (
      <button
        type="button"
        data-testid="mobile-transcript-expand-btn"
        aria-expanded={isTranscriptExpanded}
        onClick={handleToggleTranscriptExpanded}
        className="lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
      >
        {isTranscriptExpanded ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxMic.stage.collapse')}</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxMic.stage.expand')}</span>
          </>
        )}
      </button>
    ),
    [isTranscriptExpanded, handleToggleTranscriptExpanded],
  );

  return (
    <>
      <main
        ref={mainRef}
        tabIndex={-1}
        data-exam-strictness={isExamLayout ? (isStrictExam ? 'strict' : 'practice') : undefined}
        inert={hasLocalModal ? true : undefined}
        aria-hidden={hasLocalModal || undefined}
        className="relative mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pt-3 focus:outline-none max-lg:pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:h-[calc(100vh-4rem)] lg:gap-4 lg:overflow-hidden lg:pt-4 lg:pb-6"
      >
        <h1 tabIndex={-1} className="sr-only">
          {t('screens.stage.title')}
        </h1>

        <header className="ll-card--sticker shrink-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 rounded-2xl bg-[var(--bg-surface)] px-3 py-2.5 sm:px-4 lg:flex lg:flex-nowrap lg:items-center lg:justify-between lg:gap-3">
          <StageSceneHeader
            mode={activeMode}
            modeLabel={modeLabel}
            meta={`${formatTrackLabel(activeTrack)} · ${activeTargetBand} · ${modeLabel}`}
          />

          {!isExamLayout && (
            <button
              type="button"
              onClick={handleRequestEndSession}
              className="lingo-press lingo-focusable min-h-10 sm:min-h-11 justify-self-end inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-[var(--state-recording)] bg-[var(--tint-rec-bg)] [box-shadow:var(--shadow-sticker)] px-3 py-1.5 text-xs font-semibold text-[var(--state-recording)] hover:opacity-95 sm:px-3.5 sm:py-2 lg:order-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('screens.stage.endSession')}
                <span className="hidden sm:inline"> [Esc]</span>
              </span>
            </button>
          )}

          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2.5 empty:hidden border-t border-[var(--border-subtle)]/60 pt-2 lg:order-2 lg:col-span-1 lg:gap-4 lg:border-t-0 lg:pt-0">
            {!isStrictExam && <ActiveClock />}

            {(!isStrictExam || tpmWarning || isTpmHigh) && <TpmGuardMeter />}
          </div>
        </header>

        {infoPillError && (
          <div className="pointer-events-none absolute inset-x-4 top-16 z-10 flex justify-center">
            <div
              data-testid="stage-info-pill"
              role="status"
              className="pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-card)]"
            >
              <AlertCircle
                className="h-3.5 w-3.5 shrink-0 text-[var(--state-waiting)]"
                aria-hidden="true"
              />
              <span className="truncate">{formatUiError(infoPillError)}</span>
            </div>
          </div>
        )}

        {inlineReadyError && (
          <div
            role="alert"
            className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-4 py-2.5 text-sm text-[var(--state-recording)]"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formatUiError(inlineReadyError)}</span>
            </div>

            <div className="flex items-center gap-2">
              {(inlineReadyError.recoveryAction === 'SWITCH_KEY' ||
                inlineReadyError.recoveryAction === 'SELECT_MODEL') &&
                onOpenKeyVault && (
                  <button
                    type="button"
                    onClick={onOpenKeyVault}
                    className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.waveformStage.openKeyVaultBtn')}</span>
                  </button>
                )}

              <button
                type="button"
                aria-label={t('screens.stage.dismissError')}
                onClick={() => clearError()}
                className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg p-1 hover:bg-[var(--bg-surface)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div
          data-testid="stage-scroll-region"
          className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 max-lg:contents lg:grid-cols-12 lg:content-stretch lg:overflow-y-auto lg:overscroll-contain"
        >
          <div
            className={`flex flex-col gap-3 max-lg:contents lg:overflow-y-auto lg:pr-1 ${
              isStrictExam ? 'lg:col-span-8 lg:col-start-3' : 'lg:col-span-6'
            }`}
          >
            <div
              data-testid="stage-mode-panels"
              className={`flex flex-col gap-3 empty:hidden ${MOBILE_ORDER.panels}`}
            >
              {isExamLayout && (
                <Suspense fallback={panelFallback}>
                  <ExamStagePanel onRequestEndExam={handleRequestEndSession} />
                </Suspense>
              )}

              {activeMode === 'shadowing' && (
                <Suspense fallback={panelFallback}>
                  <ShadowingStage />
                </Suspense>
              )}

              {activeMode === 'interpret' && (
                <Suspense fallback={panelFallback}>
                  <InterpretControls />
                </Suspense>
              )}

              {activeMode === 'diary' && (
                <Suspense fallback={panelFallback}>
                  <DiaryTimerBar />
                </Suspense>
              )}

              {activeMode === 'drill_432' && (
                <Suspense fallback={panelFallback}>
                  <Drill432Panel />
                </Suspense>
              )}

              {activeMode === 'reflex' && (
                <Suspense fallback={panelFallback}>
                  <ReflexStageBar />
                </Suspense>
              )}

              {activeMode === 'pronunciation' && (
                <Suspense fallback={panelFallback}>
                  <PronunciationDrillPanel />
                </Suspense>
              )}

              {activeMode === 'retell' && (
                <Suspense fallback={panelFallback}>
                  <RetellPhaseBar />
                </Suspense>
              )}

              {activeMode === 'coach' && (
                <Suspense fallback={panelFallback}>
                  <CoachRecastSpotlight />
                </Suspense>
              )}

              {activeMode === 'debate' && (
                <Suspense fallback={panelFallback}>
                  <DebateStagePanel />
                </Suspense>
              )}

              {activeTwistApplied && (activeMode === 'roleplay' || activeMode === 'coach') && (
                <div
                  data-testid="stage-twist-card"
                  role={twistRevealedOnStage ? 'status' : undefined}
                  className={`lingo-panel-in flex flex-col gap-2 rounded-2xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
                    twistRevealedOnStage
                      ? 'border-[var(--state-waiting)]/60 bg-[var(--tint-wait-bg)]/85 text-[var(--state-waiting)]'
                      : 'border-[var(--border-subtle)]/75 bg-[var(--bg-surface)]/75 text-[var(--text-secondary)]'
                  }`}
                >
                  {twistRevealedOnStage ? (
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <div className="flex flex-col gap-0.5">
                        <span className="font-bold uppercase tracking-wide">
                          {t('uxMic.stage.twistActive')}
                        </span>
                        <span className="text-sm font-medium text-[var(--text-primary)]">
                          {activeTwistApplied}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-recessed)]/85 px-2.5 py-1 font-medium text-[var(--text-secondary)]">
                        <Sparkles
                          className="h-3.5 w-3.5 text-[var(--state-waiting)]"
                          aria-hidden="true"
                        />
                        <span>{t('uxMic.stage.twistHidden')}</span>
                      </span>
                      <button
                        type="button"
                        data-testid="stage-twist-trigger-btn"
                        disabled={sessionState !== 'Ready'}
                        onClick={() => triggerMidSessionTwist?.()}
                        className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--state-waiting)]/70 bg-[var(--tint-wait-bg)] px-3 py-1 font-semibold text-[var(--state-waiting)] hover:opacity-95 disabled:opacity-50 sm:w-auto"
                      >
                        <span>{t('uxMic.stage.twistTrigger')}</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              <WaveformStage onOpenKeyVault={onOpenKeyVault} />
            </div>

            {/* Phones: goals, hints and templates sit after the mic, so the mic stays near the top. */}
            <div
              data-testid="stage-support-panels"
              className={`flex flex-col gap-3 empty:hidden ${MOBILE_ORDER.support}`}
            >
              {!isExamLayout && (
                <Suspense fallback={panelFallback}>
                  <StageContextRail />
                </Suspense>
              )}

              {showGuidedTemplates && (
                <Suspense fallback={panelFallback}>
                  <GuidedTemplatesBar />
                </Suspense>
              )}

              {showHintShortcut && (
                <HintRescueSheet
                  isOpen={isHintOpen}
                  onToggle={handleToggleHint}
                  hideTemplates={showGuidedTemplates}
                  hideSlowModeToggle={activeMode === 'shadowing'}
                />
              )}
            </div>
          </div>

          {!isStrictExam && (
            <div
              data-testid="stage-transcript-region"
              // A DEFINITE height (not `max-height`): the pane inside is `flex-1 min-h-0`, whose basis
              // is 0, so an auto-height parent collapsed to 0px and clipped the whole transcript on phones.
              className={`flex flex-col transition-[height] duration-200 ease-out motion-reduce:transition-none ${MOBILE_ORDER.transcript} ${
                isTranscriptExpanded
                  ? 'max-lg:h-[clamp(14rem,58svh,36rem)]'
                  : isExamLayout
                    ? 'max-lg:h-[clamp(8rem,24svh,14rem)]'
                    : 'max-lg:h-[clamp(10rem,32svh,22rem)]'
              } max-lg:min-h-0 max-lg:shrink-0 max-lg:overflow-hidden lg:order-last lg:col-span-6 lg:min-h-[21rem] lg:flex lg:flex-col`}
            >
              <div className="min-h-0 flex-1">
                <MemoTranscriptPane
                  headerAction={mobileTranscriptExpandBtn}
                  onWordClick={handleWordClick}
                />
              </div>
            </div>
          )}
        </div>

        <div
          ref={micDockRef}
          data-testid="stage-mic-dock"
          className={`flex shrink-0 flex-col items-center gap-2 py-1 ${MOBILE_ORDER.dock} lg:flex-row lg:flex-wrap lg:justify-center lg:gap-x-6 lg:rounded-2xl lg:border-2 lg:border-[var(--sticker-border-color)] lg:bg-[var(--bg-surface)] lg:p-3 lg:[box-shadow:var(--shadow-sticker)]`}
        >
          {bluetoothInput.likely && (
            <InlineAlert
              tone="info"
              data-testid="bluetooth-input-warning"
              className="w-full"
              onDismiss={() => setIsBluetoothHintDismissed(true)}
            >
              <p className="font-semibold">{t('uxPlatform.bluetooth.title')}</p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {t('uxPlatform.bluetooth.body')}
              </p>
            </InlineAlert>
          )}
          {!isSpecializedMode && (
            <div className="w-full empty:hidden">
              <SilenceNudgeBanner onOpenHint={() => setIsHintOpen(true)} />
            </div>
          )}
          <div className="w-full lg:w-auto lg:shrink-0">
            <TurnPill />
          </div>
          <MicPttControl
            leftSlot={dockLeftSlot}
            rightSlot={renderDockRightSlot}
            modeSwitch="menu"
          />
        </div>

        <footer
          aria-label={t('shortcuts.barTitle')}
          className="hidden shrink-0 flex-wrap items-center justify-center gap-4 rounded-xl border border-[var(--border-subtle)]/60 bg-[var(--bg-surface)]/65 px-4 py-2 text-xs text-[var(--text-secondary)] lg:flex"
        >
          <span>{t('shortcuts.space')}</span>
          {showHintShortcut && (
            <>
              <span>·</span>
              <span>{hintShortcutLabel}</span>
            </>
          )}
          {showReplayShortcut && (
            <>
              <span>·</span>
              <span>{replayShortcutLabel}</span>
            </>
          )}
          <span>·</span>
          <span>{transcriptShortcutLabel}</span>
          <span>·</span>
          <span>{t('uxMic.shortcuts.escape')}</span>
          {import.meta.env.VITE_TARGET === 'tauri' && (
            <>
              <span>·</span>
              <span data-testid="stage-global-hotkey-hint">{t('uxPlatform.hotkey.footer')}</span>
            </>
          )}
        </footer>
      </main>

      <WordLookupModal
        isOpen={Boolean(lookupTarget)}
        phrase={lookupTarget?.phrase ?? null}
        contextSentence={lookupTarget?.contextSentence}
        onClose={() => setLookupTarget(null)}
      />

      <EndSessionConfirm
        isOpen={isEndSessionConfirmOpen}
        onCancel={() => setIsEndSessionConfirmOpen(false)}
        onConfirm={() => {
          setIsEndSessionConfirmOpen(false);
          void endSession();
        }}
      />

      <LiveConfirmEndExamModal
        isOpen={isConfirmEndOpen}
        completedCount={completedExamCount}
        totalCount={totalExamCount}
        strict={isStrictExam}
        onCancel={() => setIsConfirmEndOpen(false)}
        onConfirm={() => {
          setIsConfirmEndOpen(false);
          void endSession();
        }}
      />
    </>
  );
}

/** Reads the exam clock itself, so its 1 s ticks re-render only this dialog (`UX-PERF-18`). */
function LiveConfirmEndExamModal(
  props: Omit<ComponentProps<typeof ConfirmEndExamModal>, 'remainingSec'>,
) {
  const remainingSec = useSessionStore((s) => s.examState?.remainingSec ?? 0);
  return <ConfirmEndExamModal {...props} remainingSec={remainingSec} />;
}
