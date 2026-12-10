import { createAppError, LingoAppError } from '../errors/AppError';

export interface DiscoveredModels {
  liveModels: string[];
  evalModels: string[];
  translateModels: string[];
  decisionModels?: string[];
  recommendedLiveModel: string | null;
  recommendedEvalModel: string | null;
  recommendedTranslateModel: string | null;
  recommendedDecisionModel?: string | null;
}

export const DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL = 'gemini-4-hydrogen';

export function isGemini4Model(modelId: string): boolean {
  return /^gemini-4\b/i.test(normalizeModelId(modelId));
}

const FALLBACK_ELIGIBLE_CODES = new Set([
  'LL-NET-204',
  'LL-NET-206',
  'LL-NET-207',
  'LL-EVAL-503',
  'LL-EVAL-506',
]);

export function isFallbackEligibleModelError(
  err: unknown,
  options?: { fallbackOnTimeout?: boolean },
): boolean {
  if (!(err instanceof LingoAppError) || !FALLBACK_ELIGIBLE_CODES.has(err.code)) {
    return false;
  }
  if (err.code === 'LL-EVAL-506' && err.safeContext?.reason === 'aborted') {
    return false;
  }
  if (err.code === 'LL-EVAL-506' && err.safeContext?.reason === 'timeout') {
    return Boolean(options?.fallbackOnTimeout);
  }
  return true;
}

/**
 * Builds ordered deduplicated model candidates keeping `primaryModel` first, then remaining Gemini 4
 * models in discovered order, then older fallback models, then an optional last-resort default.
 */
export function resolveModelFallbackCandidates(
  primaryModel: string | undefined,
  discoveredModels: ReadonlyArray<string>,
  maxCandidates = 3,
  fallbackDefault?: string,
): string[] {
  const seen = new Set<string>();
  const gemini4Queue: string[] = [];
  const olderQueue: string[] = [];

  const pushOrdered = (raw: string | undefined, toFrontPrimary = false) => {
    const clean = raw ? normalizeModelId(raw) : '';
    if (!clean || seen.has(clean)) {
      return;
    }
    seen.add(clean);
    if (toFrontPrimary) {
      gemini4Queue.unshift(clean);
      return;
    }
    if (isGemini4Model(clean)) {
      gemini4Queue.push(clean);
    } else {
      olderQueue.push(clean);
    }
  };

  const primaryClean = primaryModel ? normalizeModelId(primaryModel) : '';
  for (const model of discoveredModels) {
    const clean = normalizeModelId(model);
    if (clean && clean !== primaryClean) {
      pushOrdered(clean);
    }
  }

  const ordered: string[] = [];
  if (primaryClean) {
    ordered.push(primaryClean);
  }
  for (const m of gemini4Queue) {
    if (!ordered.includes(m)) ordered.push(m);
  }
  for (const m of olderQueue) {
    if (!ordered.includes(m)) ordered.push(m);
  }
  const fallbackClean = fallbackDefault ? normalizeModelId(fallbackDefault) : '';
  if (fallbackClean && !ordered.includes(fallbackClean)) {
    ordered.push(fallbackClean);
  }

  return ordered.slice(0, Math.max(1, maxCandidates));
}

/**
 * Tries candidate models sequentially when model/availability errors occur (`404`/`429`/`503`/timeout),
 * while immediately rethrowing auth (`LL-AUTH-*`) or schema/validation failures.
 */
export async function runWithEvalModelFallback<T>(
  candidates: ReadonlyArray<string>,
  attempt: (modelId: string) => Promise<T>,
  options?: { fallbackOnTimeout?: boolean },
): Promise<{ result: T; modelUsed: string; fallbackAttempted: boolean }> {
  const usable = candidates.map((m) => normalizeModelId(m)).filter((m) => m.length > 0);
  if (usable.length === 0) {
    throw createAppError('LL-NET-207');
  }

  let lastErr: unknown;
  for (let i = 0; i < usable.length; i += 1) {
    const modelId = usable[i];
    try {
      const result = await attempt(modelId);
      return {
        result,
        modelUsed: modelId,
        fallbackAttempted: i > 0,
      };
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleModelError(err, options) || i === usable.length - 1) {
        throw err;
      }
    }
  }

  throw lastErr;
}

export function normalizeModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//, '');
}
