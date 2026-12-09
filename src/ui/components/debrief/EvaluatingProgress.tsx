import { Check, Circle, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../../locales';
import {
  getEvaluationSteps,
  requestQuickView,
  useEvaluationProgressStore,
  type EvaluationStep,
} from '../../../state/evaluationProgressStore';
import { Button } from '../ui/Button';

/** Seconds of waiting after which the learner may ask for the quick text-only view (`UX-DBF-16`). */
export const QUICK_VIEW_AFTER_MS = 20_000;

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return t('uxDebrief.evaluating.sizeMb', { mb: (bytes / (1024 * 1024)).toFixed(1) });
  }
  return t('uxDebrief.evaluating.sizeKb', { kb: Math.max(1, Math.round(bytes / 1024)) });
}

function useElapsedMs(startedAtMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (startedAtMs === null) {
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAtMs]);
  return startedAtMs === null ? 0 : Math.max(0, now - startedAtMs);
}

function stepLabel(step: EvaluationStep): string {
  switch (step.id) {
    case 'prepare':
      return step.audio
        ? t('uxDebrief.evaluating.stepPrepareAudio', {
            count: step.clipCount ?? 0,
            size: formatSize(step.clipBytes ?? 0),
          })
        : t('uxDebrief.evaluating.stepPrepareText');
    case 'send':
      return t('uxDebrief.evaluating.stepSend');
    case 'score':
      return t('uxDebrief.evaluating.stepScore');
    case 'save':
      return t('uxDebrief.evaluating.stepSave');
  }
}

const STATUS_KEY = {
  done: 'uxDebrief.evaluating.stateDone',
  active: 'uxDebrief.evaluating.stateActive',
  pending: 'uxDebrief.evaluating.statePending',
} as const;

export interface EvaluatingProgressProps {
  /** `inline` is the compact strip shown above the old Debrief while re-grading with audio. */
  variant?: 'full' | 'inline';
  onGoHome?: () => void;
}

/**
 * Real evaluator progress (`UX-DBF-16`): steps follow actual runner events, the clock shows the
 * time waited, and after 20s the learner can switch to a quick text-only result without losing the
 * WAV clips (`BR-17`). Only the current step is announced; the ticking clock is not.
 */
export function EvaluatingProgress({ variant = 'full', onGoHome }: EvaluatingProgressProps) {
  const progress = useEvaluationProgressStore();
  const elapsedMs = useElapsedMs(progress.startedAtMs);
  const steps = getEvaluationSteps(progress);
  const activeStep = steps.find((s) => s.status === 'active');
  const canQuickView =
    progress.active && progress.phase === 'sending' && elapsedMs >= QUICK_VIEW_AFTER_MS;
  const isInline = variant === 'inline';

  return (
    <section
      data-testid="debrief-evaluating-checklist"
      aria-label={t('uxDebrief.evaluating.stepsLabel')}
      className={`lingo-panel-in flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] ${
        isInline ? 'p-4' : 'items-center p-6 sm:p-8'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <Loader2
          className="h-5 w-5 animate-spin text-[var(--accent-text)] motion-reduce:animate-none"
          aria-hidden="true"
        />
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          {isInline ? t('uxDebrief.evaluating.regradeTitle') : t('uxDebrief.evaluating.title')}
        </h2>
        <span aria-hidden="true" className="tabular-nums text-sm text-[var(--text-secondary)]">
          {t('uxDebrief.evaluating.elapsed', { time: formatElapsed(elapsedMs) })}
        </span>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {activeStep
          ? t('uxDebrief.evaluating.currentStep', { step: stepLabel(activeStep) })
          : t('uxDebrief.evaluating.title')}
      </p>

      <ol className="flex w-full max-w-md flex-col gap-2 text-sm">
        {steps.map((step) => (
          <li
            key={step.id}
            data-status={step.status}
            className={`flex items-center gap-2.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 py-2.5 ${
              step.status === 'pending'
                ? 'text-[var(--text-secondary)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {step.status === 'done' ? (
              <Check className="h-4 w-4 shrink-0 text-[var(--state-success)]" aria-hidden="true" />
            ) : step.status === 'active' ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-text)] motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Circle
                className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
            )}
            <span className={step.status === 'active' ? 'font-medium' : ''}>{stepLabel(step)}</span>
            <span className="sr-only"> ({t(STATUS_KEY[step.status])})</span>
          </li>
        ))}
      </ol>

      <p className="text-xs text-[var(--text-secondary)]">{t('uxDebrief.evaluating.usual')}</p>

      {canQuickView && (
        <div className="flex w-full max-w-md flex-col gap-2">
          <Button
            variant="secondary"
            data-testid="debrief-quick-view-btn"
            disabled={progress.quickViewRequested}
            onClick={() => {
              requestQuickView();
            }}
          >
            {progress.quickViewRequested
              ? t('uxDebrief.evaluating.quickViewPending')
              : isInline
                ? t('uxDebrief.evaluating.cancelRegrade')
                : t('uxDebrief.evaluating.quickView')}
          </Button>
          <p className="text-xs text-[var(--text-secondary)]">
            {t('uxDebrief.evaluating.quickViewHint')}
          </p>
        </div>
      )}

      {!isInline && onGoHome && (
        <Button
          variant="ghost"
          data-testid="debrief-evaluating-home-btn"
          onClick={onGoHome}
          className="self-start"
        >
          {t('uxDebrief.evaluating.goHome')}
        </Button>
      )}
    </section>
  );
}
