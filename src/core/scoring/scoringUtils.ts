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
 * Sums clamped dimension scores and positive `maxScore` ceilings across an evaluation dimension list.
 */
export function sumClampedRawScores(dimensions: EvaluationDimensionScore[]): {
  rawTotal: number;
  maxRawScore: number;
} {
  let rawTotal = 0;
  let maxRawScore = 0;

  for (const dim of dimensions) {
    const dimMax = Number.isFinite(dim.maxScore) && dim.maxScore > 0 ? dim.maxScore : 0;
    const dimScore = dimMax > 0 ? clampFinite(dim.score, 0, dimMax) : 0;
    rawTotal += dimScore;
    maxRawScore += dimMax;
  }

  return { rawTotal, maxRawScore };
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
 * Selects 4 dimensions matching canonical alias groups uniquely first (case-insensitive),
 * then fills any remaining unmatched slots from unused dimensions in order.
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

  const indexedByKey = new Map<string, number>();
  for (let i = 0; i < dimensions.length; i += 1) {
    const normalizedKey = dimensions[i].key.trim().toLowerCase();
    if (!indexedByKey.has(normalizedKey)) {
      indexedByKey.set(normalizedKey, i);
    }
  }

  const usedIndices = new Set<number>();
  const slots: Array<EvaluationDimensionScore | undefined> = [
    undefined,
    undefined,
    undefined,
    undefined,
  ];

  for (let slotIdx = 0; slotIdx < 4; slotIdx += 1) {
    for (const alias of aliasGroups[slotIdx]) {
      const dimIdx = indexedByKey.get(alias);
      if (dimIdx !== undefined && !usedIndices.has(dimIdx)) {
        slots[slotIdx] = dimensions[dimIdx];
        usedIndices.add(dimIdx);
        break;
      }
    }
  }

  const remaining = dimensions.filter((_, idx) => !usedIndices.has(idx));
  let remCursor = 0;
  for (let slotIdx = 0; slotIdx < 4; slotIdx += 1) {
    if (!slots[slotIdx]) {
      slots[slotIdx] = remaining[remCursor];
      remCursor += 1;
    }
  }

  return [slots[0]!, slots[1]!, slots[2]!, slots[3]!];
}
