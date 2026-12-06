import type { EvaluationDimensionScore } from '../storage/types';
import type { ExamScoreOptions, ExamScorer, ExamScoreSummary } from './ExamScorer';
import { clampFinite, normalizeDimensionToHundred, selectFourDimensions } from './scoringUtils';

export const TOPIK_MAX_SCORE = 200;
export const TOPIK_MIN_BANMAL_PENALTY_RATE = 0.15;

const TOPIK_DIMENSION_ALIASES = [
  ['honorifics_register', 'honorifics', 'register'],
  ['grammar_particles', 'grammar', 'particles'],
  ['pronunciation_batchim', 'pronunciation', 'batchim'],
  ['fluency_task', 'fluency', 'task_completion'],
] as const;

const TOPIK_LEVEL_BANDS: ReadonlyArray<{
  minScore: number;
  level: number;
  levelLabel: string;
  cefr: string;
}> = [
  { minScore: 171, level: 6, levelLabel: 'Cấp 6', cefr: 'C2' },
  { minScore: 141, level: 5, levelLabel: 'Cấp 5', cefr: 'C1' },
  { minScore: 111, level: 4, levelLabel: 'Cấp 4', cefr: 'B2' },
  { minScore: 71, level: 3, levelLabel: 'Cấp 3', cefr: 'B1' },
  { minScore: 41, level: 2, levelLabel: 'Cấp 2', cefr: 'A2' },
  { minScore: 1, level: 1, levelLabel: 'Cấp 1', cefr: 'A1' },
  { minScore: 0, level: 0, levelLabel: 'Dưới Cấp 1', cefr: 'A0' },
];

/** Scaled TOPIK Speaking result (`0–200`, Levels `1–6` or Below Level 1). */
export interface TopikScoreResult {
  scaledScore: number;
  level: number;
  levelLabel: string;
  cefrEquivalent: string;
  honorificPenaltyApplied: boolean;
}

function getTopikBand(scaledScore: number): {
  level: number;
  levelLabel: string;
  cefr: string;
} {
  for (const band of TOPIK_LEVEL_BANDS) {
    if (scaledScore >= band.minScore) {
      return band;
    }
  }
  return TOPIK_LEVEL_BANDS[TOPIK_LEVEL_BANDS.length - 1];
}

/**
 * Scales 4 equally weighted TOPIK Speaking criteria onto `0–200` (`SPEC-SCORE-01` §1.4),
 * enforcing at least a `15%` deduction on honorifics when inappropriate `반말` occurs in formal contexts.
 */
export function scaleTopikScore(
  dimensions: EvaluationDimensionScore[],
  options?: ExamScoreOptions,
): TopikScoreResult {
  const [honorificsDim, grammarDim, pronunciationDim, fluencyDim] = selectFourDimensions(
    'topik_speaking',
    dimensions,
    TOPIK_DIMENSION_ALIASES,
  );

  let honorificsPct = normalizeDimensionToHundred(honorificsDim);
  const honorificsDimEvidence =
    options?.formalContext !== false && /반말|banmal/i.test(honorificsDim.labelVi);
  const shouldPenalize =
    (Boolean(options?.inappropriateBanmal) && options?.formalContext !== false) ||
    honorificsDimEvidence;
  if (shouldPenalize) {
    const requestedRate = options?.honorificPenaltyRate ?? TOPIK_MIN_BANMAL_PENALTY_RATE;
    const effectiveRate = clampFinite(requestedRate, TOPIK_MIN_BANMAL_PENALTY_RATE, 1);
    honorificsPct = honorificsPct * (1 - effectiveRate);
  }

  const avgPct =
    (honorificsPct +
      normalizeDimensionToHundred(grammarDim) +
      normalizeDimensionToHundred(pronunciationDim) +
      normalizeDimensionToHundred(fluencyDim)) /
    4;

  const scaledScore = Math.min(
    TOPIK_MAX_SCORE,
    Math.max(0, Math.round((avgPct / 100) * TOPIK_MAX_SCORE)),
  );
  const band = getTopikBand(scaledScore);

  return {
    scaledScore,
    level: band.level,
    levelLabel: band.levelLabel,
    cefrEquivalent: band.cefr,
    honorificPenaltyApplied: shouldPenalize,
  };
}

/** `ExamScorer` adapter for TOPIK Speaking (`0–200`, Cấp `1–6`). */
export class TopikExamScorer implements ExamScorer {
  readonly examType = 'topik_speaking' as const;

  score(dimensions: EvaluationDimensionScore[], options?: ExamScoreOptions): ExamScoreSummary {
    const result = scaleTopikScore(dimensions, options);
    return {
      examType: this.examType,
      overallBand: `${result.scaledScore} (${result.levelLabel})`,
      scaledNumericScore: result.scaledScore,
      cefrEquivalent: result.cefrEquivalent,
      levelLabel: result.levelLabel,
      maxRawScore: TOPIK_MAX_SCORE,
    };
  }
}
