import { Headphones, Lock, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../../locales';
import type { ExamStepId } from '../../../state/examHelpers';
import { formatClock } from '../../utils/formatClock';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface ExamPhaseBarProps {
  title: string;
  /** e.g. "Câu 3/11 · Q3". */
  partLabel: string;
  phase: ExamStepId;
  steps: ReadonlyArray<{ id: ExamStepId; label: string }>;
  remainingSec: number;
  phaseTotalSec: number;
  /** Stable key of the question; re-arms the "start speaking" flash. */
  questionKey: string;
  lockCopy: string;
  isStaticAudio: boolean;
  isFlexible: boolean;
  practice: boolean;
  reconnecting: boolean;
  onSubmit: () => void;
}

const FLASH_MS = 600;

/**
 * `PhaseBar` for Exam Sim (`UX-MODE-01/03/04/05/09/10`): sticky title + stepper + a large clock. The
 * clock is >= 28px (>= 40px while speaking), the reading phase shows "Đang đọc đề…" with an
 * indeterminate bar instead of `00:00`, and there is exactly one ghost "Nộp bài" button.
 */
export function ExamPhaseBar({
  title,
  partLabel,
  phase,
  steps,
  remainingSec,
  phaseTotalSec,
  questionKey,
  lockCopy,
  isStaticAudio,
  isFlexible,
  practice,
  reconnecting,
  onSubmit,
}: ExamPhaseBarProps) {
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (phase !== 'speak' || isFlexible) {
      return;
    }
    setFlash(true);
    const timer = setTimeout(() => setFlash(false), FLASH_MS);
    return () => clearTimeout(timer);
  }, [phase, isFlexible, questionKey]);

  const stepIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === phase),
  );
  const isReading = phase === 'reading';
  const isSpeak = phase === 'speak';
  const pct =
    phaseTotalSec > 0
      ? Math.max(0, Math.min(100, Math.round((remainingSec / phaseTotalSec) * 100)))
      : 0;

  return (
    <header
      className="ll-card flex flex-col gap-2 p-3"
      data-testid="exam-phase-bar"
      data-phase={phase}
      data-status={reconnecting ? 'reconnecting' : 'running'}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
            <Badge tone="info">{partLabel}</Badge>
            {practice && <Badge tone="neutral">{t('uxMode.exam.practiceBadge')}</Badge>}
          </div>
          <ol
            aria-label={t('uxMode.exam.stepsLabel')}
            className="hidden flex-wrap items-center gap-1 sm:flex"
          >
            {steps.map((step, idx) => (
              <li
                key={step.id}
                aria-current={idx === stepIdx ? 'step' : undefined}
                data-state={idx < stepIdx ? 'done' : idx === stepIdx ? 'active' : 'todo'}
                className={`ll-badge ll-badge--neutral ${idx === stepIdx ? 'font-bold' : ''}`}
              >
                {idx + 1}. {step.label}
              </li>
            ))}
          </ol>
          <p className="text-xs font-medium text-[var(--text-secondary)] sm:hidden">
            {t('uxMode.exam.stepOf', {
              current: stepIdx + 1,
              total: steps.length,
              label: steps[stepIdx]?.label ?? '',
            })}
          </p>
        </div>

        <Button variant="ghost" size="sm" className="min-h-11 shrink-0" onClick={onSubmit}>
          {t('uxMode.exam.submit')}
          <span className="sr-only"> ({t('uxMode.exam.submitEarlyHint')})</span>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {isReading ? (
          <span
            data-testid="exam-reading-indicator"
            className="inline-flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"
          >
            <Headphones className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            {t('uxMode.exam.reading')}
          </span>
        ) : (
          <span
            data-testid="exam-countdown-timer"
            role="timer"
            aria-live="off"
            data-held={reconnecting || undefined}
            className={`tabular-nums font-bold leading-none ${
              isSpeak ? 'text-[2.5rem]' : 'text-3xl'
            } ${isSpeak ? 'text-[var(--state-recording)]' : 'text-[var(--text-primary)]'} ${
              reconnecting ? 'opacity-60' : ''
            }`}
          >
            {formatClock(remainingSec)}
          </span>
        )}

        <span className="inline-flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          {!isReading && (
            <span
              data-testid="exam-phase-label"
              className={`text-sm font-semibold ${
                isSpeak ? 'text-[var(--state-recording)]' : 'text-[var(--state-waiting)]'
              }`}
            >
              {t(`uxMode.exam.phaseLabel.${phase}`)}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {lockCopy}
          </span>
          {isStaticAudio && (
            <span
              data-testid="exam-static-audio-badge"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 font-medium text-[var(--state-waiting)]"
            >
              <Volume2 className="h-3 w-3" aria-hidden="true" />
              {isReading ? t('uxMode.exam.lock.audioPlaying') : t('uxMode.exam.lock.audioReady')}
            </span>
          )}
        </span>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          data-testid={isReading ? 'exam-indeterminate-bar' : undefined}
          style={{ width: isReading ? '100%' : `${pct}%` }}
          className={`h-full rounded-full transition-all duration-300 ${
            isReading ? 'animate-pulse motion-reduce:animate-none' : ''
          } ${isSpeak ? 'bg-[var(--state-recording)]' : 'bg-[var(--state-waiting)]'}`}
        />
      </div>

      {reconnecting && (
        <p
          role="status"
          data-testid="exam-reconnecting-banner"
          className="rounded-lg border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
        >
          {t('uxMode.exam.reconnecting')}
        </p>
      )}

      {flash && (
        <div
          aria-hidden="true"
          data-testid="exam-speak-flash"
          className="pointer-events-none fixed inset-0 z-40 border-4 border-[var(--state-recording)] motion-reduce:hidden [[data-motion='reduce']_&]:hidden"
        />
      )}
    </header>
  );
}
