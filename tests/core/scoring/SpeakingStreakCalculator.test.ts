import { describe, expect, it } from 'vitest';
import {
  MIN_STREAK_DAY_ACTIVE_SEC,
  computeDailyMinutesHistory,
  computeSpeakingDailySummary,
  computeSpeakingStreak,
  computeSpeakingStreakSummary,
  toLocalDateKey,
} from '../../../src/core/scoring/SpeakingStreakCalculator';
import type { SessionRecord } from '../../../src/core/storage/types';

function makeLocalSession(
  id: string,
  localYear: number,
  localMonth1Based: number,
  localDay: number,
  activeSpeakingSec: number,
  overrides: Partial<SessionRecord> = {},
): SessionRecord {
  const ts = new Date(localYear, localMonth1Based - 1, localDay, 10, 30, 0, 0).getTime();
  return {
    id,
    createdAt: ts,
    updatedAt: ts,
    endedAt: ts,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'gemini-3.8-live',
    scenarioId: 'en-b1-001',
    topicTitle: 'Topic',
    activeSpeakingSec,
    totalWordCount: 50,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
    ...overrides,
  };
}

describe('SpeakingStreakCalculator', () => {
  const nowMs = new Date(2026, 11, 7, 15, 0, 0, 0).getTime(); // 2026-12-07 local

  it('requires >= 60s total activeSpeakingSec per calendar day to qualify for streak', () => {
    expect(MIN_STREAK_DAY_ACTIVE_SEC).toBe(60);

    // 59s today + 60s yesterday -> streak is 1 (yesterday), today does not qualify yet
    const sessions = [
      makeLocalSession('today-short-1', 2026, 12, 7, 30),
      makeLocalSession('today-short-2', 2026, 12, 7, 29),
      makeLocalSession('yesterday-ok', 2026, 12, 6, 60),
    ];
    expect(computeSpeakingStreak(sessions, nowMs)).toBe(1);

    // Adding 1 more second today brings today total to 60s -> streak becomes 2
    sessions.push(makeLocalSession('today-short-3', 2026, 12, 7, 1));
    expect(computeSpeakingStreak(sessions, nowMs)).toBe(2);
  });

  it('excludes soft-deleted sessions and stops streak on missed days', () => {
    const sessions = [
      makeLocalSession('d7', 2026, 12, 7, 120),
      makeLocalSession('d6', 2026, 12, 6, 90),
      makeLocalSession('d5-deleted', 2026, 12, 5, 300, { deletedAt: nowMs }),
      makeLocalSession('d4', 2026, 12, 4, 180),
    ];

    expect(computeSpeakingStreak(sessions, nowMs)).toBe(2);
  });

  it('returns 0 streak when neither today nor yesterday reached 60s', () => {
    const sessions = [
      makeLocalSession('d5', 2026, 12, 5, 240),
      makeLocalSession('d6-too-short', 2026, 12, 6, 45),
    ];
    expect(computeSpeakingStreak(sessions, nowMs)).toBe(0);
  });

  it('computes daily summary minutes, goal progress capped at 100%, and streakDays', () => {
    const sessions = [
      makeLocalSession('t1', 2026, 12, 7, 210),
      makeLocalSession('t2', 2026, 12, 7, 240),
      makeLocalSession('y1', 2026, 12, 6, 180),
    ];

    const summary = computeSpeakingDailySummary(sessions, 10, nowMs);
    expect(summary).toEqual({
      todayActiveSec: 450,
      todayMinutes: 7.5,
      goalMinutes: 10,
      goalProgressPct: 75,
      streakDays: 2,
    });

    const capped = computeSpeakingDailySummary(
      [makeLocalSession('long', 2026, 12, 7, 1500)],
      15,
      nowMs,
    );
    expect(capped.goalProgressPct).toBe(100);
  });

  it('returns 14-day ascending daily minutes history', () => {
    const sessions = [
      makeLocalSession('old', 2026, 11, 20, 300), // outside 14-day window
      makeLocalSession('d-13', 2026, 11, 24, 90),
      makeLocalSession('d-0', 2026, 12, 7, 300),
    ];

    const history = computeDailyMinutesHistory(sessions, 14, nowMs);
    expect(history).toHaveLength(14);
    expect(history[0]).toEqual({
      dateKey: toLocalDateKey(new Date(2026, 10, 24, 12).getTime()),
      activeMinutes: 1.5,
      activeSec: 90,
    });
    expect(history[13]).toEqual({
      dateKey: toLocalDateKey(nowMs),
      activeMinutes: 5,
      activeSec: 300,
    });
  });

  it('computes 7-day strip and Streak Freeze preservation across a single missed day after 7 consecutive days', () => {
    // 7 consecutive streak days Nov 29..Dec 5 (earns 1 freeze), miss Dec 6, active Dec 7 -> 8-day streak preserved!
    const sessions = [
      makeLocalSession('s1', 2026, 11, 29, 90),
      makeLocalSession('s2', 2026, 11, 30, 90),
      makeLocalSession('s3', 2026, 12, 1, 90),
      makeLocalSession('s4', 2026, 12, 2, 90),
      makeLocalSession('s5', 2026, 12, 3, 90),
      makeLocalSession('s6', 2026, 12, 4, 90),
      makeLocalSession('s7', 2026, 12, 5, 90),
      makeLocalSession('s8', 2026, 12, 7, 120),
    ];
    const summary = computeSpeakingStreakSummary(sessions, 10, nowMs);
    expect(summary.last7Days).toHaveLength(7);
    expect(summary.streakFreezeUsed).toBe(true);
    expect(summary.streakDays).toBe(8);
    expect(summary.longestStreakDays).toBe(8);
  });
});
