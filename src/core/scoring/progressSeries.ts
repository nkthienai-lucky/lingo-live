import { getEvaluationTrustLevel } from '../../state/evaluationHelpers';
import type { SessionRecord } from '../storage/types';
import {
  computeDailyMinutesHistory,
  toLocalDateKey,
  type DailyMinutesHistoryEntry,
} from './SpeakingStreakCalculator';

/**
 * Pure series for the progress tab and history (`UX-DBF-32/35/36/40`). Only sessions graded on
 * real audio (`getEvaluationTrustLevel === 'audio'`) feed band lines and deltas: estimates and
 * local placeholders are never plotted as scores (`SPEC-SCORE-01`).
 */

export interface BandSeriesPoint {
  sessionId: string;
  createdAt: number;
  /** Numeric band for audio-graded sessions, `null` for the hollow (fallback/unscored) points. */
  band: number | null;
  audio: boolean;
  topicTitle: string;
  /** `null` for fallback sessions: shown as "—" and excluded from averages. */
  fillerCount: number | null;
}

function parseBand(raw: string | undefined): number | null {
  const n = Number.parseFloat(raw ?? '');
  return Number.isFinite(n) ? n : null;
}

function isAudioGraded(session: SessionRecord): boolean {
  return (
    getEvaluationTrustLevel(session) === 'audio' &&
    parseBand(session.evaluation?.overallBand) !== null
  );
}

/** Chronological (oldest first) points for the last `limit` live sessions. */
export function buildBandSeries(
  sessions: ReadonlyArray<SessionRecord>,
  options: { language?: string; limit?: number } = {},
): BandSeriesPoint[] {
  const { language = 'all', limit = 20 } = options;
  return sessions
    .filter((s) => s.deletedAt == null && (language === 'all' || s.language === language))
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-limit)
    .map((s) => {
      const audio = isAudioGraded(s);
      return {
        sessionId: s.id,
        createdAt: s.createdAt,
        band: audio ? parseBand(s.evaluation?.overallBand) : null,
        audio,
        topicTitle: s.topicTitle,
        fillerCount:
          s.evaluationMode === 'text_fallback'
            ? null
            : (s.evaluation?.contextualFillerCount ?? s.fillerCount ?? null),
      };
    });
}

/** Mean filler count over sessions that have a real count (fallback sessions are skipped). */
export function averageFiller(points: ReadonlyArray<BandSeriesPoint>): number | null {
  const real = points.filter((p) => p.fillerCount !== null);
  if (real.length === 0) {
    return null;
  }
  return Math.round((real.reduce((a, p) => a + (p.fillerCount ?? 0), 0) / real.length) * 10) / 10;
}

/**
 * Band change of an audio session against the previous audio session of the same language and
 * track. `null` when this session is not audio-graded or has no comparable predecessor.
 */
export function computeBandDelta(
  session: SessionRecord,
  all: ReadonlyArray<SessionRecord>,
): number | null {
  if (!isAudioGraded(session)) {
    return null;
  }
  const current = parseBand(session.evaluation?.overallBand);
  let prev: SessionRecord | null = null;
  for (const s of all) {
    if (
      s.id !== session.id &&
      s.deletedAt == null &&
      s.language === session.language &&
      s.track === session.track &&
      s.createdAt < session.createdAt &&
      isAudioGraded(s) &&
      (prev === null || s.createdAt > prev.createdAt)
    ) {
      prev = s;
    }
  }
  const before = prev ? parseBand(prev.evaluation?.overallBand) : null;
  if (current === null || before === null) {
    return null;
  }
  return Math.round((current - before) * 10) / 10;
}

export interface KpiWithDelta {
  total: number;
  previous: number;
  /** `total - previous`, rounded to 0.1. */
  delta: number;
}

export interface ProgressKpis {
  minutes: KpiWithDelta;
  goalDays: KpiWithDelta;
  sessions: KpiWithDelta;
}

function sumMinutes(days: ReadonlyArray<DailyMinutesHistoryEntry>): number {
  return Math.round(days.reduce((a, d) => a + d.activeMinutes, 0) * 10) / 10;
}

/** KPI strip values for the last 14 days with the change against the 14 days before (`UX-DBF-36`). */
export function computeProgressKpis(
  sessions: ReadonlyArray<SessionRecord>,
  goalMinutes: number,
  nowMs: number = Date.now(),
): ProgressKpis {
  const live = sessions.filter((s) => s.deletedAt == null);
  const days = computeDailyMinutesHistory(live, 28, nowMs);
  const prev = days.slice(0, 14);
  const cur = days.slice(14);
  const curStartKey = cur[0]!.dateKey;
  const prevStartKey = prev[0]!.dateKey;
  let sessionsCur = 0;
  let sessionsPrev = 0;
  for (const s of live) {
    const key = toLocalDateKey(s.endedAt ?? s.createdAt);
    if (key >= curStartKey) {
      sessionsCur += 1;
    } else if (key >= prevStartKey) {
      sessionsPrev += 1;
    }
  }
  const mk = (total: number, previous: number): KpiWithDelta => ({
    total,
    previous,
    delta: Math.round((total - previous) * 10) / 10,
  });
  const goalDays = (list: ReadonlyArray<DailyMinutesHistoryEntry>) =>
    list.filter((d) => d.activeMinutes >= goalMinutes).length;
  return {
    minutes: mk(sumMinutes(cur), sumMinutes(prev)),
    goalDays: mk(goalDays(cur), goalDays(prev)),
    sessions: mk(sessionsCur, sessionsPrev),
  };
}

export type HistoryGroupId = 'today' | 'week' | 'older';

/** Groups newest-first sessions into Hôm nay / Tuần này (last 7 days) / Cũ hơn (`UX-NAV-38`). */
export function groupSessionsByPeriod<T extends { createdAt: number }>(
  sessions: ReadonlyArray<T>,
  nowMs: number = Date.now(),
): Array<{ id: HistoryGroupId; items: T[] }> {
  const startToday = new Date(nowMs);
  startToday.setHours(0, 0, 0, 0);
  const todayMs = startToday.getTime();
  const weekMs = todayMs - 6 * 86_400_000;
  const buckets: Record<HistoryGroupId, T[]> = { today: [], week: [], older: [] };
  for (const s of sessions) {
    if (s.createdAt >= todayMs) {
      buckets.today.push(s);
    } else if (s.createdAt >= weekMs) {
      buckets.week.push(s);
    } else {
      buckets.older.push(s);
    }
  }
  return (['today', 'week', 'older'] as const)
    .filter((id) => buckets[id].length > 0)
    .map((id) => ({ id, items: buckets[id] }));
}

export type DebriefCelebration =
  | { kind: 'personalBest'; value: number; unit: string }
  | { kind: 'mistakeMastered'; count: number }
  | { kind: 'goalMet'; goalMinutes: number };

/**
 * One earned, real milestone for the Debrief (`UX-DBF-39`): a mistake that reached 3/3, the daily
 * goal crossed by this session, or a personal best pace (needs `>= 3` earlier sessions with the
 * same language and unit). Returns `null` otherwise, so ordinary sessions stay quiet.
 */
export function pickDebriefCelebration(input: {
  session: SessionRecord;
  sessions: ReadonlyArray<SessionRecord>;
  masteredMistakes: number;
  todayMinutes: number;
  sessionMinutes: number;
  goalMinutes: number;
}): DebriefCelebration | null {
  const { session, sessions, masteredMistakes, todayMinutes, sessionMinutes, goalMinutes } = input;
  if (masteredMistakes > 0) {
    return { kind: 'mistakeMastered', count: masteredMistakes };
  }
  if (todayMinutes >= goalMinutes && todayMinutes - sessionMinutes < goalMinutes) {
    return { kind: 'goalMet', goalMinutes };
  }
  if (typeof session.speedMetric === 'number') {
    const priors = sessions
      .filter(
        (s) =>
          s.id !== session.id &&
          s.deletedAt == null &&
          s.language === session.language &&
          s.speedUnit === session.speedUnit &&
          s.createdAt < session.createdAt &&
          typeof s.speedMetric === 'number',
      )
      .map((s) => s.speedMetric as number);
    if (priors.length >= 3 && session.speedMetric > Math.max(...priors)) {
      return {
        kind: 'personalBest',
        value: session.speedMetric,
        unit: session.speedUnit.toUpperCase(),
      };
    }
  }
  return null;
}
