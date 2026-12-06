import { Award, CheckCircle2, Clock, Mic, SkipForward, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { formatClock } from '../utils/formatClock';
import { formatUiError } from '../utils/formatUiError';

export interface QuickPlacementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Lazy-loaded 3-minute 4-rung (`20s/30s/45s/60s`) Quick Placement modal (`FR-11`, `UC-02`, `TC-37`).
 * Supports `[Bỏ qua — Xếp A0]` zero-REST short-circuit and `< 2s` automatic `A0` placement.
 */
export function QuickPlacementModal({ isOpen, onClose }: QuickPlacementModalProps) {
  const preferredLanguage = useAppStore((s) => s.settings.preferredLanguage);
  const placementState = useSessionStore((s) => s.placementState);
  const startPlacement = useSessionStore((s) => s.startPlacement);
  const submitPlacementTurn = useSessionStore((s) => s.submitPlacementTurn);
  const skipPlacement = useSessionStore((s) => s.skipPlacement);
  const finishPlacement = useSessionStore((s) => s.finishPlacement);
  const resetPlacement = useSessionStore((s) => s.resetPlacement);

  const [isRecordingTurn, setIsRecordingTurn] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    if (isOpen && !placementState) {
      startPlacement(preferredLanguage);
      setIsRecordingTurn(false);
      setElapsedSec(0);
      setTranscriptDraft('');
      setLocalError(null);
    }
  }, [isOpen, placementState, preferredLanguage, startPlacement]);

  useEffect(() => {
    if (!isRecordingTurn) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1_000);
    return () => clearInterval(timer);
  }, [isRecordingTurn]);

  if (!isOpen || !placementState) {
    return null;
  }

  const totalRungs = placementState.rungs.length;
  const activeRung = placementState.rungs[placementState.currentRungIndex] ?? null;
  const isEvaluating = placementState.status === 'evaluating';
  const isCompleted = placementState.status === 'completed' && placementState.outcome !== null;

  const handleToggleTurnCapture = () => {
    if (!activeRung || isEvaluating) {
      return;
    }
    if (!isRecordingTurn) {
      setElapsedSec(0);
      setIsRecordingTurn(true);
      return;
    }
    setIsRecordingTurn(false);
    submitPlacementTurn({
      transcript: transcriptDraft,
      activeSpeakingSec: Math.min(elapsedSec, activeRung.durationLimitSec),
    });
    setElapsedSec(0);
    setTranscriptDraft('');
  };

  const handleSkip = async () => {
    setLocalError(null);
    setIsRecordingTurn(false);
    try {
      await skipPlacement();
    } catch (err) {
      setLocalError(formatUiError(err));
    }
  };

  const handleFinish = async () => {
    setLocalError(null);
    if (isRecordingTurn && activeRung) {
      setIsRecordingTurn(false);
      submitPlacementTurn({
        transcript: transcriptDraft,
        activeSpeakingSec: Math.min(elapsedSec, activeRung.durationLimitSec),
      });
      setElapsedSec(0);
      setTranscriptDraft('');
    }
    try {
      await finishPlacement();
    } catch (err) {
      setLocalError(formatUiError(err));
    }
  };

  const handleApplyAndClose = () => {
    resetPlacement();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-placement-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <h2
              id="quick-placement-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {t('components.quickPlacementModal.title')}
            </h2>
            <span className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--state-ai-speaking)]">
              {placementState.language}
            </span>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t('components.quickPlacementModal.close')}
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {(localError || placementState.error) && (
          <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
            {localError ?? formatUiError(placementState.error)}
          </p>
        )}

        {isCompleted && placementState.outcome ? (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--state-success)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center gap-2 text-[var(--state-success)]">
              <Award className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-base font-bold">
                {t('components.quickPlacementModal.resultTitle', {
                  level: placementState.outcome.recommendedLevel,
                })}
              </h3>
            </div>

            <p className="text-sm font-medium text-[var(--text-primary)]">
              {t('components.quickPlacementModal.resultTarget', {
                track: placementState.outcome.recommendedTrack,
                band: placementState.outcome.recommendedBand,
              })}
            </p>

            <p className="text-xs text-[var(--text-secondary)]">
              {placementState.outcome.rationaleVi}
            </p>

            {!placementState.outcome.usedRestCall && (
              <span className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-ai-speaking)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.quickPlacementModal.localZeroRestBadge')}</span>
              </span>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleApplyAndClose}
                className="min-h-11 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
              >
                {t('components.quickPlacementModal.applyCloseBtn')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>
                {t('components.quickPlacementModal.rungProgress', {
                  current: Math.min(placementState.currentRungIndex + 1, totalRungs),
                  total: totalRungs,
                })}
              </span>
              <span className="tabular-nums inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span aria-live="off">{formatClock(elapsedSec)}</span>
              </span>
            </div>

            {activeRung && (
              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {activeRung.labelVi}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">{activeRung.promptHintVi}</p>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {t('components.quickPlacementModal.transcriptLabel')}
                  </span>
                  <textarea
                    rows={2}
                    value={transcriptDraft}
                    onChange={(e) => setTranscriptDraft(e.target.value)}
                    placeholder={t('components.quickPlacementModal.transcriptPlaceholder')}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                  />
                </label>

                <button
                  type="button"
                  disabled={isEvaluating}
                  onClick={handleToggleTurnCapture}
                  className={`min-h-11 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50 ${
                    isRecordingTurn
                      ? 'bg-[var(--state-recording-btn)] text-white'
                      : 'border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] text-[var(--state-ai-speaking)]'
                  }`}
                >
                  {isRecordingTurn ? (
                    <>
                      <Square className="h-4 w-4" aria-hidden="true" />
                      <span>{t('components.quickPlacementModal.stopTurnBtn')}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>{t('components.quickPlacementModal.startTurnBtn')}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={isEvaluating}
                onClick={() => {
                  void handleSkip();
                }}
                className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.quickPlacementModal.skipBtn')}</span>
              </button>

              <button
                type="button"
                disabled={isEvaluating}
                onClick={() => {
                  void handleFinish();
                }}
                className="min-h-11 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
              >
                {isEvaluating
                  ? t('components.quickPlacementModal.evaluating')
                  : t('components.quickPlacementModal.finishBtn')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default QuickPlacementModal;
