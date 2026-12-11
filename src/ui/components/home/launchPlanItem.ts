import type { DailyPlanItem } from '../../../core/scoring/DailySpeakingPlanner';
import { t } from '../../../locales';
import type { StudyPathLesson } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';

/** A Study Path lesson as a plan item, so every Home launcher goes through one code path. */
export function lessonToPlanItem(lesson: StudyPathLesson, language: string): DailyPlanItem {
  return {
    id: `plan-lesson-${lesson.id}`,
    kind: 'study_lesson',
    titleVi: t('uxHome.plan.lesson', { order: lesson.order, title: lesson.titleVi }),
    subtitleVi: lesson.goalVi,
    mode: lesson.mode,
    language,
    track: lesson.track,
    targetBand: lesson.targetBand,
    lessonId: lesson.id,
    ...(lesson.scenarioId ? { scenarioId: lesson.scenarioId } : {}),
    ...(lesson.situationId ? { situationId: lesson.situationId } : {}),
    ...(lesson.examId ? { examId: lesson.examId } : {}),
  };
}

/**
 * Selects the axes a plan item needs, then starts the Live session with exactly its parameters and
 * moves to the Stage. The caller has already unlocked audio in the click (`ADR-002`) and checked the
 * start guard; errors propagate so the caller can show a retry.
 */
export async function launchPlanItem(item: DailyPlanItem): Promise<void> {
  const current = useSessionStore.getState().sessionState;
  if (current === 'Debrief' || current === 'ErrorFallback') {
    useSessionStore.getState().resetToIdle();
  }
  const isPlacement = item.mode === 'placement';

  if (item.situationId) {
    if (!useAppStore.getState().catalogsByLanguage[item.language]) {
      await useAppStore.getState().loadCatalogForLanguage(item.language);
    }
    await useAppStore.getState().selectCatalogSituation(item.situationId);
    if (!isPlacement) {
      await useAppStore.getState().selectSetupAxis({
        ...(item.track ? { track: item.track } : {}),
        mode: item.mode as Exclude<typeof item.mode, 'placement'>,
      });
    }
  } else if (item.scenarioId || item.examId || item.track) {
    await useAppStore.getState().selectSetupAxis({
      language: item.language,
      ...(item.track ? { track: item.track } : {}),
      band: item.targetBand,
      ...(!isPlacement ? { mode: item.mode as Exclude<typeof item.mode, 'placement'> } : {}),
      ...(item.scenarioId ? { scenarioId: item.scenarioId } : {}),
      ...(item.examId ? { examId: item.examId } : {}),
    });
  }

  if (item.lessonId) {
    useAppStore.getState().setActiveStudyPathLesson(item.lessonId);
  }
  void useSessionStore.getState().startSession({
    language: item.language,
    ...(item.track ? { track: item.track } : {}),
    targetBand: item.targetBand,
    ...(!isPlacement ? { mode: item.mode } : {}),
    ...(item.situationId ? { situationId: item.situationId } : {}),
    ...(item.targetPhrases?.length ? { targetPhrases: item.targetPhrases } : {}),
    ...(item.targetSentences ? { targetSentences: item.targetSentences } : {}),
    ...(item.targetMistakeIds ? { targetMistakeIds: item.targetMistakeIds } : {}),
  });
  useAppStore.getState().setActiveScreen('stage');
}

/** Starts the session with the axes already stored (the hero's "bài đang chọn" source). */
export function startCurrentSetup(): void {
  void useSessionStore.getState().startSession();
  useAppStore.getState().setActiveScreen('stage');
}
