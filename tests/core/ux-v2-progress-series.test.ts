import { describe, expect, it } from 'vitest';
import {
  averageFiller,
  buildBandSeries,
  computeBandDelta,
  computeProgressKpis,
  groupSessionsByPeriod,
  pickDebriefCelebration,
} from '../../src/core/scoring/progressSeries';
import {
  computeSpeakingStreakSummary,
  computeWeeklySpeakingGoal,
  describeStreakContext,
} from '../../src/core/scoring/SpeakingStreakCalculator';
import type { SessionRecord } from '../../src/core/storage/types';

const NOW = new Date(2026, 11, 9, 12, 0, 0).getTime(); // Wed 2026-12-09 local
const DAY = 86_400_000;

function make(overrides: Partial<SessionRecord> & { band?: string } = {}): SessionRecord {
  const { band = '6.0', ...rest } = overrides;
  return {
    id: `s-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: NOW - DAY,
    updatedAt: NOW - DAY,
    deletedAt: null,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 'Topic',
    activeSpeakingSec: 120,
    totalWordCount: 100,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 2,
    injectedMistakeIds: [],
    turns: [],
    evaluationMode: 'multimodal_audio',
    evaluation: { overallBand: band, contextualFillerCount: 3 } as SessionRecord['evaluation'],
    ...rest,
  } as SessionRecord;
}

const fallback = (o: Partial<SessionRecord> = {}) =>
  make({
    evaluationMode: 'text_fallback',
    evaluation: { overallBand: '6.5', isLocalPlaceholder: true } as SessionRecord['evaluation'],
    ...o,
  });

describe('buildBandSeries (UX-DBF-32/35)', () => {
  it('plots only audio-graded sessions; fallback becomes a hollow point with no band', () => {
    const series = buildBandSeries([
      make({ id: 'a', createdAt: NOW - 3 * DAY, band: '5.5' }),
      fallback({ id: 'b', createdAt: NOW - 2 * DAY }),
      make({ id: 'c', createdAt: NOW - DAY, band: '6.5' }),
    ]);
    expect(series.map((p) => [p.sessionId, p.band, p.audio])).toEqual([
      ['a', 5.5, true],
      ['b', null, false],
      ['c', 6.5, true],
    ]);
  });

  it('shows filler as null for fallback sessions and excludes them from the average', () => {
    const series = buildBandSeries([
      make({ id: 'a', createdAt: NOW - 3 * DAY }),
      fallback({ id: 'b', createdAt: NOW - 2 * DAY, fillerCount: 0 }),
    ]);
    expect(series[1]!.fillerCount).toBeNull();
    expect(averageFiller(series)).toBe(3);
    expect(averageFiller([series[1]!])).toBeNull();
  });

  it('filters by language and ignores deleted sessions', () => {
    const series = buildBandSeries(
      [make({ id: 'a', language: 'ja' }), make({ id: 'b' }), make({ id: 'c', deletedAt: 1 })],
      { language: 'en' },
    );
    expect(series.map((p) => p.sessionId)).toEqual(['b']);
  });
});

describe('computeBandDelta (UX-DBF-40)', () => {
  it('compares an audio session with the previous audio session, skipping fallback ones', () => {
    const first = make({ id: 'a', createdAt: NOW - 4 * DAY, band: '5.5' });
    const mid = fallback({ id: 'b', createdAt: NOW - 3 * DAY });
    const last = make({ id: 'c', createdAt: NOW - 2 * DAY, band: '6.5' });
    expect(computeBandDelta(last, [first, mid, last])).toBe(1);
    expect(computeBandDelta(first, [first, mid, last])).toBeNull();
  });

  it('is null for non-audio sessions', () => {
    const fb = fallback({ id: 'b' });
    expect(computeBandDelta(fb, [make({ createdAt: NOW - 5 * DAY }), fb])).toBeNull();
  });
});

describe('computeProgressKpis (UX-DBF-36)', () => {
  it('returns the 14-day totals and the change vs the previous 14 days', () => {
    const sessions = [
      make({ createdAt: NOW - DAY, endedAt: NOW - DAY, activeSpeakingSec: 600 }),
      make({ createdAt: NOW - 2 * DAY, endedAt: NOW - 2 * DAY, activeSpeakingSec: 300 }),
      make({ createdAt: NOW - 20 * DAY, endedAt: NOW - 20 * DAY, activeSpeakingSec: 300 }),
    ];
    const kpi = computeProgressKpis(sessions, 10, NOW);
    expect(kpi.minutes).toEqual({ total: 15, previous: 5, delta: 10 });
    expect(kpi.goalDays).toEqual({ total: 1, previous: 0, delta: 1 });
    expect(kpi.sessions).toEqual({ total: 2, previous: 1, delta: 1 });
  });
});

describe('groupSessionsByPeriod (UX-NAV-38)', () => {
  it('splits into today / week / older and drops empty groups', () => {
    const groups = groupSessionsByPeriod(
      [{ createdAt: NOW }, { createdAt: NOW - 3 * DAY }, { createdAt: NOW - 30 * DAY }],
      NOW,
    );
    expect(groups.map((g) => [g.id, g.items.length])).toEqual([
      ['today', 1],
      ['week', 1],
      ['older', 1],
    ]);
    expect(groupSessionsByPeriod([{ createdAt: NOW - 30 * DAY }], NOW).map((g) => g.id)).toEqual([
      'older',
    ]);
  });
});

describe('weekly goal & streak context (UX-BM-14, UX-DBF-38)', () => {
  it('counts Monday-based minutes against 5 days of the daily goal', () => {
    const monday = NOW - 2 * DAY;
    const goal = computeWeeklySpeakingGoal(
      [
        make({ createdAt: monday, endedAt: monday, activeSpeakingSec: 1200 }),
        make({ createdAt: NOW - 9 * DAY, endedAt: NOW - 9 * DAY, activeSpeakingSec: 3000 }),
      ],
      10,
      NOW,
    );
    expect(goal).toMatchObject({
      minutes: 20,
      targetMinutes: 50,
      pct: 40,
      daysLeft: 5,
      activeDays: 1,
    });
  });

  it('hides the chip before any streak, then says counted or how many seconds remain', () => {
    const none = computeSpeakingStreakSummary([], 10, NOW);
    expect(describeStreakContext(none)).toEqual({ kind: 'hidden' });
    const partial = computeSpeakingStreakSummary(
      [make({ createdAt: NOW - 1000, endedAt: NOW - 1000, activeSpeakingSec: 35 })],
      10,
      NOW,
    );
    expect(describeStreakContext(partial)).toEqual({ kind: 'needMore', secondsLeft: 25 });
    const counted = computeSpeakingStreakSummary(
      [make({ createdAt: NOW - 1000, endedAt: NOW - 1000, activeSpeakingSec: 90 })],
      10,
      NOW,
    );
    expect(describeStreakContext(counted)).toEqual({ kind: 'counted', day: 1 });
  });
});

describe('pickDebriefCelebration (UX-DBF-39)', () => {
  const base = { masteredMistakes: 0, todayMinutes: 3, sessionMinutes: 3, goalMinutes: 10 };

  it('stays quiet for an ordinary session', () => {
    const s = make({ id: 'now', createdAt: NOW });
    expect(pickDebriefCelebration({ ...base, session: s, sessions: [s] })).toBeNull();
  });

  it('celebrates a mistake reaching 3/3 first', () => {
    const s = make({ id: 'now', createdAt: NOW });
    expect(
      pickDebriefCelebration({ ...base, session: s, sessions: [s], masteredMistakes: 2 }),
    ).toEqual({
      kind: 'mistakeMastered',
      count: 2,
    });
  });

  it('celebrates crossing the daily goal only in the session that crosses it', () => {
    const s = make({ id: 'now', createdAt: NOW });
    expect(
      pickDebriefCelebration({
        ...base,
        session: s,
        sessions: [s],
        todayMinutes: 11,
        sessionMinutes: 4,
      }),
    ).toEqual({ kind: 'goalMet', goalMinutes: 10 });
    expect(
      pickDebriefCelebration({
        ...base,
        session: s,
        sessions: [s],
        todayMinutes: 14,
        sessionMinutes: 2,
      }),
    ).toBeNull();
  });

  it('needs 3 earlier sessions before calling a pace a personal best', () => {
    const priors = [1, 2, 3].map((i) =>
      make({ id: `p${i}`, createdAt: NOW - i * DAY, speedMetric: 90 + i }),
    );
    const fast = make({ id: 'now', createdAt: NOW, speedMetric: 140 });
    expect(pickDebriefCelebration({ ...base, session: fast, sessions: [...priors, fast] })).toEqual(
      {
        kind: 'personalBest',
        value: 140,
        unit: 'WPM',
      },
    );
    expect(
      pickDebriefCelebration({ ...base, session: fast, sessions: [priors[0]!, fast] }),
    ).toBeNull();
  });
});
