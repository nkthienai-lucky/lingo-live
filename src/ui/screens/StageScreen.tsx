import {
  AlertCircle,
  Clock,
  KeyRound,
  Lightbulb,
  LogOut,
  RotateCcw,
  Subtitles,
  X,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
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
import { formatUiError } from '../utils/formatUiError';

const ShadowingStage = lazy(() => import('../components/ShadowingStage'));
const GuidedTemplatesBar = lazy(() => import('../components/GuidedTemplatesBar'));

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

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
  const error = useSessionStore((s) => s.error);
  const endSession = useSessionStore((s) => s.endSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const clearError = useSessionStore((s) => s.clearError);
  const requestSlowRepeat = useSessionStore((s) => s.requestSlowRepeat);
  const cycleTranscriptLevel = useSessionStore((s) => s.cycleTranscriptLevel);

  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const [isHintOpen, setIsHintOpen] = useState(false);
  const [isConfirmEndOpen, setIsConfirmEndOpen] = useState(false);
  const [lookupTarget, setLookupTarget] = useState<{
    phrase: string;
    contextSentence: string;
  } | null>(null);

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
    onToggleHint: handleToggleHint,
    onCloseActiveModal: handleCloseActiveModal,
    onRequestEndSession: handleRequestEndSession,
  });

  const modeLabel = (() => {
    switch (activeMode) {
      case 'roleplay':
        return t('components.quickSetupBar.modes.roleplay');
      case 'coach':
        return t('components.quickSetupBar.modes.coach');
      case 'exam_sim':
        return t('components.quickSetupBar.modes.exam_sim');
      case 'shadowing':
        return t('components.quickSetupBar.modes.shadowing');
      default:
        return activeMode;
    }
  })();

  const completedExamCount = examState ? examState.questionIndex : 0;
  const totalExamCount = examState ? examState.questions.length : 0;

  const inlineReadyError =
    sessionState === 'Ready' &&
    error !== null &&
    error.code !== 'LL-AUD-302' &&
    error.code !== 'LL-AUD-303'
      ? error
      : null;

  return (
    <>
      <main
        tabIndex={-1}
        inert={hasLocalModal ? true : undefined}
        aria-hidden={hasLocalModal || undefined}
        className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl flex-col gap-4 px-4 pt-4 pb-32 focus:outline-none lg:pb-6"
      >
        <h1 tabIndex={-1} className="sr-only">
          {t('screens.stage.title')}
        </h1>

        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-bold uppercase text-[var(--state-ai-speaking)]">
              {activeLanguage}
            </span>
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {activeTrack} · {activeTargetBand} · {modeLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
              <Clock className="h-3.5 w-3.5 text-[var(--state-success)]" aria-hidden="true" />
              <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                {t('screens.stage.activeClock', { time: formatClock(activeSpeakingSec) })}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <TpmGuardMeter />

            <button
              type="button"
              onClick={handleRequestEndSession}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('screens.stage.endSession')} [Esc]</span>
            </button>
          </div>
        </header>

        {inlineReadyError && (
          <div
            role={inlineReadyError.severity === 'INFO' ? 'status' : 'alert'}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[var(--bg-elevated)] px-4 py-2.5 text-sm ${
              inlineReadyError.severity === 'INFO'
                ? 'border-[var(--state-waiting)] text-[var(--state-waiting)]'
                : 'border-[var(--state-recording)] text-[var(--state-recording)]'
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.waveformStage.openKeyVaultBtn')}</span>
                  </button>
                )}

              <button
                type="button"
                aria-label={t('screens.stage.dismissError')}
                onClick={() => clearError()}
                className="rounded-lg p-1 hover:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-6">
            <ExamControlHeader onRequestEndExam={handleRequestEndSession} />

            {activeMode === 'shadowing' && (
              <Suspense fallback={null}>
                <ShadowingStage />
              </Suspense>
            )}

            <WaveformStage onOpenKeyVault={onOpenKeyVault} />

            <SilenceNudgeBanner />

            <Scratchpad />

            {activeTrack === 'beginner' && activeMode !== 'exam_sim' && (
              <Suspense fallback={null}>
                <GuidedTemplatesBar />
              </Suspense>
            )}

            <HintRescueSheet isOpen={isHintOpen} onToggle={handleToggleHint} />
          </div>

          <div className="order-first flex flex-col lg:order-last lg:col-span-6">
            <TranscriptPane
              onWordClick={(phrase, contextSentence) =>
                setLookupTarget({ phrase, contextSentence })
              }
            />
          </div>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-3 backdrop-blur thumb-zone-safe lg:static lg:rounded-2xl lg:border-0 lg:bg-[var(--bg-surface)]">
          <div className="mx-auto flex max-w-6xl items-center justify-around gap-3">
            <button
              type="button"
              disabled={sessionState !== 'Ready' || activeMode === 'exam_sim'}
              onClick={() => requestSlowRepeat()}
              aria-label={t('shortcuts.replay')}
              className="inline-flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
              <span>[R]</span>
            </button>

            <MicPttControl />

            <div className="flex flex-col gap-1.5 sm:flex-row">
              <button
                type="button"
                onClick={handleToggleHint}
                aria-label={t('shortcuts.hint')}
                className="inline-flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                <Lightbulb className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
                <span>[H]</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void cycleTranscriptLevel();
                }}
                aria-label={t('shortcuts.transcript')}
                className="inline-flex flex-col items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] lg:hidden"
              >
                <Subtitles className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>[T]</span>
              </button>
            </div>
          </div>
        </div>

        <footer
          aria-label={t('shortcuts.barTitle')}
          className="hidden flex-wrap items-center justify-center gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-secondary)] lg:flex"
        >
          <span>{t('shortcuts.space')}</span>
          <span>·</span>
          <span>{t('shortcuts.hint')}</span>
          <span>·</span>
          <span>{t('shortcuts.replay')}</span>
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
