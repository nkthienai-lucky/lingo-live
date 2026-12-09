import type { SessionRecord } from '../storage/types';

export const MIN_STREAK_DAY_ACTIVE_SEC = 60;
export const DEFAULT_DAILY_SPEAKING_GOAL_MINUTES = 10;

export interface SpeakingDailySummary {
  todayActiveSec: number;
  todayMinutes: number;
  goalMinutes: number;
  goalProgressPct: number;
  streakDays: number;
}

export interface SpeakingStreakDayEntry {
  dateKey: string;
  dayLabelVi: string;
  activeSec: number;
  metStreak: boolean;
  frozen: boolean;
}

export interface SpeakingStreakSummary {
  streakDays: number;
  todayActiveSec: number;
  goalMinutes: number;
  goalMet: boolean;
  streakMetToday: boolean;
  todayDateKey: string;
  longestStreakDays: number;
  streakFreezesEarned: number;
  streakFreezeUsed: boolean;
  last7Days: SpeakingStreakDayEntry[];
}

export interface DailyMinutesHistoryEntry {
  dateKey: string;
  activeMinutes: number;
  activeSec: number;
}

const VI_DAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
const ONE_DAY_MS = 86_400_000;
const MAX_STREAK_FREEZES = 2;

function toDayIndex(dateKey: string): number {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return Math.round(Date.UTC(y, m - 1, d) / ONE_DAY_MS);
}

function fromDayIndex(dayIndex: number): string {
  return new Date(dayIndex * ONE_DAY_MS).toISOString().slice(0, 10);
}

/** Formats a local-timezone calendar date (`YYYY-MM-DD`) from a millisecond timestamp. */
export function toLocalDateKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLocalDateKeyWithOffset(nowMs: number, daysBack: number): string {
  const base = new Date(nowMs);
  const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() - daysBack);
  return toLocalDateKey(shifted.getTime());
}

function aggregateDailyActiveSeconds(sessions: SessionRecord[]): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const session of sessions) {
    if (session.deletedAt != null) {
      continue;
    }
    const sec = session.activeSpeakingSec;
    if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) {
      continue;
    }
    const ts = session.endedAt ?? session.createdAt;
    if (typeof ts !== 'number' || !Number.isFinite(ts)) {
      continue;
    }
    const key = toLocalDateKey(ts);
    byDay.set(key, (byDay.get(key) ?? 0) + sec);
  }
  return byDay;
}

/**
 * Computes consecutive qualifying days (`total activeSpeakingSec >= 60s` per local calendar day)
 * ending today or yesterday (`SPEC-P4-M4` §3.2).
 */
export function computeSpeakingStreak(
  sessions: SessionRecord[],
  nowMs: number = Date.now(),
): number {
  const dailySec = aggregateDailyActiveSeconds(sessions);
  const todayKey = getLocalDateKeyWithOffset(nowMs, 0);
  const yesterdayKey = getLocalDateKeyWithOffset(nowMs, 1);

  let offset: number;
  if ((dailySec.get(todayKey) ?? 0) >= MIN_STREAK_DAY_ACTIVE_SEC) {
    offset = 0;
  } else if ((dailySec.get(yesterdayKey) ?? 0) >= MIN_STREAK_DAY_ACTIVE_SEC) {
    offset = 1;
  } else {
    return 0;
  }

  let streak = 0;
  while (true) {
    const key = getLocalDateKeyWithOffset(nowMs, offset);
    if ((dailySec.get(key) ?? 0) < MIN_STREAK_DAY_ACTIVE_SEC) {
      break;
    }
    streak += 1;
    offset += 1;
  }
  return streak;
}

/**
 * Computes today's speaking time, goal progress percentage, and active day streak
 * from local session records (`SPEC-P4-M4` §3.2).
 */
export function computeSpeakingDailySummary(
  sessions: SessionRecord[],
  goalMinutes: number = DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
  nowMs: number = Date.now(),
): SpeakingDailySummary {
  const safeGoalMinutes =
    typeof goalMinutes === 'number' && Number.isFinite(goalMinutes) && goalMinutes > 0
      ? goalMinutes
      : DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;

  const summary = computeSpeakingStreakSummary(sessions, safeGoalMinutes, nowMs);

  return {
    todayActiveSec: summary.todayActiveSec,
    todayMinutes: Math.round((summary.todayActiveSec / 60) * 10) / 10,
    goalMinutes: safeGoalMinutes,
    goalProgressPct: Math.min(
      100,
      Math.round((summary.todayActiveSec / (safeGoalMinutes * 60)) * 100),
    ),
    streakDays: summary.streakDays,
  };
}

/**
 * Returns chronological (`oldest -> today`) daily speaking totals over the last `days` calendar days
 * (default `14` days) for `SpeakingProgressChart`.
 */
export function computeDailyMinutesHistory(
  sessions: SessionRecord[],
  days: number = 14,
  nowMs: number = Date.now(),
): DailyMinutesHistoryEntry[] {
  const safeDays = Number.isFinite(days) && days >= 1 ? Math.floor(days) : 14;
  const dailySec = aggregateDailyActiveSeconds(sessions);
  const history: DailyMinutesHistoryEntry[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const dateKey = getLocalDateKeyWithOffset(nowMs, offset);
    const activeSec = Math.round(dailySec.get(dateKey) ?? 0);
    const activeMinutes = Math.round((activeSec / 60) * 10) / 10;
    history.push({ dateKey, activeMinutes, activeSec });
  }

  return history;
}

/**
 * Computes extended streak analytics including `longestStreakDays`, `streakFreezesEarned`
 * (1 per 7 consecutive active days, max 2 banked), grace preservation of 1 missed day
 * between two active `>=60s` days, and the 7-day chronological `last7Days` strip.
 */
export function computeSpeakingStreakSummary(
  sessions: SessionRecord[],
  goalMinutes: number = DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
  nowMs: number = Date.now(),
): SpeakingStreakSummary {
  const safeGoalMinutes =
    typeof goalMinutes === 'number' && Number.isFinite(goalMinutes) && goalMinutes > 0
      ? goalMinutes
      : DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;

  const dailySec = aggregateDailyActiveSeconds(sessions);
  const todayDateKey = getLocalDateKeyWithOffset(nowMs, 0);
  const todayIndex = toDayIndex(todayDateKey);
  const todayActiveSec = Math.round(dailySec.get(todayDateKey) ?? 0);
  const goalMet = todayActiveSec >= safeGoalMinutes * 60;
  const streakMetToday = todayActiveSec >= MIN_STREAK_DAY_ACTIVE_SEC;

  const activeDayIndices = Array.from(dailySec.entries())
    .filter(([, sec]) => sec >= MIN_STREAK_DAY_ACTIVE_SEC)
    .map(([key]) => toDayIndex(key))
    .filter((idx) => idx <= todayIndex)
    .sort((a, b) => a - b);

  let currentStreak = 0;
  let longestStreakDays = 0;
  let consecutiveForFreeze = 0;
  let freezesBanked = 0;
  const frozenDayIndices = new Set<number>();
  let prevActiveIndex: number | null = null;

  for (const idx of activeDayIndices) {
    if (prevActiveIndex === null) {
      currentStreak = 1;
      consecutiveForFreeze = 1;
    } else if (idx - prevActiveIndex === 1) {
      currentStreak += 1;
      consecutiveForFreeze += 1;
      if (consecutiveForFreeze % 7 === 0) {
        freezesBanked = Math.min(MAX_STREAK_FREEZES, freezesBanked + 1);
      }
    } else if (idx - prevActiveIndex === 2 && freezesBanked >= 1) {
      freezesBanked -= 1;
      frozenDayIndices.add(idx - 1);
      currentStreak += 1;
      consecutiveForFreeze = 1;
    } else {
      currentStreak = 1;
      consecutiveForFreeze = 1;
    }
    if (currentStreak > longestStreakDays) {
      longestStreakDays = currentStreak;
    }
    prevActiveIndex = idx;
  }

  const isStreakAlive = prevActiveIndex !== null && todayIndex - prevActiveIndex <= 1;
  const streakDays = isStreakAlive ? currentStreak : 0;
  const yesterdayFrozen = frozenDayIndices.has(todayIndex - 1);
  const streakFreezeUsed = isStreakAlive && yesterdayFrozen;

  const last7Days: SpeakingStreakDayEntry[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dayIdx = todayIndex - offset;
    const dateKey = fromDayIndex(dayIdx);
    const activeSec = Math.round(dailySec.get(dateKey) ?? 0);
    const dayLabelVi = VI_DAY_LABELS[new Date(dayIdx * ONE_DAY_MS).getUTCDay()]!;
    last7Days.push({
      dateKey,
      dayLabelVi,
      activeSec,
      metStreak: activeSec >= MIN_STREAK_DAY_ACTIVE_SEC,
      frozen: frozenDayIndices.has(dayIdx),
    });
  }

  return {
    streakDays,
    todayActiveSec,
    goalMinutes: safeGoalMinutes,
    goalMet,
    streakMetToday,
    todayDateKey,
    longestStreakDays,
    streakFreezesEarned: freezesBanked,
    streakFreezeUsed,
    last7Days,
  };
}

/** Active days per week the weekly minutes target assumes (forgiving: 2 rest days, `UX-BM-14`). */
export const WEEKLY_GOAL_ACTIVE_DAYS = 5;

export interface WeeklySpeakingGoal {
  /** Active speaking minutes since Monday 00:00 (local time). */
  minutes: number;
  targetMinutes: number;
  /** `0..100`, capped; reaching it is never required to keep a streak. */
  pct: number;
  /** Calendar days left this week including today (`1..7`). */
  daysLeft: number;
  /** Days this week with `>= 60s` of speaking. */
  activeDays: number;
}

/**
 * Forgiving weekly minutes goal (`UX-BM-14`): `dailyGoal * 5` minutes per Monday-based week, so a
 * learner can rest two days and still finish. It is a progress readout, never a loss mechanic.
 */
export function computeWeeklySpeakingGoal(
  sessions: SessionRecord[],
  dailyGoalMinutes: number = DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
  nowMs: number = Date.now(),
): WeeklySpeakingGoal {
  const safeDaily =
    Number.isFinite(dailyGoalMinutes) && dailyGoalMinutes > 0
      ? dailyGoalMinutes
      : DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;
  const dailySec = aggregateDailyActiveSeconds(sessions);
  const sinceMonday = (new Date(nowMs).getDay() + 6) % 7;
  let totalSec = 0;
  let activeDays = 0;
  for (let back = sinceMonday; back >= 0; back -= 1) {
    const sec = dailySec.get(getLocalDateKeyWithOffset(nowMs, back)) ?? 0;
    totalSec += sec;
    if (sec >= MIN_STREAK_DAY_ACTIVE_SEC) {
      activeDays += 1;
    }
  }
  const targetMinutes = safeDaily * WEEKLY_GOAL_ACTIVE_DAYS;
  const minutes = Math.round((totalSec / 60) * 10) / 10;
  return {
    minutes,
    targetMinutes,
    pct: Math.min(100, Math.round((minutes / targetMinutes) * 100)),
    daysLeft: 7 - sinceMonday,
    activeDays,
  };
}

export type StreakContext =
  { kind: 'hidden' } | { kind: 'counted'; day: number } | { kind: 'needMore'; secondsLeft: number };

/**
 * Context-aware streak chip (`UX-DBF-38`): hidden before the first qualifying day, "counted today"
 * once `>= 60s` is reached, otherwise how many seconds are still needed. Wording stays neutral —
 * no loss framing (`UX-AV-01`).
 */
export function describeStreakContext(summary: SpeakingStreakSummary): StreakContext {
  if (summary.streakMetToday) {
    return { kind: 'counted', day: Math.max(1, summary.streakDays) };
  }
  if (summary.longestStreakDays === 0 && summary.todayActiveSec === 0) {
    return { kind: 'hidden' };
  }
  return {
    kind: 'needMore',
    secondsLeft: Math.max(0, MIN_STREAK_DAY_ACTIVE_SEC - summary.todayActiveSec),
  };
}
