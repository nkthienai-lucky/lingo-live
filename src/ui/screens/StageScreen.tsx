import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Lightbulb,
  LogOut,
  RotateCcw,
  Sparkles,
  Subtitles,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { ConfirmEndExamModal } from '../components/ConfirmEndExamModal';
import { ExamControlHeader } from '../components/ExamControlHeader';
import { HintRescueSheet } from '../components/HintRescueSheet';
import { MicPttControl } from '../components/MicPttControl';
import { Scratchpad } from '../components/Scratchpad';
import { SilenceNudgeBanner } from '../components/SilenceNudgeBanner';
import { TpmGuardMeter } from '../components/TpmGuardMeter';
import { TranscriptPane } from '../components/TranscriptPane';
import { WaveformStage } from '../components/WaveformStage';
import { WordLookupModal } from '../components/WordLookupModal';
import { useStageShortcuts } from '../hooks/useStageShortcuts';
import { formatClock } from '../utils/formatClock';
import { formatTrainingModeLabel } from '../utils/languageHelpers';
import { formatUiError } from '../utils/formatUiError';

const ShadowingStage = lazy(() => import('../components/ShadowingStage'));
const GuidedTemplatesBar = lazy(() => import('../components/GuidedTemplatesBar'));
const InterpretControls = lazy(() => import('../components/m3/InterpretControls'));
const DiaryTimerBar = lazy(() => import('../components/m3/DiaryTimerBar'));
const Drill432Panel = lazy(() => import('../components/m3/Drill432Panel'));
const ReflexStageBar = lazy(() => import('../components/m4/ReflexStageBar'));
const PronunciationDrillPanel = lazy(() => import('../components/m4/PronunciationDrillPanel'));
const RetellPhaseBar = lazy(() => import('../components/m4/RetellPhaseBar'));
const ObjectiveChecklistPanel = lazy(() => import('../components/m4/ObjectiveChecklistPanel'));
const CoachRecastSpotlight = lazy(() => import('../components/m4/CoachRecastSpotlight'));
const DebateStagePanel = lazy(() => import('../components/m4/DebateStagePanel'));

export interface StageScreenProps {
  isKeyVaultOpen?: boolean;
  onOpenKeyVault?: () => void;
}

/**
 * Screen 3: Live Speaking & TOEIC Exam Sim Stage (`SPEC-UX-01` §3, `DOC-03` §2.1–§2.2).
 * Responsive desktop 2-column split and pinned mobile `.thumb-zone-safe` bottom control bar.
 */
export function StageScreen({ isKeyVaultOpen = false, onOpenKeyVault }: StageScreenProps) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeTrack = useSessionStore((s) => s.activeTrack);
  const activeTargetBand = useSessionStore((s) => s.activeTargetBand);
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeSpeakingSec = useSessionStore((s) => s.activeSpeakingSec);
  const examState = useSessionStore((s) => s.examState);
  const retellState = useSessionStore((s) => s.retellState);
  const activeTwistApplied = useSessionStore((s) => s.activeTwistApplied);
  const twistRevealedOnStage = useSessionStore((s) => s.twistRevealedOnStage);
  const triggerMidSessionTwist = useSessionStore((s) => s.triggerMidSessionTwist);
  const error = useSessionStore((s) => s.error);
  const endSession = useSessionStore((s) => s.endSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const clearError = useSessionStore((s) => s.clearError);
  const requestSlowRepeat = useSessionStore((s) => s.requestSlowRepeat);
  const playPronunciationModel = useSessionStore((s) => s.playPronunciationModel);
  const replayRetellStory = useSessionStore((s) => s.replayRetellStory);
  const cycleTranscriptLevel = useSessionStore((s) => s.cycleTranscriptLevel);

  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const hotkeyAdapter = useAppStore((s) => s.adapters?.hotkey);

  const [isHintOpen, setIsHintOpen] = useState(false);
  const [isConfirmEndOpen, setIsConfirmEndOpen] = useState(false);
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(false);
  const [lookupTarget, setLookupTarget] = useState<{
    phrase: string;
    contextSentence: string;
  } | null>(null);
  const autoPausedForLookupRef = useRef(false);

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
    examState !== null &&
    (examState.questionIndex < examState.questions.length - 1 ||
      examState.phase !== 'speak' ||
      examState.remainingSec > 0);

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
    void endSession();
  }, [sessionState, isExamIncomplete, endSession, resetToIdle, setActiveScreen]);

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
    if (isHintOpen) {
      setIsHintOpen(false);
    }
  }, [isKeyVaultOpen, lookupTarget, isConfirmEndOpen, isHintOpen]);

  const handleToggleHint = useCallback(() => {
    setIsHintOpen((prev) => !prev);
  }, []);

  const hasLocalModal = Boolean(lookupTarget) || isConfirmEndOpen;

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
  const showHintShortcut = !isSpecializedMode;
  const showGuidedTemplates =
    activeTrack === 'beginner' && activeMode !== 'exam_sim' && !isSpecializedMode;
  const showReplayShortcut =
    activeMode === 'pronunciation' ||
    activeMode === 'retell' ||
    activeMode === 'reflex' ||
    !isSpecializedMode;
  const isReplayDisabled =
    sessionState !== 'Ready' ||
    activeMode === 'exam_sim' ||
    (activeMode === 'retell' && retellState?.phase !== 'listen_story');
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

  const completedExamCount = examState ? examState.questionIndex : 0;
  const totalExamCount = examState ? examState.questions.length : 0;

  const inlineReadyError =
    sessionState === 'Ready' &&
    error !== null &&
    error.code !== 'LL-AUD-302' &&
    error.code !== 'LL-AUD-303'
      ? error
      : null;

  const panelFallback = (
    <div
      aria-hidden="true"
      className="h-24 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lingo-shimmer"
    />
  );

  return (
    <>
      <main
        tabIndex={-1}
        inert={hasLocalModal ? true : undefined}
        aria-hidden={hasLocalModal || undefined}
        className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl flex-col gap-4 px-4 pt-4 pb-32 focus:outline-none lg:h-[calc(100vh-4rem)] lg:overflow-hidden lg:pb-6"
      >
        <h1 tabIndex={-1} className="sr-only">
          {t('screens.stage.title')}
        </h1>

        <header className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/90 px-3 py-2 [box-shadow:var(--shadow-control)] sm:px-4 sm:py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-[var(--tint-brand-bg)] px-2.5 py-1 text-xs font-bold uppercase text-[var(--accent-text)]">
              {activeLanguage}
            </span>
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {activeTrack} · {activeTargetBand} · {modeLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-recessed)]/85 px-2.5 py-1 text-xs text-[var(--text-secondary)]">
              {sessionState === 'Ready' && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[var(--state-success)] animate-pulse motion-reduce:animate-none"
                />
              )}
              <Clock className="h-3.5 w-3.5 text-[var(--state-success)]" aria-hidden="true" />
              <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                {t('screens.stage.activeClock', { time: formatClock(activeSpeakingSec) })}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <TpmGuardMeter />

            <button
              type="button"
              onClick={handleRequestEndSession}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3 py-2 text-xs font-semibold text-[var(--state-recording)] hover:opacity-95 sm:px-3.5"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('screens.stage.endSession')}
                <span className="hidden sm:inline"> [Esc]</span>
              </span>
            </button>
          </div>
        </header>

        {inlineReadyError && (
          <div
            role={inlineReadyError.severity === 'INFO' ? 'status' : 'alert'}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${
              inlineReadyError.severity === 'INFO'
                ? 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                : 'border-[var(--state-recording)] bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
            }`}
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

        <div className="grid flex-1 grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-12 lg:overflow-hidden">
          <div className="flex flex-col gap-3 lg:col-span-6 lg:overflow-y-auto lg:pr-1">
            <ExamControlHeader onRequestEndExam={handleRequestEndSession} />

            <Scratchpad />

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
                className={`lingo-panel-in flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs ${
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
                        Biến cố bất ngờ đã kích hoạt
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
                      <span>Biến cố ẩn (Chờ lượt 2)</span>
                    </span>
                    <button
                      type="button"
                      data-testid="stage-twist-trigger-btn"
                      disabled={sessionState !== 'Ready'}
                      onClick={() => triggerMidSessionTwist?.()}
                      className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-waiting)]/70 bg-[var(--tint-wait-bg)] px-3 py-1 font-semibold text-[var(--state-waiting)] hover:opacity-95 disabled:opacity-50"
                    >
                      <span>Tung biến cố!</span>
                    </button>
                  </>
                )}
              </div>
            )}

            <WaveformStage onOpenKeyVault={onOpenKeyVault} />

            <Suspense fallback={panelFallback}>
              <ObjectiveChecklistPanel />
            </Suspense>

            {!isSpecializedMode && <SilenceNudgeBanner onOpenHint={() => setIsHintOpen(true)} />}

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

          <div
            className={`order-first flex flex-col transition-[max-height] duration-200 ease-out motion-reduce:transition-none ${
              isTranscriptExpanded ? 'max-lg:max-h-[58vh]' : 'max-lg:max-h-[34vh]'
            } max-lg:min-h-0 max-lg:overflow-hidden lg:order-last lg:col-span-6 lg:min-h-0 lg:flex lg:flex-col`}
          >
            <div className="mb-1 flex justify-end lg:hidden">
              <button
                type="button"
                data-testid="mobile-transcript-expand-btn"
                aria-expanded={isTranscriptExpanded}
                onClick={() => setIsTranscriptExpanded((prev) => !prev)}
                className="lingo-press lingo-focusable min-h-10 sm:min-h-9 inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {isTranscriptExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Thu gọn (34vh)</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mở rộng (58vh)</span>
                  </>
                )}
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <TranscriptPane
                onWordClick={(phrase, contextSentence) =>
                  setLookupTarget({ phrase, contextSentence })
                }
              />
            </div>
          </div>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)]/80 bg-[var(--bg-surface)]/95 px-2 py-2 backdrop-blur thumb-zone-safe sm:px-3 lg:static lg:rounded-2xl lg:border lg:border-[var(--border-subtle)]/80 lg:bg-[var(--bg-surface)]/90 lg:p-3 [box-shadow:var(--shadow-card)]">
          <div className="mx-auto grid max-w-6xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-3 lg:flex lg:items-center lg:justify-around">
            {showReplayShortcut && (
              <button
                type="button"
                disabled={isReplayDisabled}
                onClick={handleReplayShortcut}
                aria-label={t('shortcuts.replay')}
                className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--border-control)]/80 bg-[var(--bg-elevated)]/80 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:text-xs"
              >
                <RotateCcw className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>[R]</span>
              </button>
            )}

            <MicPttControl />

            <div className="flex flex-col items-center gap-1 sm:flex-row sm:gap-2">
              {showHintShortcut && (
                <button
                  type="button"
                  onClick={handleToggleHint}
                  aria-label={t('shortcuts.hint')}
                  className="lingo-press lingo-focusable min-h-10 min-w-10 sm:min-h-11 sm:min-w-11 inline-flex flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--border-control)]/80 bg-[var(--bg-elevated)]/80 px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:px-3 sm:py-1.5 sm:text-xs"
                >
                  <Lightbulb className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
                  <span>[H]</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  void cycleTranscriptLevel();
                }}
                aria-label={t('shortcuts.transcript')}
                className="lingo-press lingo-focusable min-h-10 min-w-10 sm:min-h-11 sm:min-w-11 inline-flex flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--border-control)]/80 bg-[var(--bg-elevated)]/80 px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:px-3 sm:py-1.5 sm:text-xs lg:hidden"
              >
                <Subtitles className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>[T]</span>
              </button>
            </div>
          </div>
        </div>

        <footer
          aria-label={t('shortcuts.barTitle')}
          className="hidden flex-wrap items-center justify-center gap-4 rounded-xl border border-[var(--border-subtle)]/60 bg-[var(--bg-surface)]/65 px-4 py-2 text-xs text-[var(--text-secondary)] lg:flex"
        >
          <span>{t('shortcuts.space')}</span>
          {showHintShortcut && (
            <>
              <span>·</span>
              <span>{t('shortcuts.hint')}</span>
            </>
          )}
          {showReplayShortcut && (
            <>
              <span>·</span>
              <span>{t('shortcuts.replay')}</span>
            </>
          )}
          <span>·</span>
          <span>{t('shortcuts.transcript')}</span>
          <span>·</span>
          <span>{t('shortcuts.escape')}</span>
        </footer>
      </main>

      <WordLookupModal
        isOpen={Boolean(lookupTarget)}
        phrase={lookupTarget?.phrase ?? null}
        contextSentence={lookupTarget?.contextSentence}
        onClose={() => setLookupTarget(null)}
      />

      <ConfirmEndExamModal
        isOpen={isConfirmEndOpen}
        completedCount={completedExamCount}
        totalCount={totalExamCount}
        onCancel={() => setIsConfirmEndOpen(false)}
        onConfirm={() => {
          setIsConfirmEndOpen(false);
          void endSession();
        }}
      />
    </>
  );
}
