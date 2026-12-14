import '../../../locales/lazy/drill';
import { AlertTriangle, Clock, Gauge } from 'lucide-react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { SegmentedControl } from '../ui/SegmentedControl';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseStep } from '../mode/PhaseBar';

const REFLEX_TIME_OPTIONS: ReadonlyArray<8 | 12 | 20> = [8, 12, 20];

/**
 * Lazy-loaded Stage control bar for `reflex` mode (`SPEC-P4-M4` §4.1) on the shared `PhaseBar`
 * (`UX-MODE-21/26`): `8s | 12s | 20s` limit (locked while the clock runs), reaction latency
 * (`—` before the first turn), `onTimeTurns / totalTurns`, a `waiting_question` state, and one
 * announcement only when time is up.
 */
export function ReflexStageBar() {
  const reflexState = useSessionStore((s) => s.reflexState);
  const setReflexTimeLimit = useSessionStore((s) => s.setReflexTimeLimit);

  const timeUp = Boolean(reflexState && reflexState.remainingSec === 0);
  const announcement = useTimerAnnouncer({
    phaseKey: timeUp ? 'time_up' : 'running',
    phaseLabel: timeUp ? t('uxDrill.reflex.announceTimeUp') : '',
    remainingSec: reflexState?.remainingSec ?? 0,
    milestones: [],
  });

  if (!reflexState) {
    return null;
  }

  const hasLatency = reflexState.latenciesMs.length > 0;
  const avgLatencyMs = hasLatency
    ? Math.round(
        reflexState.latenciesMs.reduce((sum, val) => sum + val, 0) / reflexState.latenciesMs.length,
      )
    : 0;
  const isLate = reflexState.lateWarning || reflexState.remainingSec === 0;
  const isUrgent = reflexState.remainingSec <= 3 || reflexState.lateWarning;
  // The clock is running only between "AI finished asking" and "answered / expired".
  const isClockRunning = reflexState.turnStartedAtMs !== null && reflexState.remainingSec > 0;
  const isWaitingQuestion = reflexState.turnStartedAtMs === null && !isLate;
  const countdownPct = Math.max(
    0,
    Math.min(
      100,
      Math.round((reflexState.remainingSec / Math.max(1, reflexState.turnTimeLimitSec)) * 100),
    ),
  );
  const steps: PhaseStep[] = [
    {
      id: 'waiting',
      label: t('uxDrill.reflex.stepWaiting'),
      state: isWaitingQuestion ? 'active' : 'done',
    },
    {
      id: 'answer',
      label: t('uxDrill.reflex.stepAnswer'),
      state: isWaitingQuestion ? 'todo' : 'active',
    },
  ];

  return (
    <section
      aria-label={t('uxDrill.reflex.title')}
      data-testid="reflex-stage-bar"
      className="flex flex-col gap-2"
    >
      <PhaseAnnouncer message={announcement} />
      <PhaseBar
        mode="reflex"
        title={t('uxDrill.reflex.title')}
        topic={t('uxDrill.reflex.subtitle')}
        steps={steps}
        status={isWaitingQuestion ? 'ready' : 'running'}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel={t('uxDrill.reflex.limitLabel')}
          size="sm"
          variant="accent"
          options={REFLEX_TIME_OPTIONS.map((sec) => ({
            value: sec,
            label: `${sec}s`,
            testId: `reflex-limit-${sec}`,
            disabled: isClockRunning,
          }))}
          value={reflexState.turnTimeLimitSec}
          onChange={(sec) => setReflexTimeLimit(sec)}
        />
        <span
          data-testid="reflex-countdown"
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-1.5 tabular-nums text-sm font-bold ${
            isUrgent
              ? 'border-[var(--state-recording)] bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
              : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
          }`}
        >
          <Clock className="h-4 w-4" aria-hidden="true" />
          <span>{reflexState.remainingSec}s</span>
        </span>
      </div>
      {isClockRunning && (
        <p className="text-xs text-[var(--text-secondary)]">{t('uxDrill.reflex.limitLocked')}</p>
      )}

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          style={{ width: `${countdownPct}%` }}
          className={`h-full rounded-full transition-all duration-200 ${
            isUrgent ? 'bg-[var(--state-recording)]' : 'bg-[var(--accent-strong)]'
          }`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span
          data-testid="reflex-avg-latency"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums font-medium text-[var(--text-primary)]"
        >
          <Gauge className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
          <span>
            {t('uxDrill.reflex.avgLatency', {
              value: hasLatency
                ? t('uxDrill.reflex.latencyMs', { ms: avgLatencyMs })
                : t('uxDrill.reflex.avgLatencyNone'),
            })}
          </span>
        </span>

        <span
          data-testid="reflex-ontime-ratio"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--tint-success-bg)] px-2.5 py-1 tabular-nums font-medium text-[var(--state-success)]"
        >
          <span>
            {t('uxDrill.reflex.onTime', {
              onTime: reflexState.onTimeTurns,
              total: reflexState.totalTurns,
            })}
          </span>
        </span>
      </div>

      <div className="flex min-h-11 items-center">
        {isLate ? (
          <div
            role="status"
            data-testid="reflex-late-notice"
            className="flex w-full items-center gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-2 text-xs font-medium text-[var(--state-waiting)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('uxDrill.reflex.lateNotice')}</span>
          </div>
        ) : (
          <p data-testid="reflex-status-note" className="text-xs text-[var(--text-secondary)]">
            {isWaitingQuestion
              ? t('uxDrill.reflex.waitingQuestion')
              : t('uxDrill.reflex.readyHint', { seconds: reflexState.turnTimeLimitSec })}
          </p>
        )}
      </div>
    </section>
  );
}

export default ReflexStageBar;
