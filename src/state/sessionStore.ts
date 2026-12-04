import { create } from 'zustand';
import { AiTurnAudioCache } from '../core/audio/AiTurnAudioCache';
import { TurnWavRecorder } from '../core/audio/TurnWavRecorder';
import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { createAppError } from '../core/errors/AppError';
import { LiveWsClient, type LiveSetupOptions, type LiveWsLike } from '../core/gemini/LiveWsClient';
import { createModeStrategy } from '../core/gemini/ModeStrategy';
import { compileLiveSystemInstruction } from '../core/gemini/PromptBuilder';
import type { TurnAudioInput } from '../core/gemini/RestClient';
import { ActiveSpeakingCalculator } from '../core/scoring/ActiveSpeakingCalculator';
import { ExamScorerRegistry } from '../core/scoring/ExamScorer';
import { selectTopInjectedMistakes } from '../core/scoring/MistakeBankManager';
import type { ExamPack, SessionRecord, TrainingMode, TurnAudioBlob } from '../core/storage/types';
import { useAppStore } from './appStore';
import { runEvaluatorAndPersist } from './evaluationRunner';
import {
  buildInitialExamSetup,
  clearExamTimer,
  enterExamSpeakPhase,
  isExamMicLocked,
} from './examRunner';
import {
  handleAttemptReconnect,
  handleLiveWsEvent,
  scheduleDrainTransition,
} from './liveEventHandler';
import {
  buildBaseSessionRecord,
  generateSessionId,
  hasValidUserContent,
  resolveExamFromApp,
  resolveIsPartialExam,
  resolveScenarioFromApp,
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
  syncMicGate,
  teardownRuntime,
  transitionReadySubState,
  transitionSessionState,
} from './sessionStateOps';
import {
  buildInitialSessionState,
  type DiagnosticEvent,
  type ExamRuntimeState,
  type ReadySubState,
  type SessionRuntime,
  type SessionRuntimeDeps,
  type SessionState,
  type SessionStoreState,
  type StartSessionParams,
  type StoreGet,
  type StoreSet,
} from './sessionTypes';

export type {
  DiagnosticEvent,
  ExamRuntimeState,
  ReadySubState,
  SessionState,
  SessionStoreState,
  StartSessionParams,
};

let activeRuntimeSeq = 0;
let runtime: SessionRuntime | null = null;

function defaultWebSocketFactory(url: string): LiveWsLike {
  return new globalThis.WebSocket(url) as unknown as LiveWsLike;
}

function createDeps(set: StoreSet, get: StoreGet): SessionRuntimeDeps {
  return {
    set,
    get,
    getActiveSeq: () => activeRuntimeSeq,
    endSession: () => get().endSession(),
  };
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read Blob as ArrayBuffer'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsArrayBuffer(blob);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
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
      const partId =
        turn.examQuestionNum !== undefined ? partByQNum.get(turn.examQuestionNum) : undefined;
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
export const useSessionStore = create<SessionStoreState>()((set, get) => ({
  ...buildInitialSessionState(),

  enterWarmup() {
    transitionSessionState(set, get, () => Date.now(), 'Warmup', { error: null });
  },

  async startSession(params = {}) {
    teardownRuntime(runtime);
    runtime = null;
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
    const track = params.track ?? appState.settings.preferredTrack;
    const targetBand = params.targetBand ?? appState.settings.preferredBand;
    const mode = params.mode ?? (appState.selectedMode as TrainingMode);
    const examPartFilter = params.examPartFilter ?? appState.examPartFilter ?? 'all';
    const activeScenario = resolveScenarioFromApp(appState, language, track, params.scenario);
    const rawExamPack = resolveExamFromApp(appState, mode, params.examPack);

    let examPack: ExamPack | null = rawExamPack;
    let examState: ExamRuntimeState | null = null;
    if (mode === 'exam_sim') {
      if (!rawExamPack || rawExamPack.questions.length === 0) {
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
      const examSetup = buildInitialExamSetup(rawExamPack, examPartFilter);
      examPack = examSetup.examPack;
      examState = examSetup.examState;
    }

    try {
      // Must run synchronously in user-gesture turn before any await (iOS Safari autoplay rule)
      const initAudioPromise = adapters.audio.initOnUserGesture();

      try {
        await initAudioPromise;
      } catch (err) {
        throw toSessionAppError(err, 'LL-AUD-304');
      }

      if (seq !== activeRuntimeSeq) {
        return;
      }

      let activeKeyResult: Awaited<ReturnType<typeof adapters.keyStorage.getActiveKey>>;
      try {
        activeKeyResult = await adapters.keyStorage.getActiveKey();
      } catch (err) {
        throw toSessionAppError(err, 'LL-AUTH-103');
      }

      if (seq !== activeRuntimeSeq) {
        return;
      }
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

      const strategy = createModeStrategy(mode);
      const profile = appState.languageRegistry.getProfile(language);
      const modePatch = strategy.buildSetupPatch({ targetBcp47: profile?.bcp47 });
      const liveModelId =
        (mode === 'interpret'
          ? appState.settings.translateModelId || appState.settings.liveModelId
          : appState.settings.liveModelId) ||
        activeKeyResult.profile.discoveredLiveModels[0] ||
        '';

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

      const injectedMistakes = selectTopInjectedMistakes(appState.mistakes, language, 2);
      const systemInstruction = compileLiveSystemInstruction({
        language,
        track,
        targetBand,
        mode,
        ...(activeScenario ? { scenario: activeScenario } : {}),
        ...(examPack ? { examPack } : {}),
        injectedMistakes,
        ...(params.customPersona ? { customPersona: params.customPersona } : {}),
      });

      const micMode = appState.settings.micMode;
      const disableAutoVad =
        mode === 'exam_sim' || micMode === 'push_to_talk' || Boolean(modePatch.disableAutoVad);
      const voiceName = appState.settings.voiceByLanguage[language] || profile?.defaultVoiceName;
      const tpmLimit = modePatch.tpmLimit ?? strategy.tpmLimit;

      const setupOpts: LiveSetupOptions = {
        apiKey: activeKeyResult.rawApiKey,
        modelId: liveModelId,
        systemInstruction,
        ...(voiceName ? { voiceName } : {}),
        ...(profile?.bcp47 ? { inputLanguageCodes: [profile.bcp47] } : {}),
        disableAutoVad,
        vadSilenceMs: appState.settings.vadSilenceMs,
        tpmLimit,
        allowClientContent: strategy.allowClientContent,
      };

      const wsFactory = params.wsFactory ?? defaultWebSocketFactory;
      const restClient = params.restClient ?? appState.restClient;
      const wsClient = new LiveWsClient(wsFactory);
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
        examPack,
        examPartFilter,
        injectedMistakes,
        turnRecorder: new TurnWavRecorder(),
        activeSpeakingCalc: new ActiveSpeakingCalculator(),
        aiCache: new AiTurnAudioCache(),
        examScorerRegistry: new ExamScorerRegistry(),
        turnSeq: 0,
        activeUserTurn: null,
        activeAiStartedAtMs: null,
        aiTurnActive: false,
        aiAudioLock: false,
        ignoreInterruptedTurn: false,
        pendingTurnComplete: false,
        replayingAi: false,
        captureActive: false,
        intentionalDisconnect: false,
        intentionalReconnectClose: false,
        reconnectAttempts: 0,
        isEnding: false,
        lastStartParams: params,
        silenceNudgeTimer: null,
        vadSilenceTimer: null,
        drainTimer: null,
        examTimer: null,
        unsubscribers: [],
      };
      runtime = nextRuntime;

      adapters.audio.setPlaybackRate(appState.settings.slowModeRate);
      adapters.audio.setMicGate(false);

      if (language === 'zh') {
        void appState.languageRegistry.getPhonetics('zh', '你好').catch(() => undefined);
      }

      transitionSessionState(set, get, nowFn, 'Connecting', {
        readySubState: mode === 'exam_sim' ? 'ReadingPrompt' : 'Listening',
        turns: [],
        interimUserText: '',
        aiDraftText: '',
        rmsEnergy: 0,
        activeSpeakingSec: 0,
        tpmTokens: 0,
        tpmLimit,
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
        activeLanguage: language,
        activeTrack: track,
        activeMode: mode,
        activeTargetBand: targetBand,
        error: null,
        canReplayAiTurn: false,
      });

      const deps = createDeps(set, get);
      nextRuntime.unsubscribers.push(
        wsClient.onEvent((ev) => handleLiveWsEvent(deps, nextRuntime, ev)),
        adapters.audio.onPlaybackDrained(() => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
          if (nextRuntime.replayingAi) {
            nextRuntime.replayingAi = false;
            syncMicGate(get, nextRuntime);
          }
          if (!nextRuntime.pendingTurnComplete) {
            return;
          }
          nextRuntime.pendingTurnComplete = false;
          scheduleDrainTransition(deps, nextRuntime);
        }),
        adapters.audio.onInterruption(() => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
          nextRuntime.adapters.audio.flushPlayback();
          nextRuntime.aiAudioLock = false;
          recordDiagnostic(set, nowFn, {
            fromState: get().sessionState,
            toState: get().sessionState,
            errorCode: 'LL-AUD-306',
          });
        }),
        adapters.audio.onError((audioErr) => {
          if (nextRuntime.seq !== activeRuntimeSeq) {
            return;
          }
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
      teardownRuntime(runtime);
      runtime = null;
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
    const rt = runtime;
    if (!rt || rt.isEnding) {
      return;
    }
    const state = get();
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
    clearAllTimers(rt);
    rt.intentionalDisconnect = true;
    rt.adapters.audio.setMicGate(false);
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
    const baseSession = buildBaseSessionRecord(rt, latest);

    if (!hasValidTurns) {
      const emptyErr = createAppError('LL-EVAL-505');
      transitionSessionState(
        set,
        get,
        rt.nowFn,
        'Debrief',
        {
          emptySession: true,
          activeSessionRecord: baseSession,
          error: emptyErr,
          isPttPressed: false,
        },
        { errorCode: emptyErr.code },
      );
      return;
    }

    transitionSessionState(set, get, rt.nowFn, 'Evaluating', {
      emptySession: false,
      isPttPressed: false,
    });

    const isPartialExam = resolveIsPartialExam({
      examType: rt.examPack?.examType,
      examPartFilter: rt.examPartFilter,
      examPack: rt.examPack,
    });

    await runEvaluatorAndPersist({
      set,
      get,
      seqAtStart,
      getActiveSeq: () => activeRuntimeSeq,
      adapters: rt.adapters,
      restClient: rt.restClient,
      examScorerRegistry: rt.examScorerRegistry,
      baseSession,
      pendingClips: latest.pendingTurnClips,
      wavBlobsToPersist: latest.savedTurnAudioBlobs,
      injectedMistakes: rt.injectedMistakes,
      nowFn: rt.nowFn,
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

    const seqAtStart = activeRuntimeSeq;
    const examPack = runtime?.examPack ?? appState.examPacksById[baseSession.scenarioId] ?? null;

    let pendingClips = state.pendingTurnClips;
    if (pendingClips.length === 0 && baseSession.evaluationMode === 'text_fallback') {
      pendingClips = await hydratePendingTurnClipsFromBlobs(
        baseSession,
        state.turnAudioBlobsById,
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
      return;
    }

    const nowFn = runtime?.nowFn ?? (() => Date.now());
    const restClient = runtime?.restClient ?? appState.restClient;
    const examScorerRegistry = runtime?.examScorerRegistry ?? new ExamScorerRegistry();
    const injectedMistakes =
      runtime?.injectedMistakes ??
      appState.mistakes.filter((m) => baseSession.injectedMistakeIds.includes(m.id));
    const isPartialExam = resolveIsPartialExam({
      examType: baseSession.examType,
      examPartFilter: baseSession.examPartFilter ?? runtime?.examPartFilter,
      examPack,
    });

    transitionSessionState(set, get, nowFn, 'Evaluating', { error: null });

    await runEvaluatorAndPersist({
      set,
      get,
      seqAtStart,
      getActiveSeq: () => activeRuntimeSeq,
      adapters,
      restClient,
      examScorerRegistry,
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
      handleAttemptReconnect(createDeps(set, get), rt, 'closed');
      return;
    }
    await get().startSession(lastParams);
  },

  setPttPressed(pressed) {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || state.micMode !== 'push_to_talk') {
      return;
    }
    if (isExamMicLocked(state) || pressed === state.isPttPressed) {
      return;
    }

    const deps = createDeps(set, get);
    if (pressed) {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.aiAudioLock = false;
      rt.replayingAi = false;
      rt.adapters.audio.flushPlayback();
      ensureActiveUserTurn(get, rt);
      set(() => ({ isPttPressed: true }));
      rt.adapters.audio.setMicGate(true);
      rt.wsClient.sendActivityStart();
      transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking');
    } else {
      set(() => ({ isPttPressed: false }));
      rt.adapters.audio.setMicGate(false);
      rt.wsClient.sendActivityEnd();
      finalizeActiveUserTurn(deps, rt);
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(deps, rt);
    }
  },

  toggleA11yPtt() {
    const state = get();
    if (state.micMode !== 'push_to_talk') {
      return;
    }
    get().setPttPressed(!state.isPttPressed);
  },

  toggleHandsFreePause() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || state.micMode !== 'hands_free') {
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
      rt.wsClient.sendAudioStreamEnd();
      finalizeActiveUserTurn(createDeps(set, get), rt);
      set(() => ({ isMicPaused: true }));
      if (state.readySubState === 'UserSpeaking') {
        transitionReadySubState(set, get, rt.nowFn, 'Listening');
      }
    } else {
      set(() => ({ isMicPaused: false }));
      syncMicGate(get, rt);
    }
  },

  sendSilenceNudge() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      state.activeMode === 'exam_sim' ||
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
    if (rt.replayingAi || rt.adapters.audio.isPlaying()) {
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

  requestSlowRepeat() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      state.activeMode === 'exam_sim' ||
      !rt.strategy.allowClientContent
    ) {
      return;
    }
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    rt.wsClient.sendClientContent(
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
    );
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
    set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            scratchpadByQNum: {
              ...prev.examState.scratchpadByQNum,
              [qNum]: text,
            },
          }
        : null,
    }));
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
    clearExamTimer(rt);
    enterExamSpeakPhase(createDeps(set, get), rt, question);
  },

  async submitExamEarly() {
    await get().endSession();
  },

  async viewPastSession(session: SessionRecord) {
    teardownRuntime(runtime);
    runtime = null;
    activeRuntimeSeq += 1;
    const seqAtStart = activeRuntimeSeq;

    const adapters = useAppStore.getState().adapters;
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
    const examPack = appState.examPacksById[session.scenarioId] ?? null;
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
    teardownRuntime(runtime);
    runtime = null;
    activeRuntimeSeq += 1;
    set((prev) => ({
      ...buildInitialSessionState(),
      diagnosticEvents: prev.diagnosticEvents,
    }));
  },
}));

/** Resets `useSessionStore` and tears down any active runtime/timers for deterministic testing. */
export function resetSessionStoreForTesting(): void {
  teardownRuntime(runtime);
  runtime = null;
  activeRuntimeSeq += 1;
  useSessionStore.setState(useSessionStore.getInitialState());
}
