import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildDailySpeakingPlan,
  type DailyPlanItem,
  type DailySpeakingPlan,
} from '../../../core/scoring/DailySpeakingPlanner';
import type { StudyPathLesson, StudyPathPack } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';

const BUILTIN_PATH_LANGS = new Set(['en', 'zh', 'ja', 'ko']);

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
  const manifest = useAppStore((s) => s.manifest);
  const packLoader = useAppStore((s) => s.packLoader);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);

  const [studyPathPack, setStudyPathPack] = useState<StudyPathPack | null>(null);
  const [pathError, setPathError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const activeLang = settings.preferredLanguage;
  const isBuiltinPathLang = BUILTIN_PATH_LANGS.has(activeLang.toLowerCase());
  const pathLanguage = isBuiltinPathLang ? activeLang.toLowerCase() : 'en';

  useEffect(() => {
    let cancelled = false;
    const loadPath = async () => {
      if (!packLoader.loadStudyPathPack) {
        return;
      }
      const entry = manifest?.studyPaths?.find((item) => item.language === pathLanguage);
      if (!entry) {
        setStudyPathPack(null);
        setPathError(false);
        return;
      }
      try {
        const loaded = await packLoader.loadStudyPathPack(entry.path);
        if (!cancelled) {
          setStudyPathPack(loaded);
          setPathError(false);
        }
      } catch {
        if (!cancelled) {
          setStudyPathPack(null);
          setPathError(true);
        }
      }
    };
    void loadPath();
    return () => {
      cancelled = true;
    };
  }, [manifest, packLoader, pathLanguage, retryTick]);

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

  const retryPath = useCallback(() => setRetryTick((tick) => tick + 1), []);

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
