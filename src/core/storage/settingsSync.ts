import type { AppSettings } from './types';

export type StudyPathProgressMap = NonNullable<AppSettings['studyPathProgress']>;

/**
 * Merges multi-device `studyPathProgress` maps via per-language set-union of
 * `completedLessonIds` and `max(updatedAt)` so offline completions on different
 * devices never overwrite each other during LWW settings sync.
 */
export function mergeStudyPathProgress(
  local?: StudyPathProgressMap,
  incoming?: StudyPathProgressMap,
): StudyPathProgressMap | undefined {
  if (!local && !incoming) {
    return undefined;
  }

  const merged: StudyPathProgressMap = {};
  const languages = new Set<string>([...Object.keys(local ?? {}), ...Object.keys(incoming ?? {})]);

  for (const lang of languages) {
    const localEntry = local?.[lang];
    const incomingEntry = incoming?.[lang];
    const unionIds = Array.from(
      new Set<string>([
        ...(localEntry?.completedLessonIds ?? []),
        ...(incomingEntry?.completedLessonIds ?? []),
      ]),
    ).sort();
    merged[lang] = {
      completedLessonIds: unionIds,
      updatedAt: Math.max(localEntry?.updatedAt ?? 0, incomingEntry?.updatedAt ?? 0),
    };
  }

  return merged;
}
