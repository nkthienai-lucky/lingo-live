import type {
  EvaluationResult,
  LanguageCode,
  MistakeCategory,
  MistakeEntry,
} from '../storage/types';

const DEFAULT_INJECTION_LIMIT = 2;
const RESOLVE_CONFIRMATION_THRESHOLD = 3;

function normalizePatternSummary(summary: string): string {
  return summary.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function makeMistakeKey(
  language: LanguageCode,
  category: MistakeCategory,
  patternSummary: string,
): string {
  return `${language}::${category}::${normalizePatternSummary(patternSummary)}`;
}

/**
 * Matches an Evaluator `extractedMistakes` item `(language, category, patternSummary)`
 * back to an existing non-deleted `MistakeEntry` (preferring `'open'` entries) for `Retry Drill`.
 */
export function findMistakeByExtractedPattern(
  mistakes: ReadonlyArray<MistakeEntry>,
  language: LanguageCode,
  category: MistakeCategory,
  patternSummary: string,
): MistakeEntry | undefined {
  if (!patternSummary.trim()) {
    return undefined;
  }
  const targetKey = makeMistakeKey(language, category, patternSummary);
  let resolvedMatch: MistakeEntry | undefined;
  for (const entry of mistakes) {
    if (entry.deletedAt) {
      continue;
    }
    if (makeMistakeKey(entry.language, entry.category, entry.patternSummary) !== targetKey) {
      continue;
    }
    if (entry.status === 'open') {
      return entry;
    }
    resolvedMatch = resolvedMatch ?? entry;
  }
  return resolvedMatch;
}

/**
 * Increments `resolvedCount` for each unique ID in `resolvedMistakeIds` and transitions
 * `status` to `'resolved'` once `resolvedCount >= 3` (`BR-19`, `TC-22`).
 */
export function applyResolvedMistakes(
  existing: ReadonlyArray<MistakeEntry>,
  resolvedMistakeIds: ReadonlyArray<string>,
  now = Date.now(),
): MistakeEntry[] {
  const cloned = existing.map((entry) => ({ ...entry }));
  const byId = new Map<string, MistakeEntry>();
  for (const entry of cloned) {
    byId.set(entry.id, entry);
  }

  const uniqueResolvedIds = new Set(resolvedMistakeIds);
  for (const resolvedId of uniqueResolvedIds) {
    const target = byId.get(resolvedId);
    if (!target || target.deletedAt) {
      continue;
    }
    target.resolvedCount = Math.min(RESOLVE_CONFIRMATION_THRESHOLD, target.resolvedCount + 1);
    target.updatedAt = now;
    if (target.resolvedCount >= RESOLVE_CONFIRMATION_THRESHOLD) {
      target.status = 'resolved';
    }
  }
  return cloned;
}

function generateMistakeId(now: number, seq: number): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `mistake-${randomUuid}`;
  }
  return `mistake-${now}-${seq}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Selects up to `limit` (default 2) `open`, non-deleted mistakes for `language`
 * prioritized by `occurrences` descending and `lastSeenAt` descending (`BR-18`, `TC-21`).
 */
export function selectTopInjectedMistakes(
  mistakes: MistakeEntry[],
  language: LanguageCode,
  limit = DEFAULT_INJECTION_LIMIT,
): MistakeEntry[] {
  const cappedLimit = Math.max(0, Math.floor(limit));
  if (cappedLimit === 0) {
    return [];
  }

  return mistakes
    .filter((entry) => entry.language === language && entry.status === 'open' && !entry.deletedAt)
    .sort((a, b) => {
      if (b.occurrences !== a.occurrences) {
        return b.occurrences - a.occurrences;
      }
      return b.lastSeenAt - a.lastSeenAt;
    })
    .slice(0, cappedLimit);
}

/**
 * Purely merges post-session `EvaluationResult` updates into the Mistake Bank:
 * - Increments `resolvedCount` for each unique ID in `resolvedMistakeIds` and sets `status = 'resolved'` at `>= 3` (`BR-19`, `TC-22`).
 * - Increments `occurrences` on matching normalized `category + patternSummary`, or appends new `open` entries.
 */
export function mergeEvaluationMistakes(
  existing: MistakeEntry[],
  evalResult: EvaluationResult,
  language: LanguageCode,
  now = Date.now(),
): MistakeEntry[] {
  const cloned = applyResolvedMistakes(existing, evalResult.resolvedMistakeIds, now);
  const byId = new Map<string, MistakeEntry>();
  const byPatternKey = new Map<string, MistakeEntry>();

  for (const entry of cloned) {
    byId.set(entry.id, entry);
    if (!entry.deletedAt) {
      byPatternKey.set(makeMistakeKey(entry.language, entry.category, entry.patternSummary), entry);
    }
  }

  let createdSeq = 0;
  for (const extracted of evalResult.extractedMistakes) {
    const trimmedSummary = extracted.patternSummary.trim();
    if (!trimmedSummary) {
      continue;
    }

    const key = makeMistakeKey(language, extracted.category, trimmedSummary);
    const match = byPatternKey.get(key);

    if (match) {
      match.occurrences += 1;
      match.lastSeenAt = now;
      match.updatedAt = now;
      match.userUtterance = extracted.userUtterance;
      match.correctedUtterance = extracted.correctedUtterance;
      match.explanationVi = extracted.explanationVi;
      if (match.status === 'resolved') {
        match.status = 'open';
        match.resolvedCount = 0;
      }
      continue;
    }

    createdSeq += 1;
    const newEntry: MistakeEntry = {
      id: generateMistakeId(now, createdSeq),
      language,
      category: extracted.category,
      patternSummary: trimmedSummary,
      userUtterance: extracted.userUtterance,
      correctedUtterance: extracted.correctedUtterance,
      explanationVi: extracted.explanationVi,
      occurrences: 1,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    cloned.push(newEntry);
    byId.set(newEntry.id, newEntry);
    byPatternKey.set(key, newEntry);
  }

  return cloned;
}
