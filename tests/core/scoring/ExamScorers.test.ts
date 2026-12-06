import { describe, expect, it } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { ExamScorerRegistry, type ExamScorer } from '../../../src/core/scoring/ExamScorer';
import { IeltsExamScorer, scaleIeltsBand } from '../../../src/core/scoring/IeltsScaler';
import { ToeicExamScorer, scaleToeicScore } from '../../../src/core/scoring/ToeicScaler';
import type { EvaluationDimensionScore, ExamPack } from '../../../src/core/storage/types';

function makeToeicDimensions(
  scores: [number, number, number, number, number],
): EvaluationDimensionScore[] {
  return [
    { key: 'q1_2', labelVi: 'Đọc to (Q1-Q2)', score: scores[0], maxScore: 6 },
    { key: 'q3_4', labelVi: 'Mô tả tranh (Q3-Q4)', score: scores[1], maxScore: 6 },
    { key: 'q5_7', labelVi: 'Trả lời câu hỏi (Q5-Q7)', score: scores[2], maxScore: 9 },
    { key: 'q8_10', labelVi: 'Thông tin bảng biểu (Q8-Q10)', score: scores[3], maxScore: 9 },
    { key: 'q11', labelVi: 'Trình bày quan điểm (Q11)', score: scores[4], maxScore: 5 },
  ];
}

describe('IeltsScaler (TC-18)', () => {
  it('rounds raw mean using official IELTS 0.5 band rules', () => {
    expect(scaleIeltsBand([7, 6, 6, 6])).toBe(6.5); // 6.25 -> 6.5
    expect(scaleIeltsBand([7, 7, 6, 6])).toBe(6.5); // 6.5 -> 6.5
    expect(scaleIeltsBand([6, 6, 6, 5])).toBe(6.0); // 5.75 -> 6.0
    expect(scaleIeltsBand([5, 5, 5, 4])).toBe(5.0); // 4.75 -> 5.0
    expect(scaleIeltsBand([7, 6, 6, 5])).toBe(6.0); // 6.0 -> 6.0
    expect(scaleIeltsBand([8, 8, 8, 9])).toBe(8.5); // 8.25 -> 8.5
    expect(scaleIeltsBand([8, 9, 9, 9])).toBe(9.0); // 8.75 -> 9.0
  });

  it('rounds decimal evaluator sub-scores to nearest integer and clamps to [1, 9]', () => {
    expect(scaleIeltsBand([6.3, 6.7, 6.1, 6.4])).toBe(6.5); // [6, 7, 6, 6] -> 6.25 -> 6.5
    expect(scaleIeltsBand([0.2, 10.4, 9, 9])).toBe(7.0); // [1, 9, 9, 9] -> 7.0
    expect(scaleIeltsBand([0, 0, 0, 0])).toBe(1.0); // [1, 1, 1, 1] -> 1.0
  });
});

describe('ToeicScaler (TC-18)', () => {
  it('scales full 35-point TOEIC raw scores to 0-200 in 10-point steps and Levels 1-8', () => {
    const lv7 = scaleToeicScore(makeToeicDimensions([5, 5, 7, 7, 4])); // 28/35
    expect(lv7.rawTotal).toBe(28);
    expect(lv7.maxRawScore).toBe(35);
    expect(lv7.scaledScore).toBe(160);
    expect(lv7.level).toBe(7);
    expect(lv7.partialSampleWarning).toBe(false);
    expect(lv7.isPartialPart).toBe(false);

    const lv8 = scaleToeicScore(makeToeicDimensions([6, 6, 9, 9, 5])); // 35/35
    expect(lv8.scaledScore).toBe(200);
    expect(lv8.level).toBe(8);
    expect(lv8.partialSampleWarning).toBe(false);

    const lv1 = scaleToeicScore(makeToeicDimensions([0, 0, 0, 0, 0])); // 0/35
    expect(lv1.scaledScore).toBe(0);
    expect(lv1.level).toBe(1);
    expect(lv1.partialSampleWarning).toBe(false);
  });

  it('maps boundary scores across Levels 1 to 8 accurately', () => {
    // 5/35 -> round(2.857)*10 = 30 -> Lv 1; 7/35 -> 40 -> Lv 2; 11/35 -> 60 -> Lv 3
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 5, maxScore: 35 }]).level).toBe(1);
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 7, maxScore: 35 }]).level).toBe(2);
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 11, maxScore: 35 }]).level).toBe(
      3,
    );
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 14, maxScore: 35 }]).level).toBe(
      4,
    );
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 19, maxScore: 35 }]).level).toBe(
      5,
    );
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 23, maxScore: 35 }]).level).toBe(
      6,
    );
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 31, maxScore: 35 }]).level).toBe(
      7,
    );
    expect(scaleToeicScore([{ key: 'all', labelVi: 'All', score: 33, maxScore: 35 }]).level).toBe(
      8,
    );
  });

  it('flags partialSampleWarning when maxRawScore <= 9 for partial part practice', () => {
    const partial = scaleToeicScore(
      [{ key: 'q3_4', labelVi: 'Mô tả tranh (Q3-Q4)', score: 4, maxScore: 6 }],
      true,
    );
    expect(partial.rawTotal).toBe(4);
    expect(partial.maxRawScore).toBe(6);
    expect(partial.scaledScore).toBe(130);
    expect(partial.isPartialPart).toBe(true);
    expect(partial.partialSampleWarning).toBe(true);

    const largerPartial = scaleToeicScore(
      [
        { key: 'q1_2', labelVi: 'Q1-Q2', score: 5, maxScore: 6 },
        { key: 'q5_7', labelVi: 'Q5-Q7', score: 7, maxScore: 9 },
      ],
      true,
    );
    expect(largerPartial.maxRawScore).toBe(15);
    expect(largerPartial.isPartialPart).toBe(true);
    expect(largerPartial.partialSampleWarning).toBe(false);
  });
});

describe('ExamScorerRegistry', () => {
  it('registers TOEIC and IELTS scorers by default and scores both formats', () => {
    const registry = new ExamScorerRegistry();
    expect(registry.has('toeic_speaking')).toBe(true);
    expect(registry.has('ielts_speaking')).toBe(true);

    const toeic = registry.score('toeic_speaking', makeToeicDimensions([5, 5, 7, 7, 4]));
    expect(toeic.scaledNumericScore).toBe(160);
    expect(toeic.overallBand).toBe('160 (Level 7)');
    expect(toeic.partialSampleWarning).toBe(false);

    const ielts = registry.score('ielts_speaking', [
      { key: 'fc', labelVi: 'Fluency', score: 7, maxScore: 9 },
      { key: 'lr', labelVi: 'Lexical', score: 6, maxScore: 9 },
      { key: 'gra', labelVi: 'Grammar', score: 6, maxScore: 9 },
      { key: 'pr', labelVi: 'Pronunciation', score: 6, maxScore: 9 },
    ]);
    expect(ielts.scaledNumericScore).toBe(6.5);
    expect(ielts.overallBand).toBe('6.5');
    expect(ielts.cefrEquivalent).toBe('B2');
  });

  it('registers all 7 M2 exam scorers by default and supports plugging/overriding custom scorers', () => {
    const registry = new ExamScorerRegistry();
    expect(registry.listTypes()).toEqual(
      expect.arrayContaining([
        'toeic_speaking',
        'ielts_speaking',
        'hskk_basic',
        'hskk_inter',
        'hskk_adv',
        'topik_speaking',
        'bjt',
      ]),
    );

    const customHskk: ExamScorer = {
      examType: 'hskk_basic',
      score: () => ({
        examType: 'hskk_basic',
        overallBand: '82 / 100',
        scaledNumericScore: 82,
        cefrEquivalent: 'B1',
      }),
    };

    registry.register(customHskk);
    expect(registry.listTypes()).toContain('hskk_basic');
    expect(registry.score('hskk_basic', []).scaledNumericScore).toBe(82);

    const emptyRegistry = new ExamScorerRegistry({ registerDefaults: false });
    expect(() => emptyRegistry.score('topik_speaking', [])).toThrow(LingoAppError);
    try {
      emptyRegistry.score('unknown_exam' as ExamPack['examType'], []);
    } catch (err) {
      expect((err as LingoAppError).code).toBe('LL-CNT-702');
    }

    expect(() => registry.score('topik_speaking', [])).toThrow(LingoAppError);
    try {
      registry.score('topik_speaking', []);
    } catch (err) {
      expect((err as LingoAppError).code).toBe('LL-EVAL-502');
    }

    const ieltsOnly = new IeltsExamScorer();
    expect(() =>
      ieltsOnly.score([{ key: 'fc', labelVi: 'Fluency', score: 6, maxScore: 9 }]),
    ).toThrow(LingoAppError);

    const toeicOnly = new ToeicExamScorer();
    expect(toeicOnly.score([], { isPartialPart: true }).scaledNumericScore).toBe(0);
  });
});
