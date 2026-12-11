import { createAppError, type LingoAppError } from '../core/errors/AppError';
import { buildEvaluatorRequest } from '../core/gemini/PromptBuilder';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../core/gemini/modelFallback';
import {
  selectAndTrimEvaluatorClips,
  type GeminiRestClient,
  type TurnAudioInput,
} from '../core/gemini/RestClient';
import { ExamScorerRegistry } from '../core/scoring/ExamScorer';
import { stripJaRubyAnnotations } from '../core/languages/JaRubyParser';
import { mergeEvaluationMistakes } from '../core/scoring/MistakeBankManager';
// Static is fine here: this runner is itself a lazy chunk, so the engine stays out of the entry.
import { computeSessionXpAward } from '../core/scoring/xpProgress';
import type { PlatformAdapters } from '../core/storage/ports';
import { EvaluationResultSchema, parseWithSchema } from '../core/storage/schemas';
import { BUILTIN_LANGUAGE_CODES } from '../core/storage/schemas';
import type {
  EvaluationResult,
  MistakeEntry,
  SessionRecord,
  TurnAudioBlob,
} from '../core/storage/types';
import { useAppStore } from './appStore';
import {
  applyDecisionToFallbackEvaluation,
  applyDecisionToPrimaryEvaluation,
  applyExamScoring,
  buildTextFallbackEvaluation,
  mergePronunciationResultsIntoMetrics,
} from './evaluationHelpers';
import {
  beginEvaluation,
  endEvaluation,
  setEvaluationPhase,
  useEvaluationProgressStore,
  type EvaluationRunHandle,
} from './evaluationProgressStore';
import { toSessionAppError } from './sessionHelpers';
import { recordDiagnostic, transitionSessionState } from './sessionStateOps';
import type { StoreGet, StoreSet } from './sessionTypes';

export interface RunEvaluatorParams {
  set: StoreSet;
  get: StoreGet;
  seqAtStart: number;
  getActiveSeq: () => number;
  adapters: PlatformAdapters;
  restClient: GeminiRestClient;
  examScorerRegistry?: ExamScorerRegistry;
  baseSession: SessionRecord;
  pendingClips: TurnAudioInput[];
  wavBlobsToPersist: TurnAudioBlob[];
  injectedMistakes: MistakeEntry[];
  nowFn: () => number;
  isPartialExam: boolean;
}

/**
 * Adds `xpAwarded` on a session's first save only (`WP-1.5c`): a re-save (re-grade) keeps the
 * stored award. Priors are the store's sessions minus this id. Never throws: if the computation
 * fails the session is saved without an award (`resolveSessionXp` rebuilds it later).
 */
function withXpAward(session: SessionRecord): SessionRecord {
  if (session.xpAwarded) {
    return session;
  }
  try {
    const priors = useAppStore.getState().sessions.filter((x) => x.id !== session.id);
    return { ...session, xpAwarded: computeSessionXpAward(session, priors) };
  } catch {
    return session;
  }
}

/** Best-effort `self` journey anchor after a saved session; never blocks the Debrief. */
function ensureJourneyAnchorInBackground(session: SessionRecord): void {
  void Promise.resolve()
    .then(() => useAppStore.getState().ensureJourneyAnchor?.(session.language))
    .catch(() => undefined);
}

/**
 * Evaluates user speech (Multimodal Audio -> Text-only fallback on 429/503/offline),
 * persists session + WAV blobs + mistakes, and transitions to `Debrief`.
 * Guards every async continuation against `seqAtStart !== getActiveSeq()`.
 * Publishes real progress phases and an abort handle through `evaluationProgressStore` (`UX-DBF-16`).
 */
export async function runEvaluatorAndPersist(params: RunEvaluatorParams): Promise<void> {
  if (params.baseSession.mode === 'interpret') {
    await runEvaluation(params, null);
    return;
  }
  const run = beginEvaluation();
  try {
    await runEvaluation(params, run);
  } finally {
    endEvaluation(run.token);
  }
}

async function runEvaluation(
  params: RunEvaluatorParams,
  run: EvaluationRunHandle | null,
): Promise<void> {
  const {
    set,
    get,
    seqAtStart,
    getActiveSeq,
    adapters,
    restClient,
    examScorerRegistry: providedScorerRegistry,
    baseSession,
    pendingClips,
    wavBlobsToPersist,
    injectedMistakes,
    nowFn,
    isPartialExam,
  } = params;
  const examScorerRegistry = providedScorerRegistry ?? new ExamScorerRegistry();

  const isStale = (): boolean => seqAtStart !== getActiveSeq();

  if (baseSession.mode === 'interpret') {
    const updatedAt = nowFn();
    const interpretSession = withXpAward({
      ...baseSession,
      updatedAt,
      evaluationMode: 'interpret_summary',
    });
    let saveError: LingoAppError | null = null;
    try {
      await adapters.localDb.saveSessionWithAudio(interpretSession, wavBlobsToPersist);
      if (isStale()) {
        return;
      }
      useAppStore
        .getState()
        .recordCompletedSession(interpretSession, useAppStore.getState().mistakes);
      ensureJourneyAnchorInBackground(interpretSession);
    } catch (err) {
      if (isStale()) {
        return;
      }
      saveError = toSessionAppError(err, 'LL-DB-603');
    }

    if (isStale()) {
      return;
    }
    transitionSessionState(set, get, nowFn, 'Debrief', {
      activeSessionRecord: interpretSession,
      error: saveError,
      evaluatingOrigin: null,
      evaluationNotice: null,
    });
    return;
  }

  const { clips, warningCode } = selectAndTrimEvaluatorClips(
    pendingClips,
    baseSession.mode === 'pronunciation'
      ? { maxClips: 8, preferLatestPerPart: true }
      : { maxClips: 5 },
  );
  if (warningCode) {
    recordDiagnostic(set, nowFn, {
      fromState: 'Evaluating',
      toState: 'Evaluating',
      errorCode: warningCode,
    });
  }

  setEvaluationPhase('preparing', {
    clipCount: clips.length,
    clipBytes: clips.reduce((sum, clip) => sum + Math.floor((clip.wavBase64.length * 3) / 4), 0),
  });

  const appState = useAppStore.getState();
  const activeKeyData = await adapters.keyStorage.getActiveKey();
  if (isStale()) {
    return;
  }

  const evalCandidates = resolveModelFallbackCandidates(
    appState.settings.evaluatorModelId,
    activeKeyData?.profile.discoveredEvalModels ?? [],
    3,
    DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  );

  let evaluation: EvaluationResult;
  let evaluationMode: SessionRecord['evaluationMode'];
  let evaluationNotice: 'multimodal_audio' | 'text_only_success' | 'text_fallback';
  let maxRawScore: number | undefined;
  let evalError: LingoAppError | null = null;
  let userRequestedQuickView = false;

  const evalProfile = appState.languageRegistry.getProfile(baseSession.language);
  const curState = get();
  const pronunciationTargetSentences =
    baseSession.mode === 'pronunciation'
      ? (baseSession.pronunciationMetrics?.sentences.map((s) => s.promptText) ??
        curState.pronunciationState?.sentences.map((s) => s.promptText))
      : undefined;
  const retellKeyPoints =
    baseSession.mode === 'retell' ? curState.retellState?.passage.keyPoints : undefined;

  const decisionModelId =
    appState.settings.decisionEnabled === false
      ? ''
      : appState.settings.decisionModelId?.trim() ||
        activeKeyData?.profile.discoveredDecisionModels?.[0]?.trim() ||
        '';
  const decisionPromise =
    decisionModelId && activeKeyData?.rawApiKey.trim()
      ? import('../core/gemini/DecisionClient')
          .then((mod) =>
            mod.evaluateSessionDecisionRubric({
              apiKey: activeKeyData.rawApiKey,
              modelId: decisionModelId,
              language: baseSession.language,
              track: baseSession.track,
              targetBand: baseSession.targetBand,
              mode: baseSession.mode,
              examType: baseSession.examType,
              turns: baseSession.turns,
              clips,
              injectedMistakes,
              ...(pronunciationTargetSentences?.length
                ? { pronunciationSentences: pronunciationTargetSentences }
                : {}),
              ...(retellKeyPoints?.length ? { retellKeyPoints } : {}),
            }),
          )
          .catch(() => null)
      : Promise.resolve(null);

  try {
    if (!activeKeyData?.rawApiKey.trim()) {
      throw createAppError('LL-AUTH-101');
    }

    const activeTargetPhrases = get().activeTargetPhrases ?? [];
    const req = buildEvaluatorRequest({
      language: baseSession.language,
      ...(evalProfile && !BUILTIN_LANGUAGE_CODES.has(baseSession.language.toLowerCase())
        ? { languageLabel: evalProfile.nameVi }
        : {}),
      ...(evalProfile?.bcp47 ? { bcp47: evalProfile.bcp47 } : {}),
      track: baseSession.track,
      targetBand: baseSession.targetBand,
      mode: baseSession.mode,
      examType: baseSession.examType,
      turns: baseSession.turns,
      clips,
      injectedMistakes,
      ...(activeTargetPhrases.length > 0 ? { targetPhrases: activeTargetPhrases } : {}),
      ...(pronunciationTargetSentences?.length ? { pronunciationTargetSentences } : {}),
      ...(retellKeyPoints?.length ? { retellKeyPoints } : {}),
      topicTitle: baseSession.topicTitle,
      textOnlyFallback: clips.length === 0,
    });

    setEvaluationPhase('sending');
    const [{ result: rawEval }, decisionOutput] = await Promise.all([
      runWithEvalModelFallback(evalCandidates, (candidateModelId) => {
        if (run?.signal.aborted) {
          // The learner asked for the quick view: never try another model after an abort.
          throw createAppError('LL-EVAL-506', {
            safeContext: { operation: 'evaluateJson', reason: 'aborted' },
          });
        }
        return restClient.evaluateJson<unknown>({
          apiKey: activeKeyData.rawApiKey,
          modelId: candidateModelId,
          promptText: req.promptText,
          responseSchema: req.responseSchema,
          clips: req.clips,
          ...(run ? { signal: run.signal } : {}),
        });
      }),
      decisionPromise,
    ]);
    if (isStale()) {
      return;
    }
    setEvaluationPhase('scoring');

    const validated = parseWithSchema(EvaluationResultSchema, rawEval, 'LL-EVAL-502');
    const mergedDecision = applyDecisionToPrimaryEvaluation(validated, decisionOutput);
    const scored = applyExamScoring(
      mergedDecision,
      baseSession.examType,
      examScorerRegistry,
      isPartialExam,
    );
    evaluation = scored.evaluation;
    maxRawScore = scored.maxRawScore;
    evaluationMode = clips.length > 0 ? 'multimodal_audio' : 'text_fallback';
    evaluationNotice = clips.length > 0 ? 'multimodal_audio' : 'text_only_success';
  } catch (err) {
    if (isStale()) {
      return;
    }
    evalError = toSessionAppError(err, 'LL-EVAL-506');
    userRequestedQuickView = useEvaluationProgressStore.getState().quickViewRequested;
    // A user-requested quick view must not wait for the optional Decision call (`BR-17`).
    const decisionOutput = userRequestedQuickView ? null : await decisionPromise.catch(() => null);
    if (isStale()) {
      return;
    }
    evaluationMode = 'text_fallback';
    evaluationNotice = 'text_fallback';
    const baseFallback = buildTextFallbackEvaluation({
      language: baseSession.language,
      track: baseSession.track,
      targetBand: baseSession.targetBand,
      examType: baseSession.examType,
      turns: baseSession.turns,
      activeSpeakingSec: baseSession.activeSpeakingSec,
      totalWordCount: baseSession.totalWordCount,
      examScorerRegistry,
      isPartialPart: isPartialExam,
    });
    const upgraded = applyDecisionToFallbackEvaluation({
      fallbackEval: baseFallback,
      decisionOutput,
      language: baseSession.language,
      examType: baseSession.examType,
      examScorerRegistry,
      isPartialPart: isPartialExam,
    });
    evaluation = upgraded.evaluation;
    if (upgraded.maxRawScore !== undefined) {
      maxRawScore = upgraded.maxRawScore;
    }
  }

  if (isStale()) {
    return;
  }

  setEvaluationPhase('saving');
  const updatedAt = nowFn();
  const mergedPronunciationMetrics =
    baseSession.mode === 'pronunciation' && baseSession.pronunciationMetrics
      ? mergePronunciationResultsIntoMetrics(
          baseSession.pronunciationMetrics,
          evaluation.pronunciationSentenceResults,
        )
      : baseSession.pronunciationMetrics;

  if (baseSession.mode === 'pronunciation' && mergedPronunciationMetrics) {
    const avoidedIds = Array.from(
      new Set(mergedPronunciationMetrics.sentences.flatMap((s) => s.avoidedMistakeIds ?? [])),
    );
    if (avoidedIds.length > 0) {
      evaluation = {
        ...evaluation,
        resolvedMistakeIds: Array.from(new Set([...evaluation.resolvedMistakeIds, ...avoidedIds])),
      };
    }
  }

  const normalizePhraseText = (text: string): string =>
    stripJaRubyAnnotations(text).trim().toLowerCase().replace(/\s+/g, ' ');
  const activeTargetPhrases = get().activeTargetPhrases ?? [];
  const activePhraseIds = new Set(activeTargetPhrases.map((entry) => entry.id));
  const detectedUsedPhraseIds: string[] = [];
  if (activeTargetPhrases.length > 0) {
    const combinedUserSpeech = baseSession.turns
      .filter((t) => t.speaker === 'user')
      .map((t) => normalizePhraseText(t.text))
      .filter(Boolean)
      .join(' ');
    if (combinedUserSpeech) {
      for (const entry of activeTargetPhrases) {
        const needle = normalizePhraseText(entry.phrase);
        if (needle && combinedUserSpeech.includes(needle)) {
          detectedUsedPhraseIds.push(entry.id);
        }
      }
    }
  }
  const evaluatorMatchedIds = (evaluation.matchedPhraseIds ?? [])
    .map((id) => id.trim())
    .filter((id) => id.length > 0 && (activePhraseIds.size === 0 || activePhraseIds.has(id)));
  const usedPhraseIds = Array.from(
    new Set([
      ...(baseSession.usedPhraseIds ?? []),
      ...evaluatorMatchedIds,
      ...detectedUsedPhraseIds,
    ]),
  );

  const finalSession = withXpAward({
    ...baseSession,
    updatedAt,
    ...(maxRawScore !== undefined ? { maxRawScore } : {}),
    ...(mergedPronunciationMetrics ? { pronunciationMetrics: mergedPronunciationMetrics } : {}),
    ...(usedPhraseIds.length > 0 ? { usedPhraseIds } : {}),
    fillerCount: evaluation.contextualFillerCount ?? 0,
    evaluation,
    evaluationMode,
  });

  const mergedMistakes =
    evalError === null
      ? mergeEvaluationMistakes(
          useAppStore.getState().mistakes,
          evaluation,
          baseSession.language,
          updatedAt,
          { mode: baseSession.mode },
        )
      : useAppStore.getState().mistakes;

  try {
    await adapters.localDb.saveSessionWithAudio(finalSession, wavBlobsToPersist);
    if (isStale()) {
      return;
    }
    if (evalError === null && mergedMistakes.length > 0) {
      await adapters.localDb.upsertMistakes(mergedMistakes);
      if (isStale()) {
        return;
      }
    }
    if (usedPhraseIds.length > 0) {
      await useAppStore.getState().markPhrasesPracticed?.(usedPhraseIds, updatedAt);
      if (isStale()) {
        return;
      }
    }
    useAppStore.getState().recordCompletedSession(finalSession, mergedMistakes);
    ensureJourneyAnchorInBackground(finalSession);
  } catch (err) {
    if (isStale()) {
      return;
    }
    evalError = evalError ?? toSessionAppError(err, 'LL-DB-603');
  }

  if (isStale()) {
    return;
  }

  transitionSessionState(
    set,
    get,
    nowFn,
    'Debrief',
    {
      activeSessionRecord: finalSession,
      // A learner-chosen quick view is not a failure: no error banner, WAVs stay for a re-grade.
      error: userRequestedQuickView ? null : evalError,
      evaluatingOrigin: null,
      evaluationNotice,
    },
    evalError
      ? {
          errorCode: evalError.code,
          ...(evalError.httpStatus !== undefined ? { httpStatus: evalError.httpStatus } : {}),
        }
      : undefined,
  );
}
