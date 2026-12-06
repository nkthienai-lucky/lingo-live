import { describe, expect, it } from 'vitest';
import { ExamScorerRegistry } from '../../src/core/scoring/ExamScorer';
import type { EvaluationResult } from '../../src/core/storage/types';
import {
  applyExamScoring,
  buildFallbackDimensions,
  buildTextFallbackEvaluation,
  formatExamTypeLabel,
} from '../../src/state/sessionHelpers';

describe('sessionHelpers M2 exam dimensions & scoring', () => {
  const registry = new ExamScorerRegistry();

  it('builds fallback dimensions matching exact scaler criteria for IELTS, HSKK, TOPIK, and BJT', () => {
    const ielts = buildFallbackDimensions('ielts_speaking', 40, 20);
    expect(ielts.map((d) => d.key)).toEqual(['fc', 'lr', 'gra', 'pr']);
    expect(ielts.every((d) => d.maxScore === 9)).toBe(true);

    const hskk = buildFallbackDimensions('hskk_inter', 40, 20);
    expect(hskk.map((d) => d.key)).toEqual([
      'tone_pronunciation',
      'fluency',
      'grammar_vocab',
      'task_completion',
    ]);
    expect(hskk.every((d) => d.maxScore === 100)).toBe(true);

    const topik = buildFallbackDimensions('topik_speaking', 40, 20);
    expect(topik.map((d) => d.key)).toEqual([
      'honorifics_register',
      'grammar_particles',
      'pronunciation_batchim',
      'fluency_task',
    ]);
    expect(topik.every((d) => d.maxScore === 50)).toBe(true);

    const bjt = buildFallbackDimensions('bjt', 40, 20);
    expect(bjt.map((d) => d.key)).toEqual([
      'keigo_accuracy',
      'business_appropriateness',
      'fluency',
      'pronunciation',
    ]);
    expect(bjt.every((d) => d.maxScore === 200)).toBe(true);
  });

  it('computes valid fallback evaluations through ExamScorerRegistry for all M2 exams', () => {
    for (const examType of [
      'ielts_speaking',
      'hskk_basic',
      'hskk_inter',
      'hskk_adv',
      'topik_speaking',
      'bjt',
    ] as const) {
      const result = buildTextFallbackEvaluation({
        language: examType.startsWith('hskk')
          ? 'zh'
          : examType === 'topik_speaking'
            ? 'ko'
            : examType === 'bjt'
              ? 'ja'
              : 'en',
        track: 'exam',
        targetBand: 'B1',
        examType,
        turns: [],
        activeSpeakingSec: 18,
        totalWordCount: 35,
        examScorerRegistry: registry,
      });
      expect(result.dimensions).toHaveLength(4);
      expect(result.scaledNumericScore).toBeTypeOf('number');
    }
  });

  it('applies TOPIK -15% honorifics penalty when extractedMistakes reports inappropriate 반말', () => {
    const baseEval: EvaluationResult = {
      overallBand: '160',
      cefrEquivalent: 'C1',
      dimensions: [
        { key: 'honorifics_register', labelVi: 'Kính ngữ', score: 40, maxScore: 50 },
        { key: 'grammar_particles', labelVi: 'Ngữ pháp', score: 40, maxScore: 50 },
        { key: 'pronunciation_batchim', labelVi: 'Phát âm', score: 40, maxScore: 50 },
        { key: 'fluency_task', labelVi: 'Lưu loát', score: 40, maxScore: 50 },
      ],
      audioPronunciationNotesVi: 'Dùng sai 반말 trong tình huống trang trọng.',
      upgradeLadder: [],
      extractedMistakes: [
        {
          category: 'honorifics',
          patternSummary: 'Sử dụng 반말 thay vì 높임말',
          userUtterance: '밥 먹었어?',
          correctedUtterance: '식사하셨어요?',
          explanationVi: 'Cần dùng kính ngữ trong bài thi TOPIK.',
        },
      ],
      resolvedMistakeIds: [],
    };

    const scored = applyExamScoring(baseEval, 'topik_speaking', registry, false);
    expect(scored.evaluation.scaledNumericScore).toBe(154);
    expect(scored.evaluation.overallBand).toBe('154 (Cấp 5)');
  });

  it('formats labels for all 7 exam types', () => {
    expect(formatExamTypeLabel('toeic_speaking')).toBe('TOEIC Speaking');
    expect(formatExamTypeLabel('ielts_speaking')).toBe('IELTS Speaking');
    expect(formatExamTypeLabel('hskk_basic')).toBe('HSKK Sơ cấp');
    expect(formatExamTypeLabel('hskk_inter')).toBe('HSKK Trung cấp');
    expect(formatExamTypeLabel('hskk_adv')).toBe('HSKK Cao cấp');
    expect(formatExamTypeLabel('topik_speaking')).toBe('TOPIK Speaking');
    expect(formatExamTypeLabel('bjt')).toBe('BJT Business Japanese');
  });
});
