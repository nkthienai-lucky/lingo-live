import { describe, it, expect } from 'vitest';
import {
  isPhonologicalMistakeCategory,
  mergeEvaluationMistakes,
  selectTopInjectedMistakes,
} from '../../../src/core/scoring/MistakeBankManager';
import type { EvaluationResult, MistakeEntry } from '../../../src/core/storage/types';

function makeMistake(overrides: Partial<MistakeEntry> & { id: string }): MistakeEntry {
  return {
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Past tense -ed endings',
    userUtterance: 'Yesterday I go to office',
    correctedUtterance: 'Yesterday I went to the office',
    explanationVi: 'Dùng thì quá khứ đơn cho sự việc đã xảy ra.',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeEvalResult(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    overallBand: 'B1',
    cefrEquivalent: 'B1',
    dimensions: [{ key: 'FC', labelVi: 'Độ trôi chảy', score: 6, maxScore: 9 }],
    audioPronunciationNotesVi: 'Phát âm rõ.',
    contextualFillerCount: 1,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
    ...overrides,
  };
}

describe('MistakeBankManager', () => {
  describe('selectTopInjectedMistakes (TC-21, BR-18)', () => {
    it('selects strictly top 2 open non-deleted mistakes for the target language by occurrences desc', () => {
      const mistakes: MistakeEntry[] = [
        makeMistake({
          id: 'm-low',
          occurrences: 2,
          patternSummary: 'Article a/the omission',
          lastSeenAt: 1_700_000_005_000,
        }),
        makeMistake({
          id: 'm-top-2',
          occurrences: 7,
          patternSummary: 'Final /s/ plural ending',
          lastSeenAt: 1_700_000_002_000,
        }),
        makeMistake({
          id: 'm-mid',
          occurrences: 4,
          patternSummary: 'Preposition in/on/at',
          lastSeenAt: 1_700_000_004_000,
        }),
        makeMistake({
          id: 'm-top-1',
          occurrences: 9,
          patternSummary: 'Past tense -ed endings',
          lastSeenAt: 1_700_000_001_000,
        }),
        makeMistake({
          id: 'm-resolved',
          occurrences: 20,
          status: 'resolved',
          resolvedCount: 3,
          patternSummary: 'Already resolved mistake',
        }),
        makeMistake({
          id: 'm-deleted',
          occurrences: 25,
          deletedAt: 1_700_000_009_000,
          patternSummary: 'Deleted mistake',
        }),
        makeMistake({
          id: 'm-zh',
          language: 'zh',
          category: 'tone',
          occurrences: 15,
          patternSummary: '3rd tone sandhi',
        }),
      ];

      const selected = selectTopInjectedMistakes(mistakes, 'en');
      expect(selected).toHaveLength(2);
      expect(selected.map((m) => m.id)).toEqual(['m-top-1', 'm-top-2']);
    });

    it('breaks ties by lastSeenAt desc and respects explicit limit', () => {
      const mistakes: MistakeEntry[] = [
        makeMistake({ id: 'older', occurrences: 5, lastSeenAt: 1_000 }),
        makeMistake({ id: 'newer', occurrences: 5, lastSeenAt: 2_000 }),
      ];

      expect(selectTopInjectedMistakes(mistakes, 'en').map((m) => m.id)).toEqual([
        'newer',
        'older',
      ]);
      expect(selectTopInjectedMistakes(mistakes, 'en', 1).map((m) => m.id)).toEqual(['newer']);
      expect(selectTopInjectedMistakes(mistakes, 'en', 0)).toEqual([]);
    });
  });

  describe('mergeEvaluationMistakes (TC-22, BR-19)', () => {
    it('increments occurrences on matching normalized category + patternSummary and creates new open entries', () => {
      const existing: MistakeEntry[] = [
        makeMistake({
          id: 'm1',
          category: 'ending_sound',
          patternSummary: 'Final /t/ and /d/ dropped',
          occurrences: 2,
          lastSeenAt: 1_000,
          updatedAt: 1_000,
        }),
      ];

      const evalResult = makeEvalResult({
        extractedMistakes: [
          {
            category: 'ending_sound',
            patternSummary: '  final /t/   and /d/ dropped ',
            userUtterance: 'I work yesterday',
            correctedUtterance: 'I worked yesterday',
            explanationVi: 'Cần bật âm cuối /t/.',
          },
          {
            category: 'word_choice',
            patternSummary: 'Make vs do collocation',
            userUtterance: 'I make my homework',
            correctedUtterance: 'I do my homework',
            explanationVi: 'Dùng do homework.',
          },
        ],
      });

      const now = 5_000;
      const merged = mergeEvaluationMistakes(existing, evalResult, 'en', now);

      // Pure function: original array untouched
      expect(existing[0].occurrences).toBe(2);
      expect(merged).toHaveLength(2);

      const updated = merged.find((m) => m.id === 'm1');
      expect(updated).toBeDefined();
      expect(updated?.occurrences).toBe(3);
      expect(updated?.lastSeenAt).toBe(now);
      expect(updated?.updatedAt).toBe(now);
      expect(updated?.correctedUtterance).toBe('I worked yesterday');

      const created = merged.find((m) => m.id !== 'm1');
      expect(created).toBeDefined();
      expect(created?.language).toBe('en');
      expect(created?.category).toBe('word_choice');
      expect(created?.patternSummary).toBe('Make vs do collocation');
      expect(created?.occurrences).toBe(1);
      expect(created?.resolvedCount).toBe(0);
      expect(created?.status).toBe('open');
      expect(created?.lastSeenAt).toBe(now);
      expect(created?.updatedAt).toBe(now);
    });

    it('increments resolvedCount across 3 evaluations and transitions status to resolved at >= 3 (TC-22)', () => {
      const initial: MistakeEntry[] = [
        makeMistake({
          id: 'm-target',
          occurrences: 4,
          resolvedCount: 0,
          status: 'open',
          updatedAt: 1_000,
        }),
      ];

      // Evaluation 1: resolvedCount -> 1 (still open)
      const after1 = mergeEvaluationMistakes(
        initial,
        makeEvalResult({ resolvedMistakeIds: ['m-target', 'm-target'] }),
        'en',
        2_000,
      );
      expect(after1[0].resolvedCount).toBe(1);
      expect(after1[0].status).toBe('open');
      expect(after1[0].updatedAt).toBe(2_000);

      // Evaluation 2: resolvedCount -> 2 (still open)
      const after2 = mergeEvaluationMistakes(
        after1,
        makeEvalResult({ resolvedMistakeIds: ['m-target'] }),
        'en',
        3_000,
      );
      expect(after2[0].resolvedCount).toBe(2);
      expect(after2[0].status).toBe('open');
      expect(after2[0].updatedAt).toBe(3_000);

      // Evaluation 3: resolvedCount -> 3 -> status = 'resolved'
      const after3 = mergeEvaluationMistakes(
        after2,
        makeEvalResult({ resolvedMistakeIds: ['m-target'] }),
        'en',
        4_000,
      );
      expect(after3[0].resolvedCount).toBe(3);
      expect(after3[0].status).toBe('resolved');
      expect(after3[0].updatedAt).toBe(4_000);

      // Evaluation 4: re-resolving an already-resolved mistake caps resolvedCount at 3
      const after4 = mergeEvaluationMistakes(
        after3,
        makeEvalResult({ resolvedMistakeIds: ['m-target'] }),
        'en',
        5_000,
      );
      expect(after4[0].resolvedCount).toBe(3);
      expect(after4[0].status).toBe('resolved');
      expect(after4[0].updatedAt).toBe(5_000);
    });

    it('reopens a resolved mistake if the same pattern recurs in extractedMistakes', () => {
      const existing: MistakeEntry[] = [
        makeMistake({
          id: 'm-reopen',
          category: 'particle',
          patternSummary: 'Confused wa and ga',
          occurrences: 3,
          resolvedCount: 3,
          status: 'resolved',
          lastSeenAt: 1_000,
          updatedAt: 1_000,
        }),
      ];

      const merged = mergeEvaluationMistakes(
        existing,
        makeEvalResult({
          extractedMistakes: [
            {
              category: 'particle',
              patternSummary: 'Confused wa and ga',
              userUtterance: 'Watashi ga gakusei desu',
              correctedUtterance: 'Watashi wa gakusei desu',
              explanationVi: 'Dùng trợ từ は cho chủ đề câu.',
            },
          ],
        }),
        'en',
        9_000,
      );

      expect(merged).toHaveLength(1);
      expect(merged[0].occurrences).toBe(4);
      expect(merged[0].status).toBe('open');
      expect(merged[0].resolvedCount).toBe(0);
      expect(merged[0].updatedAt).toBe(9_000);
    });

    it('classifies phonological categories cleanly and reserves 1 retention slot when due resolved mistake exists', () => {
      expect(isPhonologicalMistakeCategory('ending_sound')).toBe(true);
      expect(isPhonologicalMistakeCategory('tone')).toBe(true);
      expect(isPhonologicalMistakeCategory('pitch_mora')).toBe(true);
      expect(isPhonologicalMistakeCategory('grammar_tense')).toBe(false);

      const now = 2_000_000_000;
      const open1 = makeMistake({ id: 'open-1', occurrences: 5, lastSeenAt: now - 10_000 });
      const open2 = makeMistake({ id: 'open-2', occurrences: 4, lastSeenAt: now - 20_000 });
      const dueResolved = makeMistake({
        id: 'resolved-due',
        status: 'resolved',
        resolvedCount: 3,
        dueAt: now - 1_000,
      });

      const selected = selectTopInjectedMistakes([open1, open2, dueResolved], 'en', 2, {
        now,
        includeRetentionCheck: true,
      });
      expect(selected.map((m) => m.id)).toEqual(['open-1', 'resolved-due']);
    });
  });
});
