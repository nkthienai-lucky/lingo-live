import '../../locales/lazy/drill';
import { AlertTriangle, Award, CheckCircle2, Clock, Mic, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatClock } from '../utils/formatClock';
import { formatUiError } from '../utils/formatUiError';
import { formatTrackLabel } from '../utils/languageHelpers';
import { ModalShell } from './ModalShell';

export interface QuickPlacementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Lazy-loaded 3-minute 4-rung (`20s/30s/45s/60s`) Quick Placement modal (`FR-11`, `UC-02`, `TC-37`).
 * Captures real microphone audio via `sessionStore.startPlacementTurnRecording/stopPlacementTurnRecording`,
 * supports `[Bỏ qua — Xếp A0]` zero-REST short-circuit, and cleans up mic/state on close or unmount.
 */
export function QuickPlacementModal({ isOpen, onClose }: QuickPlacementModalProps) {
  const preferredLanguage = useAppStore((s) => s.settings.preferredLanguage);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const placementState = useSessionStore((s) => s.placementState);
  const startPlacement = useSessionStore((s) => s.startPlacement);
  const setPlacementTranscriptDraft = useSessionStore((s) => s.setPlacementTranscriptDraft);
  const startPlacementTurnRecording = useSessionStore((s) => s.startPlacementTurnRecording);
  const stopPlacementTurnRecording = useSessionStore((s) => s.stopPlacementTurnRecording);
  const skipPlacement = useSessionStore((s) => s.skipPlacement);
  const finishPlacement = useSessionStore((s) => s.finishPlacement);
  const resetPlacement = useSessionStore((s) => s.resetPlacement);
  const startSession = useSessionStore((s) => s.startSession);

  const [confirmClose, setConfirmClose] = useState(false);
  const [localTranscriptDraft, setLocalTranscriptDraft] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const isMountedRef = useRef(true);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const updateTranscriptDraft = useCallback(
    (next: string) => {
      setLocalTranscriptDraft(next);
      setPlacementTranscriptDraft?.(next);
    },
    [setPlacementTranscriptDraft],
  );

  const handleClose = useCallback(() => {
    resetPlacement();
    setLocalTranscriptDraft('');
    setLocalError(null);
    setConfirmClose(false);
    onClose();
  }, [resetPlacement, onClose]);

  // `UX-MODE-31`: closing mid-way discards every captured rung, so ask once there is >= 1.
  const requestClose = useCallback(() => {
    const current = useSessionStore.getState().placementState;
    if (current && current.status !== 'completed' && current.turns.length >= 1) {
      setConfirmClose(true);
      return;
    }
    handleClose();
  }, [handleClose]);

  useEffect(() => {
    if (!isOpen) {
      if (placementState !== null) {
        resetPlacement();
      }
      setLocalTranscriptDraft('');
      setLocalError(null);
      return;
    }
    if (!placementState) {
      startPlacement(preferredLanguage);
      setLocalTranscriptDraft('');
      setLocalError(null);
      return;
    }
    if (placementState.status !== 'completed' && placementState.language !== preferredLanguage) {
      startPlacement(preferredLanguage);
      setLocalTranscriptDraft('');
      setLocalError(null);
    }
  }, [isOpen, placementState, preferredLanguage, resetPlacement, startPlacement]);

  useEffect(() => {
    setLocalTranscriptDraft('');
  }, [placementState?.currentRungIndex, placementState?.language]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      useSessionStore.getState().resetPlacement();
    };
  }, []);

  if (!isOpen || !placementState) {
    return null;
  }

  const hasActiveKey = apiKeys.some((k) => k.id === activeKeyId || k.isActive);
  const totalRungs = placementState.rungs.length;
  const activeRung = placementState.rungs[placementState.currentRungIndex] ?? null;
  const isEvaluating = placementState.status === 'evaluating';
  const isRecordingTurn = placementState.isRecordingTurn;
  const isCompleted = placementState.status === 'completed' && placementState.outcome !== null;
  const effectiveTranscriptDraft = placementState.transcriptDraft ?? localTranscriptDraft;
  // `UX-NAV-15`/`UX-MODE-31`: "Hoàn tất" needs >= 1 clip (a turn still recording counts once it is
  // saved) and is the primary action only on the last rung.
  const canFinish = placementState.turns.length >= 1 || isRecordingTurn;
  const finishIsPrimary = placementState.currentRungIndex >= totalRungs - 1;

  const handleToggleTurnCapture = async () => {
    if (!activeRung || isEvaluating) {
      return;
    }
    setLocalError(null);
    if (!isRecordingTurn) {
      await startPlacementTurnRecording();
      return;
    }
    const draft = effectiveTranscriptDraft;
    updateTranscriptDraft('');
    await stopPlacementTurnRecording(draft);
  };

  // `UX-NAV-14`: `startSession` calls `initOnUserGesture` first, so it must run inside this click.
  const handleStartFirstSession = () => {
    void startSession();
    handleClose();
  };

  const handleSkip = async () => {
    setLocalError(null);
    try {
      await skipPlacement();
    } catch (err) {
      if (isMountedRef.current && isOpenRef.current) {
        setLocalError(formatUiError(err));
      }
    }
  };

  const handleFinish = async () => {
    setLocalError(null);
    if (isRecordingTurn) {
      const draft = effectiveTranscriptDraft;
      updateTranscriptDraft('');
      await stopPlacementTurnRecording(draft);
      if (
        !isMountedRef.current ||
        !isOpenRef.current ||
        useSessionStore.getState().placementState === null
      ) {
        return;
      }
    }
    try {
      await finishPlacement();
    } catch (err) {
      if (isMountedRef.current && isOpenRef.current) {
        setLocalError(formatUiError(err));
      }
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={requestClose}
      title={t('components.quickPlacementModal.title')}
      icon={<Mic className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      headerBadge={
        <span className="rounded bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--accent-text)]">
          {placementState.language}
        </span>
      }
      closeLabel={t('components.quickPlacementModal.close')}
      maxWidthClass="max-w-lg"
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
    >
      {!hasActiveKey && !isCompleted && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--state-waiting)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('uxDrill.placement.noKeyHint')}</span>
        </div>
      )}

      {(localError || placementState.error) && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {localError ?? formatUiError(placementState.error)}
        </p>
      )}

      {confirmClose && (
        <div
          role="alert"
          data-testid="placement-confirm-close"
          className="flex flex-col gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--text-primary)]"
        >
          <p className="font-semibold">{t('uxDrill.placement.confirmCloseTitle')}</p>
          <p>{t('uxDrill.placement.confirmCloseBody', { count: placementState.turns.length })}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              data-testid="placement-confirm-keep-btn"
              onClick={() => setConfirmClose(false)}
              className="lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
            >
              {t('uxDrill.placement.confirmCloseKeep')}
            </button>
            <button
              type="button"
              data-testid="placement-confirm-discard-btn"
              onClick={handleClose}
              className="lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
            >
              {t('uxDrill.placement.confirmCloseDiscard')}
            </button>
          </div>
        </div>
      )}

      {isCompleted && placementState.outcome ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-4">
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
              track: formatTrackLabel(placementState.outcome.recommendedTrack),
              band: placementState.outcome.recommendedBand,
            })}
          </p>

          <p className="text-xs text-[var(--text-secondary)]">
            {placementState.outcome.rationaleVi}
          </p>

          {!placementState.outcome.usedRestCall && (
            <span className="inline-flex w-fit items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--accent-text)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('components.quickPlacementModal.localZeroRestBadge')}</span>
            </span>
          )}

          <div className="flex flex-col gap-2 pt-1 sm:flex-row-reverse">
            {hasActiveKey ? (
              <button
                type="button"
                data-testid="placement-first-session-btn"
                onClick={handleStartFirstSession}
                className="min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                {t('uxDrill.placement.firstSession', {
                  level: placementState.outcome.recommendedLevel,
                })}
              </button>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {t('uxDrill.placement.needKeyForSession')}
              </p>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
            >
              {t('components.quickPlacementModal.applyCloseBtn')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span className="font-medium">
                {t('components.quickPlacementModal.rungProgress', {
                  current: Math.min(placementState.currentRungIndex + 1, totalRungs),
                  total: totalRungs,
                })}
              </span>
              <span className="tabular-nums inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span aria-live="off">
                  {formatClock(
                    Math.max(
                      0,
                      (activeRung?.durationLimitSec ?? 0) - placementState.recordingElapsedSec,
                    ),
                  )}
                </span>
                {activeRung && (
                  <span className="sr-only">
                    {t('uxDrill.placement.limit', { seconds: activeRung.durationLimitSec })}
                  </span>
                )}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {placementState.rungs.map((rung, idx) => {
                const isDone = idx < placementState.currentRungIndex;
                const isCurrent = idx === placementState.currentRungIndex;
                return (
                  <div
                    key={rung.rungIndex}
                    className={`h-1.5 rounded-full ${
                      isDone
                        ? 'bg-[var(--state-success)]'
                        : isCurrent
                          ? 'bg-[var(--accent-solid-bg)]'
                          : 'bg-[var(--bg-recessed)]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {activeRung && (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {activeRung.labelVi}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">{activeRung.promptHintVi}</p>

              <button
                type="button"
                disabled={isEvaluating}
                onClick={() => {
                  void handleToggleTurnCapture();
                }}
                className={`min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  isRecordingTurn
                    ? 'bg-[var(--state-recording-btn)] text-white'
                    : 'bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]'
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

              <details className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2">
                <summary className="lingo-focusable cursor-pointer text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                  {t('uxDrill.placement.transcriptToggle')}
                </summary>
                <label className="mt-2 flex flex-col gap-1.5 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {t('components.quickPlacementModal.transcriptLabel')}
                  </span>
                  <textarea
                    rows={2}
                    value={effectiveTranscriptDraft}
                    onChange={(e) => updateTranscriptDraft(e.target.value)}
                    placeholder={t('components.quickPlacementModal.transcriptPlaceholder')}
                    className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                  />
                </label>
              </details>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              data-testid="placement-finish-btn"
              disabled={isEvaluating || !canFinish}
              title={canFinish ? undefined : t('uxDrill.placement.finishNeedsClip')}
              onClick={() => {
                void handleFinish();
              }}
              className={`min-h-11 inline-flex w-full items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                finishIsPrimary
                  ? 'bg-[var(--accent-solid-bg)] text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]'
                  : 'border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              {isEvaluating
                ? t('components.quickPlacementModal.evaluating')
                : t('components.quickPlacementModal.finishBtn')}
            </button>
            <button
              type="button"
              data-testid="placement-skip-btn"
              disabled={isEvaluating}
              onClick={() => {
                void handleSkip();
              }}
              className="lingo-focusable min-h-11 self-center rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              {t('uxDrill.placement.skipLink')}
            </button>
          </div>
        </>
      )}
    </ModalShell>
  );
}

export default QuickPlacementModal;
