import { createAppError } from '../errors/AppError';
import type { EvaluationDimensionScore, ExamPack } from '../storage/types';

/** Clamps a finite numeric score to `[min, max]`, returning `min` for non-finite values. */
export function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalizes a dimension score to a `[0, 100]` percentage based on its `maxScore`,
 * guarding against invalid/non-positive `maxScore` or non-finite inputs.
 */
export function normalizeDimensionToHundred(dim: EvaluationDimensionScore): number {
  if (!Number.isFinite(dim.maxScore) || dim.maxScore <= 0) {
    return 0;
  }
  const clamped = clampFinite(dim.score, 0, dim.maxScore);
  return (clamped / dim.maxScore) * 100;
}

/**
 * Selects 4 dimensions matching canonical alias groups (case-insensitive), falling back
 * to positional order when all 4 canonical groups are not explicitly keyed.
 * Throws `LL-EVAL-502` when fewer than 4 dimensions are provided.
 */
export function selectFourDimensions(
  examType: ExamPack['examType'],
  dimensions: EvaluationDimensionScore[],
  aliasGroups: readonly [
    readonly string[],
    readonly string[],
    readonly string[],
    readonly string[],
  ],
): [
  EvaluationDimensionScore,
  EvaluationDimensionScore,
  EvaluationDimensionScore,
  EvaluationDimensionScore,
] {
  if (dimensions.length < 4) {
    throw createAppError('LL-EVAL-502', {
      safeContext: { examType, dimensionCount: dimensions.length },
    });
  }

  const byKey = new Map<string, EvaluationDimensionScore>();
  for (const dim of dimensions) {
    byKey.set(dim.key.trim().toLowerCase(), dim);
  }

  const matched = aliasGroups.map((aliases) => {
    for (const alias of aliases) {
      const found = byKey.get(alias);
      if (found) {
        return found;
      }
    }
    return undefined;
  });

  if (matched.every((item): item is EvaluationDimensionScore => item !== undefined)) {
    return [matched[0], matched[1], matched[2], matched[3]];
  }

  return [dimensions[0], dimensions[1], dimensions[2], dimensions[3]];
}
