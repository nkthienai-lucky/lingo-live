import { Check } from 'lucide-react';
import type { TrainingMode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { formatClock } from '../../utils/formatClock';
import { FAMILY_CLASSES } from '../../utils/familyClasses';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { modeVisual } from './modeVisuals';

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
  /** Paints the head band in the mode's family colour with its icon (`UX-1.8`); identity only. */
  mode?: TrainingMode;
}

const STEP_CLASS =
  'inline-flex min-h-7 items-center gap-1 rounded-full border-[length:var(--border-sticker)] px-2.5 text-xs font-semibold ' +
  'data-[state=todo]:border-dashed data-[state=todo]:border-[var(--border-control-strong)] data-[state=todo]:text-[var(--text-secondary)] ' +
  'data-[state=skipped]:border-transparent data-[state=skipped]:text-[var(--text-secondary)] data-[state=skipped]:line-through ' +
  'data-[state=done]:border-transparent data-[state=done]:bg-[var(--tint-success-bg)] data-[state=done]:text-[var(--state-success)] ' +
  'data-[state=active]:border-[var(--sticker-border-color)] data-[state=active]:bg-[var(--highlight)] data-[state=active]:text-[var(--ink)] data-[state=active]:font-extrabold';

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
  mode,
}: PhaseBarProps) {
  const over =
    timer?.kind === 'up' && timer.softLimitSec !== undefined && timer.seconds > timer.softLimitSec;
  const visual = mode ? modeVisual(mode) : null;
  const Icon = visual?.icon;
  return (
    <header
      className="ll-card ll-card--sticker flex flex-col gap-2.5 overflow-hidden p-0 pb-3"
      data-status={status}
      data-family={visual?.family}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 ${
          visual ? FAMILY_CLASSES[visual.family].pair : 'bg-[var(--bg-elevated)] text-fg'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && (
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 -rotate-3 items-center justify-center rounded-xl bg-[var(--ink)] text-[var(--on-ink)] [box-shadow:var(--shadow-sticker)]"
            >
              <Icon className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="ll-display truncate text-base font-extrabold">{title}</h2>
            {topic && <p className="truncate text-xs font-semibold">{topic}</p>}
          </div>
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
              className={`rounded-xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)] px-2.5 py-1 tabular-nums font-extrabold text-fg data-[over=true]:text-[var(--state-recording)] ${
                timer.size === 'lg' ? 'text-3xl leading-none' : 'text-base'
              }`}
            >
              {formatClock(timer.seconds)}
            </span>
          )}
        </div>
      </div>
      <ol
        aria-label={t('uxPrimitives.phaseBar.stepsLabel')}
        className="flex flex-wrap items-center gap-1.5 px-3 empty:hidden"
      >
        {steps.map((step) => (
          <li
            key={step.id}
            data-state={step.state}
            aria-current={step.state === 'active' ? 'step' : undefined}
            className={STEP_CLASS}
          >
            {step.state === 'done' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
            {step.label}
            {(step.state === 'done' || step.state === 'skipped') && (
              <span className="sr-only"> {t(`uxPrimitives.${STEP_NOTE[step.state]}`)}</span>
            )}
          </li>
        ))}
      </ol>
      {(primaryAction || secondaryActions.some(Boolean)) && (
        <div className="flex flex-wrap items-center gap-2 px-3">
          {primaryAction && (
            <Button
              variant="primary"
              sticker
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
