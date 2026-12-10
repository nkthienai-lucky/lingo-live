import type { AudioCaptureChunk } from '../core/audio/AudioEngineAdapter';
import { createAppError, type LingoAppError, type LingoErrorCode } from '../core/errors/AppError';
import type { LiveClientEvent } from '../core/gemini/LiveWsClient';
import type { InterpretDirection } from '../core/gemini/ModeStrategy';
import { isFallbackEligibleModelError } from '../core/gemini/modelFallback';
import type { TurnRecord } from '../core/storage/types';
import { useAppStore } from './appStore';
import {
  advanceExamAfterReading,
  clearReadingWatchdog,
  isExamMicLocked,
  isFlexibleExamSpeakActive,
  resumeExamAfterReconnect,
  startExamQuestion,
} from './examRunner';
import {
  appendDiagnosticEvent,
  appendTranscriptChunk,
  hasValidUserContent,
  resolveRestoredShadowingPhase,
  toSessionAppError,
} from './sessionHelpers';
import {
  appendAiDraftChunk,
  armSilenceNudgeTimer,
  clearAllTimers,
  clearTimer,
  commitAiDraftTurn,
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  recordDiagnostic,
  scheduleTurnPhoneticsPatch,
  syncMicGate,
  transitionReadySubState,
  transitionSessionState,
} from './sessionStateOps';
import type { ReadySubState, SessionRuntime, SessionRuntimeDeps } from './sessionTypes';

const PLAYBACK_DRAIN_GUARD_MS = 150;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_BACKOFF_MS = [500, 1500, 3000] as const;
export const INTERPRET_AUTO_ROLLOVER_TOKENS = 18_200;

let loadedReflexRunner: typeof import('./runners/reflexRunner') | null = null;
let loadedPronunciationRunner: typeof import('./runners/pronunciationRunner') | null = null;
let loadedRetellRunner: typeof import('./runners/retellRunner') | null = null;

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

const OBJECTIVE_CHECK_MODES = new Set(['roleplay', 'coach', 'reflex', 'debate']);

function scheduleLiveObjectivesDecisionCheck(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const curState = deps.get();
  if (
    rt.isEnding ||
    rt.objectiveDecisionInFlight ||
    curState.sessionState !== 'Ready' ||
    !OBJECTIVE_CHECK_MODES.has(curState.activeMode)
  ) {
    return;
  }
  const checklist = curState.activeScenario?.objectiveChecklist ?? [];
  if (checklist.length === 0) {
    return;
  }
  const unchecked = checklist
    .map((text, index) => ({ index, text }))
    .filter((item) => !curState.checkedObjectives[item.index]);
  if (unchecked.length === 0) {
    return;
  }
  const hasUserSpeech = curState.turns.some(
    (t) => t.speaker === 'user' && t.text.trim().length > 0,
  );
  if (!hasUserSpeech) {
    return;
  }

  const appState = useAppStore.getState();
  if (appState.settings.decisionEnabled === false) {
    return;
  }
  const activeKeyProfile =
    appState.apiKeys.find((k) => k.id === appState.activeKeyId || k.isActive) ?? null;
  const candidateModel =
    appState.settings.decisionModelId?.trim() ||
    activeKeyProfile?.discoveredDecisionModels?.[0]?.trim();
  if (!candidateModel) {
    return;
  }

  const seqAtStart = deps.getActiveSeq();
  rt.objectiveDecisionInFlight = true;

  void (async () => {
    try {
      const keyResult = await rt.adapters.keyStorage.getActiveKey().catch(() => null);
      if (seqAtStart !== deps.getActiveSeq() || rt.isEnding || !keyResult?.rawApiKey.trim()) {
        return;
      }
      const { evaluateLiveObjectivesDecision, resolveActiveDecisionModel } =
        await import('../core/gemini/DecisionClient');
      const modelId = resolveActiveDecisionModel(appState.settings, keyResult.profile);
      if (!modelId || seqAtStart !== deps.getActiveSeq() || rt.isEnding) {
        return;
      }

      const latestState = deps.get();
      const stillUnchecked = (latestState.activeScenario?.objectiveChecklist ?? [])
        .map((text, index) => ({ index, text }))
        .filter((item) => !latestState.checkedObjectives[item.index]);
      if (stillUnchecked.length === 0) {
        return;
      }

      const res = await evaluateLiveObjectivesDecision({
        apiKey: keyResult.rawApiKey,
        modelId,
        language: latestState.activeLanguage,
        scenarioTitle: latestState.activeScenario?.titleVi ?? '',
        objectives: stillUnchecked,
        recentTurns: latestState.turns,
      });

      if (seqAtStart !== deps.getActiveSeq() || rt.isEnding || res.completedIndices.length === 0) {
        return;
      }

      deps.set((prev) => {
        const nextChecked = [...prev.checkedObjectives];
        const nextAuto = { ...prev.autoCheckedObjectives };
        for (const hit of res.completedIndices) {
          if (hit.index >= 0 && hit.index < nextChecked.length) {
            nextChecked[hit.index] = true;
            nextAuto[hit.index] = { confidence: hit.confidence };
          }
        }
        return {
          checkedObjectives: nextChecked,
          autoCheckedObjectives: nextAuto,
        };
      });
    } catch {
      // Never disturb live voice session if optional objective decision fails.
    } finally {
      rt.objectiveDecisionInFlight = false;
    }
  })();
}

/**
 * Cleanly replaces the WebSocket transport without sending `resumptionHandle` and without
 * incrementing `reconnectAttempts`, preserving all turns, speaking stats, and WAV clips.
 */
export function resetTransportCleanly(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  options: {
    reason: 'direction_swap' | 'tpm_rollover' | 'mic_mode_switch';
    nextDirection?: InterpretDirection;
  },
): void {
  if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
    return;
  }
  const state = deps.get();
  if (state.sessionState !== 'Ready' && state.sessionState !== 'Reconnecting') {
    return;
  }

  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.reconnectTimer = clearTimer(rt.reconnectTimer);
  finalizeActiveUserTurn(deps, rt);
  rt.activeAiCacheTurnSeq = null;
  rt.lastCompletedAiCacheTurnSeq = null;
  commitAiDraftTurn(deps, rt);
  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.replayingAi = false;

  if (
    options.reason === 'direction_swap' &&
    options.nextDirection &&
    options.nextDirection !== rt.interpretDirection
  ) {
    rt.interpretDirection = options.nextDirection;
    rt.interpretDirectionSwaps += 1;
  } else if (options.reason === 'tpm_rollover') {
    rt.interpretRolloverCount += 1;
    rt.interpretRolloverInFlight = true;
  }

  const profile = useAppStore.getState().languageRegistry.getProfile(state.activeLanguage);
  const modePatch = rt.strategy.buildSetupPatch({
    targetBcp47: profile?.bcp47,
    interpretDirection: rt.interpretDirection,
  });

  rt.setupOpts = {
    ...rt.setupOpts,
    ...modePatch,
    resumptionHandle: undefined,
  };
  rt.reconnectAttempts = 0;

  rt.intentionalReconnectClose = true;
  rt.wsClient.disconnect();
  rt.intentionalReconnectClose = false;
  rt.intentionalDisconnect = false;

  transitionSessionState(deps.set, deps.get, rt.nowFn, 'Reconnecting', {
    reconnectAttempt: 0,
    reconnectReason: options.reason,
    aiFinishing: false,
    resumptionHandle: null,
    tpmTokens: 0,
    tpmWarning: false,
    isPttPressed: false,
    interpretDirection: rt.interpretDirection,
    interpretRolloverCount: rt.interpretRolloverCount,
    interpretDirectionSwaps: rt.interpretDirectionSwaps,
  });

  rt.wsClient.connect({ ...rt.setupOpts });
}

function isNonRetryableReconnectError(err: LingoAppError): boolean {
  if (err.code === 'LL-LIVE-401' || err.code === 'LL-NET-207' || err.code.startsWith('LL-AUTH-')) {
    return true;
  }
  return !err.retryable && err.severity !== 'DEGRADED' && err.severity !== 'INFO';
}

function isFatalCloseOrSetupError(err: LingoAppError): boolean {
  return (
    err.code === 'LL-LIVE-401' ||
    err.code === 'LL-NET-207' ||
    err.code.startsWith('LL-AUTH-') ||
    err.wsCloseCode === 1007 ||
    err.wsCloseCode === 1008
  );
}

function isSetupFieldRejectionReason(reason: unknown): boolean {
  if (typeof reason !== 'string') {
    return false;
  }
  if (/model.*not found|not found.*model/i.test(reason)) {
    return false;
  }
  return /(?:language|transcription|unknown name|invalid json|cannot find field|invalid argument)/i.test(
    reason,
  );
}

function buildErrorDiagnosticMeta(err: LingoAppError) {
  return {
    errorCode: err.code,
    ...(err.httpStatus !== undefined ? { httpStatus: err.httpStatus } : {}),
    ...(err.wsCloseCode !== undefined ? { wsCloseCode: err.wsCloseCode } : {}),
  };
}

function enterDiaryOfflineRecordingFallback(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  err: LingoAppError,
): void {
  rt.diaryOfflineMode = true;
  rt.intentionalReconnectClose = true;
  rt.wsClient.disconnect();
  rt.intentionalReconnectClose = false;

  recordDiagnostic(deps.set, rt.nowFn, {
    fromState: deps.get().sessionState,
    toState: 'Ready',
    ...buildErrorDiagnosticMeta(err),
  });

  transitionSessionState(deps.set, deps.get, rt.nowFn, 'Ready', {
    readySubState: 'UserSpeaking',
    error: null,
  });
  syncMicGate(deps.get, rt);

  void rt.adapters.audio
    .startCapture((chunk) => handleCaptureChunk(deps, rt, chunk))
    .then(() => {
      if (rt.seq !== deps.getActiveSeq() || rt.intentionalDisconnect) {
        void rt.adapters.audio.stopCapture().catch(() => undefined);
        return;
      }
      rt.captureActive = true;
      return import('./runners/diaryRunner').then((m) => {
        if (rt.seq === deps.getActiveSeq() && !rt.isEnding) {
          m.startDiaryMonologue(deps, rt);
        }
      });
    })
    .catch((audioErr) => {
      if (rt.seq !== deps.getActiveSeq()) {
        return;
      }
      const appErr = toSessionAppError(audioErr, 'LL-AUD-304');
      deps.clearRuntime(rt);
      transitionSessionState(
        deps.set,
        deps.get,
        rt.nowFn,
        'ErrorFallback',
        { error: appErr, isPttPressed: false },
        { errorCode: appErr.code },
      );
    });
}

function finalizeInFlightTurnsForInterruptOrClose(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): void {
  rt.shadowingPlaybackToken += 1;
  rt.adapters.audio.setMicGate(false);
  rt.replayingAi = false;
  rt.adapters.audio.flushPlayback();
  rt.aiCache.discardCurrentTurn();
  rt.activeAiCacheTurnSeq = null;
  rt.lastCompletedAiCacheTurnSeq = null;
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.awaitingShadowingModelPrompt = false;
  commitAiDraftTurn(deps, rt);
  finalizeActiveUserTurn(deps, rt);
}

function haltReconnectWithFatalError(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  fatalErr: LingoAppError,
  meta?: ReturnType<typeof buildErrorDiagnosticMeta>,
): void {
  clearAllTimers(rt);
  finalizeInFlightTurnsForInterruptOrClose(deps, rt);
  const latest = deps.get();
  if (hasValidUserContent(latest.turns, latest.pendingTurnClips.length)) {
    recordDiagnostic(deps.set, rt.nowFn, {
      fromState: latest.sessionState,
      toState: latest.sessionState,
      ...(meta ?? buildErrorDiagnosticMeta(fatalErr)),
    });
    rt.intentionalDisconnect = true;
    rt.wsClient.disconnect();
    void deps.endSession();
    return;
  }

  deps.clearRuntime(rt);
  transitionSessionState(
    deps.set,
    deps.get,
    rt.nowFn,
    'ErrorFallback',
    { error: fatalErr, isPttPressed: false, isShadowingPlaying: false },
    meta ?? buildErrorDiagnosticMeta(fatalErr),
  );
}

/** Schedules the 150ms post-playback drain guard before transitioning `AiSpeaking -> Listening`. */
export function scheduleDrainTransition(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.drainTimer = setTimeout(() => {
    if (rt.seq !== deps.getActiveSeq()) {
      return;
    }
    if (rt.adapters.audio.isPlaying()) {
      rt.pendingTurnComplete = true;
      return;
    }

    rt.aiAudioLock = false;
    const state = deps.get();
    if (state.sessionState !== 'Ready') {
      return;
    }

    if (state.activeMode === 'exam_sim' && state.examState?.phase === 'reading') {
      advanceExamAfterReading(deps, rt);
      return;
    }

    if (state.activeMode === 'shadowing') {
      const entry = state.shadowingTurns[state.selectedSentenceIndex];
      if (
        state.shadowingPhase === 'ShadowingModel' &&
        state.selectedSentenceIndex === rt.activeShadowingIndex &&
        entry?.hasModelAudio
      ) {
        transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ShadowingUser', {
          shadowingPhase: 'ShadowingUser',
          isShadowingPlaying: false,
        });
      } else if (state.shadowingPhase !== 'ShadowingCompare') {
        const restored = resolveRestoredShadowingPhase(entry);
        transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
          shadowingPhase: restored,
          isShadowingPlaying: false,
        });
      } else if (state.isShadowingPlaying) {
        deps.set(() => ({ isShadowingPlaying: false }));
      }
      syncMicGate(deps.get, rt);
      return;
    }

    if (state.activeMode === 'pronunciation') {
      if (loadedPronunciationRunner) {
        loadedPronunciationRunner.onPronunciationAiDrainComplete(deps, rt);
      } else {
        void loadPronunciationRunner().then((m) => {
          if (rt.seq === deps.getActiveSeq() && !rt.isEnding) {
            m.onPronunciationAiDrainComplete(deps, rt);
          }
        });
      }
      return;
    }

    if (state.activeMode === 'retell') {
      if (loadedRetellRunner) {
        loadedRetellRunner.onRetellAiDrainComplete(deps, rt);
      } else {
        void loadRetellRunner().then((m) => {
          if (rt.seq === deps.getActiveSeq() && !rt.isEnding) {
            m.onRetellAiDrainComplete(deps, rt);
          }
        });
      }
      return;
    }

    const nextSubState: ReadySubState =
      (state.micMode === 'push_to_talk' || isFlexibleExamSpeakActive(state)) && state.isPttPressed
        ? 'UserSpeaking'
        : 'Listening';
    transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSubState);
    syncMicGate(deps.get, rt);
    if (state.activeMode === 'reflex' && nextSubState === 'Listening') {
      if (loadedReflexRunner) {
        loadedReflexRunner.onReflexListeningReady(deps, rt);
      } else {
        void loadReflexRunner().then((m) => {
          if (rt.seq === deps.getActiveSeq() && !rt.isEnding) {
            m.onReflexListeningReady(deps, rt);
          }
        });
      }
    }
  }, PLAYBACK_DRAIN_GUARD_MS);
}

/** Handles `goAway` and unexpected WebSocket closes with up to 3 backoff reconnect attempts. */
export function handleAttemptReconnect(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  trigger: 'go_away' | 'closed',
  closeCode?: number,
): void {
  if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
    return;
  }

  const state = deps.get();
  if (
    state.sessionState === 'Evaluating' ||
    state.sessionState === 'Debrief' ||
    state.sessionState === 'Idle' ||
    state.sessionState === 'ErrorFallback'
  ) {
    return;
  }

  if (trigger === 'closed') {
    const fatalErr =
      rt.lastFatalCloseError ??
      (closeCode === 1008
        ? createAppError('LL-AUTH-102', { wsCloseCode: closeCode })
        : closeCode === 1007
          ? createAppError('LL-NET-207', { wsCloseCode: closeCode })
          : null);
    if (fatalErr) {
      haltReconnectWithFatalError(deps, rt, fatalErr);
      return;
    }
  }

  clearAllTimers(rt);
  finalizeInFlightTurnsForInterruptOrClose(deps, rt);

  rt.reconnectAttempts += 1;
  if (rt.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    const latest = deps.get();
    if (hasValidUserContent(latest.turns, latest.pendingTurnClips.length)) {
      void deps.endSession();
      return;
    }

    const fallbackCode: LingoErrorCode = trigger === 'go_away' ? 'LL-NET-203' : 'LL-NET-202';
    const appErr = createAppError(fallbackCode, closeCode ? { wsCloseCode: closeCode } : {});
    deps.clearRuntime(rt);
    transitionSessionState(
      deps.set,
      deps.get,
      rt.nowFn,
      'ErrorFallback',
      { error: appErr, isPttPressed: false, isShadowingPlaying: false },
      { errorCode: appErr.code, ...(closeCode ? { wsCloseCode: closeCode } : {}) },
    );
    return;
  }

  transitionSessionState(
    deps.set,
    deps.get,
    rt.nowFn,
    'Reconnecting',
    {
      isPttPressed: false,
      isShadowingPlaying: false,
      reconnectAttempt: rt.reconnectAttempts,
      reconnectReason: 'network',
      aiFinishing: false,
    },
    closeCode !== undefined ? { wsCloseCode: closeCode } : undefined,
  );

  rt.intentionalReconnectClose = true;
  rt.wsClient.disconnect();
  rt.intentionalReconnectClose = false;
  rt.intentionalDisconnect = false;

  const connectNext = () => {
    if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
      return;
    }
    const handle = deps.get().resumptionHandle ?? rt.wsClient.getResumptionHandle() ?? undefined;
    rt.wsClient.connect({
      ...rt.setupOpts,
      ...(handle ? { resumptionHandle: handle } : {}),
    });
  };

  if (trigger === 'go_away') {
    connectNext();
    return;
  }

  const backoffMs =
    RECONNECT_BACKOFF_MS[rt.reconnectAttempts - 1] ??
    RECONNECT_BACKOFF_MS[RECONNECT_BACKOFF_MS.length - 1];
  rt.reconnectTimer = setTimeout(() => {
    rt.reconnectTimer = null;
    connectNext();
  }, backoffMs);
}

/** Processes one 16kHz PCM capture chunk from `AudioEngineAdapter`. */
export function handleCaptureChunk(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  chunk: AudioCaptureChunk,
): void {
  if (rt.seq !== deps.getActiveSeq()) {
    return;
  }

  const state = deps.get();
  if (state.sessionState !== 'Ready') {
    return;
  }

  const isGateOpen = rt.adapters.audio.isMicGateOpen();
  const isAiPlaying = rt.adapters.audio.isPlaying() || rt.aiAudioLock;

  const frameActive = rt.activeSpeakingCalc.pushFrame({
    rmsEnergy: chunk.rmsEnergy,
    isMicGateOpen: isGateOpen,
    isAiPlaying,
  });

  if (frameActive) {
    rt.lastVoiceFrameAtMs = rt.nowFn();
    if (state.activeMode === 'reflex' && isGateOpen && !isAiPlaying) {
      rt.reflexActiveFrameStreak += 1;
      if (rt.reflexActiveFrameStreak >= 2) {
        loadedReflexRunner?.onReflexUserSpeechStart(deps, rt);
      }
    } else {
      rt.reflexActiveFrameStreak = 0;
    }
  } else {
    rt.reflexActiveFrameStreak = 0;
  }

  deps.set(() => ({
    rmsEnergy: chunk.rmsEnergy,
    activeSpeakingSec: Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2)),
  }));

  if ((!rt.wsClient.isSetupComplete() && !rt.diaryOfflineMode) || !isGateOpen || isAiPlaying) {
    return;
  }

  if (
    state.micMode === 'hands_free' &&
    state.activeMode !== 'exam_sim' &&
    state.activeMode !== 'shadowing' &&
    state.activeMode !== 'diary' &&
    state.activeMode !== 'drill_432' &&
    state.activeMode !== 'pronunciation' &&
    state.activeMode !== 'retell'
  ) {
    if (frameActive) {
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      if (
        state.readySubState === 'Listening' ||
        state.readySubState === 'SilenceNudge' ||
        state.readySubState === 'WaitingAI'
      ) {
        rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
        ensureActiveUserTurn(deps.get, rt);
        transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
      }
    } else if (state.readySubState === 'UserSpeaking' && rt.vadSilenceTimer === null) {
      const vadMs = useAppStore.getState().settings.vadSilenceMs;
      rt.vadSilenceTimer = setTimeout(() => {
        rt.vadSilenceTimer = null;
        if (rt.seq !== deps.getActiveSeq()) {
          return;
        }
        const latest = deps.get();
        if (
          latest.sessionState === 'Ready' &&
          latest.readySubState === 'UserSpeaking' &&
          latest.micMode === 'hands_free' &&
          latest.activeMode !== 'exam_sim' &&
          latest.activeMode !== 'shadowing' &&
          latest.activeMode !== 'diary' &&
          latest.activeMode !== 'drill_432' &&
          latest.activeMode !== 'pronunciation' &&
          latest.activeMode !== 'retell'
        ) {
          finalizeActiveUserTurn(deps, rt);
          transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');
          armSilenceNudgeTimer(deps, rt);
        }
      }, vadMs);
    }
  }

  // Always stream gated audio so server Auto-VAD works (unless offline Diary WAV fallback),
  // and record user speech when voice is active or a timed turn is open.
  if (!rt.diaryOfflineMode) {
    rt.wsClient.sendPcm16k(chunk.pcm16kBase64);
  }

  if (frameActive || rt.activeUserTurn !== null) {
    ensureActiveUserTurn(deps.get, rt);
    const pushed = rt.turnRecorder.pushChunk(chunk, {
      isMicGateOpen: isGateOpen,
      isAiPlaying,
    });
    if (pushed.capError) {
      recordDiagnostic(deps.set, rt.nowFn, {
        fromState: `Ready:${deps.get().readySubState}`,
        toState: `Ready:${deps.get().readySubState}`,
        errorCode: pushed.capError.code,
      });
      deps.set(() => ({ error: pushed.capError! }));
      finalizeActiveUserTurn(deps, rt);
    }
  }
}

/** Routes incoming `LiveWsClient` protocol events into `sessionStore` transitions. */
export function handleLiveWsEvent(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  ev: LiveClientEvent,
): void {
  if (rt.seq !== deps.getActiveSeq() || rt.diaryOfflineMode) {
    return;
  }

  switch (ev.type) {
    case 'setup_complete': {
      const wasReconnecting = deps.get().sessionState === 'Reconnecting';
      rt.reconnectAttempts = 0;
      rt.interpretRolloverInFlight = false;
      rt.lastFatalCloseError = null;
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.awaitingShadowingModelPrompt = false;

      if (wasReconnecting) {
        const cur = deps.get();
        const isExam = cur.activeMode === 'exam_sim' && Boolean(cur.examState);
        const isShadowing = cur.activeMode === 'shadowing';
        const restoredShadowPhase = isShadowing
          ? resolveRestoredShadowingPhase(cur.shadowingTurns[cur.selectedSentenceIndex])
          : null;
        transitionSessionState(deps.set, deps.get, rt.nowFn, 'Ready', {
          reconnectAttempt: 0,
          reconnectReason: null,
          isPttPressed: false,
          isShadowingPlaying: false,
          ...(restoredShadowPhase
            ? { readySubState: restoredShadowPhase, shadowingPhase: restoredShadowPhase }
            : !isExam
              ? { readySubState: 'Listening' as const }
              : {}),
        });
        syncMicGate(deps.get, rt);
        if (isExam) {
          resumeExamAfterReconnect(deps, rt);
        } else if (cur.activeMode === 'diary') {
          void import('./runners/diaryRunner').then((m) => {
            if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
              m.resumeDiaryAfterReconnect(deps, rt);
            }
          });
        } else if (cur.activeMode === 'drill_432') {
          void import('./runners/drill432Runner').then((m) => {
            if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
              m.resumeDrill432AfterReconnect(deps, rt);
            }
          });
        } else if (cur.activeMode === 'reflex') {
          void loadReflexRunner().then((m) => {
            if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
              m.resumeReflexAfterReconnect(deps, rt);
            }
          });
        } else if (cur.activeMode === 'pronunciation') {
          void loadPronunciationRunner().then((m) => {
            if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
              m.resumePronunciationAfterReconnect(deps, rt);
            }
          });
        } else if (cur.activeMode === 'retell') {
          void loadRetellRunner().then((m) => {
            if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
              m.resumeRetellAfterReconnect(deps, rt);
            }
          });
        }
        return;
      }

      const currentMode = deps.get().activeMode;
      const initialSubState: ReadySubState =
        currentMode === 'shadowing'
          ? 'ShadowingModel'
          : currentMode === 'exam_sim' && deps.get().examState
            ? 'ReadingPrompt'
            : 'Listening';
      transitionSessionState(deps.set, deps.get, rt.nowFn, 'Ready', {
        readySubState: initialSubState,
        ...(currentMode === 'shadowing' ? { shadowingPhase: 'ShadowingModel' as const } : {}),
      });
      syncMicGate(deps.get, rt);

      void rt.adapters.audio
        .startCapture((chunk) => handleCaptureChunk(deps, rt, chunk))
        .then(() => {
          if (rt.seq !== deps.getActiveSeq() || rt.intentionalDisconnect) {
            void rt.adapters.audio.stopCapture().catch(() => undefined);
            return;
          }
          rt.captureActive = true;
          syncMicGate(deps.get, rt);
          if (deps.get().activeMode === 'exam_sim' && deps.get().examState) {
            void startExamQuestion(deps, rt, 0);
          } else if (deps.get().activeMode === 'shadowing') {
            void import('./shadowingRunner').then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                m.sendShadowingSentencePrompt(deps, rt, 0);
              }
            });
          } else if (deps.get().activeMode === 'diary') {
            // `UX-MODE-20`: wait in `ready`; the store's `startDrillSpeaking` (a click) runs the starter
            // synchronously so the mic gate opens inside the user gesture.
            void import('./runners/diaryRunner').then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                rt.drillSpeakStarter = m.startDiaryMonologue;
                m.initDiaryReady(deps, rt);
              }
            });
          } else if (deps.get().activeMode === 'drill_432') {
            void import('./runners/drill432Runner').then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                rt.drillSpeakStarter = m.startInitialDrill432Round;
                m.initDrill432Ready(deps, rt);
              }
            });
          } else if (deps.get().activeMode === 'reflex') {
            void loadReflexRunner().then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                m.initReflexSession(deps, rt, rt.lastStartParams?.reflexTurnTimeLimitSec ?? 12);
              }
            });
          } else if (deps.get().activeMode === 'pronunciation') {
            void loadPronunciationRunner().then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                m.startPronunciationSession(deps, rt);
              }
            });
          } else if (deps.get().activeMode === 'retell') {
            void loadRetellRunner().then((m) => {
              if (rt.seq === deps.getActiveSeq() && !rt.isEnding && !rt.intentionalDisconnect) {
                m.startRetellSession(deps, rt);
              }
            });
          }
        })
        .catch((err) => {
          if (rt.seq !== deps.getActiveSeq()) {
            return;
          }
          const appErr = toSessionAppError(err, 'LL-AUD-304');
          deps.clearRuntime(rt);
          transitionSessionState(
            deps.set,
            deps.get,
            rt.nowFn,
            'ErrorFallback',
            { error: appErr, isPttPressed: false, isShadowingPlaying: false },
            { errorCode: appErr.code },
          );
        });
      break;
    }

    case 'audio_24k': {
      const curState = deps.get();
      if (curState.activeMode === 'shadowing' && !rt.awaitingShadowingModelPrompt) {
        return;
      }
      if (curState.activeMode === 'diary' || curState.activeMode === 'drill_432') {
        return;
      }
      if (
        curState.activeMode === 'retell' &&
        curState.retellState?.phase === 'user_retell' &&
        curState.retellState.isSpeakingRetell
      ) {
        return;
      }
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      rt.drainTimer = clearTimer(rt.drainTimer);
      if (rt.replayingAi) {
        rt.replayingAi = false;
        rt.adapters.audio.flushPlayback();
      }
      rt.aiAudioLock = true;
      rt.adapters.audio.setMicGate(false);
      if (curState.aiFinishing) {
        deps.set(() => ({ aiFinishing: false }));
      }

      if (!rt.aiTurnActive) {
        if (curState.activeMode === 'reflex') {
          loadedReflexRunner?.onReflexAiTurnStart(deps, rt);
        }
        rt.aiTurnActive = true;
        rt.pendingTurnComplete = false;
        rt.activeAiStartedAtMs = rt.nowFn();
        finalizeActiveUserTurn(deps, rt, { fromAiArrival: true });
        if (curState.activeMode === 'interpret' && rt.pendingInterpretUserEndMs !== null) {
          rt.interpretLatenciesMs.push(
            Math.max(0, rt.activeAiStartedAtMs - rt.pendingInterpretUserEndMs),
          );
          rt.pendingInterpretUserEndMs = null;
        }
        rt.turnSeq += 1;
        rt.activeAiCacheTurnSeq = rt.turnSeq;
        rt.aiCache.beginTurn(`ai-turn-${rt.turnSeq}`);
        if (curState.examState?.phase !== 'reading' && curState.activeMode !== 'shadowing') {
          transitionReadySubState(deps.set, deps.get, rt.nowFn, 'AiSpeaking');
        }
      }

      rt.aiCache.appendBase64Pcm24k(ev.base64Pcm);
      rt.adapters.audio.enqueuePlaybackPcm24k(ev.base64Pcm);
      break;
    }

    case 'interim_input_transcript': {
      const state = deps.get();
      if (state.sessionState !== 'Ready' || isExamMicLocked(state) || !ev.text.trim()) {
        return;
      }
      if (
        (state.activeMode === 'pronunciation' &&
          (state.pronunciationState?.phase !== 'user_speak' || !state.isPttPressed)) ||
        (state.activeMode === 'retell' &&
          (state.retellState?.phase === 'listen_story' ||
            (state.retellState?.phase === 'qa' && !state.isPttPressed)))
      ) {
        return;
      }
      if (state.activeMode === 'reflex') {
        loadedReflexRunner?.onReflexUserSpeechStart(deps, rt);
      }
      if (
        state.readySubState === 'Listening' ||
        state.readySubState === 'SilenceNudge' ||
        state.readySubState === 'WaitingAI'
      ) {
        rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
        ensureActiveUserTurn(deps.get, rt);
        transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking', {
          interimUserText: ev.text,
        });
      } else {
        deps.set(() => ({ interimUserText: ev.text }));
      }
      break;
    }

    case 'input_transcript': {
      const trimmed = ev.text.trim();
      if (!trimmed) {
        return;
      }
      const state = deps.get();
      if (rt.activeUserTurn) {
        rt.activeUserTurn.text = appendTranscriptChunk(
          rt.activeUserTurn.text,
          ev.text,
          state.activeLanguage,
        );
        // The open turn is not in `turns` yet. Show what it has so far as the live line instead of
        // clearing it: clearing made the learner's own words vanish while they were still speaking
        // and only reappear once the turn ended. Committing the turn clears the live line.
        const liveText = rt.activeUserTurn.text;
        deps.set(() => ({ interimUserText: liveText }));
        return;
      }

      if (rt.pendingTranscriptUserTurnId !== null) {
        const pendingId = rt.pendingTranscriptUserTurnId;
        const pendingTurn = state.turns.find((t) => t.id === pendingId);
        if (pendingTurn) {
          const merged = appendTranscriptChunk(pendingTurn.text, ev.text, state.activeLanguage);
          deps.set((prev) => ({
            interimUserText: '',
            turns: prev.turns.map((t) => (t.id === pendingId ? { ...t, text: merged } : t)),
          }));
          scheduleTurnPhoneticsPatch(deps, rt, pendingId, merged, state.activeLanguage);
          return;
        }
        rt.pendingTranscriptUserTurnId = null;
      }

      const lastTurn = state.turns[state.turns.length - 1];
      if (lastTurn && lastTurn.speaker === 'user') {
        const merged = appendTranscriptChunk(lastTurn.text, ev.text, state.activeLanguage);
        deps.set((prev) => ({
          interimUserText: '',
          turns: prev.turns.map((t, idx) =>
            idx === prev.turns.length - 1 ? { ...t, text: merged } : t,
          ),
        }));
        scheduleTurnPhoneticsPatch(deps, rt, lastTurn.id, merged, state.activeLanguage);
        return;
      }

      rt.turnSeq += 1;
      const turnId = `turn-user-${rt.turnSeq}`;
      const record: TurnRecord = {
        id: turnId,
        speaker: 'user',
        text: trimmed,
        durationSec: 0,
        hasAudioClip: false,
        ...(state.activeMode === 'interpret' ? { targetPromptText: rt.interpretDirection } : {}),
        timestampMs: rt.nowFn(),
      };
      deps.set((prev) => ({
        interimUserText: '',
        turns: [...prev.turns, record],
      }));
      scheduleTurnPhoneticsPatch(deps, rt, turnId, trimmed, state.activeLanguage);
      break;
    }

    case 'output_transcript': {
      const curState = deps.get();
      if (curState.activeMode === 'shadowing' && !rt.awaitingShadowingModelPrompt) {
        return;
      }
      if (curState.activeMode === 'diary' || curState.activeMode === 'drill_432') {
        return;
      }
      if (
        curState.activeMode === 'retell' &&
        curState.retellState?.phase === 'user_retell' &&
        curState.retellState.isSpeakingRetell
      ) {
        return;
      }
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      if (curState.activeMode === 'interpret' && rt.activeUserTurn) {
        finalizeActiveUserTurn(deps, rt, { fromAiArrival: true });
      }
      if (rt.activeAiStartedAtMs === null) {
        rt.activeAiStartedAtMs = rt.nowFn();
      }
      if (curState.activeMode === 'interpret' && rt.pendingInterpretUserEndMs !== null) {
        rt.interpretLatenciesMs.push(Math.max(0, rt.nowFn() - rt.pendingInterpretUserEndMs));
        rt.pendingInterpretUserEndMs = null;
      }
      appendAiDraftChunk(deps.set, ev.text);
      break;
    }

    case 'interrupted': {
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.awaitingPronunciationModel = false;
      rt.awaitingRetellStory = false;
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.adapters.audio.flushPlayback();
      rt.aiCache.discardCurrentTurn();
      rt.activeAiCacheTurnSeq = null;
      rt.lastCompletedAiCacheTurnSeq = null;
      commitAiDraftTurn(deps, rt);
      rt.retellStoryTurnOpen = false;

      const state = deps.get();
      if (state.sessionState === 'Ready') {
        if (state.activeMode === 'exam_sim' && state.examState?.phase === 'reading') {
          clearReadingWatchdog(rt);
          advanceExamAfterReading(deps, rt);
        } else if (state.activeMode === 'shadowing') {
          rt.awaitingShadowingModelPrompt = false;
          rt.shadowingPlaybackToken += 1;
          const nextPhase = resolveRestoredShadowingPhase(
            state.shadowingTurns[state.selectedSentenceIndex],
          );
          transitionReadySubState(deps.set, deps.get, rt.nowFn, nextPhase, {
            shadowingPhase: nextPhase,
            isShadowingPlaying: false,
          });
          syncMicGate(deps.get, rt);
        } else if (state.activeMode === 'pronunciation') {
          const curPhase = state.pronunciationState?.phase;
          const nextPronPhase = curPhase === 'model_audio' ? 'user_speak' : curPhase;
          transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening', {
            ...(nextPronPhase && state.pronunciationState
              ? { pronunciationState: { ...state.pronunciationState, phase: nextPronPhase } }
              : {}),
          });
          syncMicGate(deps.get, rt);
        } else if (state.activeMode === 'retell') {
          const nextSub: ReadySubState =
            state.retellState?.phase === 'user_retell' && state.retellState.isSpeakingRetell
              ? 'UserSpeaking'
              : state.retellState?.phase === 'qa' && state.isPttPressed
                ? 'UserSpeaking'
                : 'Listening';
          transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSub);
          syncMicGate(deps.get, rt);
        } else if (state.activeMode !== 'exam_sim') {
          const nextSub: ReadySubState =
            state.micMode === 'push_to_talk' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
          transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSub);
          syncMicGate(deps.get, rt);
          if (state.activeMode === 'reflex' && nextSub === 'Listening') {
            loadedReflexRunner?.onReflexListeningReady(deps, rt);
          }
        }
      }
      break;
    }

    case 'turn_complete': {
      rt.aiTurnActive = false;
      clearReadingWatchdog(rt);
      const curState = deps.get();
      if (curState.activeMode === 'shadowing' && !rt.awaitingShadowingModelPrompt) {
        rt.aiAudioLock = false;
        rt.pendingTurnComplete = false;
        rt.aiCache.discardCurrentTurn();
        rt.activeAiCacheTurnSeq = null;
        rt.lastCompletedAiCacheTurnSeq = null;
        deps.set(() => ({ aiDraftText: '' }));
        break;
      }

      const completedCacheTurnId = rt.aiCache.getCurrentTurnId();
      rt.aiCache.completeTurn();
      const hasCompletedAudio = Boolean(
        completedCacheTurnId && rt.aiCache.getTurnChunks(completedCacheTurnId)?.length,
      );
      rt.lastCompletedAiCacheTurnSeq = hasCompletedAudio ? rt.activeAiCacheTurnSeq : null;
      rt.activeAiCacheTurnSeq = null;
      const canReplay = Boolean(rt.aiCache.getLastCompletedTurnChunks()?.length);
      commitAiDraftTurn(deps, rt);
      rt.retellStoryTurnOpen = false;

      const latestAfterCommit = deps.get();
      const userTurnsCount = latestAfterCommit.turns.filter((t) => t.speaker === 'user').length;
      if (
        latestAfterCommit.activeTwistApplied &&
        !latestAfterCommit.twistRevealedOnStage &&
        userTurnsCount >= 2 &&
        (latestAfterCommit.activeMode === 'roleplay' || latestAfterCommit.activeMode === 'coach') &&
        rt.strategy.allowClientContent
      ) {
        const sentTwist = rt.wsClient.sendClientContent(
          [
            {
              role: 'user',
              parts: [
                {
                  text: `[MID-SESSION TWIST NOW]: Introduce this complication naturally now: ${latestAfterCommit.activeTwistApplied}`,
                },
              ],
            },
          ],
          false,
          true,
        );
        if (sentTwist) {
          deps.set(() => ({ twistRevealedOnStage: true }));
        }
      }

      if (curState.activeMode === 'shadowing') {
        rt.awaitingShadowingModelPrompt = false;
        const hasModelChunks = Boolean(
          completedCacheTurnId && rt.aiCache.getTurnChunks(completedCacheTurnId)?.length,
        );
        if (completedCacheTurnId && hasModelChunks) {
          deps.set((prev) => ({
            canReplayAiTurn: canReplay,
            shadowingTurns: prev.shadowingTurns.map((entry, idx) =>
              idx === rt.activeShadowingIndex
                ? {
                    ...entry,
                    modelCacheTurnId: completedCacheTurnId,
                    hasModelAudio: true,
                  }
                : entry,
            ),
          }));
        } else {
          deps.set(() => ({ canReplayAiTurn: canReplay }));
        }
      } else {
        if (
          curState.activeMode === 'retell' &&
          rt.awaitingRetellStory &&
          completedCacheTurnId &&
          rt.aiCache.getTurnChunks(completedCacheTurnId)?.length
        ) {
          rt.retellStoryCacheTurnId = completedCacheTurnId;
        }
        deps.set(() => ({ canReplayAiTurn: canReplay }));
      }
      rt.strategy.onTurnComplete?.();
      scheduleLiveObjectivesDecisionCheck(deps, rt);

      if (!rt.adapters.audio.isPlaying()) {
        rt.pendingTurnComplete = false;
        scheduleDrainTransition(deps, rt);
      } else {
        rt.pendingTurnComplete = true;
      }
      break;
    }

    case 'resumption_update': {
      if (ev.handle.trim().length > 0) {
        deps.set(() => ({ resumptionHandle: ev.handle }));
      }
      break;
    }

    case 'go_away': {
      handleAttemptReconnect(deps, rt, 'go_away');
      break;
    }

    case 'usage_update': {
      rt.peakTpmTokens = Math.max(rt.peakTpmTokens, ev.totalTokens);
      deps.set((prev) => ({
        tpmTokens: ev.totalTokens,
        tpmWarning: ev.tpmWarning,
        diagnosticEvents: appendDiagnosticEvent(prev.diagnosticEvents, {
          timestamp: rt.nowFn(),
          fromState: prev.sessionState,
          toState: prev.sessionState,
          estimatedTpm: ev.totalTokens,
          ...(ev.tpmWarning ? { errorCode: 'LL-LIVE-403' as const } : {}),
        }),
      }));
      const latest = deps.get();
      if (
        latest.activeMode === 'interpret' &&
        latest.sessionState === 'Ready' &&
        ev.totalTokens >= INTERPRET_AUTO_ROLLOVER_TOKENS &&
        !rt.interpretRolloverInFlight
      ) {
        resetTransportCleanly(deps, rt, { reason: 'tpm_rollover' });
      }
      break;
    }

    case 'error': {
      const state = deps.get();
      const currentState = state.sessionState;
      const meta = buildErrorDiagnosticMeta(ev.error);

      if (isFatalCloseOrSetupError(ev.error)) {
        rt.lastFatalCloseError = ev.error;
      }

      if (currentState === 'Connecting' || currentState === 'SetupPending') {
        if (
          ev.error.wsCloseCode === 1007 &&
          !rt.setupOpts.omitInputLanguageCodes &&
          Boolean(rt.setupOpts.inputLanguageCodes?.length) &&
          isSetupFieldRejectionReason(ev.error.safeContext?.wsCloseReason)
        ) {
          rt.setupOpts = {
            ...rt.setupOpts,
            omitInputLanguageCodes: true,
            inputLanguageCodes: undefined,
          };
          rt.lastFatalCloseError = null;
          recordDiagnostic(deps.set, rt.nowFn, {
            fromState: currentState,
            toState: 'Connecting',
            ...meta,
          });
          rt.intentionalReconnectClose = true;
          rt.wsClient.disconnect();
          rt.intentionalReconnectClose = false;
          transitionSessionState(deps.set, deps.get, rt.nowFn, 'Connecting');
          rt.wsClient.connect(rt.setupOpts);
          break;
        }

        if (
          isFallbackEligibleModelError(ev.error) &&
          rt.liveFallbackIndex + 1 < rt.liveFallbackCandidates.length
        ) {
          const nextModelId = rt.liveFallbackCandidates[++rt.liveFallbackIndex];
          rt.liveModelId = nextModelId;
          rt.setupOpts = { ...rt.setupOpts, modelId: nextModelId };
          rt.lastFatalCloseError = null;
          recordDiagnostic(deps.set, rt.nowFn, {
            fromState: currentState,
            toState: 'Connecting',
            ...meta,
          });
          rt.intentionalReconnectClose = true;
          rt.wsClient.disconnect();
          rt.intentionalReconnectClose = false;
          transitionSessionState(deps.set, deps.get, rt.nowFn, 'Connecting');
          rt.wsClient.connect(rt.setupOpts);
          break;
        }

        if (
          deps.get().activeMode === 'diary' &&
          !ev.error.code.startsWith('LL-AUTH-') &&
          ev.error.code !== 'LL-LIVE-401'
        ) {
          enterDiaryOfflineRecordingFallback(deps, rt, ev.error);
          break;
        }

        deps.clearRuntime(rt);
        transitionSessionState(
          deps.set,
          deps.get,
          rt.nowFn,
          'ErrorFallback',
          { error: ev.error, isPttPressed: false },
          meta,
        );
      } else if (currentState === 'Reconnecting') {
        if (isNonRetryableReconnectError(ev.error)) {
          haltReconnectWithFatalError(deps, rt, ev.error, meta);
        } else {
          recordDiagnostic(deps.set, rt.nowFn, {
            fromState: currentState,
            toState: currentState,
            ...meta,
          });
        }
      } else if (currentState === 'Ready') {
        recordDiagnostic(deps.set, rt.nowFn, {
          fromState: currentState,
          toState: currentState,
          ...meta,
        });
        if (ev.error.code === 'LL-LIVE-404') {
          deps.set(() => ({ error: ev.error }));
        }
      }
      break;
    }

    case 'closed': {
      if (rt.intentionalDisconnect || rt.intentionalReconnectClose) {
        return;
      }
      const currentState = deps.get().sessionState;
      if (currentState === 'Ready' || currentState === 'Reconnecting') {
        handleAttemptReconnect(deps, rt, 'closed', ev.code);
      } else if (currentState === 'Connecting' || currentState === 'SetupPending') {
        const mapped =
          rt.lastFatalCloseError ?? createAppError('LL-NET-202', { wsCloseCode: ev.code });
        if (
          deps.get().activeMode === 'diary' &&
          !mapped.code.startsWith('LL-AUTH-') &&
          mapped.code !== 'LL-LIVE-401'
        ) {
          enterDiaryOfflineRecordingFallback(deps, rt, mapped);
          break;
        }
        deps.clearRuntime(rt);
        transitionSessionState(
          deps.set,
          deps.get,
          rt.nowFn,
          'ErrorFallback',
          { error: mapped, isPttPressed: false },
          buildErrorDiagnosticMeta(mapped),
        );
      }
      break;
    }
  }
}
