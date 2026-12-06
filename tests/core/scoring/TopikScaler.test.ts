import { describe, expect, it } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { TopikExamScorer, scaleTopikScore } from '../../../src/core/scoring/TopikScaler';
import type { EvaluationDimensionScore } from '../../../src/core/storage/types';

function makeTopikDimensions(
  honorifics: number,
  grammar: number,
  pronunciation: number,
  fluency: number,
  maxScore = 50,
): EvaluationDimensionScore[] {
  return [
    {
      key: 'honorifics_register',
      labelVi: 'Kính ngữ & Sắc thái (높임말)',
      score: honorifics,
      maxScore,
    },
    { key: 'grammar_particles', labelVi: 'Ngữ pháp & Tiểu từ', score: grammar, maxScore },
    { key: 'pronunciation_batchim', labelVi: 'Phát âm & Batchim', score: pronunciation, maxScore },
    { key: 'fluency_task', labelVi: 'Lưu loát & Hoàn thành đề', score: fluency, maxScore },
  ];
}

describe('TopikScaler (SPEC-SCORE-01 §1.4)', () => {
  it('maps 0–200 scores accurately across Below Level 1 and Levels 1–6', () => {
    expect(scaleTopikScore(makeTopikDimensions(0, 0, 0, 0)).level).toBe(0);
    expect(scaleTopikScore(makeTopikDimensions(0, 0, 0, 0)).levelLabel).toBe('Dưới Cấp 1');
    expect(scaleTopikScore(makeTopikDimensions(1, 0, 0, 0)).level).toBe(1);
    expect(scaleTopikScore(makeTopikDimensions(10, 10, 10, 10)).level).toBe(1); // 40
    expect(scaleTopikScore(makeTopikDimensions(11, 10, 10, 10)).level).toBe(2); // 41
    expect(scaleTopikScore(makeTopikDimensions(20, 20, 15, 15)).level).toBe(2); // 70
    expect(scaleTopikScore(makeTopikDimensions(21, 20, 15, 15)).level).toBe(3); // 71
    expect(scaleTopikScore(makeTopikDimensions(30, 30, 25, 25)).level).toBe(3); // 110
    expect(scaleTopikScore(makeTopikDimensions(31, 30, 25, 25)).level).toBe(4); // 111
    expect(scaleTopikScore(makeTopikDimensions(35, 35, 35, 35)).level).toBe(4); // 140
    expect(scaleTopikScore(makeTopikDimensions(36, 35, 35, 35)).level).toBe(5); // 141
    expect(scaleTopikScore(makeTopikDimensions(45, 45, 40, 40)).level).toBe(5); // 170
    expect(scaleTopikScore(makeTopikDimensions(46, 45, 40, 40)).level).toBe(6); // 171
    expect(scaleTopikScore(makeTopikDimensions(50, 50, 50, 50)).level).toBe(6); // 200
  });

  it('enforces minimum -15% honorifics penalty when inappropriate 반말 occurs in formal context', () => {
    const dims = makeTopikDimensions(40, 40, 40, 40); // base = 160
    const withoutPenalty = scaleTopikScore(dims);
    expect(withoutPenalty.scaledScore).toBe(160);
    expect(withoutPenalty.honorificPenaltyApplied).toBe(false);

    // -15% of 40 = -6 -> honorifics becomes 34 -> total 154
    const withPenalty = scaleTopikScore(dims, {
      formalContext: true,
      inappropriateBanmal: true,
    });
    expect(withPenalty.honorificPenaltyApplied).toBe(true);
    expect(withPenalty.scaledScore).toBe(154);

    // Passing a smaller rate (< 0.15) still enforces the 15% floor
    const withFloorCheck = scaleTopikScore(dims, {
      formalContext: true,
      inappropriateBanmal: true,
      honorificPenaltyRate: 0.05,
    });
    expect(withFloorCheck.scaledScore).toBe(154);

    // Passing formalContext: false disables the formal banmal penalty
    const casualContext = scaleTopikScore(dims, {
      formalContext: false,
      inappropriateBanmal: true,
    });
    expect(casualContext.honorificPenaltyApplied).toBe(false);
    expect(casualContext.scaledScore).toBe(160);

    // Dimension-level evidence (labelVi citing inappropriate 반말) also triggers -15% floor
    const dimEvidenceDims = makeTopikDimensions(40, 40, 40, 40);
    dimEvidenceDims[0] = {
      ...dimEvidenceDims[0],
      labelVi: 'Kính ngữ (dùng sai 반말 trong tình huống công sở)',
    };
    const withDimEvidence = scaleTopikScore(dimEvidenceDims);
    expect(withDimEvidence.honorificPenaltyApplied).toBe(true);
    expect(withDimEvidence.scaledScore).toBe(154);

    // Explicit inappropriateBanmal: false cannot be overridden by dimension label
    const explicitFalse = scaleTopikScore(dimEvidenceDims, { inappropriateBanmal: false });
    expect(explicitFalse.honorificPenaltyApplied).toBe(false);
    expect(explicitFalse.scaledScore).toBe(160);

    // Negation / contrast labels never trigger false deduction
    for (const safeLabel of [
      'Kính ngữ (tránh 반말)',
      'Kính ngữ (không dùng 반말)',
      '높임말 vs 반말',
      'Honorifics (no banmal)',
    ]) {
      const safeDims = makeTopikDimensions(40, 40, 40, 40);
      safeDims[0] = { ...safeDims[0], labelVi: safeLabel };
      const safeRes = scaleTopikScore(safeDims);
      expect(safeRes.honorificPenaltyApplied).toBe(false);
      expect(safeRes.scaledScore).toBe(160);
    }

    // honorificPenaltyApplied: true prevents double deduction
    const alreadyPenalizedDims = makeTopikDimensions(34, 40, 40, 40); // already 154
    const noDoubleDeduct = scaleTopikScore(alreadyPenalizedDims, {
      inappropriateBanmal: true,
      honorificPenaltyApplied: true,
    });
    expect(noDoubleDeduct.honorificPenaltyApplied).toBe(true);
    expect(noDoubleDeduct.scaledScore).toBe(154);
  });

  it('supports 0–100 dimension scales, outputs ExamScoreSummary, and rejects < 4 dimensions', () => {
    const scorer = new TopikExamScorer();
    const summary = scorer.score(makeTopikDimensions(80, 70, 75, 75, 100)); // avg 75% -> 150
    expect(summary.examType).toBe('topik_speaking');
    expect(summary.scaledNumericScore).toBe(150);
    expect(summary.levelLabel).toBe('Cấp 5');
    expect(summary.overallBand).toBe('150 (Cấp 5)');
    expect(summary.cefrEquivalent).toBe('C1');

    expect(() =>
      scorer.score([
        { key: 'honorifics_register', labelVi: 'Honorifics', score: 40, maxScore: 50 },
      ]),
    ).toThrow(LingoAppError);
  });
});
