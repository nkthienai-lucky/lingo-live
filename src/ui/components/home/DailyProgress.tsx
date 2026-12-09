import { Check, Flame, ShieldCheck } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import {
  computeSpeakingDailySummary,
  computeSpeakingStreakSummary,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { Card } from '../ui/Card';
import { SegmentedControl } from '../ui/SegmentedControl';

const GOAL_MINUTES_OPTIONS = [5, 10, 15, 20, 30] as const;
const RING_RADIUS = 19;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Today's goal ring with the streak and 7-day strip. The goal picker lives in a popover opened by
 * the ring (`UX-NAV-21`); the streak is hidden until the first session (`UX-NAV-51`).
 */
export function DailyProgress({ showStreak }: { showStreak: boolean }) {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const setDailySpeakingGoal = useAppStore((s) => s.setDailySpeakingGoal);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerId = useId();

  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;
  const summary = useMemo(
    () => computeSpeakingDailySummary(sessions, goalMinutes),
    [sessions, goalMinutes],
  );
  const streak = useMemo(
    () => computeSpeakingStreakSummary(sessions, goalMinutes),
    [sessions, goalMinutes],
  );
  const ringOffset =
    RING_CIRCUMFERENCE - (Math.min(100, summary.goalProgressPct) / 100) * RING_CIRCUMFERENCE;
  const metToday = summary.todayActiveSec >= 60;

  return (
    <Card
      as="section"
      data-testid="home-daily-progress"
      className="flex flex-col gap-3 p-3.5 sm:p-4"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-testid="home-goal-toggle"
          aria-expanded={isPickerOpen}
          aria-controls={pickerId}
          aria-label={t('uxHome.goal.toggle', {
            done: summary.todayMinutes,
            goal: summary.goalMinutes,
          })}
          onClick={() => setIsPickerOpen((open) => !open)}
          className="lingo-press lingo-focusable relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full"
        >
          <svg className="h-14 w-14 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
            <circle
              cx="24"
              cy="24"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--border-subtle)"
              strokeOpacity="0.65"
              strokeWidth="4"
            />
            <circle
              cx="24"
              cy="24"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--accent-solid-bg)"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={ringOffset}
              className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
            />
          </svg>
          <span
            data-testid="daily-goal-pct"
            className="absolute text-xs font-bold tabular-nums text-[var(--text-primary)]"
          >
            {summary.goalProgressPct}%
          </span>
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {t('uxHome.goal.title')}
          </p>
          <p
            data-testid="daily-goal-summary"
            className="text-base font-bold tabular-nums text-[var(--text-primary)]"
          >
            {t('uxHome.goal.summary', { done: summary.todayMinutes, goal: summary.goalMinutes })}
          </p>
          {showStreak && (
            <p className="text-xs text-[var(--text-secondary)]">
              {metToday
                ? t('uxHome.goal.streakReached')
                : t('uxHome.goal.streakRemaining', {
                    seconds: Math.max(0, 60 - summary.todayActiveSec),
                  })}
            </p>
          )}
        </div>

        {showStreak && (
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                metToday
                  ? 'border-[var(--state-waiting)]/35 bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                  : 'border-[var(--border-chip)] text-[var(--text-secondary)]'
              }`}
            >
              <Flame
                className="h-3.5 w-3.5 shrink-0 text-[var(--state-waiting)]"
                aria-hidden="true"
              />
              <span
                data-testid="speaking-streak-count"
                className="font-bold tabular-nums text-[var(--text-primary)]"
              >
                {t('uxHome.goal.streakDays', { count: streak.streakDays })}
              </span>
              <span>{t('uxHome.goal.streakRule')}</span>
            </span>
            {(streak.streakFreezesEarned > 0 || streak.streakFreezeUsed) && (
              <span
                data-testid="streak-freeze-pill"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-chip)] bg-[var(--tint-ai-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-ai-speaking)]"
              >
                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                {streak.streakFreezeUsed
                  ? t('uxHome.goal.freezeUsed')
                  : t('uxHome.goal.freezeCount', { count: streak.streakFreezesEarned })}
              </span>
            )}
          </div>
        )}
      </div>

      {isPickerOpen && (
        <div
          id={pickerId}
          className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3"
        >
          <SegmentedControl
            ariaLabel={t('uxHome.goal.pickerLabel')}
            variant="accent"
            size="sm"
            className="tabular-nums"
            value={goalMinutes}
            onChange={(minutes) => {
              void setDailySpeakingGoal(minutes);
            }}
            options={GOAL_MINUTES_OPTIONS.map((minutes) => ({
              value: minutes,
              label: t('uxHome.goal.option', { minutes }),
              ariaLabel: t('uxHome.goal.optionLabel', { minutes }),
            }))}
          />
        </div>
      )}

      {showStreak && (
        <div
          data-testid="streak-7d-strip"
          aria-label={t('uxHome.goal.weekLabel')}
          role="group"
          className="flex items-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2.5"
        >
          {streak.last7Days.map((day, idx, all) => {
            const isToday = idx === all.length - 1;
            return (
              <span
                key={day.dateKey}
                title={`${day.dayLabelVi} (${day.dateKey})`}
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${
                  day.metStreak
                    ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                    : day.frozen
                      ? 'border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                      : isToday
                        ? 'border-[var(--accent-text)]/65 text-[var(--text-primary)]'
                        : 'border-[var(--border-chip)] text-[var(--text-secondary)]'
                }`}
              >
                {day.metStreak ? (
                  <Check className="h-3 w-3" aria-hidden="true" />
                ) : day.frozen ? (
                  '❄'
                ) : (
                  day.dayLabelVi
                )}
              </span>
            );
          })}
        </div>
      )}
    </Card>
  );
}
