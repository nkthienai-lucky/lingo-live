import type {
  EvaluationResult,
  LanguageCode,
  MistakeCategory,
  MistakeEntry,
  PhrasebookEntry,
  TrainingMode,
} from '../storage/types';
import { PHRASE_SRS_INTERVAL_DAYS } from './phraseSrs';

const DEFAULT_INJECTION_LIMIT = 2;
const RESOLVE_CONFIRMATION_THRESHOLD = 3;
const ONE_DAY_MS = 86_400_000;

export const MISTAKE_SRS_INTERVAL_DAYS = [1, 3, 7, 21] as const;
export { PHRASE_SRS_INTERVAL_DAYS };

export interface MistakeSelectionOptions {
  now?: number;
  preferDueSrs?: boolean;
  includeRetentionCheck?: boolean;
}

/** Returns true when `category` represents a phonological/prosodic error suited for `pronunciation` drill. */
export function isPhonologicalMistakeCategory(category: MistakeCategory): boolean {
  return category === 'ending_sound' || category === 'tone' || category === 'pitch_mora';
}

/** Returns true when a non-deleted mistake is due for review/injection at `now`. */
export function isMistakeDue(entry: MistakeEntry, now = Date.now()): boolean {
  if (entry.deletedAt || entry.dismissedAt) {
    return false;
  }
  return entry.status === 'open'
    ? (entry.dueAt ?? 0) <= now
    : entry.dueAt != null && entry.dueAt <= now;
}

/** Returns true when a non-deleted phrasebook entry is due for active-recall practice at `now`. */
export function isPhraseDue(entry: PhrasebookEntry, now = Date.now()): boolean {
  if (entry.deletedAt) {
    return false;
  }
  return (entry.dueAt ?? 0) <= now;
}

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
    if (entry.deletedAt || entry.dismissedAt) {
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

function nextMistakeIntervalDays(target: MistakeEntry): number {
  const current = target.intervalDays ?? 0;
  if (target.resolvedCount >= RESOLVE_CONFIRMATION_THRESHOLD) {
    return current >= MISTAKE_SRS_INTERVAL_DAYS[2]
      ? MISTAKE_SRS_INTERVAL_DAYS[3]
      : MISTAKE_SRS_INTERVAL_DAYS[2];
  }
  if (target.resolvedCount === 2) {
    return Math.max(MISTAKE_SRS_INTERVAL_DAYS[1], current);
  }
  const next = MISTAKE_SRS_INTERVAL_DAYS.find((d) => d > current);
  return next ?? MISTAKE_SRS_INTERVAL_DAYS[MISTAKE_SRS_INTERVAL_DAYS.length - 1];
}

/**
 * Increments `resolvedCount` for each unique ID in `resolvedMistakeIds` and transitions
 * `status` to `'resolved'` once `resolvedCount >= 3` (`BR-19`, `TC-22`).
 * In `'pronunciation'` mode, caps `resolvedCount` at 2 so parroting isolated sentences
 * alone cannot mark a pattern fully `'resolved'` without spontaneous transfer.
 */
export function applyResolvedMistakes(
  existing: ReadonlyArray<MistakeEntry>,
  resolvedMistakeIds: ReadonlyArray<string>,
  now = Date.now(),
  opts?: { mode?: TrainingMode },
): MistakeEntry[] {
  const cloned = existing.map((entry) => ({ ...entry }));
  const byId = new Map<string, MistakeEntry>();
  for (const entry of cloned) {
    byId.set(entry.id, entry);
  }

  const isPronunciationDrill = opts?.mode === 'pronunciation';
  const uniqueResolvedIds = new Set(resolvedMistakeIds);
  for (const resolvedId of uniqueResolvedIds) {
    const target = byId.get(resolvedId);
    if (!target || target.deletedAt) {
      continue;
    }

    if (target.dismissedAt) {
      continue;
    }

    if (isPronunciationDrill) {
      target.drillCount = (target.drillCount ?? 0) + 1;
      target.lastReviewedAt = now;
      target.updatedAt = now;
      if (target.status !== 'resolved') {
        target.dueAt = now + ONE_DAY_MS;
        target.intervalDays = Math.max(target.intervalDays ?? 0, MISTAKE_SRS_INTERVAL_DAYS[0]);
        target.resolvedCount = Math.min(2, target.resolvedCount + 1);
      }
      continue;
    }

    target.resolvedCount = Math.min(RESOLVE_CONFIRMATION_THRESHOLD, target.resolvedCount + 1);
    const intervalDays = nextMistakeIntervalDays(target);
    target.intervalDays = intervalDays;
    target.dueAt = now + intervalDays * ONE_DAY_MS;
    target.lastReviewedAt = now;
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
 * Selects up to `limit` (default 2) `open`, non-deleted mistakes for `language`.
 * When `opts` is omitted, prioritizes strictly by `occurrences` desc then `lastSeenAt` desc (`BR-18`, `TC-21`).
 * When `opts.preferDueSrs` is true, prioritizes due open mistakes first and optionally fills
 * remaining slots with due resolved retention checks (`opts.includeRetentionCheck`).
 */
export function selectTopInjectedMistakes(
  mistakes: ReadonlyArray<MistakeEntry>,
  language: LanguageCode,
  limit = DEFAULT_INJECTION_LIMIT,
  opts?: MistakeSelectionOptions,
): MistakeEntry[] {
  const cappedLimit = Math.max(0, Math.floor(limit));
  if (cappedLimit === 0) {
    return [];
  }

  const openMistakes = mistakes.filter(
    (entry) =>
      entry.language === language &&
      entry.status === 'open' &&
      !entry.deletedAt &&
      !entry.dismissedAt,
  );

  if (!opts?.preferDueSrs && !opts?.includeRetentionCheck) {
    return openMistakes
      .sort((a, b) => {
        if (b.occurrences !== a.occurrences) {
          return b.occurrences - a.occurrences;
        }
        return b.lastSeenAt - a.lastSeenAt;
      })
      .slice(0, cappedLimit);
  }

  const now = opts.now ?? Date.now();
  const allSortedOpen = openMistakes.sort((a, b) => {
    if (opts?.preferDueSrs) {
      const aDue = (a.dueAt ?? 0) <= now ? 1 : 0;
      const bDue = (b.dueAt ?? 0) <= now ? 1 : 0;
      if (bDue !== aDue) {
        return bDue - aDue;
      }
    }
    if (b.occurrences !== a.occurrences) {
      return b.occurrences - a.occurrences;
    }
    return b.lastSeenAt - a.lastSeenAt;
  });

  if (!opts.includeRetentionCheck) {
    return allSortedOpen.slice(0, cappedLimit);
  }

  const retentionDue = mistakes
    .filter(
      (entry) =>
        entry.language === language && entry.status === 'resolved' && isMistakeDue(entry, now),
    )
    .sort((a, b) => {
      const dueDiff = (a.dueAt ?? 0) - (b.dueAt ?? 0);
      if (dueDiff !== 0) {
        return dueDiff;
      }
      return b.occurrences - a.occurrences;
    });

  if (retentionDue.length === 0) {
    return allSortedOpen.slice(0, cappedLimit);
  }
  if (allSortedOpen.length === 0) {
    return retentionDue.slice(0, cappedLimit);
  }

  const maxOpen = cappedLimit >= 2 ? cappedLimit - 1 : cappedLimit;
  const openSlice = allSortedOpen.slice(0, maxOpen);
  const remainingSlots = cappedLimit - openSlice.length;
  return [...openSlice, ...retentionDue.slice(0, remainingSlots)];
}

/**
 * Selects up to `limit` (default 3) due non-deleted `PhrasebookEntry` items for active-recall speaking practice.
 */
export function selectDuePhrasesForPractice(
  phrases: ReadonlyArray<PhrasebookEntry>,
  language: LanguageCode,
  limit = 3,
  now = Date.now(),
): PhrasebookEntry[] {
  const cappedLimit = Math.max(0, Math.floor(limit));
  if (cappedLimit === 0) {
    return [];
  }
  return phrases
    .filter((entry) => entry.language === language && isPhraseDue(entry, now))
    .sort((a, b) => {
      const dueDiff = (a.dueAt ?? 0) - (b.dueAt ?? 0);
      if (dueDiff !== 0) {
        return dueDiff;
      }
      const practiceDiff = (a.practiceCount ?? 0) - (b.practiceCount ?? 0);
      if (practiceDiff !== 0) {
        return practiceDiff;
      }
      return b.createdAt - a.createdAt;
    })
    .slice(0, cappedLimit);
}

/**
 * Purely merges post-session `EvaluationResult` updates into the Mistake Bank:
 * - Increments `resolvedCount` for each unique ID in `resolvedMistakeIds` and sets `status = 'resolved'` at `>= 3` (`BR-19`, `TC-22`).
 * - Increments `occurrences` on matching normalized `category + patternSummary`, partially resets `resolvedCount` on open recurrence, or appends new `open` entries.
 */
export function mergeEvaluationMistakes(
  existing: ReadonlyArray<MistakeEntry>,
  evalResult: EvaluationResult,
  language: LanguageCode,
  now = Date.now(),
  opts?: { mode?: TrainingMode },
): MistakeEntry[] {
  const cloned = applyResolvedMistakes(existing, evalResult.resolvedMistakeIds, now, opts);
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

    if (match?.dismissedAt) {
      // The learner said "not a mistake": keep it out of the bank instead of re-opening it.
      continue;
    }

    if (match) {
      match.occurrences += 1;
      match.lastSeenAt = now;
      match.updatedAt = now;
      match.userUtterance = extracted.userUtterance;
      match.correctedUtterance = extracted.correctedUtterance;
      match.explanationVi = extracted.explanationVi;
      match.dueAt = now;
      match.intervalDays = 0;
      if (match.status === 'resolved') {
        match.status = 'open';
        match.resolvedCount = 0;
      } else if (match.resolvedCount > 0) {
        match.resolvedCount = Math.max(0, match.resolvedCount - 1);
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
