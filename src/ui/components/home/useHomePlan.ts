import { useCallback, useMemo } from 'react';
import {
  buildDailySpeakingPlan,
  type DailyPlanItem,
  type DailySpeakingPlan,
} from '../../../core/scoring/DailySpeakingPlanner';
import type { StudyPathLesson } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useStudyPathPack } from '../../hooks/useStudyPathPack';

/** Fallback length (minutes) of a plan item that has no lesson with `estimatedMinutes`. */
const DEFAULT_MINUTES: Record<DailyPlanItem['kind'], number> = {
  study_lesson: 5,
  catalog_situation: 5,
  mistake_drill: 2,
  phrase_drill: 2,
  weakness_drill: 4,
};

export interface HomePlan {
  plan: DailySpeakingPlan;
  pathLanguage: string;
  nextLesson: StudyPathLesson | null;
  completedCount: number;
  totalLessons: number;
  /** The Study Path pack failed to load (not merely "no path for this language"), `UX-NAV-29`. */
  pathError: boolean;
  retryPath: () => void;
  minutesFor: (item: DailyPlanItem) => number;
}

/**
 * Daily plan for Home: loads the language's Study Path pack (surfacing a load failure instead of
 * swallowing it) and runs the planner over sessions, mistakes and phrases.
 */
export function useHomePlan(): HomePlan {
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const mistakes = useAppStore((s) => s.mistakes);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);

  const activeLang = settings.preferredLanguage;
  const {
    pack: studyPathPack,
    error: pathError,
    retry: retryPath,
    pathLanguage,
    isBuiltinPathLang,
  } = useStudyPathPack(activeLang);

  const completedIds = settings.studyPathProgress?.[pathLanguage]?.completedLessonIds;
  const completedSet = useMemo(() => new Set(completedIds ?? []), [completedIds]);

  const { nextLesson, completedCount, totalLessons } = useMemo(() => {
    if (!studyPathPack) {
      return { nextLesson: null as StudyPathLesson | null, completedCount: 0, totalLessons: 0 };
    }
    const sorted = studyPathPack.lessons.slice().sort((a, b) => a.order - b.order);
    return {
      nextLesson: sorted.find((l) => !completedSet.has(l.id)) ?? null,
      completedCount: sorted.filter((l) => completedSet.has(l.id)).length,
      totalLessons: sorted.length,
    };
  }, [studyPathPack, completedSet]);

  const plan = useMemo(
    () =>
      buildDailySpeakingPlan({
        language: activeLang,
        preferredBand: settings.preferredBand,
        preferredTrack: settings.preferredTrack,
        sessions,
        mistakes,
        phrasebook,
        studyPathPack: isBuiltinPathLang ? studyPathPack : null,
        completedLessonIds: isBuiltinPathLang ? (completedIds ?? []) : [],
        catalogSituations: isBuiltinPathLang ? (catalogsByLanguage[pathLanguage] ?? []) : [],
      }),
    [
      activeLang,
      isBuiltinPathLang,
      pathLanguage,
      settings.preferredBand,
      settings.preferredTrack,
      completedIds,
      sessions,
      mistakes,
      phrasebook,
      studyPathPack,
      catalogsByLanguage,
    ],
  );

  const minutesFor = useCallback(
    (item: DailyPlanItem): number => {
      const lesson = item.lessonId
        ? studyPathPack?.lessons.find((l) => l.id === item.lessonId)
        : undefined;
      return lesson?.estimatedMinutes ?? DEFAULT_MINUTES[item.kind];
    },
    [studyPathPack],
  );

  return {
    plan,
    pathLanguage,
    nextLesson,
    completedCount,
    totalLessons,
    pathError,
    retryPath,
    minutesFor,
  };
}
