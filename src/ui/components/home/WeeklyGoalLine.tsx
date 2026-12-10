import { useMemo } from 'react';
import {
  computeWeeklySpeakingGoal,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { formatNumber } from '../../utils/format';

/**
 * Forgiving weekly goal under today's ring (`UX-BM-14`): minutes spoken this week against five
 * days of the daily goal. Plain progress, no streak pressure and no loss wording (`UX-AV-01`).
 */
export function WeeklyGoalLine() {
  const sessions = useAppStore((s) => s.sessions);
  const goal = useAppStore(
    (s) => s.settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
  );
  const weekly = useMemo(() => computeWeeklySpeakingGoal(sessions, goal), [sessions, goal]);
  return (
    <div data-testid="home-weekly-goal" className="flex flex-col gap-1 px-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--text-secondary)]">
          {t('uxProgress.chart.weeklyTitle')}
        </span>
        <span className="tabular-nums font-semibold text-[var(--text-primary)]">
          {t('uxProgress.chart.weeklySummary', {
            minutes: formatNumber(weekly.minutes),
            target: formatNumber(weekly.targetMinutes),
          })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('uxProgress.chart.weeklyAria', { pct: weekly.pct })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={weekly.pct}
        className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          className="h-full rounded-full bg-[var(--accent-solid-bg)] transition-[width] motion-reduce:transition-none"
          style={{ width: `${weekly.pct}%` }}
        />
      </div>
    </div>
  );
}
