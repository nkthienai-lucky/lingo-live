import { describe, expect, it } from 'vitest';
import { buildDailySpeakingPlan } from '../../src/core/scoring/DailySpeakingPlanner';
import {
  applyResolvedMistakes,
  findMistakeByExtractedPattern,
  isMistakeDue,
  mergeEvaluationMistakes,
  selectTopInjectedMistakes,
} from '../../src/core/scoring/MistakeBankManager';
import { compareMistakesForReview } from '../../src/core/scoring/mistakeReviewOrder';
import { EvaluationResultSchema, MistakeEntrySchema } from '../../src/core/storage/schemas';
import type { EvaluationResult, MistakeEntry, SessionRecord } from '../../src/core/storage/types';
import { resolveRetryContext } from '../../src/state/retryDrill';

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function entry(id: string, over: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id,
    language: 'en',
    category: 'grammar_tense',
    patternSummary: `pattern ${id}`,
    userUtterance: `said ${id}`,
    correctedUtterance: `fixed ${id}`,
    explanationVi: 'x',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: NOW - DAY,
    updatedAt: NOW - DAY,
    deletedAt: null,
    ...over,
  };
}

describe('Mistake Bank review order (UX-DBF-24)', () => {
  it('sorts due first, then open by occurrences, then resolved', () => {
    const list = [
      entry('resolved', {
        status: 'resolved',
        resolvedCount: 3,
        dueAt: NOW + 7 * DAY,
        occurrences: 9,
      }),
      entry('open-few', { occurrences: 1, dueAt: NOW + 3 * DAY }),
      entry('open-many', { occurrences: 5, dueAt: NOW + 3 * DAY }),
      entry('due-few', { occurrences: 1, dueAt: NOW - 1000 }),
      entry('due-many', { occurrences: 4, dueAt: NOW - 1000 }),
    ];
    const order = [...list].sort((a, b) => compareMistakesForReview(a, b, NOW)).map((m) => m.id);
    expect(order).toEqual(['due-many', 'due-few', 'open-many', 'open-few', 'resolved']);
  });

  it('puts a resolved retention check that is due ahead of non-due open entries', () => {
    const list = [
      entry('open', { dueAt: NOW + DAY }),
      entry('retention', { status: 'resolved', resolvedCount: 3, dueAt: NOW - 1 }),
    ];
    const order = [...list].sort((a, b) => compareMistakesForReview(a, b, NOW)).map((m) => m.id);
    expect(order).toEqual(['retention', 'open']);
  });
});

describe('"Not a mistake" (dismissedAt) leaves every BR-18 path (UX-DBF-29)', () => {
  const dismissed = entry('dismissed', { occurrences: 9, dismissedAt: NOW - 10 });
  const kept = entry('kept', { occurrences: 1 });

  it('is never due and never injected, with or without SRS options', () => {
    expect(isMistakeDue(dismissed, NOW)).toBe(false);
    expect(selectTopInjectedMistakes([dismissed, kept], 'en', 2).map((m) => m.id)).toEqual([
      'kept',
    ]);
    expect(
      selectTopInjectedMistakes([dismissed, kept], 'en', 2, {
        now: NOW,
        preferDueSrs: true,
        includeRetentionCheck: true,
      }).map((m) => m.id),
    ).toEqual(['kept']);
  });

  it('is not counted by the daily planner "plan-drill-mistakes" item', () => {
    const plan = buildDailySpeakingPlan({
      language: 'en',
      preferredBand: 'B1',
      sessions: [],
      mistakes: [dismissed, kept],
      phrasebook: [],
      studyPathPack: null,
      completedLessonIds: [],
      now: NOW,
    });
    expect(plan.dueMistakesCount).toBe(1);
    const drill = [plan.primary, ...plan.quickDrills].find((i) => i?.id === 'plan-drill-mistakes');
    expect(drill?.targetMistakeIds).toEqual(['kept']);
  });

  it('is not matched by Debrief retry lookups, not resolved and not re-opened by a recurrence', () => {
    expect(
      findMistakeByExtractedPattern([dismissed], 'en', 'grammar_tense', dismissed.patternSummary),
    ).toBeUndefined();
    expect(applyResolvedMistakes([dismissed], ['dismissed'], NOW)[0]!.resolvedCount).toBe(0);
    const evaluation = {
      extractedMistakes: [
        {
          category: 'grammar_tense',
          patternSummary: dismissed.patternSummary,
          userUtterance: 'again',
          correctedUtterance: 'fixed',
          explanationVi: 'x',
        },
      ],
      resolvedMistakeIds: [],
    } as unknown as EvaluationResult;
    const merged = mergeEvaluationMistakes([dismissed], evaluation, 'en', NOW);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.occurrences).toBe(9);
    expect(merged[0]!.dismissedAt).toBe(NOW - 10);
  });

  it('survives Backup/Sync parsing and stays absent on old records', () => {
    expect(MistakeEntrySchema.parse(dismissed).dismissedAt).toBe(NOW - 10);
    expect(MistakeEntrySchema.parse(kept).dismissedAt).toBeUndefined();
  });
});

describe('BR-19 is untouched: resolved only after 3 correct sessions', () => {
  it('needs three confirmations', () => {
    let list = [entry('m', { dueAt: NOW - 1 })];
    list = applyResolvedMistakes(list, ['m'], NOW);
    list = applyResolvedMistakes(list, ['m'], NOW + DAY);
    expect(list[0]!.status).toBe('open');
    list = applyResolvedMistakes(list, ['m'], NOW + 2 * DAY);
    expect(list[0]!.status).toBe('resolved');
  });
});

describe('Retry Drill level (UX-DBF-25)', () => {
  const settings = {
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
  } as const;
  function session(id: string, over: Partial<SessionRecord>): SessionRecord {
    return {
      id,
      createdAt: NOW,
      updatedAt: NOW,
      language: 'en',
      track: 'exam',
      mode: 'roleplay',
      targetBand: 'IELTS 6.5',
      modelUsed: 'm',
      scenarioId: 's',
      topicTitle: 't',
      activeSpeakingSec: 1,
      totalWordCount: 1,
      speedMetric: null,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [],
      ...over,
    };
  }

  it('prefers the session that injected or reported the mistake', () => {
    const m = entry('m1');
    const ctx = resolveRetryContext(
      m,
      [
        session('new', { createdAt: NOW, track: 'beginner', targetBand: 'A1' }),
        session('src', { createdAt: NOW - DAY, injectedMistakeIds: ['m1'], situationId: 'sit-1' }),
      ],
      settings,
    );
    expect(ctx).toEqual({ track: 'exam', targetBand: 'IELTS 6.5', situationId: 'sit-1' });
  });

  it('falls back to the latest session of that language, then settings, then nothing', () => {
    const m = entry('m1');
    expect(resolveRetryContext(m, [session('a', {})], settings)).toMatchObject({
      track: 'exam',
      targetBand: 'IELTS 6.5',
    });
    expect(resolveRetryContext(m, [], settings)).toEqual({ track: 'everyday', targetBand: 'B1' });
    expect(resolveRetryContext(entry('j', { language: 'ja' }), [], settings)).toEqual({});
  });

  it('parses an evaluation that quotes mistakes (schema sanity)', () => {
    expect(() =>
      EvaluationResultSchema.parse({
        overallBand: 'B1',
        cefrEquivalent: 'B1',
        dimensions: [],
        audioPronunciationNotesVi: '',
        upgradeLadder: [],
        extractedMistakes: [],
        resolvedMistakeIds: [],
      }),
    ).not.toThrow();
  });
});
