import type { EvaluationDimensionScore } from '../storage/types';
import type { ExamScoreOptions, ExamScorer, ExamScoreSummary } from './ExamScorer';

export const TOEIC_FULL_MAX_RAW = 35;
export const TOEIC_PARTIAL_SAMPLE_MAX_RAW = 9;

/** Scaled TOEIC Speaking result including proficiency level and partial-sample warning flag. */
export interface ToeicScoreResult {
  scaledScore: number;
  level: number;
  levelLabel: string;
  rawTotal: number;
  maxRawScore: number;
  isPartialPart: boolean;
  partialSampleWarning: boolean;
}

function getToeicLevel(scaledScore: number): number {
  if (scaledScore >= 190) return 8;
  if (scaledScore >= 160) return 7;
  if (scaledScore >= 130) return 6;
  if (scaledScore >= 110) return 5;
  if (scaledScore >= 80) return 4;
  if (scaledScore >= 60) return 3;
  if (scaledScore >= 40) return 2;
  return 1;
}

function toeicScoreToCefr(scaledScore: number): string {
  if (scaledScore >= 180) return 'C1';
  if (scaledScore >= 140) return 'B2';
  if (scaledScore >= 100) return 'B1';
  if (scaledScore >= 60) return 'A2';
  return 'A1';
}

/**
 * Scales TOEIC Speaking task raw scores (`0..35` full or partial-part `maxRawScore`)
 * onto `0..200` in 10-point increments with ETS Levels `1..8` per `SPEC-SCORE-01` §1.2.
 */
export function scaleToeicScore(
  dimensions: EvaluationDimensionScore[],
  isPartialPart?: boolean,
): ToeicScoreResult {
  let rawTotal = 0;
  let maxRawScore = 0;

  for (const dim of dimensions) {
    const dimMax = Number.isFinite(dim.maxScore) && dim.maxScore > 0 ? dim.maxScore : 0;
    const dimScore = Number.isFinite(dim.score) ? Math.min(dimMax, Math.max(0, dim.score)) : 0;
    rawTotal += dimScore;
    maxRawScore += dimMax;
  }

  const scaledScore =
    maxRawScore > 0
      ? Math.min(200, Math.max(0, Math.round((rawTotal / maxRawScore) * 20) * 10))
      : 0;
  const level = getToeicLevel(scaledScore);
  const effectivePartial = isPartialPart ?? maxRawScore < TOEIC_FULL_MAX_RAW;

  return {
    scaledScore,
    level,
    levelLabel: `Level ${level}`,
    rawTotal,
    maxRawScore,
    isPartialPart: effectivePartial,
    partialSampleWarning: maxRawScore <= TOEIC_PARTIAL_SAMPLE_MAX_RAW,
  };
}

/** `ExamScorer` adapter for TOEIC Speaking (`0–200`, Levels `1–8`). */
export class ToeicExamScorer implements ExamScorer {
  readonly examType = 'toeic_speaking' as const;

  score(dimensions: EvaluationDimensionScore[], options?: ExamScoreOptions): ExamScoreSummary {
    const result = scaleToeicScore(dimensions, options?.isPartialPart);
    return {
      examType: this.examType,
      overallBand: `${result.scaledScore} (${result.levelLabel})`,
      scaledNumericScore: result.scaledScore,
      cefrEquivalent: toeicScoreToCefr(result.scaledScore),
      partialSampleWarning: result.partialSampleWarning,
      levelLabel: result.levelLabel,
      rawTotal: result.rawTotal,
      maxRawScore: result.maxRawScore,
    };
  }
}
