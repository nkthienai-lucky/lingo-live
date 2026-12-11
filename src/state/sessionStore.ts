import { vibrateShort } from './haptics';
import { create } from 'zustand';
import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { registerSessionStore } from './sessionPhase';
import { createAppError } from '../core/errors/AppError';
import type { LiveSetupOptions, LiveWsLike } from '../core/gemini/LiveWsClient';
import { resolveModelFallbackCandidates } from '../core/gemini/modelFallback';
import type { GeminiRestClient, TurnAudioInput } from '../core/gemini/RestClient';
import { getAllowedBandsForTrack } from '../core/languages/LanguageRegistry';
import { selectTopInjectedMistakes } from '../core/scoring/MistakeBankManager';
import { BUILTIN_LANGUAGE_CODES } from '../core/storage/constants';
import type {
  DebateSessionConfig,
  ExamPack,
  LanguageCode,
  MistakeEntry,
  PhrasebookEntry,
  ScenarioPack,
  SessionRecord,
  TrackId,
  TrainingMode,
  TurnAudioBlob,
} from '../core/storage/types';
import { resolveUxSettings } from '../core/storage/uxSettingsDefaults';
import { t } from '../locales';
import { attachRecoveryIntentSubscription, useAppStore } from './appStore';
import { useToastStore } from './toastStore';
import {
  getExamScratchpadKey,
  isExamMicLocked,
  isFlexibleExamSpeakActive,
  readExamScratchpad,
} from './examHelpers';
import {
  appendPlacementTurn,
  buildBaseSessionRecord,
  buildShadowingTurns,
  createInitialPlacementState,
  generateSessionId,
  hasValidUserContent,
  needsCatalogScenarioCompile,
  readBlobBytes,
  resolveExamFromApp,
  resolveIsPartialExam,
  resolveRestoredShadowingPhase,
  resolveScenarioFromApp,
  resolveScenarioFromAppAsync,
  toSessionAppError,
} from './sessionHelpers';
import {
  armSilenceNudgeTimer,
  clearAllTimers,
  clearTimer,
  commitAiDraftTurn,
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  recordDiagnostic,
  suspendMicGateOnRuntime,
  syncMicGate,
  teardownRuntime,
  transitionReadySubState,
  transitionSessionState,
} from './sessionStateOps';
import {
  buildInitialSessionState,
  type DiagnosticEvent,
  type ExamRuntimeState,
  type PlacementRuntimeState,
  type PlacementTurnSubmission,
  type ReadySubState,
  type SessionRuntime,
  type SessionRuntimeDeps,
  type SessionState,
  type SessionStoreState,
  type ShadowingPhase,
  type ShadowingTurnEntry,
  type StartSessionParams,
  type StoreGet,
  type StoreSet,
} from './sessionTypes';

export type {
  DiagnosticEvent,
  ExamRuntimeState,
  PlacementRuntimeState,
  PlacementTurnSubmission,
  ReadySubState,
  SessionState,
  SessionStoreState,
  ShadowingPhase,
  ShadowingTurnEntry,
  StartSessionParams,
};
export { getExamScratchpadKey, readExamScratchpad };

interface LastRetryContext {
  restClient?: GeminiRestClient;
  nowFn?: () => number;
  examPack?: ExamPack | null;
  examPartFilter?: string;
  injectedMistakes?: MistakeEntry[];
}

let activeRuntimeSeq = 0;

/**
 * Background grading (`Evaluating`) is only valid while its runtime sequence is current; starting
 * or viewing another session bumps `activeRuntimeSeq` and the `isStale()` guard would silently
 * drop the pending result (`BR-17`, `BR-31`). Returns `true` (after telling the learner) so callers
 * bail out before any state change.
 */
function refuseWhileGrading(get: () => SessionStoreState): boolean {
  if (get().sessionState !== 'Evaluating') {
    return false;
  }
  useToastStore
    .getState()
    .push({ tone: 'info', message: t('uxDebrief.blockedWhileGrading.toast') });
  return true;
}
let placementRequestSeq = 0;
let placementAbortSeq = 0;
let runtime: SessionRuntime | null = null;
let lastRetryContext: LastRetryContext | null = null;
let loadedPlacementRunner: typeof import('./placementRunner') | null = null;
let loadedShadowingRunner: typeof import('./shadowingRunner') | null = null;
let loadedEvaluationRunner: typeof import('./evaluationRunner') | null = null;
let loadedReflexRunner: typeof import('./runners/reflexRunner') | null = null;
let loadedPronunciationRunner: typeof import('./runners/pronunciationRunner') | null = null;
type SessionRuntimeBundle = typeof import('./sessionRuntimeBundle');

let runtimeBundleCache: SessionRuntimeBundle | null = null;
let runtimeBundlePromise: Promise<SessionRuntimeBundle> | null = null;

async function loadSessionRuntimeBundle(): Promise<SessionRuntimeBundle> {
  if (runtimeBundleCache) {
    return runtimeBundleCache;
  }
  if (!runtimeBundlePromise) {
    runtimeBundlePromise = import('./sessionRuntimeBundle').then((mod) => {
      runtimeBundleCache = mod;
      return mod;
    });
  }
  return runtimeBundlePromise;
}

let loadedRetellRunner: typeof import('./runners/retellRunner') | null = null;

async function loadPlacementRunner(): Promise<typeof import('./placementRunner')> {
  if (!loadedPlacementRunner) {
    loadedPlacementRunner = await import('./placementRunner');
  }
  return loadedPlacementRunner;
}

function abortPlacementCaptureSafely(): void {
  placementAbortSeq += 1;
  loadedPlacementRunner?.abortPlacementCapture();
}

async function loadShadowingRunner(): Promise<typeof import('./shadowingRunner')> {
  if (!loadedShadowingRunner) {
    loadedShadowingRunner = await import('./shadowingRunner');
  }
  return loadedShadowingRunner;
}

async function loadEvaluationRunner(): Promise<typeof import('./evaluationRunner')> {
  if (!loadedEvaluationRunner) {
    loadedEvaluationRunner = await import('./evaluationRunner');
  }
  return loadedEvaluationRunner;
}

async function loadReflexRunner(): Promise<typeof import('./runners/reflexRunner')> {
  if (!loadedReflexRunner) {
    loadedReflexRunner = await import('./runners/reflexRunner');
  }
  return loadedReflexRunner;
}

async function loadPronunciationRunner(): Promise<typeof import('./runners/pronunciationRunner')> {
  if (!loadedPronunciationRunner) {
    loadedPronunciationRunner = await import('./runners/pronunciationRunner');
  }
  return loadedPronunciationRunner;
}

async function loadRetellRunner(): Promise<typeof import('./runners/retellRunner')> {
  if (!loadedRetellRunner) {
    loadedRetellRunner = await import('./runners/retellRunner');
  }
  return loadedRetellRunner;
}

const MAX_TARGETED_RETRY_MISTAKES = 5;
const MAX_ACTIVE_TARGET_PHRASES = 3;

function resolveStartMistakes(
  mistakes: ReadonlyArray<MistakeEntry>,
  language: string,
  targetMistakeIds: ReadonlyArray<string>,
  nowMs: number,
): MistakeEntry[] {
  if (targetMistakeIds.length === 0) {
    type SelectMistakesWithOpts = (
      entries: MistakeEntry[],
      lang: LanguageCode,
      limit?: number,
      opts?: { now?: number; preferDueSrs?: boolean; includeRetentionCheck?: boolean },
    ) => MistakeEntry[];
    return (selectTopInjectedMistakes as SelectMistakesWithOpts)([...mistakes], language, 2, {
      now: nowMs,
      preferDueSrs: true,
      includeRetentionCheck: true,
    });
  }
  const byId = new Map<string, MistakeEntry>();
  for (const m of mistakes) {
    if (m.language === language && m.status === 'open' && !m.deletedAt && !m.dismissedAt) {
      byId.set(m.id, m);
    }
  }
  const seen = new Set<string>();
  const targeted: MistakeEntry[] = [];
  for (const id of targetMistakeIds) {
    const clean = id.trim();
    if (!clean || seen.has(clean)) {
      continue;
    }
    seen.add(clean);
    const match = byId.get(clean);
    if (match) {
      targeted.push(match);
      if (targeted.length >= MAX_TARGETED_RETRY_MISTAKES) {
        break;
      }
    }
  }
  return targeted;
}

function resolveActiveTargetPhrases(
  phrasebook: ReadonlyArray<PhrasebookEntry>,
  language: LanguageCode,
  mode: TrainingMode,
  nowMs: number,
  explicitPhrases?: ReadonlyArray<PhrasebookEntry>,
): PhrasebookEntry[] {
  if (mode === 'exam_sim' || mode === 'shadowing' || mode === 'interpret') {
    return [];
  }
  const source = explicitPhrases?.length ? explicitPhrases : phrasebook;
  return source
    .filter((entry) => !entry.deletedAt && entry.language === language)
    .sort((a, b) => {
      const aDue = a.dueAt !== undefined && a.dueAt <= nowMs ? 1 : 0;
      const bDue = b.dueAt !== undefined && b.dueAt <= nowMs ? 1 : 0;
      if (bDue !== aDue) {
        return bDue - aDue;
      }
      const aUnpracticed = a.practiceCount === undefined || a.practiceCount === 0 ? 1 : 0;
      const bUnpracticed = b.practiceCount === undefined || b.practiceCount === 0 ? 1 : 0;
      if (bUnpracticed !== aUnpracticed) {
        return bUnpracticed - aUnpracticed;
      }
      if ((a.practiceCount ?? 0) !== (b.practiceCount ?? 0)) {
        return (a.practiceCount ?? 0) - (b.practiceCount ?? 0);
      }
      return b.updatedAt - a.updatedAt;
    })
    .slice(0, MAX_ACTIVE_TARGET_PHRASES);
}

function applyDebateObjectivesToScenario(
  scenario: ScenarioPack | null,
  mode: TrainingMode,
  language: LanguageCode,
  track: TrackId,
  targetBand: string,
  debateConfig: DebateSessionConfig | null,
): ScenarioPack | null {
  if (mode !== 'debate' || !debateConfig?.motion) {
    return scenario;
  }
  const stanceLabel =
    debateConfig.userStance === 'pro' ? t('app.debate.stance_pro') : t('app.debate.stance_con');
  const debateTitle = t('app.debate.title', { motion: debateConfig.motion });
  const debateObjectives = [
    t('app.debate.objective_stance', { stance: stanceLabel, motion: debateConfig.motion }),
    t('app.debate.objective_evidence'),
    t('app.debate.objective_rebut'),
  ];
  if (scenario) {
    return {
      ...scenario,
      titleVi: debateTitle,
      objectiveChecklist: debateObjectives,
    };
  }
  return {
    id: 'debate-custom',
    language,
    track,
    minBand: targetBand,
    maxBand: targetBand,
    titleVi: debateTitle,
    aiPersona: `Skilled debate opponent taking the ${debateConfig.userStance === 'pro' ? 'CON' : 'PRO'} stance on "${debateConfig.motion}"`,
    openingPrompt: '',
    objectiveChecklist: debateObjectives,
    warmupPhrases: [],
    templates: [],
    staticHints: [],
  };
}

function clearRuntime(target: SessionRuntime | null, stopAudio = true): void {
  if (!target) {
    return;
  }
  teardownRuntime(target, stopAudio);
  if (runtime === target) {
    runtime = null;
  }
}

const CANCELLED_PLACEMENT_OUTCOME = {
  recommendedLevel: 'A0' as const,
  recommendedTrack: 'beginner' as const,
  recommendedBand: 'A0',
  rationaleVi: '',
  usedRestCall: false,
};

async function runPlacementWithGuard(
  set: StoreSet,
  get: StoreGet,
  skipped: boolean,
  restClient?: Pick<GeminiRestClient, 'evaluateJson'>,
) {
  const reqSeq = ++placementRequestSeq;
  const existing = get().placementState;
  if (!skipped && (!existing || existing.status !== 'active')) {
    return CANCELLED_PLACEMENT_OUTCOME;
  }
  const current =
    existing ?? createInitialPlacementState(useAppStore.getState().settings.preferredLanguage);
  set(() => ({
    placementState: {
      ...current,
      status: 'evaluating',
      isRecordingTurn: false,
      recordingElapsedSec: 0,
      error: null,
    },
  }));
  try {
    const { executePlacementEvaluation, placementJourneyAnchor } = await loadPlacementRunner();
    const { outcome, nextState } = await executePlacementEvaluation({
      state: current,
      skipped,
      restClient,
    });
    if (reqSeq !== placementRequestSeq) {
      return outcome;
    }
    const journeyAnchor = placementJourneyAnchor(current, skipped, outcome);
    await useAppStore.getState().selectSetupAxis({
      language: current.language,
      track: outcome.recommendedTrack,
      band: outcome.recommendedBand,
      ...(journeyAnchor ? { journeyAnchor } : {}),
    });
    if (reqSeq !== placementRequestSeq) {
      return outcome;
    }
    set(() => ({ placementState: nextState }));
    return outcome;
  } catch (err) {
    if (reqSeq === placementRequestSeq) {
      const appErr = toSessionAppError(err, 'LL-EVAL-506');
      set((prev) => ({
        placementState: prev.placementState
          ? {
              ...prev.placementState,
              status: 'active',
              isRecordingTurn: false,
              recordingElapsedSec: 0,
              error: appErr,
            }
          : null,
      }));
    }
    throw err;
  }
}

function defaultWebSocketFactory(url: string): LiveWsLike {
  return new globalThis.WebSocket(url) as unknown as LiveWsLike;
}

function createDeps(set: StoreSet, get: StoreGet): SessionRuntimeDeps {
  return {
    set,
    get,
    getActiveSeq: () => activeRuntimeSeq,
    endSession: () => get().endSession(),
    clearRuntime: (target) => clearRuntime(target),
  };
}

async function hydratePendingTurnClipsFromBlobs(
  session: SessionRecord,
  blobsByTurnId: Record<string, TurnAudioBlob>,
  examPack: ExamPack | null,
  isStale: () => boolean,
): Promise<TurnAudioInput[]> {
  const partByQNum = new Map<number, string>();
  if (examPack) {
    for (const q of examPack.questions) {
      partByQNum.set(q.qNum, q.partId);
    }
  }
  const sentenceIndexByPrompt = new Map<string, number>();
  const normalizedSentenceIndexByPrompt = new Map<string, number>();
  if (session.mode === 'pronunciation' && session.pronunciationMetrics?.sentences) {
    session.pronunciationMetrics.sentences.forEach((sentence, idx) => {
      const trimmed = sentence.promptText.trim();
      if (!sentenceIndexByPrompt.has(trimmed)) {
        sentenceIndexByPrompt.set(trimmed, idx);
      }
      const norm = trimmed.toLowerCase().replace(/\s+/g, ' ');
      if (!normalizedSentenceIndexByPrompt.has(norm)) {
        normalizedSentenceIndexByPrompt.set(norm, idx);
      }
    });
  }

  const hydrated: TurnAudioInput[] = [];
  for (const turn of session.turns) {
    if (turn.speaker !== 'user') {
      continue;
    }
    const blobRecord = blobsByTurnId[turn.id];
    if (!blobRecord) {
      continue;
    }
    try {
      const wavBytes = await readBlobBytes(blobRecord.blob);
      if (isStale()) {
        return [];
      }
      const pcm16k = decodeWavPcm16(wavBytes);
      if (pcm16k.length === 0) {
        continue;
      }
      let partId =
        turn.examQuestionNum !== undefined ? partByQNum.get(turn.examQuestionNum) : undefined;
      if (!partId && session.mode === 'pronunciation' && turn.targetPromptText) {
        const trimmedTarget = turn.targetPromptText.trim();
        const sentenceIdx =
          sentenceIndexByPrompt.get(trimmedTarget) ??
          normalizedSentenceIndexByPrompt.get(trimmedTarget.toLowerCase().replace(/\s+/g, ' '));
        if (sentenceIdx !== undefined) {
          partId = `sentence-${sentenceIdx}`;
        }
      }
      hydrated.push({
        turnId: turn.id,
        pcm16k,
        ...(partId ? { partId } : {}),
      });
    } catch {
      if (isStale()) {
        return [];
      }
      // Skip unreadable blob cleanly
    }
  }
  return hydrated;
}

/**
 * Zustand store implementing the complete `DOC-03` §3 session state machine,
 * Gemini Live WebSocket orchestration, TOEIC Exam Sim runner, and Debrief persistence.
 */
export const useSessionStore = create<SessionStoreState>()(((set, get) => ({
  ...buildInitialSessionState(),
  activeTargetPhrases: [],

  enterWarmup() {
    transitionSessionState(set, get, () => Date.now(), 'Warmup', { error: null });
  },

  async startSession(params = {}) {
    if (refuseWhileGrading(get)) {
      return;
    }
    abortPlacementCaptureSafely();
    clearRuntime(runtime);
    lastRetryContext = null;
    activeRuntimeSeq += 1;
    const seq = activeRuntimeSeq;
    const nowFn = params.nowFn ?? (() => Date.now());
    const appState = useAppStore.getState();

    if (!appState.isSecureContext) {
      const err = createAppError('LL-AUD-301');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const adapters = appState.adapters;
    if (!adapters) {
      const err = createAppError('LL-DB-607');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const hasKey = Boolean(appState.activeKeyId) || appState.apiKeys.some((k) => k.isActive);
    if (!hasKey) {
      const err = createAppError('LL-AUTH-101');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const language = params.language ?? appState.settings.preferredLanguage;
    const mode = params.mode ?? (appState.selectedMode as TrainingMode);
    const profile = appState.languageRegistry.getProfile(language);
    let track = params.track ?? appState.settings.preferredTrack;
    if (
      !params.track &&
      (language !== appState.settings.preferredLanguage ||
        (mode !== 'exam_sim' && appState.settings.preferredTrack === 'exam'))
    ) {
      if (profile) {
        track = profile.availableTracks.includes('everyday')
          ? 'everyday'
          : (profile.availableTracks.find((tr) => tr !== 'exam') ??
            profile.availableTracks[0] ??
            'everyday');
      } else {
        track = 'everyday';
      }
    }
    let targetBand = params.targetBand ?? appState.settings.preferredBand;
    if (!params.targetBand && profile) {
      const allowedBands = getAllowedBandsForTrack(profile, track);
      if (!allowedBands.includes(targetBand)) {
        const preferredDefaults = ['B1', 'HSK 3', 'N3', 'TOPIK 3'];
        targetBand =
          preferredDefaults.find((b) => allowedBands.includes(b)) ??
          allowedBands[0] ??
          profile.bandOptions[0] ??
          targetBand;
      }
    }
    const examPartFilter = params.examPartFilter ?? appState.examPartFilter ?? 'all';
    let activeScenario = resolveScenarioFromApp(appState, language, track, params.scenario);
    const rawExamPack = resolveExamFromApp(appState, mode, params.examPack);

    let examPack: ExamPack | null = rawExamPack;
    let examState: ExamRuntimeState | null = null;
    if (mode === 'exam_sim' && (!rawExamPack || rawExamPack.questions.length === 0)) {
      const err = createAppError('LL-CNT-702');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    let debateConfig =
      mode === 'debate'
        ? (params.debateConfig ??
          appState.debateDraft ?? {
            motion:
              activeScenario?.titleVi ?? 'Remote-first work improves engineering productivity.',
            userStance: 'pro' as const,
          })
        : null;
    activeScenario = applyDebateObjectivesToScenario(
      activeScenario,
      mode,
      language,
      track,
      targetBand,
      debateConfig,
    );
    const activeTargetPhrases = resolveActiveTargetPhrases(
      appState.phrasebook ?? [],
      language,
      mode,
      nowFn(),
      params.targetPhrases,
    );
    const initialInterpretDirection = 'to_target' as const;
    const micMode = appState.settings.micMode;
    const targetMistakeIds = (params.targetMistakeIds ?? [])
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, MAX_TARGETED_RETRY_MISTAKES);
    const targetSentences = (params.targetSentences ?? [])
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const correctionIntensity =
      params.aiPartnerOverrides?.correctionIntensity ?? appState.settings.correctionIntensity;
    // `UX-BM-03`: the prompt applies it to Roleplay/Coach only; Exam Sim ignores it (`BR-05`).
    const correctionLevel = resolveUxSettings(appState.settings).correctionLevel;
    const aiPaceStyle = params.aiPartnerOverrides?.aiPaceStyle ?? appState.settings.aiPaceStyle;
    const personaMood = params.aiPartnerOverrides?.personaMood ?? appState.settings.personaMood;
    const situationId = params.situationId ?? activeScenario?.catalogMeta?.id;
    const twistApplied =
      'twistApplied' in params
        ? params.twistApplied
        : activeScenario?.catalogMeta &&
            appState.selectedScenarioId === situationId &&
            appState.selectedSituationTwistIndex != null
          ? activeScenario.catalogMeta.twists[appState.selectedSituationTwistIndex]
          : undefined;
    let shadowingTurns =
      mode === 'shadowing'
        ? buildShadowingTurns(activeScenario, language, params.shadowingSentences)
        : [];

    try {
      // Must run synchronously in user-gesture turn before any await (iOS Safari autoplay rule)
      const initAudioPromise = adapters.audio.initOnUserGesture();

      if (seq !== activeRuntimeSeq) {
        return;
      }

      adapters.audio.setPlaybackRate(appState.settings.slowModeRate);
      adapters.audio.setMicGate(false);

      transitionSessionState(set, get, nowFn, 'Connecting', {
        readySubState:
          mode === 'shadowing'
            ? 'ShadowingModel'
            : mode === 'exam_sim' || mode === 'pronunciation' || mode === 'retell'
              ? 'ReadingPrompt'
              : 'Listening',
        shadowingPhase: mode === 'shadowing' ? 'ShadowingModel' : null,
        isShadowingPlaying: false,
        shadowingTurns,
        selectedSentenceIndex: 0,
        turns: [],
        interimUserText: '',
        aiDraftText: '',
        rmsEnergy: 0,
        activeSpeakingSec: 0,
        tpmTokens: 0,
        tpmLimit: 8000,
        tpmWarning: false,
        isMicPaused: false,
        isPttPressed: false,
        micMode,
        a11yTapToTogglePtt: appState.settings.a11yTapToTogglePtt,
        slowModeRate: appState.settings.slowModeRate,
        transcriptLevel: appState.settings.transcriptLevel,
        resumptionHandle: null,
        activeSessionRecord: null,
        pendingTurnClips: [],
        savedTurnAudioBlobs: [],
        turnAudioBlobsById: {},
        emptySession: false,
        examState,
        activeScenario,
        activeTargetPhrases,
        activeLanguage: language,
        activeTrack: track,
        activeMode: mode,
        activeTargetBand: targetBand,
        examStrictness:
          params.examStrictness ?? appState.settings.examStrictnessDefault ?? 'practice',
        debateConfig,
        diaryState: null,
        drill432State: null,
        reflexState: null,
        pronunciationState: null,
        retellState: null,
        activeSituationId: situationId ?? null,
        activeTwistApplied: twistApplied ?? null,
        twistRevealedOnStage: false,
        targetSentences,
        targetMistakeIds,
        checkedObjectives: activeScenario?.objectiveChecklist.map(() => false) ?? [],
        autoCheckedObjectives: {},
        error: null,
        canReplayAiTurn: false,
        evaluatingOrigin: null,
        evaluationNotice: null,
      });

      const runtimeBundlePromiseLocal = loadSessionRuntimeBundle();

      try {
        await initAudioPromise;
      } catch (err) {
        throw toSessionAppError(err, 'LL-AUD-304');
      }

      if (seq !== activeRuntimeSeq) {
        return;
      }

      const evalRunnerPreload = loadedEvaluationRunner
        ? null
        : loadEvaluationRunner().catch(() => undefined);

      if (needsCatalogScenarioCompile(appState, language, track, params.scenario)) {
        const resolvedAsyncScenario = await resolveScenarioFromAppAsync(
          appState,
          language,
          track,
          params.scenario,
        );
        if (seq !== activeRuntimeSeq) {
          return;
        }
        if (resolvedAsyncScenario !== activeScenario) {
          if (mode === 'debate') {
            debateConfig = params.debateConfig ??
              appState.debateDraft ?? {
                motion:
                  resolvedAsyncScenario?.titleVi ??
                  'Remote-first work improves engineering productivity.',
                userStance: 'pro' as const,
              };
          }
          activeScenario = applyDebateObjectivesToScenario(
            resolvedAsyncScenario,
            mode,
            language,
            track,
            targetBand,
            debateConfig,
          );
          if (mode === 'shadowing') {
            shadowingTurns = buildShadowingTurns(
              activeScenario,
              language,
              params.shadowingSentences,
            );
          }
          set(() => ({
            activeScenario,
            debateConfig,
            shadowingTurns,
            checkedObjectives: activeScenario?.objectiveChecklist.map(() => false) ?? [],
          }));
        }
      }
      if (mode === 'shadowing' && !loadedShadowingRunner) {
        await loadShadowingRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
      }
      if (mode === 'reflex') {
        await loadReflexRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
      }
      if (mode === 'pronunciation') {
        const pronRunner = await loadPronunciationRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
        const pronunciationState = pronRunner.createInitialPronunciationState(
          activeScenario,
          language,
          targetSentences,
        );
        set(() => ({ pronunciationState }));
      }
      if (mode === 'retell') {
        await loadRetellRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
      }

      let activeKeyResult: Awaited<ReturnType<typeof adapters.keyStorage.getActiveKey>>;
      try {
        activeKeyResult = await adapters.keyStorage.getActiveKey();
      } catch (err) {
        throw toSessionAppError(err, 'LL-AUTH-103');
      }

      if (evalRunnerPreload) {
        await evalRunnerPreload;
      }

      const runtimeBundle = await runtimeBundlePromiseLocal;
      if (seq !== activeRuntimeSeq) {
        return;
      }

      if (mode === 'exam_sim' && rawExamPack) {
        const examSetup = runtimeBundle.buildInitialExamSetup(rawExamPack, examPartFilter);
        examPack = examSetup.examPack;
        examState = examSetup.examState;
      }

      const strategy = runtimeBundle.createModeStrategy(mode);
      const modePatch = strategy.buildSetupPatch({
        targetBcp47: profile?.bcp47,
        interpretDirection: initialInterpretDirection,
      });
      const tpmLimit = modePatch.tpmLimit ?? strategy.tpmLimit;
      set(() => ({
        tpmLimit,
        ...(examState ? { examState } : {}),
      }));

      if (!activeKeyResult || !activeKeyResult.rawApiKey.trim()) {
        const err = createAppError('LL-AUTH-101');
        transitionSessionState(
          set,
          get,
          nowFn,
          'ErrorFallback',
          { error: err },
          { errorCode: err.code },
        );
        return;
      }

      const discoveredForMode =
        mode === 'interpret'
          ? (activeKeyResult.profile.discoveredTranslateModels ?? [])
          : activeKeyResult.profile.discoveredLiveModels;
      const primaryConfiguredModel =
        mode === 'interpret' ? appState.settings.translateModelId : appState.settings.liveModelId;
      const liveCandidates = resolveModelFallbackCandidates(
        primaryConfiguredModel,
        discoveredForMode,
        4,
      );
      const liveModelId = liveCandidates[0] ?? '';

      if (!liveModelId.trim()) {
        const err = createAppError('LL-NET-207');
        transitionSessionState(
          set,
          get,
          nowFn,
          'ErrorFallback',
          { error: err },
          { errorCode: err.code },
        );
        return;
      }

      if (mode === 'retell') {
        const retellRunner = await loadRetellRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
        const { passage, fallbackUsed } = await retellRunner.prepareRetellPassage({
          language,
          targetBand,
          scenario: activeScenario,
          providedPassage: params.retellPassage,
          apiKey: activeKeyResult.rawApiKey,
          evalModelId: appState.settings.evaluatorModelId,
          discoveredEvalModels: activeKeyResult.profile.discoveredEvalModels,
          restClient: params.restClient ?? appState.restClient,
        });
        if (seq !== activeRuntimeSeq) {
          return;
        }
        set(() => ({
          retellState: {
            passage,
            phase: 'listen_story',
            qaTurnsCompleted: 0,
            isSpeakingRetell: false,
            fallbackUsed,
          },
        }));
      }

      const injectedMistakes = resolveStartMistakes(
        appState.mistakes,
        language,
        targetMistakeIds,
        nowFn(),
      );
      const phraseStrings = activeTargetPhrases.map((p) => p.phrase).filter(Boolean);
      const systemInstruction = runtimeBundle.compileLiveSystemInstruction({
        language,
        ...(profile && !BUILTIN_LANGUAGE_CODES.has(language.toLowerCase())
          ? { languageLabel: profile.nameVi }
          : {}),
        ...(profile?.bcp47 ? { bcp47: profile.bcp47 } : {}),
        track,
        targetBand,
        mode,
        ...(activeScenario ? { scenario: activeScenario } : {}),
        ...(examPack ? { examPack } : {}),
        ...(debateConfig ? { debateConfig } : {}),
        injectedMistakes,
        ...(targetMistakeIds.length > 0 ? { targetMistakeIds } : {}),
        ...(phraseStrings.length > 0 ? { targetPhrases: phraseStrings } : {}),
        ...(targetSentences.length > 0 ? { targetSentences } : {}),
        ...(correctionIntensity ? { correctionIntensity } : {}),
        correctionLevel,
        ...(aiPaceStyle ? { aiPaceStyle } : {}),
        ...(personaMood ? { personaMood } : {}),
        ...(params.customPersona ? { customPersona: params.customPersona } : {}),
      });

      const disableAutoVad =
        mode === 'exam_sim' || micMode === 'push_to_talk' || Boolean(modePatch.disableAutoVad);
      const voiceName = appState.settings.voiceByLanguage[language] || profile?.defaultVoiceName;

      const setupOpts: LiveSetupOptions = {
        apiKey: activeKeyResult.rawApiKey,
        modelId: liveModelId,
        systemInstruction,
        ...(voiceName ? { voiceName } : {}),
        ...(!modePatch.omitInputLanguageCodes && profile?.bcp47
          ? { inputLanguageCodes: [profile.bcp47] }
          : {}),
        ...(modePatch.omitInputLanguageCodes ? { omitInputLanguageCodes: true } : {}),
        disableAutoVad,
        ...(!disableAutoVad ? { vadSilenceMs: appState.settings.vadSilenceMs } : {}),
        tpmLimit,
        allowClientContent: strategy.allowClientContent,
        ...(modePatch.compressionTriggerTokens
          ? { compressionTriggerTokens: modePatch.compressionTriggerTokens }
          : {}),
        ...(modePatch.slidingWindowTargetTokens
          ? { slidingWindowTargetTokens: modePatch.slidingWindowTargetTokens }
          : {}),
        ...(modePatch.translationConfig ? { translationConfig: modePatch.translationConfig } : {}),
      };

      const wsFactory = params.wsFactory ?? defaultWebSocketFactory;
      const restClient = params.restClient ?? appState.restClient;
      const wsClient = new runtimeBundle.LiveWsClient(wsFactory);
      const startedAtMs = nowFn();

      const nextRuntime: SessionRuntime = {
        seq,
        sessionId: generateSessionId(startedAtMs),
        startedAtMs,
        nowFn,
        adapters,
        wsFactory,
        restClient,
        wsClient,
        strategy,
        setupOpts,
        liveModelId,
        liveFallbackCandidates: liveCandidates,
        liveFallbackIndex: 0,
        examPack,
        examPartFilter,
        injectedMistakes,
        turnRecorder: new runtimeBundle.TurnWavRecorder(mode === 'drill_432' ? 181 : undefined),
        activeSpeakingCalc: new runtimeBundle.ActiveSpeakingCalculator(),
        aiCache: new runtimeBundle.AiTurnAudioCache({
          maxBytes:
            mode === 'shadowing'
              ? runtimeBundle.SHADOWING_MAX_CACHE_BYTES
              : runtimeBundle.MAX_CACHE_BYTES,
        }),
        turnSeq: 0,
        activeUserTurn: null,
        pendingTranscriptUserTurnId: null,
        activeAiStartedAtMs: null,
        activeAiCacheTurnSeq: null,
        lastCompletedAiCacheTurnSeq: null,
        aiTurnActive: false,
        aiAudioLock: false,
        micSuspensions: [],
        pendingTurnComplete: false,
        replayingAi: false,
        captureActive: false,
        intentionalDisconnect: false,
        intentionalReconnectClose: false,
        reconnectAttempts: 0,
        isEnding: false,
        examQuestionToken: 0,
        examActivityOpen: false,
        activeShadowingIndex: 0,
        shadowingPlaybackToken: 0,
        awaitingShadowingModelPrompt: false,
        lastAudioErrorCode: null,
        lastFatalCloseError: null,
        lastStartParams: params,
        interpretDirection: initialInterpretDirection,
        interpretRolloverInFlight: false,
        interpretRolloverCount: 0,
        interpretDirectionSwaps: 0,
        peakTpmTokens: 0,
        pendingInterpretUserEndMs: null,
        lastVoiceFrameAtMs: null,
        interpretLatenciesMs: [],
        monologueTimer: null,
        diaryDrainTimer: null,
        diaryOfflineMode: false,
        drill432RoundActive: false,
        reflexTimer: null,
        reflexTurnMeasured: false,
        reflexTurnExpired: false,
        reflexInitialPromptSent: false,
        reflexActiveFrameStreak: 0,
        awaitingPronunciationModel: false,
        awaitingRetellStory: false,
        retellStoryTurnOpen: false,
        retellStoryCacheTurnId: null,
        objectiveDecisionInFlight: false,
        ...(situationId ? { situationId } : {}),
        ...(twistApplied ? { twistApplied } : {}),
        targetMistakeIds,
        targetSentences,
        silenceNudgeTimer: null,
        vadSilenceTimer: null,
        drainTimer: null,
        reconnectTimer: null,
        readingWatchdogTimer: null,
        examTimer: null,
        unsubscribers: [],
      };
      runtime = nextRuntime;

      if (profile?.phoneticsMode === 'pinyin_lazy') {
        void appState.languageRegistry.getPhonetics(language, '你好').catch(() => undefined);
      }

      const deps = createDeps(set, get);
      nextRuntime.unsubscribers.push(
        wsClient.onEvent((ev) => runtimeBundle.handleLiveWsEvent(deps, nextRuntime, ev)),
        adapters.audio.onPlaybackDrained(() => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
          if (nextRuntime.replayingAi && get().activeMode !== 'shadowing') {
            nextRuntime.replayingAi = false;
            const cur = get();
            if (
              cur.sessionState === 'Ready' &&
              cur.activeMode === 'retell' &&
              cur.readySubState === 'ReadingPrompt'
            ) {
              transitionReadySubState(set, get, nowFn, 'Listening');
            }
            syncMicGate(get, nextRuntime);
          }
          if (get().sessionState === 'Ready' && get().readySubState === 'AiSpeaking') {
            // Display only: audio is done but the server has not closed the turn yet.
            set(() => ({ aiFinishing: true }));
          }
          if (!nextRuntime.pendingTurnComplete) {
            return;
          }
          nextRuntime.pendingTurnComplete = false;
          runtimeBundle.scheduleDrainTransition(deps, nextRuntime);
        }),
        adapters.audio.onRouteChange(() => {
          if (nextRuntime.seq !== activeRuntimeSeq || get().sessionState !== 'Ready') {
            return;
          }
          // No device labels in the message (privacy); the learner decides whether to restart the mic.
          useToastStore.getState().push({ tone: 'info', message: t('uxMic.deviceChanged') });
        }),
        adapters.audio.onInterruption((type) => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
          if (type === 'began') {
            const wasWaitingForAiDrain =
              nextRuntime.pendingTurnComplete ||
              nextRuntime.aiAudioLock ||
              nextRuntime.aiTurnActive;
            nextRuntime.vadSilenceTimer = clearTimer(nextRuntime.vadSilenceTimer);
            nextRuntime.drainTimer = clearTimer(nextRuntime.drainTimer);
            nextRuntime.replayingAi = false;
            nextRuntime.pendingTurnComplete = false;
            nextRuntime.aiAudioLock = false;
            nextRuntime.aiTurnActive = false;
            nextRuntime.adapters.audio.setMicGate(false);
            nextRuntime.adapters.audio.flushPlayback();
            if (get().isPttPressed) {
              set(() => ({ isPttPressed: false }));
              nextRuntime.wsClient.sendActivityEnd();
            }
            finalizeActiveUserTurn(deps, nextRuntime);
            nextRuntime.aiCache.discardCurrentTurn();
            nextRuntime.activeAiCacheTurnSeq = null;
            nextRuntime.lastCompletedAiCacheTurnSeq = null;
            commitAiDraftTurn(deps, nextRuntime);
            recordDiagnostic(set, nowFn, {
              fromState: get().sessionState,
              toState: get().sessionState,
              errorCode: 'LL-AUD-306',
            });
            const cur = get();
            if (cur.sessionState === 'Ready') {
              if (cur.activeMode === 'exam_sim' && cur.examState?.phase === 'reading') {
                runtimeBundle.clearReadingWatchdog(nextRuntime);
                runtimeBundle.advanceExamAfterReading(deps, nextRuntime);
              } else if (cur.activeMode === 'shadowing') {
                nextRuntime.awaitingShadowingModelPrompt = false;
                nextRuntime.shadowingPlaybackToken += 1;
                const restoredPhase = resolveRestoredShadowingPhase(
                  cur.shadowingTurns[cur.selectedSentenceIndex],
                );
                transitionReadySubState(set, get, nowFn, restoredPhase, {
                  shadowingPhase: restoredPhase,
                  isShadowingPlaying: false,
                });
              } else if (cur.activeMode === 'pronunciation') {
                nextRuntime.awaitingPronunciationModel = false;
                const curPhase = cur.pronunciationState?.phase;
                const nextPronPhase = curPhase === 'model_audio' ? 'user_speak' : curPhase;
                transitionReadySubState(set, get, nowFn, 'Listening', {
                  ...(nextPronPhase && cur.pronunciationState
                    ? { pronunciationState: { ...cur.pronunciationState, phase: nextPronPhase } }
                    : {}),
                });
              } else if (cur.activeMode === 'retell') {
                nextRuntime.awaitingRetellStory = false;
                const nextSub: ReadySubState =
                  cur.retellState?.phase === 'user_retell' && cur.retellState.isSpeakingRetell
                    ? 'UserSpeaking'
                    : cur.retellState?.phase === 'qa' && cur.isPttPressed
                      ? 'UserSpeaking'
                      : 'Listening';
                transitionReadySubState(set, get, nowFn, nextSub);
              } else if (wasWaitingForAiDrain) {
                const nextSub: ReadySubState =
                  (cur.micMode === 'push_to_talk' || isFlexibleExamSpeakActive(cur)) &&
                  cur.isPttPressed
                    ? 'UserSpeaking'
                    : 'Listening';
                transitionReadySubState(set, get, nowFn, nextSub);
              }
              syncMicGate(get, nextRuntime);
            }
            return;
          }

          const currentErr = get().error;
          if (
            currentErr &&
            (currentErr.code === 'LL-AUD-304' || currentErr.code === 'LL-AUD-306')
          ) {
            set(() => ({ error: null }));
          }
          syncMicGate(get, nextRuntime);
        }),
        adapters.audio.onError((audioErr) => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
          nextRuntime.lastAudioErrorCode = audioErr.code;
          recordDiagnostic(set, nowFn, {
            fromState: get().sessionState,
            toState: get().sessionState,
            errorCode: audioErr.code,
          });
          set(() => ({ error: audioErr }));
        }),
      );

      transitionSessionState(set, get, nowFn, 'SetupPending');
      wsClient.connect(setupOpts);
    } catch (err) {
      if (seq !== activeRuntimeSeq) {
        return;
      }

      const resolvedAsyncScenario = await resolveScenarioFromAppAsync(
        appState,
        language,
        track,
        params.scenario,
      );
      if (seq !== activeRuntimeSeq) {
        return;
      }
      if (resolvedAsyncScenario !== activeScenario) {
        if (mode === 'debate') {
          debateConfig = params.debateConfig ??
            appState.debateDraft ?? {
              motion:
                resolvedAsyncScenario?.titleVi ??
                'Remote-first work improves engineering productivity.',
              userStance: 'pro' as const,
            };
        }
        activeScenario = applyDebateObjectivesToScenario(
          resolvedAsyncScenario,
          mode,
          language,
          track,
          targetBand,
          debateConfig,
        );
        if (mode === 'shadowing') {
          shadowingTurns = buildShadowingTurns(activeScenario, language, params.shadowingSentences);
        }
        set(() => ({
          activeScenario,
          debateConfig,
          shadowingTurns,
        }));
      }
      if (mode === 'shadowing') {
        await loadShadowingRunner();
        if (seq !== activeRuntimeSeq) {
          return;
        }
      }
      await loadEvaluationRunner();
      if (seq !== activeRuntimeSeq) {
        return;
      }
      clearRuntime(runtime);
      const appErr = toSessionAppError(err, 'LL-NET-202');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: appErr, isPttPressed: false },
        { errorCode: appErr.code },
      );
    }
  },

  async endSession() {
    const state = get();
    if (state.sessionState === 'Connecting') {
      activeRuntimeSeq += 1;
      const nowFn = runtime?.nowFn ?? (() => Date.now());
      clearRuntime(runtime);
      transitionSessionState(set, get, nowFn, 'Idle', {
        ...buildInitialSessionState(),
        diagnosticEvents: state.diagnosticEvents,
      });
      return;
    }

    const rt = runtime;
    if (!rt || rt.isEnding) {
      return;
    }
    if (
      state.sessionState === 'Idle' ||
      state.sessionState === 'Warmup' ||
      state.sessionState === 'Evaluating' ||
      state.sessionState === 'Debrief' ||
      state.sessionState === 'ErrorFallback'
    ) {
      return;
    }

    const seqAtStart = activeRuntimeSeq;
    const deps = createDeps(set, get);

    rt.isEnding = true;
    rt.shadowingPlaybackToken += 1;
    clearAllTimers(rt);
    rt.intentionalDisconnect = true;
    rt.adapters.audio.setMicGate(false);
    runtimeBundleCache?.closeExamActivity(rt);
    finalizeActiveUserTurn(deps, rt);
    commitAiDraftTurn(deps, rt);

    for (const unsub of rt.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    rt.unsubscribers = [];
    rt.wsClient.disconnect();
    rt.replayingAi = false;
    rt.adapters.audio.flushPlayback();
    if (rt.captureActive) {
      rt.captureActive = false;
      await rt.adapters.audio.stopCapture().catch(() => undefined);
      if (seqAtStart !== activeRuntimeSeq) {
        return;
      }
    }

    const latest = get();
    const hasValidTurns = hasValidUserContent(latest.turns, latest.pendingTurnClips.length);
    const activeProfile = useAppStore.getState().languageRegistry.getProfile(latest.activeLanguage);
    const builtSession = buildBaseSessionRecord(rt, latest, activeProfile?.speedUnit);
    // Seconds the Exam clock stood still while offline (`UX-MODE-07`); the runner module is lazy.
    const baseSession =
      latest.activeMode === 'exam_sim' && runtimeBundleCache
        ? { ...builtSession, reconnectPausedSec: runtimeBundleCache.getExamReconnectPausedSec() }
        : builtSession;
    const evalAdapters = rt.adapters;
    const evalRestClient = rt.restClient;
    const evalScorerRegistry = rt.examScorerRegistry;
    const evalInjectedMistakes = rt.injectedMistakes;
    const evalNowFn = rt.nowFn;
    const isPartialExam = resolveIsPartialExam({
      examType: rt.examPack?.examType,
      examPartFilter: rt.examPartFilter,
      examPack: rt.examPack,
    });
    lastRetryContext = {
      restClient: rt.restClient,
      nowFn: rt.nowFn,
      examPack: rt.examPack,
      examPartFilter: rt.examPartFilter,
      injectedMistakes: rt.injectedMistakes,
    };
    clearRuntime(rt, false);

    if (!hasValidTurns) {
      const emptyErr = createAppError('LL-EVAL-505');
      transitionSessionState(
        set,
        get,
        evalNowFn,
        'Debrief',
        {
          emptySession: true,
          activeSessionRecord: baseSession,
          error: emptyErr,
          isPttPressed: false,
          isShadowingPlaying: false,
          evaluatingOrigin: null,
          evaluationNotice: null,
        },
        { errorCode: emptyErr.code },
      );
      return;
    }

    transitionSessionState(set, get, evalNowFn, 'Evaluating', {
      emptySession: false,
      isPttPressed: false,
      isShadowingPlaying: false,
      evaluatingOrigin: 'stage',
    });

    const evalRunner = loadedEvaluationRunner ?? (await loadEvaluationRunner());
    if (seqAtStart !== activeRuntimeSeq) {
      return;
    }
    await evalRunner.runEvaluatorAndPersist({
      set,
      get,
      seqAtStart,
      getActiveSeq: () => activeRuntimeSeq,
      adapters: evalAdapters,
      restClient: evalRestClient,
      ...(evalScorerRegistry ? { examScorerRegistry: evalScorerRegistry } : {}),
      baseSession,
      pendingClips: latest.pendingTurnClips,
      wavBlobsToPersist: latest.savedTurnAudioBlobs,
      injectedMistakes: evalInjectedMistakes,
      nowFn: evalNowFn,
      isPartialExam,
    });
  },

  async retryAudioEvaluation() {
    const state = get();
    const baseSession = state.activeSessionRecord;
    const appState = useAppStore.getState();
    const adapters = runtime?.adapters ?? appState.adapters;
    if (!baseSession || !adapters || state.sessionState === 'Evaluating') {
      return;
    }

    const prevContext = lastRetryContext;
    const nowFn = runtime?.nowFn ?? prevContext?.nowFn ?? (() => Date.now());
    const restClient = runtime?.restClient ?? prevContext?.restClient ?? appState.restClient;
    const examScorerRegistry = runtime?.examScorerRegistry;
    const injectedMistakes =
      runtime?.injectedMistakes ??
      prevContext?.injectedMistakes ??
      appState.mistakes.filter((m) => baseSession.injectedMistakeIds.includes(m.id));
    let examPack: ExamPack | null =
      runtime?.examPack ??
      prevContext?.examPack ??
      appState.examPacksById[baseSession.scenarioId] ??
      appState.settings?.customExams?.find((e) => e.id === baseSession.scenarioId) ??
      null;
    const examPartFilter =
      baseSession.examPartFilter ?? runtime?.examPartFilter ?? prevContext?.examPartFilter;

    activeRuntimeSeq += 1;
    const seqAtStart = activeRuntimeSeq;
    transitionSessionState(set, get, nowFn, 'Evaluating', {
      evaluatingOrigin: 'debrief',
      error: null,
    });

    if (!examPack && baseSession.mode === 'exam_sim') {
      const manifest =
        appState.manifest ?? (await appState.packLoader.loadManifest().catch(() => null));
      if (seqAtStart !== activeRuntimeSeq) {
        return;
      }
      const examEntry = manifest?.exams.find((e) => e.id === baseSession.scenarioId);
      if (examEntry) {
        examPack = await appState.packLoader.loadExamPack(examEntry.path).catch(() => null);
        if (seqAtStart !== activeRuntimeSeq) {
          return;
        }
      }
    }

    let pendingClips = get().pendingTurnClips;
    if (pendingClips.length === 0 && baseSession.evaluationMode === 'text_fallback') {
      pendingClips = await hydratePendingTurnClipsFromBlobs(
        baseSession,
        get().turnAudioBlobsById,
        examPack,
        () => seqAtStart !== activeRuntimeSeq,
      );
      if (seqAtStart !== activeRuntimeSeq) {
        return;
      }
      if (pendingClips.length > 0) {
        set(() => ({ pendingTurnClips: pendingClips }));
      }
    }

    if (pendingClips.length === 0) {
      transitionSessionState(set, get, nowFn, 'Debrief', {
        evaluatingOrigin: null,
      });
      return;
    }

    const isPartialExam = resolveIsPartialExam({
      examType: baseSession.examType,
      examPartFilter,
      examPack,
    });

    const evalRunner = loadedEvaluationRunner ?? (await loadEvaluationRunner());
    if (seqAtStart !== activeRuntimeSeq) {
      return;
    }
    await evalRunner.runEvaluatorAndPersist({
      set,
      get,
      seqAtStart,
      getActiveSeq: () => activeRuntimeSeq,
      adapters,
      restClient,
      ...(examScorerRegistry ? { examScorerRegistry } : {}),
      baseSession,
      pendingClips,
      wavBlobsToPersist: [],
      injectedMistakes,
      nowFn,
      isPartialExam,
    });
  },

  async reconnectSession() {
    const rt = runtime;
    const lastParams = rt?.lastStartParams;
    if (rt && get().sessionState === 'Ready') {
      const bundle = runtimeBundleCache ?? (await loadSessionRuntimeBundle());
      bundle.handleAttemptReconnect(createDeps(set, get), rt, 'closed');
      return;
    }
    await get().startSession(lastParams);
  },

  swapInterpretDirection() {
    const rt = runtime;
    const state = get();
    if (!rt || state.activeMode !== 'interpret') {
      return;
    }
    const nextDirection = rt.interpretDirection === 'to_target' ? 'to_vi' : 'to_target';
    runtimeBundleCache?.resetTransportCleanly(createDeps(set, get), rt, {
      reason: 'direction_swap',
      nextDirection,
    });
  },

  async finishDiaryEarly() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'diary') {
      return;
    }
    const { finishDiaryMonologue } = await import('./runners/diaryRunner');
    await finishDiaryMonologue(createDeps(set, get), rt);
  },

  async completeDrill432Round() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'drill_432') {
      return;
    }
    const { finishCurrentDrill432Round } = await import('./runners/drill432Runner');
    await finishCurrentDrill432Round(createDeps(set, get), rt);
  },

  startNextDrill432Round() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'drill_432') {
      return;
    }
    void import('./runners/drill432Runner').then((m) => {
      if (rt.seq === activeRuntimeSeq && !rt.isEnding) {
        m.startNextDrill432RoundOps(createDeps(set, get), rt);
      }
    });
  },

  startDrillSpeaking() {
    const rt = runtime;
    const state = get();
    const phase =
      state.activeMode === 'diary'
        ? state.diaryState?.phase
        : state.activeMode === 'drill_432'
          ? state.drill432State?.phase
          : undefined;
    // Synchronous on purpose: the gate opens inside the click; `activityStart` stays gated by
    // `setupComplete` (a reconnect leaves `sessionState !== 'Ready'`).
    if (!rt || phase !== 'ready' || state.sessionState !== 'Ready' || !rt.drillSpeakStarter) {
      return;
    }
    if (!rt.wsClient.isSetupComplete() && !rt.diaryOfflineMode) {
      return;
    }
    rt.drillSpeakStarter(createDeps(set, get), rt);
  },

  setReflexTimeLimit(sec) {
    const rt = runtime;
    if (!rt || get().activeMode !== 'reflex') {
      return;
    }
    if (loadedReflexRunner) {
      loadedReflexRunner.setReflexTimeLimitOps(createDeps(set, get), rt, sec);
      return;
    }
    void loadReflexRunner().then((m) => {
      if (runtime === rt) {
        m.setReflexTimeLimitOps(createDeps(set, get), rt, sec);
      }
    });
  },

  playPronunciationModel(sentenceIndex, rate) {
    const rt = runtime;
    if (!rt || get().activeMode !== 'pronunciation') {
      return;
    }
    if (loadedPronunciationRunner) {
      loadedPronunciationRunner.playPronunciationModelOps(
        createDeps(set, get),
        rt,
        sentenceIndex,
        rate,
      );
      return;
    }
    void loadPronunciationRunner().then((m) => {
      if (runtime === rt) {
        m.playPronunciationModelOps(createDeps(set, get), rt, sentenceIndex, rate);
      }
    });
  },

  nextPronunciationSentence() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'pronunciation') {
      return;
    }
    if (loadedPronunciationRunner) {
      loadedPronunciationRunner.nextPronunciationSentenceOps(createDeps(set, get), rt);
      return;
    }
    void loadPronunciationRunner().then((m) => {
      if (runtime === rt) {
        m.nextPronunciationSentenceOps(createDeps(set, get), rt);
      }
    });
  },

  retryCurrentPronunciationSentence() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'pronunciation') {
      return;
    }
    if (loadedPronunciationRunner) {
      loadedPronunciationRunner.retryCurrentPronunciationSentenceOps(createDeps(set, get), rt);
      return;
    }
    void loadPronunciationRunner().then((m) => {
      if (runtime === rt) {
        m.retryCurrentPronunciationSentenceOps(createDeps(set, get), rt);
      }
    });
  },

  selectPronunciationSentence(sentenceIndex) {
    const rt = runtime;
    if (!rt || get().activeMode !== 'pronunciation') {
      return;
    }
    if (loadedPronunciationRunner) {
      loadedPronunciationRunner.selectPronunciationSentenceOps(
        createDeps(set, get),
        rt,
        sentenceIndex,
      );
      return;
    }
    void loadPronunciationRunner().then((m) => {
      if (runtime === rt) {
        m.selectPronunciationSentenceOps(createDeps(set, get), rt, sentenceIndex);
      }
    });
  },

  togglePronunciationSelfPassed(sentenceIndex) {
    const rt = runtime;
    if (!rt || get().activeMode !== 'pronunciation') {
      return;
    }
    if (loadedPronunciationRunner) {
      loadedPronunciationRunner.togglePronunciationSelfPassedOps(
        createDeps(set, get),
        sentenceIndex,
      );
      return;
    }
    void loadPronunciationRunner().then((m) => {
      if (runtime === rt) {
        m.togglePronunciationSelfPassedOps(createDeps(set, get), sentenceIndex);
      }
    });
  },

  startRetellSpeaking() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'retell') {
      return;
    }
    if (loadedRetellRunner) {
      loadedRetellRunner.startRetellSpeakingOps(createDeps(set, get), rt);
      return;
    }
    void loadRetellRunner().then((m) => {
      if (runtime === rt) {
        m.startRetellSpeakingOps(createDeps(set, get), rt);
      }
    });
  },

  finishRetellSpeaking() {
    const rt = runtime;
    if (!rt || get().activeMode !== 'retell') {
      return;
    }
    if (loadedRetellRunner) {
      loadedRetellRunner.finishRetellSpeakingOps(createDeps(set, get), rt);
      return;
    }
    void loadRetellRunner().then((m) => {
      if (runtime === rt) {
        m.finishRetellSpeakingOps(createDeps(set, get), rt);
      }
    });
  },

  replayRetellStory(rate) {
    const rt = runtime;
    if (!rt || get().activeMode !== 'retell') {
      return;
    }
    if (loadedRetellRunner) {
      loadedRetellRunner.replayRetellStoryOps(createDeps(set, get), rt, rate);
      return;
    }
    void loadRetellRunner().then((m) => {
      if (runtime === rt) {
        m.replayRetellStoryOps(createDeps(set, get), rt, rate);
      }
    });
  },

  toggleObjectiveChecked(index) {
    set((prev) => {
      if (index < 0 || index >= prev.checkedObjectives.length) {
        return {};
      }
      return {
        checkedObjectives: prev.checkedObjectives.map((checked, idx) =>
          idx === index ? !checked : checked,
        ),
      };
    });
  },

  setPttPressed(pressed) {
    const rt = runtime;
    const state = get();
    if (state.activeMode === 'diary' || state.activeMode === 'drill_432') {
      return;
    }
    const isFlexibleExam = isFlexibleExamSpeakActive(state);
    const isShadowing = state.activeMode === 'shadowing';
    const isPronunciation = state.activeMode === 'pronunciation';
    const isRetellQa = state.activeMode === 'retell' && state.retellState?.phase === 'qa';
    if (state.activeMode === 'retell' && !isRetellQa) {
      return;
    }
    const supportsPtt =
      state.micMode === 'push_to_talk' ||
      isFlexibleExam ||
      (isShadowing && state.shadowingPhase === 'ShadowingUser') ||
      (isPronunciation && state.pronunciationState?.phase === 'user_speak') ||
      isRetellQa;

    if (!pressed) {
      if (state.sessionState !== 'Ready') {
        if (state.isPttPressed) {
          set(() => ({ isPttPressed: false }));
        }
        if (rt) {
          rt.adapters.audio.setMicGate(false);
          finalizeActiveUserTurn(createDeps(set, get), rt);
        }
        return;
      }
      if (
        !rt ||
        !state.isPttPressed ||
        (!supportsPtt && !isShadowing && !isPronunciation && !isRetellQa)
      ) {
        return;
      }
      const deps = createDeps(set, get);
      set(() => ({ isPttPressed: false }));
      rt.adapters.audio.setMicGate(false);
      if (isFlexibleExam) {
        runtimeBundleCache?.closeExamActivity(rt);
        finalizeActiveUserTurn(deps, rt);
        transitionReadySubState(set, get, rt.nowFn, 'Listening');
        return;
      }
      if (isShadowing) {
        rt.wsClient.sendActivityEnd();
        finalizeActiveUserTurn(deps, rt);
        return;
      }
      rt.wsClient.sendActivityEnd();
      finalizeActiveUserTurn(deps, rt);
      if (isPronunciation) {
        if (loadedPronunciationRunner) {
          loadedPronunciationRunner.onPronunciationUserTurnFinished(deps, rt);
        } else {
          void loadPronunciationRunner().then((m) => {
            if (runtime === rt) {
              m.onPronunciationUserTurnFinished(deps, rt);
            }
          });
        }
        transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
        return;
      }
      if (isRetellQa) {
        if (loadedRetellRunner) {
          loadedRetellRunner.onRetellQaUserTurnFinished(deps);
        } else {
          void loadRetellRunner().then((m) => {
            if (runtime === rt) {
              m.onRetellQaUserTurnFinished(deps);
            }
          });
        }
        transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
        return;
      }
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(deps, rt);
      return;
    }

    if (!rt || state.sessionState !== 'Ready' || !supportsPtt) {
      return;
    }
    if (isExamMicLocked(state) || state.isPttPressed) {
      return;
    }
    if (state.activeMode === 'exam_sim' && !isFlexibleExam) {
      return;
    }
    if (isShadowing && state.shadowingPhase !== 'ShadowingUser') {
      return;
    }
    if (isPronunciation && state.pronunciationState?.phase !== 'user_speak') {
      return;
    }

    if (state.activeMode === 'reflex') {
      loadedReflexRunner?.onReflexUserSpeechStart(createDeps(set, get), rt);
    }

    rt.shadowingPlaybackToken += 1;
    rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
    rt.drainTimer = clearTimer(rt.drainTimer);
    rt.aiAudioLock = false;
    rt.replayingAi = false;
    rt.adapters.audio.flushPlayback();
    ensureActiveUserTurn(get, rt);
    set(() => ({ isPttPressed: true, isShadowingPlaying: false }));
    rt.adapters.audio.setMicGate(true);
    rt.wsClient.sendActivityStart();
    if (isFlexibleExam) {
      rt.examActivityOpen = true;
    }
    transitionReadySubState(set, get, rt.nowFn, isShadowing ? 'ShadowingUser' : 'UserSpeaking');
  },

  toggleA11yPtt() {
    const state = get();
    const canToggle =
      state.micMode === 'push_to_talk' ||
      isFlexibleExamSpeakActive(state) ||
      (state.activeMode === 'shadowing' && state.shadowingPhase === 'ShadowingUser') ||
      (state.activeMode === 'pronunciation' && state.pronunciationState?.phase === 'user_speak') ||
      (state.activeMode === 'retell' && state.retellState?.phase === 'qa');
    if (!canToggle) {
      return;
    }
    get().setPttPressed(!state.isPttPressed);
  },

  suspendMicGate(reason) {
    const rt = runtime;
    if (!rt) {
      return () => undefined;
    }
    return suspendMicGateOnRuntime({ get, getActiveSeq: () => activeRuntimeSeq }, rt, reason);
  },

  restartMicCapture() {
    const rt = runtime;
    const bundle = runtimeBundleCache;
    if (!rt || !bundle || get().sessionState !== 'Ready') {
      return;
    }
    const seq = rt.seq;
    const deps = createDeps(set, get);
    // `startCapture` runs `AudioContext.resume()` before its first await, so calling it here (inside
    // the click) keeps the user gesture. It tears down the dead nodes itself.
    rt.adapters.audio
      .startCapture((chunk) => bundle.handleCaptureChunk(deps, rt, chunk))
      .then(() => {
        if (rt.seq !== seq || seq !== activeRuntimeSeq) {
          void rt.adapters.audio.stopCapture().catch(() => undefined);
          return;
        }
        rt.captureActive = true;
        const current = get().error;
        if (current?.code === 'LL-AUD-306') {
          set(() => ({ error: null }));
        }
        syncMicGate(get, rt);
      })
      .catch((err) => {
        if (rt.seq !== seq || seq !== activeRuntimeSeq) {
          return;
        }
        set(() => ({ error: toSessionAppError(err, 'LL-AUD-304') }));
      });
  },

  toggleHandsFreePause() {
    const rt = runtime;
    const state = get();
    const isRetellContinuous =
      state.activeMode === 'retell' && state.retellState?.phase === 'user_retell';
    // Diary / 4-3-2 gate ignores `micMode` (continuous monologue), so pause must too.
    const isMonologueContinuous = state.activeMode === 'diary' || state.activeMode === 'drill_432';
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      (state.micMode !== 'hands_free' && !isRetellContinuous && !isMonologueContinuous) ||
      state.activeMode === 'exam_sim' ||
      state.activeMode === 'shadowing' ||
      state.activeMode === 'pronunciation' ||
      (state.activeMode === 'retell' && !isRetellContinuous)
    ) {
      return;
    }
    if (isExamMicLocked(state)) {
      return;
    }

    const nextPaused = !state.isMicPaused;
    if (nextPaused) {
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      if (rt.replayingAi) {
        rt.replayingAi = false;
        rt.adapters.audio.flushPlayback();
      }
      rt.adapters.audio.setMicGate(false);
      if (state.activeMode !== 'diary' && state.activeMode !== 'drill_432' && !isRetellContinuous) {
        rt.wsClient.sendAudioStreamEnd();
        finalizeActiveUserTurn(createDeps(set, get), rt);
      }
      set(() => ({ isMicPaused: true }));
      if (state.readySubState === 'UserSpeaking') {
        transitionReadySubState(set, get, rt.nowFn, 'Listening');
      }
    } else {
      set(() => ({ isMicPaused: false }));
      if (
        (state.activeMode === 'diary' && state.diaryState?.phase === 'monologue') ||
        (state.activeMode === 'drill_432' && state.drill432State?.phase === 'speaking') ||
        (isRetellContinuous && state.retellState?.isSpeakingRetell)
      ) {
        transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking');
      }
      syncMicGate(get, rt);
    }
  },

  bargeInAndSpeak() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      state.micMode !== 'hands_free' ||
      state.activeMode === 'exam_sim' ||
      state.activeMode === 'shadowing' ||
      state.activeMode === 'pronunciation' ||
      state.activeMode === 'diary' ||
      state.activeMode === 'drill_432' ||
      (state.activeMode === 'retell' && state.retellState?.phase === 'listen_story')
    ) {
      return;
    }
    if (
      state.readySubState !== 'AiSpeaking' &&
      !rt.aiAudioLock &&
      !rt.adapters.audio.isPlaying() &&
      !rt.replayingAi
    ) {
      return;
    }

    vibrateShort();
    const deps = createDeps(set, get);
    rt.drainTimer = clearTimer(rt.drainTimer);
    rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
    rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
    rt.replayingAi = false;
    rt.aiAudioLock = false;
    rt.aiTurnActive = false;
    rt.pendingTurnComplete = false;
    rt.adapters.audio.flushPlayback();
    rt.aiCache.discardCurrentTurn();
    rt.activeAiCacheTurnSeq = null;
    rt.lastCompletedAiCacheTurnSeq = null;
    commitAiDraftTurn(deps, rt);
    set(() => ({ isMicPaused: false }));
    transitionReadySubState(set, get, rt.nowFn, 'Listening');
    syncMicGate(get, rt);
  },

  sendSilenceNudge() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      state.activeMode === 'exam_sim' ||
      state.activeMode === 'shadowing' ||
      state.activeMode === 'pronunciation' ||
      state.activeMode === 'retell' ||
      state.activeMode === 'reflex' ||
      !rt.strategy.allowClientContent
    ) {
      return;
    }
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    const sent = rt.wsClient.sendClientContent(
      [
        {
          role: 'user',
          parts: [{ text: 'Please respond naturally to continue our conversation.' }],
        },
      ],
      true,
      isIdle,
    );
    if (sent) {
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(createDeps(set, get), rt);
    }
  },

  replayLastAiTurn() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready') {
      return;
    }
    if (rt.aiAudioLock || rt.replayingAi || rt.adapters.audio.isPlaying()) {
      return;
    }
    const chunks = rt.aiCache.getLastCompletedTurnChunks();
    if (!chunks || chunks.length === 0) {
      return;
    }
    rt.replayingAi = true;
    rt.adapters.audio.setMicGate(false);
    rt.adapters.audio.setPlaybackRate(state.slowModeRate);
    for (const chunk of chunks) {
      rt.adapters.audio.enqueuePlaybackPcm24k(chunk);
    }
    if (!rt.adapters.audio.isPlaying()) {
      rt.replayingAi = false;
      syncMicGate(get, rt);
    }
  },

  async replayAiTurnById(turnId, rate) {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready') {
      return;
    }
    if (rt.aiAudioLock || rt.replayingAi || rt.adapters.audio.isPlaying()) {
      return;
    }
    const targetTurn = state.turns.find((t) => t.id === turnId && t.speaker === 'ai');
    let chunks: string[] | null =
      targetTurn?.audioCacheTurnId !== undefined
        ? rt.aiCache.getTurnChunks(`ai-turn-${targetTurn.audioCacheTurnId}`)
        : null;
    if (!chunks || chunks.length === 0) {
      const latestAiTurn = [...state.turns].reverse().find((t) => t.speaker === 'ai');
      if (latestAiTurn && latestAiTurn.id === turnId) {
        chunks = rt.aiCache.getLastCompletedTurnChunks();
      }
    }
    if (!chunks || chunks.length === 0) {
      return;
    }

    const seqAtStart = rt.seq;
    const effectiveRate = rate ?? state.slowModeRate;
    rt.replayingAi = true;
    rt.adapters.audio.setMicGate(false);
    rt.adapters.audio.setPlaybackRate(effectiveRate);
    try {
      await rt.adapters.audio.playPcm24kChunks(chunks, { rate: effectiveRate });
    } finally {
      if (runtime === rt && rt.seq === seqAtStart && !rt.isEnding) {
        rt.replayingAi = false;
        rt.adapters.audio.setPlaybackRate(get().slowModeRate);
        syncMicGate(get, rt);
      }
    }
  },

  async translateAiTurn(turnId) {
    const seqAtStart = activeRuntimeSeq;
    const state = get();
    const targetTurn = state.turns.find((t) => t.id === turnId);
    if (!targetTurn || !targetTurn.text.trim()) {
      return;
    }
    if (targetTurn.translationVi?.trim()) {
      return;
    }

    const appState = useAppStore.getState();
    const adapters = runtime?.adapters ?? appState.adapters;
    const restClient = runtime?.restClient ?? appState.restClient;
    if (!adapters) {
      return;
    }
    const keyResult = await adapters.keyStorage.getActiveKey().catch(() => null);
    if (seqAtStart !== activeRuntimeSeq || !keyResult?.rawApiKey.trim()) {
      return;
    }

    const { translateTurnToVi } = await import('../core/gemini/WordLookup');
    const translationVi = await translateTurnToVi({
      text: targetTurn.text,
      language: state.activeLanguage,
      apiKey: keyResult.rawApiKey,
      modelId: appState.settings.evaluatorModelId,
      discoveredEvalModels: keyResult.profile.discoveredEvalModels,
      restClient,
    });
    if (seqAtStart !== activeRuntimeSeq) {
      return;
    }
    const cleanTranslation = translationVi.trim();
    if (!cleanTranslation) {
      return;
    }
    set((prev) => ({
      turns: prev.turns.map((turn) =>
        turn.id === turnId ? { ...turn, translationVi: cleanTranslation } : turn,
      ),
    }));
  },

  flushUserTurnNow() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready') {
      return;
    }
    if (
      state.activeMode === 'exam_sim' ||
      state.activeMode === 'shadowing' ||
      state.activeMode === 'pronunciation' ||
      state.activeMode === 'diary' ||
      state.activeMode === 'drill_432'
    ) {
      return;
    }
    if (state.activeMode === 'retell' && state.retellState?.phase !== 'qa') {
      return;
    }
    if (rt.aiAudioLock || rt.replayingAi || rt.adapters.audio.isPlaying()) {
      return;
    }

    const deps = createDeps(set, get);
    rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
    rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);

    if (state.isPttPressed) {
      get().setPttPressed(false);
      return;
    }

    if (
      state.readySubState === 'UserSpeaking' ||
      state.readySubState === 'Listening' ||
      state.readySubState === 'SilenceNudge' ||
      rt.activeUserTurn !== null
    ) {
      rt.wsClient.sendAudioStreamEnd();
      finalizeActiveUserTurn(deps, rt);
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(deps, rt);
    }
  },

  triggerMidSessionTwist() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      (state.activeMode !== 'roleplay' && state.activeMode !== 'coach') ||
      !state.activeTwistApplied ||
      state.twistRevealedOnStage ||
      !rt.strategy.allowClientContent
    ) {
      return;
    }
    const deps = createDeps(set, get);
    rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
    rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
    if (state.isPttPressed) {
      rt.wsClient.sendActivityEnd();
    }
    finalizeActiveUserTurn(deps, rt);
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    const sent = rt.wsClient.sendClientContent(
      [
        {
          role: 'user',
          parts: [
            {
              text: `[MID-SESSION TWIST NOW]: Introduce this complication naturally now: ${state.activeTwistApplied}`,
            },
          ],
        },
      ],
      true,
      isIdle,
    );
    if (sent) {
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI', {
        isPttPressed: false,
        twistRevealedOnStage: true,
      });
      syncMicGate(get, rt);
      armSilenceNudgeTimer(deps, rt);
    }
  },

  setLiveMicMode(opts) {
    const rt = runtime;
    const prev = get();
    if (
      prev.sessionState === 'Ready' &&
      (prev.activeMode === 'diary' ||
        prev.activeMode === 'drill_432' ||
        prev.activeMode === 'interpret' ||
        prev.activeMode === 'shadowing' ||
        prev.activeMode === 'pronunciation' ||
        (prev.activeMode === 'exam_sim' &&
          prev.examState?.questions[prev.examState.questionIndex]?.turnControlMode !==
            'flexible_ptt') ||
        (prev.activeMode === 'retell' && prev.retellState?.phase !== 'qa'))
    ) {
      return;
    }
    const nextMicMode = opts.micMode ?? prev.micMode;
    const nextTapToToggle = opts.tapToToggle ?? prev.a11yTapToTogglePtt;
    const micModeChanged = nextMicMode !== prev.micMode;

    const settingsPatch: {
      micMode?: 'hands_free' | 'push_to_talk';
      a11yTapToTogglePtt?: boolean;
    } = {};
    if (opts.micMode !== undefined) {
      settingsPatch.micMode = nextMicMode;
    }
    if (opts.tapToToggle !== undefined) {
      settingsPatch.a11yTapToTogglePtt = nextTapToToggle;
    }

    if (Object.keys(settingsPatch).length > 0) {
      void useAppStore
        .getState()
        .updateSettings(settingsPatch)
        .catch(() => undefined);
    }

    if (rt && prev.sessionState === 'Ready') {
      if (micModeChanged && nextMicMode === 'push_to_talk') {
        rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
        if (prev.readySubState === 'UserSpeaking' || rt.activeUserTurn !== null) {
          rt.wsClient.sendAudioStreamEnd();
          finalizeActiveUserTurn(createDeps(set, get), rt);
        }
        if (prev.readySubState === 'UserSpeaking') {
          transitionReadySubState(set, get, rt.nowFn, 'Listening', {
            micMode: nextMicMode,
            a11yTapToTogglePtt: nextTapToToggle,
            isPttPressed: false,
            isMicPaused: false,
          });
        } else {
          set(() => ({
            micMode: nextMicMode,
            a11yTapToTogglePtt: nextTapToToggle,
            isPttPressed: false,
            isMicPaused: false,
          }));
        }
      } else if (micModeChanged && nextMicMode === 'hands_free') {
        if (prev.isPttPressed) {
          rt.wsClient.sendActivityEnd();
          finalizeActiveUserTurn(createDeps(set, get), rt);
        }
        if (prev.readySubState === 'UserSpeaking') {
          transitionReadySubState(set, get, rt.nowFn, 'Listening', {
            micMode: nextMicMode,
            a11yTapToTogglePtt: nextTapToToggle,
            isPttPressed: false,
            isMicPaused: false,
          });
        } else {
          set(() => ({
            micMode: nextMicMode,
            a11yTapToTogglePtt: nextTapToToggle,
            isPttPressed: false,
            isMicPaused: false,
          }));
        }
      } else {
        set(() => ({
          micMode: nextMicMode,
          a11yTapToTogglePtt: nextTapToToggle,
        }));
      }

      const prevDisableAutoVad = Boolean(rt.setupOpts.disableAutoVad);
      const nextDisableAutoVad =
        !rt.strategy.disableAutoVadDefault && nextMicMode === 'push_to_talk';
      if (!rt.strategy.disableAutoVadDefault) {
        rt.setupOpts = {
          ...rt.setupOpts,
          disableAutoVad: nextDisableAutoVad,
        };
      }
      if (
        micModeChanged &&
        nextDisableAutoVad !== prevDisableAutoVad &&
        rt.wsClient.isSetupComplete()
      ) {
        runtimeBundleCache?.resetTransportCleanly(createDeps(set, get), rt, {
          reason: 'mic_mode_switch',
        });
      } else {
        syncMicGate(get, rt);
      }
    } else {
      set(() => ({
        micMode: nextMicMode,
        a11yTapToTogglePtt: nextTapToToggle,
      }));
    }
  },

  requestSlowRepeat() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || state.activeMode === 'exam_sim') {
      return;
    }
    if (state.activeMode === 'shadowing') {
      void get()
        .playShadowingModel(undefined, 0.85)
        .catch(() => undefined);
      return;
    }
    if (state.activeMode === 'pronunciation') {
      get().playPronunciationModel(undefined, 0.85);
      return;
    }
    if (state.activeMode === 'retell' && state.retellState?.phase === 'listen_story') {
      get().replayRetellStory(0.85);
      return;
    }
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    const sent = rt.strategy.allowClientContent
      ? rt.wsClient.sendClientContent(
          [
            {
              role: 'user',
              parts: [
                {
                  text: 'Please repeat your previous sentence more slowly and clearly.',
                },
              ],
            },
          ],
          true,
          isIdle,
        )
      : false;
    if (sent) {
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(createDeps(set, get), rt);
    } else if (isIdle) {
      get().replayLastAiTurn();
    }
  },

  async toggleSlowModeRate() {
    const nextRate: 0.85 | 1.0 = get().slowModeRate === 1.0 ? 0.85 : 1.0;
    set(() => ({ slowModeRate: nextRate }));
    runtime?.adapters.audio.setPlaybackRate(nextRate);
    await useAppStore
      .getState()
      .updateSettings({ slowModeRate: nextRate })
      .catch(() => undefined);
  },

  async cycleTranscriptLevel() {
    const next = ((get().transcriptLevel + 1) % 4) as 0 | 1 | 2 | 3;
    await get().setTranscriptLevel(next);
  },

  async setTranscriptLevel(level) {
    set(() => ({ transcriptLevel: level }));
    await useAppStore
      .getState()
      .updateSettings({ transcriptLevel: level })
      .catch(() => undefined);
  },

  updateExamScratchpad(qNum, text) {
    const state = get();
    if (!state.examState || state.examState.phase === 'speak') {
      return;
    }
    set((prev) => {
      if (!prev.examState) {
        return {};
      }
      const targetQ = prev.examState.questions.find((q) => q.qNum === qNum);
      const groupId = targetQ?.sharedPrepGroupId;
      const key = targetQ ? getExamScratchpadKey(targetQ) : String(qNum);
      const nextByQNum = { ...prev.examState.scratchpadByQNum, [qNum]: text };
      if (groupId) {
        for (const q of prev.examState.questions) {
          if (q.sharedPrepGroupId === groupId) {
            nextByQNum[q.qNum] = text;
          }
        }
      }
      return {
        examState: {
          ...prev.examState,
          scratchpadByQNum: nextByQNum,
          scratchpadByKey: {
            ...(prev.examState.scratchpadByKey ?? {}),
            [key]: text,
          },
        },
      };
    });
  },

  skipExamPrep() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      !state.examState ||
      (state.examState.phase !== 'info' && state.examState.phase !== 'prep')
    ) {
      return;
    }
    const question = state.examState.questions[state.examState.questionIndex];
    if (!question) {
      return;
    }
    runtimeBundleCache?.clearExamTimer(rt);
    if (state.examState.phase === 'info') {
      void runtimeBundleCache?.beginExamReadingPhase(
        createDeps(set, get),
        rt,
        state.examState.questionIndex,
      );
      return;
    }
    runtimeBundleCache?.enterExamSpeakPhase(createDeps(set, get), rt, question);
  },

  completeFlexibleExamTurn() {
    const rt = runtime;
    if (!rt) {
      return;
    }
    runtimeBundleCache?.completeFlexibleExamTurn(createDeps(set, get), rt);
  },

  async submitExamEarly() {
    await get().endSession();
  },

  startShadowingSentence(sentenceIndex) {
    const rt = runtime;
    if (!rt) {
      return;
    }
    if (loadedShadowingRunner) {
      loadedShadowingRunner.sendShadowingSentencePrompt(createDeps(set, get), rt, sentenceIndex);
      return;
    }
    void loadShadowingRunner().then((m) => {
      if (runtime === rt) {
        m.sendShadowingSentencePrompt(createDeps(set, get), rt, sentenceIndex);
      }
    });
  },

  selectShadowingSentence(sentenceIndex) {
    const rt = runtime;
    if (!rt) {
      return;
    }
    if (loadedShadowingRunner) {
      loadedShadowingRunner.selectShadowingSentenceOps(createDeps(set, get), rt, sentenceIndex);
      return;
    }
    void loadShadowingRunner().then((m) => {
      if (runtime === rt) {
        m.selectShadowingSentenceOps(createDeps(set, get), rt, sentenceIndex);
      }
    });
  },

  async playShadowingModel(turnId, rate) {
    const rt = runtime;
    if (!rt) {
      return;
    }
    const { playShadowingSample } = await loadShadowingRunner();
    if (runtime !== rt) {
      return;
    }
    await playShadowingSample(createDeps(set, get), rt, { mode: 'model', turnId, rate });
  },

  async playShadowingAbComparison(turnIndex, rate) {
    const rt = runtime;
    if (!rt) {
      return;
    }
    const { playShadowingSample } = await loadShadowingRunner();
    if (runtime !== rt) {
      return;
    }
    await playShadowingSample(createDeps(set, get), rt, { mode: 'ab', turnIndex, rate });
  },

  stopShadowingPlayback() {
    const rt = runtime;
    if (!rt) {
      return;
    }
    if (loadedShadowingRunner) {
      loadedShadowingRunner.stopShadowingPlaybackOps(createDeps(set, get), rt);
      return;
    }
    void loadShadowingRunner().then((m) => {
      if (runtime === rt) {
        m.stopShadowingPlaybackOps(createDeps(set, get), rt);
      }
    });
  },

  startPlacement(language) {
    abortPlacementCaptureSafely();
    placementRequestSeq += 1;
    const targetLang = language ?? useAppStore.getState().settings.preferredLanguage;
    set(() => ({ placementState: createInitialPlacementState(targetLang) }));
    void loadPlacementRunner().catch(() => undefined);
  },

  setPlacementTranscriptDraft(draft) {
    set((prev) => ({
      placementState: prev.placementState
        ? { ...prev.placementState, transcriptDraft: draft }
        : null,
    }));
  },

  async startPlacementTurnRecording() {
    const abortSeqAtStart = placementAbortSeq;
    const state = get();
    const placement = state.placementState;
    const appState = useAppStore.getState();
    const canPreInit =
      Boolean(placement && placement.status === 'active' && !placement.isRecordingTurn) &&
      placement!.currentRungIndex < placement!.rungs.length &&
      state.sessionState !== 'Connecting' &&
      state.sessionState !== 'SetupPending' &&
      state.sessionState !== 'Ready' &&
      state.sessionState !== 'Reconnecting' &&
      appState.isSecureContext &&
      Boolean(appState.adapters);
    const preInitPromise = canPreInit ? appState.adapters!.audio.initOnUserGesture() : undefined;

    const { startPlacementCaptureOps } = await loadPlacementRunner();
    if (abortSeqAtStart !== placementAbortSeq) {
      return;
    }
    await startPlacementCaptureOps(set, get, preInitPromise);
  },

  async stopPlacementTurnRecording(transcript) {
    const { stopPlacementCaptureOps } = await loadPlacementRunner();
    await stopPlacementCaptureOps(set, get, transcript);
  },

  submitPlacementTurn(input) {
    set((prev) => ({
      placementState: prev.placementState ? appendPlacementTurn(prev.placementState, input) : null,
    }));
  },

  async skipPlacement() {
    abortPlacementCaptureSafely();
    return runPlacementWithGuard(set, get, true);
  },

  async finishPlacement(opts) {
    const reqSeqAtEntry = placementRequestSeq;
    const stateBeforeStop = get().placementState;
    if (!stateBeforeStop || stateBeforeStop.status !== 'active') {
      return CANCELLED_PLACEMENT_OUTCOME;
    }
    if (stateBeforeStop.isRecordingTurn) {
      const { stopPlacementCaptureOps } = await loadPlacementRunner();
      await stopPlacementCaptureOps(set, get);
    }
    const stateAfterStop = get().placementState;
    if (
      reqSeqAtEntry !== placementRequestSeq ||
      !stateAfterStop ||
      stateAfterStop.status !== 'active'
    ) {
      return CANCELLED_PLACEMENT_OUTCOME;
    }
    return runPlacementWithGuard(set, get, false, opts?.restClient);
  },

  resetPlacement() {
    abortPlacementCaptureSafely();
    placementRequestSeq += 1;
    set(() => ({ placementState: null }));
  },

  async viewPastSession(session: SessionRecord) {
    if (refuseWhileGrading(get)) {
      return;
    }
    clearRuntime(runtime);
    lastRetryContext = null;
    activeRuntimeSeq += 1;
    const seqAtStart = activeRuntimeSeq;

    const adapters = useAppStore.getState().adapters;
    void loadEvaluationRunner().catch(() => undefined);
    const blobsByTurnId: Record<string, TurnAudioBlob> = {};
    const savedBlobs: TurnAudioBlob[] = [];

    if (adapters) {
      for (const turn of session.turns) {
        if (!turn.hasAudioClip) {
          continue;
        }
        try {
          const primary = await adapters.localDb.getAudioBlob(`${session.id}:${turn.id}`);
          if (seqAtStart !== activeRuntimeSeq) {
            return;
          }
          const blob = primary ?? (await adapters.localDb.getAudioBlob(turn.id));
          if (seqAtStart !== activeRuntimeSeq) {
            return;
          }
          if (blob) {
            blobsByTurnId[turn.id] = blob;
            savedBlobs.push(blob);
          }
        } catch {
          if (seqAtStart !== activeRuntimeSeq) {
            return;
          }
          // Missing/unreadable audio clip degrades gracefully to text-only turn playback.
        }
      }
    }

    if (seqAtStart !== activeRuntimeSeq) {
      return;
    }

    const appState = useAppStore.getState();
    const examPack =
      appState.examPacksById[session.scenarioId] ??
      appState.settings?.customExams?.find((e) => e.id === session.scenarioId) ??
      null;
    const hydratedClips =
      session.evaluationMode === 'text_fallback'
        ? await hydratePendingTurnClipsFromBlobs(
            session,
            blobsByTurnId,
            examPack,
            () => seqAtStart !== activeRuntimeSeq,
          )
        : [];

    if (seqAtStart !== activeRuntimeSeq) {
      return;
    }

    const hasUserTurns = session.turns.some(
      (t) => t.speaker === 'user' && (t.text.trim().length > 0 || t.hasAudioClip),
    );

    set(() => ({
      ...buildInitialSessionState(),
      activeTargetPhrases: [],
      sessionState: 'Debrief',
      activeSessionRecord: session,
      turns: session.turns,
      pendingTurnClips: hydratedClips,
      savedTurnAudioBlobs: savedBlobs,
      turnAudioBlobsById: blobsByTurnId,
      emptySession: !hasUserTurns,
      activeLanguage: session.language,
      activeTrack: session.track,
      activeMode: session.mode,
      activeTargetBand: session.targetBand,
      activeSpeakingSec: session.activeSpeakingSec,
    }));
  },

  clearError() {
    set(() => ({ error: null }));
  },

  resetToIdle() {
    clearRuntime(runtime);
    lastRetryContext = null;
    activeRuntimeSeq += 1;
    set((prev) => ({
      ...buildInitialSessionState(),
      activeTargetPhrases: [],
      diagnosticEvents: prev.diagnosticEvents,
    }));
  },
})) as import('zustand').StateCreator<SessionStoreState>);

/** Triggers immediate hands-free barge-in during AI speech, flushing playback and opening the mic gate. */
registerSessionStore(useSessionStore);
attachRecoveryIntentSubscription(useSessionStore);

export function bargeInAndSpeak(): void {
  (
    useSessionStore.getState() as SessionStoreState & { bargeInAndSpeak?: () => void }
  ).bargeInAndSpeak?.();
}

/** Resets `useSessionStore` and tears down any active runtime/timers for deterministic testing. */
export function resetSessionStoreForTesting(): void {
  abortPlacementCaptureSafely();
  clearRuntime(runtime);
  lastRetryContext = null;
  activeRuntimeSeq += 1;
  placementRequestSeq += 1;
  useSessionStore.setState(useSessionStore.getInitialState());
}
