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

const BANMAL_TERM_RE = /반말|banmal|해체|suồng\s*sã/i;
const NEGATED_BANMAL_CLAUSE_RE =
  /(?:không(?:\s+dùng|\s+sử\s+dụng)?|tránh|chưa\s+thấy|đã\s+tránh|no|not|never|avoid(?:ed|ing)?|without|vs\.?|versus|thay\s+vì)\s+(?:[^,]{0,24}\s+)?(?:반말|banmal|해체|suồng\s*sã)/i;

/**
 * Checks clause-by-clause whether text positively reports inappropriate `반말` / casual speech,
 * guarding against negation or contrast phrasing (e.g., `"tránh 반말"`, `"no banmal"`, `"높임말 vs 반말"`).
 */
export function hasPositiveBanmalEvidence(text: string): boolean {
  if (!text) {
    return false;
  }
  const clauses = text.split(/[.!?;()\n]+/);
  for (const clause of clauses) {
    if (!BANMAL_TERM_RE.test(clause)) {
      continue;
    }
    if (!NEGATED_BANMAL_CLAUSE_RE.test(clause)) {
      return true;
    }
  }
  return false;
}

/** Scaled TOPIK Speaking result (`0–200`, Levels `1–6` or Below Level 1). */
export interface TopikScoreResult {
  scaledScore: number;
  level: number;
  levelLabel: string;
  cefrEquivalent: string;
  honorificPenaltyApplied: boolean;
  adjustedDimensionScore?: { key: string; score: number };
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
 * enforcing a single minimum `-15%` deduction on honorifics when inappropriate `반말` occurs
 * in formal contexts without double-deducting if `honorificPenaltyApplied` is already `true`.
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
  const alreadyApplied = options?.honorificPenaltyApplied === true;
  const formalAllowed = options?.formalContext !== false;
  const explicitBanmal = options?.inappropriateBanmal;
  const dimEvidence =
    explicitBanmal === undefined && hasPositiveBanmalEvidence(honorificsDim.labelVi);
  const shouldDeductNow =
    !alreadyApplied && formalAllowed && (explicitBanmal === true || dimEvidence);

  let adjustedDimensionScore: { key: string; score: number } | undefined;
  if (shouldDeductNow) {
    const requestedRate = options?.honorificPenaltyRate ?? TOPIK_MIN_BANMAL_PENALTY_RATE;
    const effectiveRate = clampFinite(requestedRate, TOPIK_MIN_BANMAL_PENALTY_RATE, 1);
    honorificsPct = honorificsPct * (1 - effectiveRate);
    const baseScore = clampFinite(honorificsDim.score, 0, honorificsDim.maxScore);
    adjustedDimensionScore = {
      key: honorificsDim.key,
      score: Number((baseScore * (1 - effectiveRate)).toFixed(2)),
    };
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
    honorificPenaltyApplied: alreadyApplied || shouldDeductNow,
    ...(adjustedDimensionScore ? { adjustedDimensionScore } : {}),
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
      honorificPenaltyApplied: result.honorificPenaltyApplied,
      ...(result.adjustedDimensionScore
        ? { adjustedDimensionScore: result.adjustedDimensionScore }
        : {}),
      maxRawScore: TOPIK_MAX_SCORE,
    };
  }
}
