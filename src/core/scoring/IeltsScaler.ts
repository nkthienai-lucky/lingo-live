import { createAppError } from '../errors/AppError';
import type { EvaluationDimensionScore } from '../storage/types';
import type { ExamScorer, ExamScoreSummary } from './ExamScorer';

const MIN_IELTS_SUBSCORE = 1;
const MAX_IELTS_SUBSCORE = 9;

function clampAndRoundSubScore(score: number): number {
  if (!Number.isFinite(score)) {
    return MIN_IELTS_SUBSCORE;
  }
  const rounded = Math.round(score);
  return Math.min(MAX_IELTS_SUBSCORE, Math.max(MIN_IELTS_SUBSCORE, rounded));
}

/**
 * Computes the official IELTS Speaking overall band (`1.0`–`9.0` in `0.5` steps)
 * from 4 equally weighted criteria (`FC`, `LR`, `GRA`, `PR`) per `SPEC-SCORE-01` §1.1.
 */
export function scaleIeltsBand(subScores: [number, number, number, number]): number {
  const normalized = subScores.map(clampAndRoundSubScore);
  const rawMean = (normalized[0] + normalized[1] + normalized[2] + normalized[3]) / 4;
  const whole = Math.floor(rawMean);
  const fraction = rawMean - whole;

  if (fraction < 0.25) {
    return whole;
  }
  if (fraction < 0.75) {
    return whole + 0.5;
  }
  return whole + 1;
}

function ieltsBandToCefr(band: number): string {
  if (band >= 8.5) return 'C2';
  if (band >= 7.0) return 'C1';
  if (band >= 5.5) return 'B2';
  if (band >= 4.0) return 'B1';
  if (band >= 3.0) return 'A2';
  return 'A1';
}

/** `ExamScorer` adapter for IELTS Speaking 4-criterion evaluations. */
export class IeltsExamScorer implements ExamScorer {
  readonly examType = 'ielts_speaking' as const;

  score(dimensions: EvaluationDimensionScore[]): ExamScoreSummary {
    if (dimensions.length < 4) {
      throw createAppError('LL-EVAL-502', {
        safeContext: { dimensionCount: dimensions.length },
      });
    }

    const byKey = new Map(dimensions.map((d) => [d.key.toLowerCase(), d.score]));
    const subScores: [number, number, number, number] =
      byKey.has('fc') && byKey.has('lr') && byKey.has('gra') && byKey.has('pr')
        ? [byKey.get('fc')!, byKey.get('lr')!, byKey.get('gra')!, byKey.get('pr')!]
        : [dimensions[0].score, dimensions[1].score, dimensions[2].score, dimensions[3].score];

    const band = scaleIeltsBand(subScores);
    return {
      examType: this.examType,
      overallBand: band.toFixed(1),
      scaledNumericScore: band,
      cefrEquivalent: ieltsBandToCefr(band),
    };
  }
}
