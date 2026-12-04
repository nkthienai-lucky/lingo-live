import type { AudioCaptureChunk } from '../core/audio/AudioEngineAdapter';
import { createAppError, type LingoAppError, type LingoErrorCode } from '../core/errors/AppError';
import type { LiveClientEvent } from '../core/gemini/LiveWsClient';
import type { TurnRecord } from '../core/storage/types';
import { useAppStore } from './appStore';
import {
  advanceExamAfterReading,
  isExamMicLocked,
  resumeExamAfterReconnect,
  startExamQuestion,
} from './examRunner';
import {
  appendDiagnosticEvent,
  appendTranscriptChunk,
  hasValidUserContent,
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
  scheduleZhPhoneticsPatch,
  syncMicGate,
  teardownRuntime,
  transitionReadySubState,
  transitionSessionState,
} from './sessionStateOps';
import type { ReadySubState, SessionRuntime, SessionRuntimeDeps } from './sessionTypes';

const PLAYBACK_DRAIN_GUARD_MS = 150;
const MAX_RECONNECT_ATTEMPTS = 2;

function isNonRetryableReconnectError(err: LingoAppError): boolean {
  if (err.code === 'LL-LIVE-401' || err.code === 'LL-NET-207' || err.code.startsWith('LL-AUTH-')) {
    return true;
  }
  return !err.retryable && err.severity !== 'DEGRADED' && err.severity !== 'INFO';
}

function buildErrorDiagnosticMeta(err: LingoAppError) {
  return {
    errorCode: err.code,
    ...(err.httpStatus !== undefined ? { httpStatus: err.httpStatus } : {}),
    ...(err.wsCloseCode !== undefined ? { wsCloseCode: err.wsCloseCode } : {}),
  };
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

    const nextSubState: ReadySubState =
      state.micMode === 'push_to_talk' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
    transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSubState);
    syncMicGate(deps.get, rt);
  }, PLAYBACK_DRAIN_GUARD_MS);
}

/** Handles `goAway` and unexpected WebSocket closes with up to 2 transparent reconnect attempts. */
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

  rt.reconnectAttempts += 1;
  if (rt.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    clearAllTimers(rt);
    if (hasValidUserContent(state.turns, state.pendingTurnClips.length)) {
      void deps.endSession();
      return;
    }

    const fallbackCode: LingoErrorCode = trigger === 'go_away' ? 'LL-NET-203' : 'LL-NET-202';
    const appErr = createAppError(fallbackCode, closeCode ? { wsCloseCode: closeCode } : {});
    teardownRuntime(rt);
    transitionSessionState(
      deps.set,
      deps.get,
      rt.nowFn,
      'ErrorFallback',
      { error: appErr, isPttPressed: false },
      { errorCode: appErr.code, ...(closeCode ? { wsCloseCode: closeCode } : {}) },
    );
    return;
  }

  clearAllTimers(rt);
  rt.adapters.audio.setMicGate(false);
  transitionSessionState(
    deps.set,
    deps.get,
    rt.nowFn,
    'Reconnecting',
    {},
    closeCode !== undefined ? { wsCloseCode: closeCode } : undefined,
  );

  const handle = deps.get().resumptionHandle ?? rt.wsClient.getResumptionHandle() ?? undefined;
  rt.intentionalReconnectClose = true;
  rt.wsClient.disconnect();
  rt.intentionalReconnectClose = false;
  rt.intentionalDisconnect = false;

  rt.wsClient.connect({
    ...rt.setupOpts,
    ...(handle ? { resumptionHandle: handle } : {}),
  });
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

  deps.set(() => ({
    rmsEnergy: chunk.rmsEnergy,
    activeSpeakingSec: Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2)),
  }));

  if (!rt.wsClient.isSetupComplete() || !isGateOpen || isAiPlaying) {
    return;
  }

  if (state.micMode === 'hands_free' && state.activeMode !== 'exam_sim') {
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
          latest.activeMode !== 'exam_sim'
        ) {
          finalizeActiveUserTurn(deps, rt);
          transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');
          armSilenceNudgeTimer(deps, rt);
        }
      }, vadMs);
    }
  }

  // Always stream gated audio so server Auto-VAD works, but only record/open a turn on voice onset or an active turn.
  rt.wsClient.sendPcm16k(chunk.pcm16kBase64);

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
  if (rt.seq !== deps.getActiveSeq()) {
    return;
  }

  switch (ev.type) {
    case 'setup_complete': {
      const wasReconnecting = deps.get().sessionState === 'Reconnecting';
      rt.reconnectAttempts = 0;
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.ignoreInterruptedTurn = false;

      if (wasReconnecting) {
        transitionSessionState(deps.set, deps.get, rt.nowFn, 'Ready');
        syncMicGate(deps.get, rt);
        if (deps.get().activeMode === 'exam_sim' && deps.get().examState) {
          resumeExamAfterReconnect(deps, rt);
        }
        return;
      }

      const initialSubState: ReadySubState =
        deps.get().activeMode === 'exam_sim' && deps.get().examState
          ? 'ReadingPrompt'
          : 'Listening';
      transitionSessionState(deps.set, deps.get, rt.nowFn, 'Ready', {
        readySubState: initialSubState,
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
          }
        })
        .catch((err) => {
          if (rt.seq !== deps.getActiveSeq()) {
            return;
          }
          const appErr = toSessionAppError(err, 'LL-AUD-304');
          teardownRuntime(rt);
          transitionSessionState(
            deps.set,
            deps.get,
            rt.nowFn,
            'ErrorFallback',
            { error: appErr, isPttPressed: false },
            { errorCode: appErr.code },
          );
        });
      break;
    }

    case 'audio_24k': {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.ignoreInterruptedTurn = false;
      rt.aiAudioLock = true;
      rt.adapters.audio.setMicGate(false);

      if (!rt.aiTurnActive) {
        rt.aiTurnActive = true;
        rt.pendingTurnComplete = false;
        rt.activeAiStartedAtMs = rt.nowFn();
        finalizeActiveUserTurn(deps, rt);
        rt.turnSeq += 1;
        rt.aiCache.beginTurn(`ai-turn-${rt.turnSeq}`);
        if (deps.get().examState?.phase !== 'reading') {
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
        deps.set(() => ({ interimUserText: '' }));
        return;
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
        scheduleZhPhoneticsPatch(deps, rt, lastTurn.id, merged, state.activeLanguage);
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
        timestampMs: rt.nowFn(),
      };
      deps.set((prev) => ({
        interimUserText: '',
        turns: [...prev.turns, record],
      }));
      scheduleZhPhoneticsPatch(deps, rt, turnId, trimmed, state.activeLanguage);
      break;
    }

    case 'output_transcript': {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.ignoreInterruptedTurn = false;
      if (rt.activeAiStartedAtMs === null) {
        rt.activeAiStartedAtMs = rt.nowFn();
      }
      appendAiDraftChunk(deps.set, ev.text);
      break;
    }

    case 'interrupted': {
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.ignoreInterruptedTurn = true;
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.adapters.audio.flushPlayback();
      rt.aiCache.discardCurrentTurn();
      commitAiDraftTurn(deps, rt);

      const state = deps.get();
      if (state.sessionState === 'Ready' && state.activeMode !== 'exam_sim') {
        const nextSub: ReadySubState =
          state.micMode === 'push_to_talk' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
        transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSub);
        syncMicGate(deps.get, rt);
      }
      break;
    }

    case 'turn_complete': {
      rt.aiTurnActive = false;
      if (rt.ignoreInterruptedTurn) {
        rt.ignoreInterruptedTurn = false;
        return;
      }

      rt.aiCache.completeTurn();
      const canReplay = Boolean(rt.aiCache.getLastCompletedTurnChunks()?.length);
      commitAiDraftTurn(deps, rt);
      deps.set(() => ({ canReplayAiTurn: canReplay }));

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
      break;
    }

    case 'error': {
      const state = deps.get();
      const currentState = state.sessionState;
      const meta = buildErrorDiagnosticMeta(ev.error);

      if (currentState === 'Connecting' || currentState === 'SetupPending') {
        teardownRuntime(rt);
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
          clearAllTimers(rt);
          if (hasValidUserContent(state.turns, state.pendingTurnClips.length)) {
            recordDiagnostic(deps.set, rt.nowFn, {
              fromState: currentState,
              toState: currentState,
              ...meta,
            });
            rt.intentionalDisconnect = true;
            rt.wsClient.disconnect();
            void deps.endSession();
          } else {
            teardownRuntime(rt);
            transitionSessionState(
              deps.set,
              deps.get,
              rt.nowFn,
              'ErrorFallback',
              { error: ev.error, isPttPressed: false },
              meta,
            );
          }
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
        const mapped = createAppError('LL-NET-202', { wsCloseCode: ev.code });
        teardownRuntime(rt);
        transitionSessionState(
          deps.set,
          deps.get,
          rt.nowFn,
          'ErrorFallback',
          { error: mapped, isPttPressed: false },
          { errorCode: mapped.code, wsCloseCode: ev.code },
        );
      }
      break;
    }
  }
}
