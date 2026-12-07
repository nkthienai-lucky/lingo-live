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

export interface DailyMinutesHistoryEntry {
  dateKey: string;
  activeMinutes: number;
  activeSec: number;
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

  const dailySec = aggregateDailyActiveSeconds(sessions);
  const todayKey = getLocalDateKeyWithOffset(nowMs, 0);
  const todayActiveSec = Math.round(dailySec.get(todayKey) ?? 0);
  const todayMinutes = Math.round((todayActiveSec / 60) * 10) / 10;
  const goalProgressPct = Math.min(
    100,
    Math.round((todayActiveSec / (safeGoalMinutes * 60)) * 100),
  );
  const streakDays = computeSpeakingStreak(sessions, nowMs);

  return {
    todayActiveSec,
    todayMinutes,
    goalMinutes: safeGoalMinutes,
    goalProgressPct,
    streakDays,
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
