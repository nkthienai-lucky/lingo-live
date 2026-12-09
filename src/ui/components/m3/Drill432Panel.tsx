import { Clock, Flame, Play, SkipForward, Target } from 'lucide-react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { formatSpeedUnit } from '../../utils/languageHelpers';

/**
 * Lazy-loaded control panel for `4-3-2 Fluency Drill` (`180s -> 120s -> 90s`, `FR-16`, `TC-47`):
 * tracks round countdown, displays `<= 2` concise inter-round tips, and triggers Round 2/3 start.
 */
export default function Drill432Panel() {
  const drill432State = useSessionStore((s) => s.drill432State);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const completeDrill432Round = useSessionStore((s) => s.completeDrill432Round);
  const startNextDrill432Round = useSessionStore((s) => s.startNextDrill432Round);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  if (!drill432State) {
    return null;
  }

  const roundTotalSec = Math.max(1, drill432State.roundSeconds);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((drill432State.remainingSec / roundTotalSec) * 100)),
  );

  const priorRoundsWithSpeed = drill432State.rounds.filter(
    (r) =>
      r.roundIndex < drill432State.roundIndex &&
      typeof r.speedMetric === 'number' &&
      Number.isFinite(r.speedMetric),
  );
  const bestPriorRound = priorRoundsWithSpeed.reduce<(typeof priorRoundsWithSpeed)[number] | null>(
    (best, r) => {
      if (!best || (r.speedMetric ?? 0) > (best.speedMetric ?? 0)) {
        return r;
      }
      return best;
    },
    null,
  );
  const targetSpeedToBeat =
    drill432State.roundIndex >= 2 && bestPriorRound?.speedMetric != null
      ? {
          value: bestPriorRound.speedMetric,
          unit: formatSpeedUnit(languageRegistry, activeLanguage, bestPriorRound.speedUnit),
          fromRound: bestPriorRound.roundIndex,
        }
      : null;

  return (
    <section
      aria-label={t('components.drill432Panel.title')}
      data-testid="drill432-panel"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
          <Flame className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />
          <div className="flex flex-col">
            <span
              data-testid="drill432-round-badge"
              className="tabular-nums text-sm font-bold text-[var(--text-primary)]"
            >
              {t('components.drill432Panel.roundHeading', {
                round: drill432State.roundIndex,
                seconds: drill432State.roundSeconds,
              })}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {drill432State.phase === 'inter_round_tip'
                ? t('components.drill432Panel.tipLoading')
                : drill432State.phase === 'ready_next'
                  ? t('components.drill432Panel.readyNextNote', {
                      nextRound: drill432State.roundIndex + 1,
                    })
                  : t('components.drill432Panel.speakingNote')}
            </span>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
          <span
            data-testid="drill432-clock"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 tabular-nums text-sm font-bold text-[var(--text-primary)]"
          >
            <Clock className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            {formatClock(drill432State.remainingSec)}
          </span>

          {drill432State.phase === 'speaking' && (
            <button
              type="button"
              data-testid="drill432-complete-round-btn"
              onClick={() => {
                void completeDrill432Round();
              }}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>{t('components.drill432Panel.finishRoundBtn')}</span>
            </button>
          )}

          {drill432State.phase === 'ready_next' && (
            <button
              type="button"
              data-testid="drill432-next-round-btn"
              onClick={() => startNextDrill432Round()}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>
                {t('components.drill432Panel.startNextBtn', {
                  nextRound: drill432State.roundIndex + 1,
                })}
              </span>
            </button>
          )}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full rounded-full bg-[var(--state-waiting)] transition-all duration-300"
        />
      </div>

      {targetSpeedToBeat && (
        <div
          data-testid="drill432-target-speed"
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--state-success)]"
        >
          <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            Mục tiêu vượt Vòng {targetSpeedToBeat.fromRound}: &gt; {targetSpeedToBeat.value}{' '}
            {targetSpeedToBeat.unit}
          </span>
        </div>
      )}

      {drill432State.currentTips.length > 0 && (
        <ul
          data-testid="drill432-tips"
          className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
        >
          {drill432State.currentTips.map((tip, idx) => (
            <li key={idx}>• {tip}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
