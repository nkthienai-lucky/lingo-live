import {
  deriveTrackFromCatalog,
  mapBandToCatalogLevel,
  mapCatalogLevelToTargetBand,
  resolveSituationNativeLevel,
} from '../languages/LanguageRegistry';
import type {
  CatalogSituation,
  CefrLevel,
  LanguageCode,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  StudyPathPack,
  TrackId,
  TrainingMode,
} from '../storage/types';
import {
  isMistakeDue,
  isPhonologicalMistakeCategory,
  selectDuePhrasesForPractice,
} from './MistakeBankManager';
import { computeWeaknessRadar, type WeaknessAxisId } from './WeaknessRadarCalc';
import { mapTargetBandToCefr } from './WpmSpmCpmCalculator';
import { t } from '../../locales';

export interface DailyPlanItem {
  id: string;
  kind: 'study_lesson' | 'mistake_drill' | 'phrase_drill' | 'weakness_drill' | 'catalog_situation';
  titleVi: string;
  subtitleVi: string;
  mode: TrainingMode;
  language: LanguageCode;
  track?: TrackId;
  targetBand: string;
  lessonId?: string;
  scenarioId?: string;
  situationId?: string;
  examId?: string;
  targetSentences?: string[];
  targetMistakeIds?: string[];
  targetPhrases?: PhrasebookEntry[];
}

export interface DailySpeakingPlan {
  language: LanguageCode;
  primary: DailyPlanItem | null;
  quickDrills: DailyPlanItem[];
  dueMistakesCount: number;
  duePhrasesCount: number;
  weakestAxis: WeaknessAxisId | null;
  weakestScorePct: number | null;
}

const CEFR_RANK: Record<CefrLevel, number> = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

const AXIS_MODE_MAP: Record<WeaknessAxisId, TrainingMode> = {
  pronunciation: 'pronunciation',
  fluency: 'drill_432',
  grammar: 'coach',
  lexical: 'retell',
};

/** Resolved per call so the plan follows the active UI locale (`uxHome.plan.axis.*`, eager fragment). */
function axisLabel(axis: WeaknessAxisId): string {
  return t(`uxHome.plan.axis.${axis}.label`);
}

function axisSubtitle(axis: WeaknessAxisId): string {
  return t(`uxHome.plan.axis.${axis}.subtitle`);
}

function selectNextCatalogSituation(
  situations: ReadonlyArray<CatalogSituation>,
  language: LanguageCode,
  targetRank: number,
  sessions: ReadonlyArray<SessionRecord>,
  preferredNativeLevel?: string,
): CatalogSituation | null {
  const forLang = situations.filter((sit) => sit.language === language);
  if (forLang.length === 0) {
    return null;
  }

  const completedSitIds = new Set(
    sessions
      .filter((s) => !s.deletedAt && s.situationId && s.activeSpeakingSec >= 30)
      .map((s) => s.situationId!),
  );
  const uncompleted = forLang.filter((sit) => !completedSitIds.has(sit.id));
  const pool = uncompleted.length > 0 ? uncompleted : forLang;

  let best = pool[0]!;
  let bestDist = Math.abs(CEFR_RANK[best.level] - targetRank);
  let bestNativeMatch =
    preferredNativeLevel !== undefined &&
    resolveSituationNativeLevel(best) === preferredNativeLevel;
  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i]!;
    const dist = Math.abs(CEFR_RANK[candidate.level] - targetRank);
    const nativeMatch =
      preferredNativeLevel !== undefined &&
      resolveSituationNativeLevel(candidate) === preferredNativeLevel;
    if (dist < bestDist || (dist === bestDist && nativeMatch && !bestNativeMatch)) {
      best = candidate;
      bestDist = dist;
      bestNativeMatch = nativeMatch;
    }
  }
  return best;
}

/**
 * Builds a personalized daily speaking plan combining Study Path progression,
 * CEFR-aware placement skip, due SRS Mistakes & Phrasebook active recall,
 * and Weakness Radar targeted drills.
 */
export function buildDailySpeakingPlan(input: {
  language: LanguageCode;
  preferredTrack?: TrackId;
  preferredBand: string;
  sessions: ReadonlyArray<SessionRecord>;
  mistakes: ReadonlyArray<MistakeEntry>;
  phrasebook: ReadonlyArray<PhrasebookEntry>;
  studyPathPack: StudyPathPack | null;
  completedLessonIds: ReadonlyArray<string>;
  catalogSituations?: ReadonlyArray<CatalogSituation>;
  now?: number;
}): DailySpeakingPlan {
  const now = input.now ?? Date.now();
  const targetCefr = mapTargetBandToCefr(input.preferredBand);
  const targetRank = CEFR_RANK[targetCefr];

  const radar = computeWeaknessRadar(input.sessions, input.language);
  const weakestAxis = radar.eligible ? radar.weakestAxis : null;
  const weakestScorePct =
    radar.eligible && weakestAxis
      ? (radar.axes.find((a) => a.axis === weakestAxis)?.scorePercent ?? null)
      : null;

  const completedSet = new Set(input.completedLessonIds);
  let primary: DailyPlanItem | null = null;

  if (input.studyPathPack && input.studyPathPack.lessons.length > 0) {
    const orderedLessons = [...input.studyPathPack.lessons].sort((a, b) => a.order - b.order);
    const uncompleted = orderedLessons.filter((lesson) => !completedSet.has(lesson.id));
    if (uncompleted.length > 0) {
      const minRank = Math.max(0, targetRank - 1);
      const preferredExamLesson =
        input.preferredTrack === 'exam'
          ? (uncompleted.find(
              (lesson) =>
                lesson.track === 'exam' &&
                CEFR_RANK[mapTargetBandToCefr(lesson.targetBand)] >= minRank,
            ) ?? uncompleted.find((lesson) => lesson.track === 'exam'))
          : undefined;
      const nextLesson =
        preferredExamLesson ??
        uncompleted.find(
          (lesson) => CEFR_RANK[mapTargetBandToCefr(lesson.targetBand)] >= minRank,
        ) ??
        uncompleted[0]!;
      primary = {
        id: `plan-lesson-${nextLesson.id}`,
        kind: 'study_lesson',
        titleVi: t('uxHome.plan.lesson', { order: nextLesson.order, title: nextLesson.titleVi }),
        subtitleVi: nextLesson.goalVi,
        mode: nextLesson.mode,
        language: input.language,
        track: nextLesson.track,
        targetBand: nextLesson.targetBand,
        lessonId: nextLesson.id,
        ...(nextLesson.scenarioId ? { scenarioId: nextLesson.scenarioId } : {}),
        ...(nextLesson.situationId ? { situationId: nextLesson.situationId } : {}),
        ...(nextLesson.examId ? { examId: nextLesson.examId } : {}),
      };
    }
  }

  if (!primary && input.catalogSituations && input.catalogSituations.length > 0) {
    const preferredNativeLevel = mapBandToCatalogLevel(input.language, input.preferredBand);
    const situation = selectNextCatalogSituation(
      input.catalogSituations,
      input.language,
      targetRank,
      input.sessions,
      preferredNativeLevel,
    );
    if (situation) {
      const mode: TrainingMode =
        weakestAxis !== null
          ? AXIS_MODE_MAP[weakestAxis]
          : (situation.recommendedModes?.[0] ?? 'roleplay');
      primary = {
        id: `plan-situation-${situation.id}`,
        kind: 'catalog_situation',
        titleVi: situation.titleVi,
        subtitleVi: situation.goalVi,
        mode,
        language: input.language,
        track: deriveTrackFromCatalog(situation.level, situation.domain),
        targetBand: mapCatalogLevelToTargetBand(
          situation.language,
          resolveSituationNativeLevel(situation),
          input.preferredBand,
        ),
        scenarioId: situation.id,
        situationId: situation.id,
      };
    }
  }

  const dueOpenMistakes = input.mistakes
    .filter(
      (entry) =>
        entry.language === input.language &&
        !entry.deletedAt &&
        entry.status === 'open' &&
        isMistakeDue(entry, now),
    )
    .sort((a, b) => {
      if (b.occurrences !== a.occurrences) {
        return b.occurrences - a.occurrences;
      }
      return b.lastSeenAt - a.lastSeenAt;
    });

  const dueRetentionMistakes = input.mistakes
    .filter(
      (entry) =>
        entry.language === input.language &&
        !entry.deletedAt &&
        entry.status === 'resolved' &&
        isMistakeDue(entry, now),
    )
    .sort((a, b) => {
      const dueDiff = (a.dueAt ?? 0) - (b.dueAt ?? 0);
      if (dueDiff !== 0) {
        return dueDiff;
      }
      return b.occurrences - a.occurrences;
    });

  const dueMistakesCount = dueOpenMistakes.length + dueRetentionMistakes.length;
  const allDueMistakes = [...dueOpenMistakes, ...dueRetentionMistakes];
  const allDuePhrases = selectDuePhrasesForPractice(input.phrasebook, input.language, 100, now);
  const duePhrasesCount = allDuePhrases.length;

  const candidateDrills: DailyPlanItem[] = [];

  if (allDueMistakes.length > 0) {
    const drillMistakes = allDueMistakes.slice(0, 4);
    const topMistake = drillMistakes[0]!;
    const isPhonological = isPhonologicalMistakeCategory(topMistake.category);
    const patternHints = drillMistakes
      .map((m) => m.patternSummary)
      .slice(0, 2)
      .join(' · ');

    if (isPhonological) {
      const corrected = topMistake.correctedUtterance.trim();
      candidateDrills.push({
        id: 'plan-drill-mistakes',
        kind: 'mistake_drill',
        titleVi: t('uxHome.plan.mistakes.title', { count: drillMistakes.length }),
        subtitleVi: patternHints,
        mode: 'pronunciation',
        language: input.language,
        targetBand: input.preferredBand,
        ...(corrected ? { targetSentences: [corrected] } : {}),
        targetMistakeIds: drillMistakes.map((m) => m.id),
      });
    } else {
      candidateDrills.push({
        id: 'plan-drill-mistakes',
        kind: 'mistake_drill',
        titleVi: t('uxHome.plan.mistakes.title', { count: drillMistakes.length }),
        subtitleVi: t('uxHome.plan.mistakes.subtitle_active', { hints: patternHints }),
        mode: 'coach',
        language: input.language,
        targetBand: input.preferredBand,
        targetMistakeIds: drillMistakes.map((m) => m.id),
      });
    }
  }

  if (duePhrasesCount > 0) {
    const drillPhrases = allDuePhrases.slice(0, 3);
    candidateDrills.push({
      id: 'plan-drill-phrases',
      kind: 'phrase_drill',
      titleVi: t('uxHome.plan.phrases.title', { count: drillPhrases.length }),
      subtitleVi: drillPhrases
        .map((p) => p.phrase)
        .slice(0, 2)
        .join(' · '),
      mode: 'coach',
      language: input.language,
      targetBand: input.preferredBand,
      targetSentences: drillPhrases.map((p) => p.phrase),
      targetPhrases: drillPhrases,
    });
  }

  if (radar.eligible && weakestAxis && weakestScorePct !== null && weakestScorePct < 75) {
    candidateDrills.push({
      id: `plan-drill-weakness-${weakestAxis}`,
      kind: 'weakness_drill',
      titleVi: t('uxHome.plan.weakness.title', {
        axis: axisLabel(weakestAxis),
        percent: weakestScorePct,
      }),
      subtitleVi: axisSubtitle(weakestAxis),
      mode: AXIS_MODE_MAP[weakestAxis],
      language: input.language,
      targetBand: input.preferredBand,
    });
  }

  if (candidateDrills.length < 2) {
    const normalizePhrase = (text: string): string =>
      text
        .replace(/\{([^|{}]+)\|[^|{}]+\}/g, '$1')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
    const pinnedSet = new Set(
      input.phrasebook
        .filter((p) => !p.deletedAt && p.language === input.language)
        .map((p) => normalizePhrase(p.phrase)),
    );
    const latestSessionWithUpgrades = [...input.sessions]
      .filter(
        (s) =>
          s.deletedAt == null &&
          s.language === input.language &&
          (s.evaluation?.upgradeLadder?.length ?? 0) > 0,
      )
      .sort((a, b) => b.createdAt - a.createdAt)[0];

    const unpinnedUpgrades: string[] = [];
    const seenUpgrades = new Set<string>();
    for (const item of latestSessionWithUpgrades?.evaluation?.upgradeLadder ?? []) {
      const candidate = item.naturalTargetBand.trim();
      const norm = normalizePhrase(candidate);
      if (!norm || pinnedSet.has(norm) || seenUpgrades.has(norm)) {
        continue;
      }
      seenUpgrades.add(norm);
      unpinnedUpgrades.push(candidate);
      if (unpinnedUpgrades.length >= 2) {
        break;
      }
    }

    if (unpinnedUpgrades.length > 0) {
      candidateDrills.push({
        id: 'upgrade-transfer',
        kind: 'weakness_drill',
        titleVi: t('uxHome.plan.upgrade.title'),
        subtitleVi: unpinnedUpgrades.join(' · '),
        mode: 'coach',
        language: input.language,
        targetBand: input.preferredBand,
        targetSentences: unpinnedUpgrades,
      });
    }
  }

  if (input.preferredTrack === 'exam' && candidateDrills.length < 2) {
    const examLessons = (input.studyPathPack?.lessons ?? []).filter((l) => l.track === 'exam');
    const examLesson = examLessons.find((l) => !completedSet.has(l.id)) ?? examLessons[0];
    candidateDrills.push({
      id: 'plan-drill-exam-readiness',
      kind: 'study_lesson',
      titleVi: examLesson
        ? t('uxHome.plan.exam.title', { title: examLesson.titleVi })
        : t('uxHome.plan.exam.title_default'),
      subtitleVi: examLesson
        ? examLesson.goalVi
        : t('uxHome.plan.exam.subtitle_default', { band: input.preferredBand }),
      mode: 'exam_sim',
      language: input.language,
      track: 'exam',
      targetBand: examLesson?.targetBand ?? input.preferredBand,
      ...(examLesson?.examId ? { examId: examLesson.examId } : {}),
    });
  }

  return {
    language: input.language,
    primary,
    quickDrills: candidateDrills.slice(0, 2),
    dueMistakesCount,
    duePhrasesCount,
    weakestAxis,
    weakestScorePct,
  };
}
