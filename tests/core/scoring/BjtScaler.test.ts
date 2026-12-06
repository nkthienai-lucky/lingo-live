import { describe, expect, it } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { BjtExamScorer, scaleBjtScore } from '../../../src/core/scoring/BjtScaler';
import type { EvaluationDimensionScore } from '../../../src/core/storage/types';

function makeBjtDimensions(
  scores: [number, number, number, number],
  maxScore = 200,
): EvaluationDimensionScore[] {
  return [
    { key: 'keigo_accuracy', labelVi: 'Độ chính xác Kính ngữ (Keigo)', score: scores[0], maxScore },
    {
      key: 'business_appropriateness',
      labelVi: 'Ứng xử tình huống công sở',
      score: scores[1],
      maxScore,
    },
    { key: 'fluency', labelVi: 'Độ lưu loát', score: scores[2], maxScore },
    { key: 'pronunciation', labelVi: 'Phát âm & Ngữ điệu', score: scores[3], maxScore },
  ];
}

describe('BjtScaler (SPEC-SCORE-01 §1.4)', () => {
  it('maps 0–800 scores accurately across J5 through J1+', () => {
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 0, maxScore: 800 }]).levelLabel,
    ).toBe('J5');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 199, maxScore: 800 }]).levelLabel,
    ).toBe('J5');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 200, maxScore: 800 }]).levelLabel,
    ).toBe('J4');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 319, maxScore: 800 }]).levelLabel,
    ).toBe('J4');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 320, maxScore: 800 }]).levelLabel,
    ).toBe('J3');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 419, maxScore: 800 }]).levelLabel,
    ).toBe('J3');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 420, maxScore: 800 }]).levelLabel,
    ).toBe('J2');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 529, maxScore: 800 }]).levelLabel,
    ).toBe('J2');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 530, maxScore: 800 }]).levelLabel,
    ).toBe('J1');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 599, maxScore: 800 }]).levelLabel,
    ).toBe('J1');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 600, maxScore: 800 }]).levelLabel,
    ).toBe('J1+');
    expect(
      scaleBjtScore([{ key: 'total', labelVi: 'Total', score: 800, maxScore: 800 }]).levelLabel,
    ).toBe('J1+');
  });

  it('scales 4-criterion dimensions onto 0–800 with CEFR mapping and validates non-empty dimensions', () => {
    const scorer = new BjtExamScorer();
    const j2 = scorer.score(makeBjtDimensions([120, 120, 120, 120])); // 480/800
    expect(j2.examType).toBe('bjt');
    expect(j2.scaledNumericScore).toBe(480);
    expect(j2.levelLabel).toBe('J2');
    expect(j2.overallBand).toBe('480 (J2)');
    expect(j2.cefrEquivalent).toBe('B2');

    // Also works with maxScore = 100 per dimension (avg 80% -> 640 -> J1+)
    const j1Plus = scorer.score(makeBjtDimensions([80, 80, 80, 80], 100));
    expect(j1Plus.scaledNumericScore).toBe(640);
    expect(j1Plus.levelLabel).toBe('J1+');
    expect(j1Plus.cefrEquivalent).toBe('C2');

    expect(() => scorer.score([])).toThrow(LingoAppError);
  });
});
