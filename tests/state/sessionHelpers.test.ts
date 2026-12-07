import { describe, expect, it } from 'vitest';
import { ExamScorerRegistry } from '../../src/core/scoring/ExamScorer';
import type { EvaluationResult } from '../../src/core/storage/types';
import {
  applyExamScoring,
  buildFallbackDimensions,
  buildTextFallbackEvaluation,
} from '../../src/state/evaluationHelpers';
import { buildExamPromptText, formatExamTypeLabel } from '../../src/state/sessionHelpers';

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
    expect(scored.evaluation.honorificPenaltyApplied).toBe(true);
    expect(scored.evaluation.dimensions[0].score).toBe(34);

    // Calling applyExamScoring again on scored.evaluation is idempotent (no double deduction)
    const rescored = applyExamScoring(scored.evaluation, 'topik_speaking', registry, false);
    expect(rescored.evaluation.scaledNumericScore).toBe(154);
    expect(rescored.evaluation.honorificPenaltyApplied).toBe(true);

    // Pre-penalized LLM output (honorificPenaltyApplied: true + inappropriateBanmal: true) is also not double-deducted
    const prePenalizedLlmEval: EvaluationResult = {
      ...baseEval,
      dimensions: [
        { key: 'honorifics_register', labelVi: 'Kính ngữ', score: 34, maxScore: 50 },
        ...baseEval.dimensions.slice(1),
      ],
      inappropriateBanmal: true,
      honorificPenaltyApplied: true,
    };
    const llmScored = applyExamScoring(prePenalizedLlmEval, 'topik_speaking', registry, false);
    expect(llmScored.evaluation.scaledNumericScore).toBe(154);
    expect(llmScored.evaluation.honorificPenaltyApplied).toBe(true);

    // Explicit inappropriateBanmal: false + negation note never triggers false penalty
    const cleanEval: EvaluationResult = {
      ...baseEval,
      inappropriateBanmal: false,
      audioPronunciationNotesVi: 'Thí sinh sử dụng kính ngữ tốt, tránh 반말 trong phần thi.',
      extractedMistakes: [],
    };
    const cleanScored = applyExamScoring(cleanEval, 'topik_speaking', registry, false);
    expect(cleanScored.evaluation.scaledNumericScore).toBe(160);
    expect(cleanScored.evaluation.honorificPenaltyApplied).toBe(false);

    // Without explicit boolean flag, negation phrase in notes still prevents false penalty
    const negatedNotesEval: EvaluationResult = {
      ...baseEval,
      audioPronunciationNotesVi: 'Không dùng 반말, ngữ điệu tự nhiên.',
      extractedMistakes: [],
    };
    const negatedScored = applyExamScoring(negatedNotesEval, 'topik_speaking', registry, false);
    expect(negatedScored.evaluation.scaledNumericScore).toBe(160);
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

  it('strips {kanji|kana} ruby annotations in buildExamPromptText so Gemini Live never reads braces aloud', () => {
    const prompt = buildExamPromptText({
      qNum: 2,
      partId: 'schedule_info',
      prepSeconds: 30,
      speakSeconds: 45,
      hasScratchpad: true,
      promptText: '{下記|かき}の{会議|かいぎ}スケジュールを{確認|かくにん}してください。',
      infoCard: {
        title: '{新規|しんき}システム{打合|うちあ}わせ',
        subtitle: '10{月|がつ}18{日|にち}',
        rows: [
          {
            time: '13:30 {午後|ごご}',
            label: '{要件|ようけん}{確認|かくにん}',
            note: '{第|だい}1{会議室|かいぎしつ}',
          },
        ],
      },
    });
    expect(prompt).not.toContain('{');
    expect(prompt).not.toContain('}');
    expect(prompt).not.toContain('|');
    expect(prompt).toContain('下記の会議スケジュールを確認してください。');
    expect(prompt).toContain('新規システム打合わせ (10月18日)');
    expect(prompt).toContain('13:30 午後 — 要件確認 — 第1会議室');
  });
});
