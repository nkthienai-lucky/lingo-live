import { compileCatalogSituationToScenario } from '../core/packs/CatalogCompiler';
import type { DailyPlanItem } from '../core/scoring/DailySpeakingPlanner';
import { NBA_MAX_DRILL_SENTENCES } from '../core/scoring/NextBestActionPlanner';
import type { CatalogSituation, SessionRecord, TrainingMode } from '../core/storage/types';
import { selectAiCatalogSituations, useAppStore } from './appStore';
import { launchRetryDrill as retryDrill } from './retryDrill';
import { useSessionStore } from './sessionStore';

/**
 * Debrief session launchers (`UX-DBF-47`): replay / retry-drill logic that used to live inside
 * `DebriefHeroCard`. Every launcher calls `initOnUserGesture()` synchronously at the top (iOS
 * Safari, `ADR-002`/`BR-07`) and refuses while a background evaluation runs, because starting a
 * session bumps the runtime sequence and would discard the pending result.
 */

export type DebriefLaunchResult = 'started' | 'busy' | 'no_key' | 'insecure';

export type DebriefSessionGuard =
  { ok: true } | { ok: false; reason: 'busy' | 'no_key' | 'insecure' };

/** Whether a Debrief CTA may start a Live session right now. */
export function canStartDebriefSession(): DebriefSessionGuard {
  if (useSessionStore.getState().sessionState === 'Evaluating') {
    return { ok: false, reason: 'busy' };
  }
  const app = useAppStore.getState();
  if (!app.isSecureContext) {
    return { ok: false, reason: 'insecure' };
  }
  const hasKey = app.apiKeys.some((k) => k.id === app.activeKeyId || k.isActive);
  if (!hasKey) {
    return { ok: false, reason: 'no_key' };
  }
  return { ok: true };
}

function unlockAudio(): void {
  void useAppStore
    .getState()
    .adapters?.audio.initOnUserGesture()
    .catch(() => undefined);
}

function cleanSentences(sentences: ReadonlyArray<string>): string[] {
  return Array.from(new Set(sentences.map((s) => s.trim()).filter(Boolean)));
}

/**
 * Starts a Retry Drill for specific corrected sentences (`BR-24`) through the one launcher in
 * `retryDrill.ts` (key guard, grading guard, level from the session). `mode` follows the finished
 * session (`UX-DBF-25`): a Coach session retries non-sound mistakes in Coach, everything else is a
 * Pronunciation drill of the corrected sentences. Returns `false` when nothing was started.
 */
export function launchRetryDrill(
  session: Pick<SessionRecord, 'language' | 'track' | 'targetBand' | 'situationId' | 'mode'>,
  sentences: ReadonlyArray<string>,
  mistakeIds: ReadonlyArray<string>,
  options: { phonological?: boolean } = {},
): boolean {
  const targetSentences = cleanSentences(sentences);
  if (targetSentences.length === 0) {
    unlockAudio();
    return false;
  }
  const mode: TrainingMode =
    session.mode === 'coach' && options.phonological === false ? 'coach' : 'pronunciation';
  return (
    retryDrill({
      language: session.language,
      mode,
      track: session.track,
      targetBand: session.targetBand,
      ...(session.situationId ? { situationId: session.situationId } : {}),
      sentences: targetSentences,
      mistakeIds,
    }) === 'started'
  );
}

/**
 * "Drill all" CTA (`UX-DBF-23`): at most 3-5 sentences and the same key / secure-context guard as
 * the other launch buttons, instead of every sentence of the session.
 */
export function launchBatchRetryDrill(
  session: Pick<SessionRecord, 'language' | 'track' | 'targetBand' | 'situationId' | 'mode'>,
  sentences: ReadonlyArray<string>,
  mistakeIds: ReadonlyArray<string>,
): DebriefLaunchResult {
  const guard = canStartDebriefSession();
  if (!guard.ok) {
    return guard.reason;
  }
  const capped = cleanSentences(sentences).slice(0, NBA_MAX_DRILL_SENTENCES);
  return launchRetryDrill(session, capped, mistakeIds) ? 'started' : 'busy';
}

/**
 * Starts a plan item chosen by the daily planner (due mistakes, weakest skill, Study Path). Like the
 * Home hub it first applies the item's exam / scenario to the setup selection, otherwise an
 * `exam_sim` item would run the exam last picked on Home.
 */
export async function launchPlanItem(item: DailyPlanItem): Promise<DebriefLaunchResult> {
  const guard = canStartDebriefSession();
  if (!guard.ok) {
    return guard.reason;
  }
  unlockAudio(); // synchronous, before the first await (iOS Safari)
  if (!item.situationId && (item.scenarioId || item.examId) && item.mode !== 'placement') {
    try {
      await useAppStore.getState().selectSetupAxis({
        language: item.language,
        ...(item.track ? { track: item.track } : {}),
        band: item.targetBand,
        mode: item.mode,
        ...(item.scenarioId ? { scenarioId: item.scenarioId } : {}),
        ...(item.examId ? { examId: item.examId } : {}),
      });
    } catch {
      // Syncing the Home setup selection is best effort; the session itself must still start.
    }
    if (useSessionStore.getState().sessionState === 'Evaluating') {
      return 'busy';
    }
  }
  void useSessionStore.getState().startSession({
    language: item.language,
    ...(item.track ? { track: item.track } : {}),
    targetBand: item.targetBand,
    ...(item.mode !== 'placement' ? { mode: item.mode } : {}),
    ...(item.situationId ? { situationId: item.situationId } : {}),
    ...(item.targetPhrases?.length ? { targetPhrases: item.targetPhrases } : {}),
    ...(item.targetSentences ? { targetSentences: item.targetSentences } : {}),
    ...(item.targetMistakeIds ? { targetMistakeIds: item.targetMistakeIds } : {}),
  });
  useAppStore.getState().setActiveScreen('stage');
  return 'started';
}

/**
 * Replays the same situation with a different twist (`UC-06`), reusing the finished session setup.
 * `keepTwist` (History "Nói lại") replays the twist that was played when it still exists.
 */
export async function replayWithNewTwist(
  session: SessionRecord,
  options: { keepTwist?: boolean } = {},
): Promise<DebriefLaunchResult> {
  unlockAudio();
  const guard = canStartDebriefSession();
  if (!guard.ok) {
    return guard.reason;
  }
  const app = useAppStore.getState();
  const start = (
    params: Parameters<ReturnType<typeof useSessionStore.getState>['startSession']>[0],
  ) => {
    void useSessionStore.getState().startSession(params);
    useAppStore.getState().setActiveScreen('stage');
  };

  if (session.mode === 'interpret') {
    // Interpret has no scenario or twist to vary; "restart" means the same mode again (the empty-session
    // "check your mic" CTA relies on this).
    start({
      language: session.language,
      track: session.track,
      targetBand: session.targetBand,
      mode: 'interpret',
    });
    return 'started';
  }

  let catalogSit: CatalogSituation | undefined;
  if (session.situationId) {
    catalogSit =
      (app.catalogsByLanguage[session.language] ?? []).find((s) => s.id === session.situationId) ??
      selectAiCatalogSituations(app.customScenarios, session.language).find(
        (s) => s.id === session.situationId,
      );
  }
  if (catalogSit) {
    const situation = catalogSit;
    const sameTwistIdx = options.keepTwist
      ? situation.twists.findIndex((twist) => twist === session.twistApplied)
      : -1;
    const candidates = [0, 1, 2].filter(
      (idx) => situation.twists[idx] && situation.twists[idx] !== session.twistApplied,
    );
    const nextTwistIdx =
      sameTwistIdx >= 0
        ? sameTwistIdx
        : (candidates[Math.floor(Math.random() * candidates.length)] ?? 0);
    const compiled = compileCatalogSituationToScenario(situation, {
      twistIndex: nextTwistIdx,
      personaMood: app.settings.personaMood,
    });
    start({
      language: session.language,
      track: session.track,
      targetBand: session.targetBand,
      mode: session.mode,
      scenario: compiled,
      situationId: situation.id,
      twistApplied: compiled.catalogMeta?.twists[nextTwistIdx],
    });
    return 'started';
  }

  const matchedExam = session.examType ? app.examPacksById?.[session.scenarioId] : undefined;
  const matchedScenario = !session.examType
    ? (Object.values(app.scenariosByKey ?? {})
        .flat()
        .find((item) => item.id === session.scenarioId) ??
      (app.customScenarios ?? []).find(
        (item) => item.id === session.scenarioId || item.pack.id === session.scenarioId,
      )?.pack)
    : undefined;
  if (matchedExam || matchedScenario) {
    start({
      language: session.language,
      track: session.track,
      targetBand: session.targetBand,
      mode: session.mode,
      ...(matchedExam ? { examPack: matchedExam } : {}),
      ...(matchedScenario ? { scenario: matchedScenario } : {}),
    });
    return 'started';
  }

  try {
    if (typeof app.selectSetupAxis === 'function' && session.mode !== 'placement') {
      await app.selectSetupAxis({
        language: session.language,
        track: session.track,
        band: session.targetBand,
        mode: session.mode,
        ...(session.examType ? { examId: session.scenarioId } : { scenarioId: session.scenarioId }),
      });
    }
  } catch {
    // Syncing the Home setup selection is best effort; the replay itself must still start.
  }
  if (useSessionStore.getState().sessionState === 'Evaluating') {
    return 'busy';
  }
  start({
    language: session.language,
    track: session.track,
    targetBand: session.targetBand,
    mode: session.mode,
  });
  return 'started';
}
