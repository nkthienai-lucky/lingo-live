import { createAppError } from '../errors/AppError';
import type { EvaluationDimensionScore } from '../storage/types';
import type { ExamScorer, ExamScoreSummary } from './ExamScorer';
import { clampFinite } from './scoringUtils';

export const BJT_MAX_SCORE = 800;

const BJT_LEVEL_BANDS: ReadonlyArray<{
  minScore: number;
  levelLabel: 'J5' | 'J4' | 'J3' | 'J2' | 'J1' | 'J1+';
  cefr: string;
}> = [
  { minScore: 600, levelLabel: 'J1+', cefr: 'C2' },
  { minScore: 530, levelLabel: 'J1', cefr: 'C1' },
  { minScore: 420, levelLabel: 'J2', cefr: 'B2' },
  { minScore: 320, levelLabel: 'J3', cefr: 'B1' },
  { minScore: 200, levelLabel: 'J4', cefr: 'A2' },
  { minScore: 0, levelLabel: 'J5', cefr: 'A1' },
];

/** Scaled BJT Business Japanese result (`0–800`, `J5` through `J1+`). */
export interface BjtScoreResult {
  scaledScore: number;
  levelLabel: 'J5' | 'J4' | 'J3' | 'J2' | 'J1' | 'J1+';
  cefrEquivalent: string;
  rawTotal: number;
  maxRawScore: number;
}

function getBjtLevel(scaledScore: number): {
  levelLabel: 'J5' | 'J4' | 'J3' | 'J2' | 'J1' | 'J1+';
  cefr: string;
} {
  for (const band of BJT_LEVEL_BANDS) {
    if (scaledScore >= band.minScore) {
      return band;
    }
  }
  return BJT_LEVEL_BANDS[BJT_LEVEL_BANDS.length - 1];
}

/**
 * Scales BJT evaluation dimensions onto `0–800` and maps to `J5–J1+` per `SPEC-SCORE-01` §1.4.
 */
export function scaleBjtScore(dimensions: EvaluationDimensionScore[]): BjtScoreResult {
  if (dimensions.length === 0) {
    throw createAppError('LL-EVAL-502', {
      safeContext: { examType: 'bjt', dimensionCount: 0 },
    });
  }

  let rawTotal = 0;
  let maxRawScore = 0;
  for (const dim of dimensions) {
    const dimMax = Number.isFinite(dim.maxScore) && dim.maxScore > 0 ? dim.maxScore : 0;
    const dimScore = dimMax > 0 ? clampFinite(dim.score, 0, dimMax) : 0;
    rawTotal += dimScore;
    maxRawScore += dimMax;
  }

  const scaledScore =
    maxRawScore > 0
      ? Math.min(BJT_MAX_SCORE, Math.max(0, Math.round((rawTotal / maxRawScore) * BJT_MAX_SCORE)))
      : 0;

  const band = getBjtLevel(scaledScore);
  return {
    scaledScore,
    levelLabel: band.levelLabel,
    cefrEquivalent: band.cefr,
    rawTotal,
    maxRawScore,
  };
}

/** `ExamScorer` adapter for BJT Business Japanese (`0–800`, `J5–J1+`). */
export class BjtExamScorer implements ExamScorer {
  readonly examType = 'bjt' as const;

  score(dimensions: EvaluationDimensionScore[]): ExamScoreSummary {
    const result = scaleBjtScore(dimensions);
    return {
      examType: this.examType,
      overallBand: `${result.scaledScore} (${result.levelLabel})`,
      scaledNumericScore: result.scaledScore,
      cefrEquivalent: result.cefrEquivalent,
      levelLabel: result.levelLabel,
      rawTotal: result.rawTotal,
      maxRawScore: result.maxRawScore,
    };
  }
}
