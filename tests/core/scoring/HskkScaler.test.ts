import { describe, expect, it } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { HskkExamScorer, scaleHskkScore } from '../../../src/core/scoring/HskkScaler';
import type { EvaluationDimensionScore } from '../../../src/core/storage/types';

function makeHskkDimensions(
  tone: number,
  fluency: number,
  grammar: number,
  task: number,
  maxScore = 100,
): EvaluationDimensionScore[] {
  return [
    { key: 'tone_pronunciation', labelVi: 'Thanh điệu & Phát âm', score: tone, maxScore },
    { key: 'fluency', labelVi: 'Độ lưu loát', score: fluency, maxScore },
    { key: 'grammar_vocab', labelVi: 'Ngữ pháp & Từ vựng', score: grammar, maxScore },
    { key: 'task_completion', labelVi: 'Hoàn thành nhiệm vụ', score: task, maxScore },
  ];
}

describe('HskkScaler (SPEC-SCORE-01 §1.3)', () => {
  it('applies exact 35/25/25/15 weights and rounds to 0–100', () => {
    // 0.35*80 + 0.25*60 + 0.25*70 + 0.15*90 = 28 + 15 + 17.5 + 13.5 = 74
    const result = scaleHskkScore('hskk_basic', makeHskkDimensions(80, 60, 70, 90));
    expect(result.scaledScore).toBe(74);
    expect(result.passed).toBe(true);
    expect(result.cefrEquivalent).toBe('A2');
    expect(result.levelLabel).toBe('Đạt');

    // Boundary pass = 60
    const boundaryPass = scaleHskkScore('hskk_inter', makeHskkDimensions(60, 60, 60, 60));
    expect(boundaryPass.scaledScore).toBe(60);
    expect(boundaryPass.passed).toBe(true);
    expect(boundaryPass.cefrEquivalent).toBe('B1');

    // Boundary fail = 59
    const boundaryFail = scaleHskkScore('hskk_adv', makeHskkDimensions(59, 59, 59, 59));
    expect(boundaryFail.scaledScore).toBe(59);
    expect(boundaryFail.passed).toBe(false);
    expect(boundaryFail.levelLabel).toBe('Chưa đạt');
    expect(boundaryFail.cefrEquivalent).toBe('B1');
  });

  it('maps CEFR equivalents appropriately across hskk_basic, hskk_inter, and hskk_adv', () => {
    expect(scaleHskkScore('hskk_basic', makeHskkDimensions(90, 90, 90, 90)).cefrEquivalent).toBe(
      'B1',
    );
    expect(scaleHskkScore('hskk_basic', makeHskkDimensions(70, 70, 70, 70)).cefrEquivalent).toBe(
      'A2',
    );
    expect(scaleHskkScore('hskk_basic', makeHskkDimensions(40, 40, 40, 40)).cefrEquivalent).toBe(
      'A1',
    );

    expect(scaleHskkScore('hskk_inter', makeHskkDimensions(90, 90, 90, 90)).cefrEquivalent).toBe(
      'B2',
    );
    expect(scaleHskkScore('hskk_inter', makeHskkDimensions(70, 70, 70, 70)).cefrEquivalent).toBe(
      'B1',
    );
    expect(scaleHskkScore('hskk_inter', makeHskkDimensions(40, 40, 40, 40)).cefrEquivalent).toBe(
      'A2',
    );

    expect(scaleHskkScore('hskk_adv', makeHskkDimensions(90, 90, 90, 90)).cefrEquivalent).toBe(
      'C1',
    );
    expect(scaleHskkScore('hskk_adv', makeHskkDimensions(70, 70, 70, 70)).cefrEquivalent).toBe(
      'B2',
    );
    expect(scaleHskkScore('hskk_adv', makeHskkDimensions(40, 40, 40, 40)).cefrEquivalent).toBe(
      'B1',
    );
  });

  it('normalizes non-100 maxScore scales, clamps out-of-range inputs, and rejects < 4 dimensions', () => {
    // 10-point maxScore: [8, 6, 7, 9] -> 74/100
    const normalized = scaleHskkScore('hskk_inter', makeHskkDimensions(8, 6, 7, 9, 10));
    expect(normalized.scaledScore).toBe(74);

    // Clamping > maxScore and < 0
    const clamped = scaleHskkScore('hskk_basic', makeHskkDimensions(150, -20, 100, 100));
    // 0.35*100 + 0.25*0 + 0.25*100 + 0.15*100 = 75
    expect(clamped.scaledScore).toBe(75);

    const scorer = new HskkExamScorer('hskk_adv');
    const summary = scorer.score(makeHskkDimensions(88, 86, 84, 82));
    expect(summary.examType).toBe('hskk_adv');
    expect(summary.scaledNumericScore).toBe(86); // 30.8 + 21.5 + 21 + 12.3 = 85.6 -> 86
    expect(summary.overallBand).toBe('86 / 100 (Đạt)');
    expect(summary.cefrEquivalent).toBe('C1');
    expect(summary.levelLabel).toBe('Đạt');

    expect(() =>
      scorer.score([{ key: 'tone_pronunciation', labelVi: 'Tone', score: 80, maxScore: 100 }]),
    ).toThrow(LingoAppError);
  });

  it('assigns partial alias matches uniquely and fills remaining slots in order', () => {
    // Only fluency (80) and task (60) use canonical aliases out of order;
    // remaining 2 custom slots (tone=100, grammar=40) fill slots 0 and 2 in order:
    // 0.35*100 + 0.25*80 + 0.25*40 + 0.15*60 = 35 + 20 + 10 + 9 = 74
    const mixedDims: EvaluationDimensionScore[] = [
      { key: 'custom_slot_a', labelVi: 'Phát âm', score: 100, maxScore: 100 },
      { key: 'task', labelVi: 'Nhiệm vụ', score: 60, maxScore: 100 },
      { key: 'custom_slot_b', labelVi: 'Ngữ pháp', score: 40, maxScore: 100 },
      { key: 'fluency', labelVi: 'Lưu loát', score: 80, maxScore: 100 },
    ];
    expect(scaleHskkScore('hskk_basic', mixedDims).scaledScore).toBe(74);
  });
});
