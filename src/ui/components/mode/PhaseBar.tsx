import { t } from '../../../locales';
import { formatClock } from '../../utils/formatClock';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface PhaseStep {
  id: string;
  label: string;
  state: 'todo' | 'active' | 'done' | 'skipped';
}
export interface PhaseTimer {
  kind: 'down' | 'up' | 'none';
  seconds: number;
  /** Count-up timers turn "over" past this many seconds. */
  softLimitSec?: number;
  /** `lg` (default `md`) for the monologue clocks that are the main thing on screen. */
  size?: 'md' | 'lg';
  /** Keeps a stable test hook per mode (`diary-remaining-clock`, `drill432-clock`, ...). */
  testId?: string;
}
export interface PhaseAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}
export interface PhaseBarProps {
  title: string;
  topic?: string;
  steps: ReadonlyArray<PhaseStep>;
  timer?: PhaseTimer;
  progress?: { label: string; current: number; total: number; testId?: string };
  status?: 'ready' | 'running' | 'paused' | 'reconnecting' | 'done';
  /** Exactly one primary call to action (`UX-MODE-22`). */
  primaryAction?: PhaseAction;
  secondaryActions?: readonly [PhaseAction?, PhaseAction?];
}

const STEP_NOTE = { done: 'phaseBar.stepDone', skipped: 'phaseBar.stepSkipped' } as const;

/** Shared header for every practice/exam mode: steps, timer, progress, status and next action. */
export function PhaseBar({
  title,
  topic,
  steps,
  timer,
  progress,
  status = 'running',
  primaryAction,
  secondaryActions = [],
}: PhaseBarProps) {
  const over =
    timer?.kind === 'up' && timer.softLimitSec !== undefined && timer.seconds > timer.softLimitSec;
  return (
    <header className="ll-card flex flex-col gap-2 p-3" data-status={status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-fg">{title}</h2>
          {topic && <p className="truncate text-xs text-fg-muted">{topic}</p>}
        </div>
        <div className="flex items-center gap-2">
          {status === 'paused' && <Badge tone="warning">{t('uxPrimitives.phaseBar.paused')}</Badge>}
          {status === 'reconnecting' && (
            <Badge tone="warning">{t('uxPrimitives.phaseBar.reconnecting')}</Badge>
          )}
          {status === 'ready' && <Badge tone="info">{t('uxPrimitives.phaseBar.ready')}</Badge>}
          {status === 'done' && <Badge tone="success">{t('uxPrimitives.phaseBar.done')}</Badge>}
          {progress && (
            <Badge tone="neutral" data-testid={progress.testId}>
              {t('uxPrimitives.phaseBar.progress', {
                label: progress.label,
                current: progress.current,
                total: progress.total,
              })}
            </Badge>
          )}
          {timer && timer.kind !== 'none' && (
            <span
              role="timer"
              aria-live="off"
              aria-label={t('uxPrimitives.phaseBar.timerLabel')}
              data-testid={timer.testId}
              data-over={over || undefined}
              className={`tabular-nums font-bold text-fg data-[over=true]:text-[var(--state-recording)] ${
                timer.size === 'lg' ? 'text-3xl leading-none' : 'text-base'
              }`}
            >
              {formatClock(timer.seconds)}
            </span>
          )}
        </div>
      </div>
      <ol aria-label={t('uxPrimitives.phaseBar.stepsLabel')} className="flex flex-wrap gap-1.5">
        {steps.map((step) => (
          <li
            key={step.id}
            data-state={step.state}
            aria-current={step.state === 'active' ? 'step' : undefined}
            className="ll-badge ll-badge--neutral data-[state=active]:font-bold data-[state=skipped]:line-through"
          >
            {step.label}
            {(step.state === 'done' || step.state === 'skipped') && (
              <span className="sr-only"> {t(`uxPrimitives.${STEP_NOTE[step.state]}`)}</span>
            )}
          </li>
        ))}
      </ol>
      {(primaryAction || secondaryActions.some(Boolean)) && (
        <div className="flex flex-wrap items-center gap-2">
          {primaryAction && (
            <Button
              variant="primary"
              onClick={primaryAction.onClick}
              disabled={primaryAction.disabled}
              data-testid={primaryAction.testId}
            >
              {primaryAction.label}
            </Button>
          )}
          {secondaryActions.map((a) =>
            a ? (
              <Button
                key={a.label}
                variant="ghost"
                onClick={a.onClick}
                disabled={a.disabled}
                data-testid={a.testId}
              >
                {a.label}
              </Button>
            ) : null,
          )}
        </div>
      )}
    </header>
  );
}
