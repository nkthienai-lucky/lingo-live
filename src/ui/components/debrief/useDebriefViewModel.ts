import { useMemo } from 'react';
import {
  buildDailySpeakingPlan,
  type DailySpeakingPlan,
} from '../../../core/scoring/DailySpeakingPlanner';
import { findMistakeByExtractedPattern } from '../../../core/scoring/MistakeBankManager';
import {
  planNextBestAction,
  type NextBestActionPlan,
} from '../../../core/scoring/NextBestActionPlanner';
import {
  computeSpeakingDailySummary,
  computeSpeakingStreakSummary,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import type { MistakeEntry, SessionRecord } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useStudyPathPack } from '../../hooks/useStudyPathPack';
import {
  getEvaluationTrustLevel,
  getTrustedBandDisplay,
  type EvaluationTrustLevel,
} from '../../../state/evaluationHelpers';

/** Debrief shows at most this many "main mistakes" above the fold (`BR-32`, `UX-DBF-11`). */
export const DEBRIEF_TOP_MISTAKES = 2;

export type DebriefConfidenceLevel = 'high' | 'medium' | 'low' | 'none';

export interface DebriefRankedMistake {
  /** Index into `evaluation.extractedMistakes` (stable key for test ids and actions). */
  index: number;
  category: NonNullable<SessionRecord['evaluation']>['extractedMistakes'][number]['category'];
  occurrences: number;
  resolvedCount: number;
  mistakeId: string | null;
}

export interface MistakeProgressSummary {
  /** Mistakes that moved one step closer to resolved (`< 3`). */
  progressed: number;
  /** Mistakes whose resolved count just reached 3. */
  mastered: number;
  /** `{ resolved }` when exactly one mistake progressed, so the chip can show "(x/3)". */
  single: { resolved: number } | null;
}

export interface DebriefViewModelInput {
  session: SessionRecord;
  mistakes: ReadonlyArray<MistakeEntry>;
  sessions: ReadonlyArray<SessionRecord>;
  goalMinutes: number;
  dailyPlan: DailySpeakingPlan | null;
  hasWav: boolean;
  emptySession: boolean;
  canReplay: boolean;
  now?: number;
}

export interface DebriefViewModel {
  trustLevel: EvaluationTrustLevel;
  trustedBand: string | null;
  showRing: boolean;
  ringPct: number | null;
  confidence: { level: DebriefConfidenceLevel; pct: number | null };
  target: { label: string; gap: number | null };
  summaryLine: string | null;
  rankedMistakes: DebriefRankedMistake[];
  topMistakes: DebriefRankedMistake[];
  mistakeProgress: MistakeProgressSummary;
  today: { todayMinutes: number; goalMinutes: number; streakDays: number; sessionDeltaMin: number };
  /** Change against the previous 5 sessions of the same language (`null` when not comparable). */
  deltas: { speed: number | null; filler: number | null };
  nextBestAction: NextBestActionPlan;
}

/**
 * Ring fill for a real (audio) score only. Returns `null` instead of a default percentage when the
 * score cannot be placed on a known scale (`UX-DBF-06`): a made-up ring would look like a result.
 */
export function estimateRingProgressPct(session: SessionRecord): number | null {
  const evaluation = session.evaluation;
  if (!evaluation) {
    return null;
  }
  const clamp = (value: number): number => Math.max(12, Math.min(100, Math.round(value)));
  if (typeof evaluation.scaledNumericScore === 'number') {
    if (session.examType === 'toeic_speaking' || session.examType === 'topik_speaking') {
      return clamp((evaluation.scaledNumericScore / 200) * 100);
    }
    if (
      session.examType === 'hskk_basic' ||
      session.examType === 'hskk_inter' ||
      session.examType === 'hskk_adv'
    ) {
      return clamp(evaluation.scaledNumericScore);
    }
    if (session.examType === 'bjt') {
      return clamp((evaluation.scaledNumericScore / 800) * 100);
    }
  }
  const numeric = Number.parseFloat(evaluation.overallBand);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric <= 9) {
      return clamp((numeric / 9) * 100);
    }
    if (numeric <= 10) {
      return clamp((numeric / 10) * 100);
    }
  }
  switch (evaluation.cefrEquivalent) {
    case 'C2':
      return 96;
    case 'C1':
      return 88;
    case 'B2':
      return 78;
    case 'B1':
      return 66;
    case 'A2':
      return 52;
    case 'A1':
      return 38;
    case 'A0':
      return 22;
    default:
      return null;
  }
}

function resolveConfidence(
  session: SessionRecord,
  trustLevel: EvaluationTrustLevel,
): DebriefViewModel['confidence'] {
  if (trustLevel === 'placeholder' || trustLevel === 'unscored') {
    return { level: 'none', pct: null };
  }
  if (trustLevel === 'estimated') {
    return { level: 'low', pct: null };
  }
  const calibration = session.evaluation?.decisionCalibration;
  const pct = calibration ? Math.round(calibration.cefrConfidence * 100) : null;
  const weak =
    session.evaluation?.partialSampleWarning === true ||
    (calibration !== undefined && calibration.cefrConfidence < 0.6);
  return { level: weak ? 'medium' : 'high', pct };
}

/** Splits evaluator notes into the first sentence (hero summary) and the remainder. */
export function splitFirstSentence(text: string): { first: string | null; rest: string } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { first: null, rest: '' };
  }
  const match = /^.+?[.!?。！？](?=\s|$)/u.exec(trimmed);
  const first = (match ? match[0] : trimmed).trim();
  return { first, rest: trimmed.slice(first.length).trim() };
}

function resolveTarget(session: SessionRecord, trustLevel: EvaluationTrustLevel) {
  const label = session.targetBand;
  const targetNum = Number.parseFloat(label);
  const bandNum = Number.parseFloat(session.evaluation?.overallBand ?? '');
  const comparable =
    trustLevel === 'audio' &&
    Number.isFinite(targetNum) &&
    Number.isFinite(bandNum) &&
    session.examType == null;
  if (!comparable) {
    return { label, gap: null };
  }
  return { label, gap: Math.round((targetNum - bandNum) * 10) / 10 };
}

/** Pure Debrief view-model: score trust, top mistakes, today's progress and the next best action. */
export function buildDebriefViewModel(input: DebriefViewModelInput): DebriefViewModel {
  const { session } = input;
  const trustLevel = getEvaluationTrustLevel(session);
  const trustedBand = getTrustedBandDisplay(session);
  const isAudio = trustLevel === 'audio';
  const extracted = session.evaluation?.extractedMistakes ?? [];

  const rankedMistakes: DebriefRankedMistake[] = extracted
    .map((item, index) => {
      const bank = findMistakeByExtractedPattern(
        input.mistakes,
        session.language,
        item.category,
        item.patternSummary,
      );
      return {
        index,
        category: item.category,
        occurrences: bank?.occurrences ?? 1,
        resolvedCount: bank?.resolvedCount ?? 0,
        mistakeId: bank?.id ?? null,
      };
    })
    .sort((a, b) => b.occurrences - a.occurrences || a.index - b.index);

  const resolvedIds = new Set<string>(session.evaluation?.resolvedMistakeIds ?? []);
  for (const sentence of session.pronunciationMetrics?.sentences ?? []) {
    for (const id of sentence.avoidedMistakeIds ?? []) {
      resolvedIds.add(id);
    }
  }

  const sessionsWithCurrent = input.sessions.some((s) => s.id === session.id)
    ? [...input.sessions]
    : [...input.sessions, session];
  const daily = computeSpeakingDailySummary(sessionsWithCurrent, input.goalMinutes, input.now);
  const streak = computeSpeakingStreakSummary(sessionsWithCurrent, input.goalMinutes, input.now);

  const nextBestAction = planNextBestAction({
    session: {
      language: session.language,
      track: session.track,
      targetBand: session.targetBand,
      mode: session.mode,
    },
    trustLevel,
    ...(session.evaluationMode ? { evaluationMode: session.evaluationMode } : {}),
    emptySession: input.emptySession,
    hasWav: input.hasWav,
    canReplay: input.canReplay,
    sessionMistakes: isAudio
      ? rankedMistakes.map((ranked) => ({
          category: ranked.category,
          sentence: extracted[ranked.index]!.correctedUtterance,
          occurrences: ranked.occurrences,
          ...(ranked.mistakeId ? { mistakeId: ranked.mistakeId } : {}),
        }))
      : [],
    extraSentences: isAudio
      ? (session.evaluation?.upgradeLadder ?? []).flatMap((item) => [
          item.plusOneBand,
          item.naturalTargetBand,
        ])
      : [],
    dailyPlan: input.dailyPlan,
    todayMinutes: daily.todayMinutes,
    goalMinutes: daily.goalMinutes,
  });

  return {
    trustLevel,
    trustedBand,
    showRing: isAudio && trustedBand !== null && estimateRingProgressPct(session) !== null,
    ringPct: isAudio ? estimateRingProgressPct(session) : null,
    confidence: resolveConfidence(session, trustLevel),
    target: resolveTarget(session, trustLevel),
    summaryLine: isAudio
      ? splitFirstSentence(session.evaluation?.audioPronunciationNotesVi ?? '').first
      : null,
    rankedMistakes,
    topMistakes: rankedMistakes.slice(0, DEBRIEF_TOP_MISTAKES),
    mistakeProgress: summarizeMistakeProgress([...resolvedIds], input.mistakes),
    deltas: computeSessionDeltas(session, input.sessions),
    today: {
      todayMinutes: daily.todayMinutes,
      goalMinutes: daily.goalMinutes,
      streakDays: streak.streakDays,
      sessionDeltaMin: Math.round((session.activeSpeakingSec / 60) * 10) / 10,
    },
    nextBestAction,
  };
}

function computeSessionDeltas(
  session: SessionRecord,
  sessions: ReadonlyArray<SessionRecord>,
): DebriefViewModel['deltas'] {
  const prior5 = sessions
    .filter(
      (s) =>
        s.deletedAt == null &&
        s.id !== session.id &&
        s.language === session.language &&
        s.createdAt <= session.createdAt,
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5);

  const priorSpeeds = prior5.filter(
    (s) => typeof s.speedMetric === 'number' && s.speedUnit === session.speedUnit,
  );
  let speed: number | null = null;
  if (typeof session.speedMetric === 'number' && priorSpeeds.length > 0) {
    const avg =
      priorSpeeds.reduce((sum, item) => sum + (item.speedMetric ?? 0), 0) / priorSpeeds.length;
    speed = Math.round(session.speedMetric - avg);
  }

  let filler: number | null = null;
  const priorFillers = prior5.filter((s) => s.evaluationMode !== 'text_fallback');
  if (session.evaluationMode !== 'text_fallback' && priorFillers.length > 0) {
    const current = session.evaluation?.contextualFillerCount ?? session.fillerCount;
    const avg =
      priorFillers.reduce(
        (sum, item) => sum + (item.evaluation?.contextualFillerCount ?? item.fillerCount ?? 0),
        0,
      ) / priorFillers.length;
    filler = Math.round((current - avg) * 10) / 10;
  }
  return { speed, filler };
}

/**
 * `resolvedMistakeIds` counts every correct confirmation, but a mistake is only resolved after 3
 * (`BR-19`). Reports honest progress: steps taken vs mistakes that just reached 3 (`UX-DBF-09`).
 */
export function summarizeMistakeProgress(
  resolvedIds: ReadonlyArray<string>,
  mistakes: ReadonlyArray<MistakeEntry>,
): MistakeProgressSummary {
  let progressed = 0;
  let mastered = 0;
  let lastProgressedCount = 0;
  for (const id of resolvedIds) {
    const entry = mistakes.find((m) => m.id === id);
    if (!entry) {
      continue;
    }
    if (entry.resolvedCount >= 3) {
      mastered += 1;
    } else {
      progressed += 1;
      lastProgressedCount = entry.resolvedCount;
    }
  }
  return {
    progressed,
    mastered,
    single: progressed === 1 && mastered === 0 ? { resolved: lastProgressedCount } : null,
  };
}

/** Reads the stores and memoises `buildDebriefViewModel` for the Debrief screen. */
export function useDebriefViewModel(params: {
  session: SessionRecord;
  hasWav: boolean;
  emptySession: boolean;
}): DebriefViewModel {
  const mistakes = useAppStore((s) => s.mistakes);
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const { session, hasWav, emptySession } = params;

  const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;
  const hasActiveKey = apiKeys.some((k) => k.id === activeKeyId || k.isActive);
  const canReplay = isSecureContext && hasActiveKey && session.mode !== 'interpret';
  // The path is what makes `plan_primary` ("next lesson") possible here (`§0.5 #10`).
  const { pack: studyPathPack, isBuiltinPathLang } = useStudyPathPack(session.language);
  const completedLessonIds =
    settings.studyPathProgress?.[session.language.toLowerCase()]?.completedLessonIds;

  const dailyPlan = useMemo(() => {
    if (session.mode === 'interpret') {
      return null;
    }
    return buildDailySpeakingPlan({
      language: session.language,
      preferredBand: session.targetBand,
      preferredTrack: session.track,
      sessions,
      mistakes,
      phrasebook,
      studyPathPack: isBuiltinPathLang ? studyPathPack : null,
      completedLessonIds: isBuiltinPathLang ? (completedLessonIds ?? []) : [],
      catalogSituations: catalogsByLanguage[session.language] ?? [],
    });
  }, [
    catalogsByLanguage,
    completedLessonIds,
    isBuiltinPathLang,
    mistakes,
    phrasebook,
    session,
    sessions,
    studyPathPack,
  ]);

  return useMemo(
    () =>
      buildDebriefViewModel({
        session,
        mistakes,
        sessions,
        goalMinutes,
        dailyPlan,
        hasWav,
        emptySession,
        canReplay,
      }),
    [canReplay, dailyPlan, emptySession, goalMinutes, hasWav, mistakes, session, sessions],
  );
}
