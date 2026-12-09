import type { LanguageCode, TurnRecord } from '../core/storage/types';
import { useAppStore } from './appStore';
import { appendDiagnosticEvent, appendTranscriptChunk } from './sessionHelpers';
import type {
  ActiveUserTurnDraft,
  DiagnosticEvent,
  ReadySubState,
  SessionRuntime,
  SessionRuntimeDeps,
  SessionState,
  SessionStoreState,
  StoreGet,
  StoreSet,
} from './sessionTypes';

const SILENCE_NUDGE_MS = 4_500;

/** Clears a timeout handle if active and returns `null`. */
export function clearTimer(id: ReturnType<typeof setTimeout> | null): null {
  if (id !== null) {
    clearTimeout(id);
  }
  return null;
}

/** Clears all session-scoped timers (nudge, VAD silence, playback drain, reconnect, reading watchdog, exam countdown). */
export function clearAllTimers(rt: SessionRuntime): void {
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.reconnectTimer = clearTimer(rt.reconnectTimer);
  rt.readingWatchdogTimer = clearTimer(rt.readingWatchdogTimer);
  rt.diaryDrainTimer = clearTimer(rt.diaryDrainTimer);
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }
  if (rt.reflexTimer !== null) {
    clearInterval(rt.reflexTimer);
    rt.reflexTimer = null;
  }
  if (rt.examTimer !== null) {
    clearInterval(rt.examTimer);
    rt.examTimer = null;
  }
}

/** Tears down an active `SessionRuntime`, unsubscribing listeners and optionally stopping audio. */
export function teardownRuntime(rt: SessionRuntime | null, stopAudio = true): void {
  if (!rt) {
    return;
  }
  clearAllTimers(rt);
  for (const unsub of rt.unsubscribers) {
    try {
      unsub();
    } catch {
      // Ignore cleanup unsubscribe errors
    }
  }
  rt.unsubscribers = [];
  rt.intentionalDisconnect = true;
  rt.turnRecorder.discardTurn();
  rt.aiCache.clear();
  rt.activeAiCacheTurnSeq = null;
  rt.lastCompletedAiCacheTurnSeq = null;
  rt.wsClient.disconnect();
  if (stopAudio) {
    rt.adapters.audio.setMicGate(false);
    rt.adapters.audio.flushPlayback();
    if (rt.captureActive) {
      rt.captureActive = false;
      void rt.adapters.audio.stopCapture().catch(() => undefined);
    }
  }
}

/** Appends a scrubbed diagnostic entry to `diagnosticEvents`. */
export function recordDiagnostic(
  set: StoreSet,
  nowFn: () => number,
  entry: Omit<DiagnosticEvent, 'timestamp'>,
): void {
  set((state) => ({
    diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
      ...entry,
      timestamp: nowFn(),
    }),
  }));
}

/** Transitions top-level `sessionState` and records the scrubbed state transition event. */
export function transitionSessionState(
  set: StoreSet,
  get: StoreGet,
  nowFn: () => number,
  toState: SessionState,
  patch: Partial<SessionStoreState> = {},
  meta?: Omit<DiagnosticEvent, 'timestamp' | 'fromState' | 'toState'>,
): void {
  const fromState = get().sessionState;
  set((state) => ({
    ...patch,
    sessionState: toState,
    diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
      timestamp: nowFn(),
      fromState,
      toState,
      ...meta,
    }),
  }));
}

/** Transitions `readySubState` and logs diagnostic events whenever the substate changes. */
export function transitionReadySubState(
  set: StoreSet,
  get: StoreGet,
  nowFn: () => number,
  toSubState: ReadySubState,
  patch: Partial<SessionStoreState> = {},
): void {
  const fromSubState = get().readySubState;
  set((state) => ({
    ...patch,
    readySubState: toSubState,
    ...(fromSubState !== toSubState
      ? {
          diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
            timestamp: nowFn(),
            fromState: `Ready:${fromSubState}`,
            toState: `Ready:${toSubState}`,
          }),
        }
      : {}),
  }));
}

/** Computes whether the capture mic gate should currently be open based on mode and playback locks. */
export function shouldMicGateBeOpen(state: SessionStoreState, rt: SessionRuntime): boolean {
  if (state.sessionState !== 'Ready') {
    return false;
  }
  if (rt.aiAudioLock || rt.replayingAi || rt.adapters.audio.isPlaying()) {
    return false;
  }
  // `suspendMicGate` holds can only add a reason to stay closed; they never open the gate.
  // (`?.`: UI selectors evaluate this with a minimal runtime view that has no suspension list.)
  if ((rt.micSuspensions?.length ?? 0) > 0) {
    return false;
  }
  if (state.activeMode === 'exam_sim') {
    if (state.examState?.phase !== 'speak') {
      return false;
    }
    const currentQ = state.examState.questions[state.examState.questionIndex];
    if (currentQ?.turnControlMode === 'flexible_ptt') {
      return state.isPttPressed;
    }
    return true;
  }
  if (state.activeMode === 'shadowing') {
    return state.shadowingPhase === 'ShadowingUser' && state.isPttPressed;
  }
  if (state.activeMode === 'pronunciation') {
    return state.pronunciationState?.phase === 'user_speak' && state.isPttPressed;
  }
  if (state.activeMode === 'retell') {
    if (state.retellState?.phase === 'user_retell') {
      return state.retellState.isSpeakingRetell && !state.isMicPaused;
    }
    if (state.retellState?.phase === 'qa') {
      return state.isPttPressed;
    }
    return false;
  }
  if (state.activeMode === 'diary') {
    return state.diaryState?.phase === 'monologue' && !state.isMicPaused;
  }
  if (state.activeMode === 'drill_432') {
    return state.drill432State?.phase === 'speaking' && !state.isMicPaused;
  }
  if (state.micMode === 'push_to_talk') {
    return state.isPttPressed;
  }
  return !state.isMicPaused;
}

/** Synchronizes the audio adapter mic gate with the current session and playback state. */
export function syncMicGate(get: StoreGet, rt: SessionRuntime): void {
  rt.adapters.audio.setMicGate(shouldMicGateBeOpen(get(), rt));
}

/**
 * Adds a reference-counted hold that keeps the capture mic gate closed (`UX-STG-08`) and returns an
 * idempotent release. Releasing re-syncs the gate through `shouldMicGateBeOpen`, so it can never
 * open while AI audio, replay, or the mode's own rules keep it closed; a release arriving after the
 * runtime was superseded only decrements the counter and leaves the shared audio adapter alone.
 */
export function suspendMicGateOnRuntime(
  deps: Pick<SessionRuntimeDeps, 'get' | 'getActiveSeq'>,
  rt: SessionRuntime,
  reason: string,
): () => void {
  rt.micSuspensions.push(reason);
  syncMicGate(deps.get, rt);
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    const index = rt.micSuspensions.indexOf(reason);
    if (index >= 0) {
      rt.micSuspensions.splice(index, 1);
    }
    if (deps.getActiveSeq() === rt.seq) {
      syncMicGate(deps.get, rt);
    }
  };
}

/** Opens a new active user turn draft and starts `TurnWavRecorder` if none is active. */
export function ensureActiveUserTurn(get: StoreGet, rt: SessionRuntime): ActiveUserTurnDraft {
  if (rt.activeUserTurn) {
    return rt.activeUserTurn;
  }
  rt.pendingTranscriptUserTurnId = null;
  const state = get();
  rt.turnSeq += 1;
  const currentQ = state.examState && state.examState.questions[state.examState.questionIndex];
  const shadowEntry =
    state.activeMode === 'shadowing' ? state.shadowingTurns[state.selectedSentenceIndex] : null;
  const pronEntry =
    state.activeMode === 'pronunciation' && state.pronunciationState
      ? state.pronunciationState.sentences[state.pronunciationState.currentIndex]
      : null;
  const draft: ActiveUserTurnDraft = {
    id: `turn-user-${rt.turnSeq}`,
    text: '',
    startedAtMs: rt.nowFn(),
    ...(currentQ
      ? { examQuestionNum: currentQ.qNum, targetPromptText: currentQ.promptText }
      : shadowEntry
        ? { targetPromptText: shadowEntry.promptText }
        : pronEntry
          ? {
              targetPromptText: pronEntry.promptText,
              pronunciationSentenceIndex: pronEntry.index,
            }
          : {}),
  };
  rt.activeUserTurn = draft;
  rt.turnRecorder.startTurn(draft.id);
  return draft;
}

/**
 * Lazily resolves and attaches phonetics/romanization (`zh` Pinyin, `ko` Revised Romanization,
 * `ja` ruby readings, or custom `LanguageProfile` providers) via `LanguageRegistry`.
 */
export function scheduleTurnPhoneticsPatch(
  deps: Pick<SessionRuntimeDeps, 'set' | 'getActiveSeq'>,
  rt: SessionRuntime,
  turnId: string,
  text: string,
  language: LanguageCode,
): void {
  const trimmed = text.trim();
  if (!trimmed) {
    return;
  }
  const registry = useAppStore.getState().languageRegistry;
  if (!registry.has(language)) {
    return;
  }
  const provider = registry.getPhoneticsProvider(language);
  if (provider.mode === 'none') {
    return;
  }
  void provider
    .getPhonetics(trimmed)
    .then((phonetics) => {
      if (!phonetics || rt.seq !== deps.getActiveSeq()) {
        return;
      }
      deps.set((state) => ({
        turns: state.turns.map((turn) => (turn.id === turnId ? { ...turn, phonetics } : turn)),
      }));
    })
    .catch(() => undefined);
}

/** Backward-compatible alias for `scheduleTurnPhoneticsPatch`. */
export const scheduleZhPhoneticsPatch = scheduleTurnPhoneticsPatch;

/** Finalizes the active user turn and persists its WAV clip/blob in session store state. */
export function finalizeActiveUserTurn(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  options?: { fromAiArrival?: boolean },
): void {
  const draft = rt.activeUserTurn;
  const completedWav = rt.turnRecorder.finishTurn();
  rt.activeUserTurn = null;

  if (!draft && !completedWav) {
    deps.set(() => ({ interimUserText: '' }));
    return;
  }

  const state = deps.get();
  const turnId = completedWav?.turnId ?? draft!.id;
  const trimmedText = draft?.text.trim() ?? '';
  const hasAudioClip = Boolean(completedWav && completedWav.pcm.length > 0);

  if (!hasAudioClip && trimmedText.length === 0) {
    rt.pendingTranscriptUserTurnId = null;
    deps.set(() => ({ interimUserText: '' }));
    return;
  }

  rt.pendingTranscriptUserTurnId = trimmedText.length === 0 ? turnId : null;

  const now = rt.nowFn();
  if (state.activeMode === 'interpret') {
    if (options?.fromAiArrival) {
      if (rt.pendingInterpretUserEndMs === null) {
        rt.pendingInterpretUserEndMs = rt.lastVoiceFrameAtMs ?? draft?.startedAtMs ?? now;
      }
    } else {
      rt.pendingInterpretUserEndMs = now;
    }
    rt.lastVoiceFrameAtMs = null;
  }
  const durationSec = completedWav
    ? Number(completedWav.durationSec.toFixed(2))
    : Math.max(0, Number(((now - (draft?.startedAtMs ?? now)) / 1000).toFixed(2)));

  const currentQ = state.examState && state.examState.questions[state.examState.questionIndex];
  const drillRound = state.activeMode === 'drill_432' ? state.drill432State?.roundIndex : undefined;
  const record: TurnRecord = {
    id: turnId,
    speaker: 'user',
    text: trimmedText,
    durationSec,
    hasAudioClip,
    ...(draft?.examQuestionNum !== undefined ? { examQuestionNum: draft.examQuestionNum } : {}),
    ...(drillRound !== undefined ? { roundIndex: drillRound } : {}),
    ...(draft?.targetPromptText
      ? { targetPromptText: draft.targetPromptText }
      : state.activeMode === 'interpret'
        ? { targetPromptText: rt.interpretDirection }
        : {}),
    timestampMs: now,
  };

  const clipPartId =
    currentQ?.partId ??
    (draft?.pronunciationSentenceIndex !== undefined
      ? `sentence-${draft.pronunciationSentenceIndex}`
      : drillRound !== undefined
        ? `round-${drillRound}`
        : undefined);
  const newClip =
    completedWav && completedWav.pcm.length > 0
      ? {
          turnId,
          pcm16k: completedWav.pcm,
          ...(clipPartId ? { partId: clipPartId } : {}),
          ...(drillRound !== undefined ? { roundIndex: drillRound } : {}),
        }
      : null;

  const newBlob =
    completedWav && completedWav.pcm.length > 0
      ? {
          id: `${rt.sessionId}:${turnId}`,
          sessionId: rt.sessionId,
          turnId,
          mimeType: 'audio/wav' as const,
          sampleRate: 16000 as const,
          sizeBytes: completedWav.wavBytes.byteLength,
          durationSec: completedWav.durationSec,
          blob: completedWav.blob,
          createdAt: now,
        }
      : null;

  deps.set((prev) => {
    const isShadowing = prev.activeMode === 'shadowing';
    const nextShadowingTurns = isShadowing
      ? prev.shadowingTurns.map((entry, idx) =>
          idx === prev.selectedSentenceIndex
            ? {
                ...entry,
                userTurnId: record.id,
                hasUserAudio: hasAudioClip || entry.hasUserAudio,
              }
            : entry,
        )
      : prev.shadowingTurns;

    return {
      turns: [...prev.turns, record],
      interimUserText: '',
      ...(newClip ? { pendingTurnClips: [...prev.pendingTurnClips, newClip] } : {}),
      ...(newBlob
        ? {
            savedTurnAudioBlobs: [...prev.savedTurnAudioBlobs, newBlob],
            turnAudioBlobsById: { ...prev.turnAudioBlobsById, [turnId]: newBlob },
          }
        : {}),
      ...(isShadowing ? { shadowingTurns: nextShadowingTurns } : {}),
    };
  });

  if (state.activeMode === 'shadowing' && hasAudioClip && state.sessionState === 'Ready') {
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ShadowingCompare', {
      shadowingPhase: 'ShadowingCompare',
    });
  }

  if (trimmedText) {
    scheduleTurnPhoneticsPatch(deps, rt, turnId, trimmedText, state.activeLanguage);
  }
}

/** Commits accumulated `aiDraftText` into `turns` when an AI turn completes or is interrupted. */
export function commitAiDraftTurn(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const audioCacheTurnId = rt.lastCompletedAiCacheTurnSeq ?? undefined;
  rt.lastCompletedAiCacheTurnSeq = null;
  const state = deps.get();
  const text = state.aiDraftText.trim();
  if (!text) {
    deps.set(() => ({ aiDraftText: '' }));
    return;
  }

  rt.turnSeq += 1;
  const now = rt.nowFn();
  const turnId = `turn-ai-${rt.turnSeq}`;
  const durationSec =
    rt.activeAiStartedAtMs !== null
      ? Math.max(0, Number(((now - rt.activeAiStartedAtMs) / 1000).toFixed(2)))
      : 0;
  rt.activeAiStartedAtMs = null;

  const record: TurnRecord = {
    id: turnId,
    speaker: 'ai',
    text,
    ...(audioCacheTurnId !== undefined ? { audioCacheTurnId } : {}),
    durationSec,
    hasAudioClip: false,
    timestampMs: now,
  };

  // A story transcript chunk that lands after the learner left `listen_story` is still a story turn
  // (`§0.5 #12`): count it so the Retell mask does not mistake it for a Q&A question.
  const lateStoryTurn =
    rt.retellStoryTurnOpen &&
    state.retellState !== null &&
    state.retellState.phase !== 'listen_story' &&
    typeof state.retellState.storyTurnCount === 'number';
  deps.set((prev) => ({
    turns: [...prev.turns, record],
    aiDraftText: '',
    ...(lateStoryTurn && prev.retellState
      ? {
          retellState: {
            ...prev.retellState,
            storyTurnCount: (prev.retellState.storyTurnCount ?? 0) + 1,
          },
        }
      : {}),
  }));

  scheduleTurnPhoneticsPatch(deps, rt, turnId, text, state.activeLanguage);
}

/** Arms the 4.5s SilenceNudge timer while waiting for AI response in conversational modes. */
export function armSilenceNudgeTimer(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  const initial = deps.get();
  if (
    initial.activeMode === 'exam_sim' ||
    initial.activeMode === 'interpret' ||
    initial.activeMode === 'diary' ||
    initial.activeMode === 'drill_432' ||
    initial.activeMode === 'reflex' ||
    initial.activeMode === 'pronunciation' ||
    initial.activeMode === 'retell'
  ) {
    return;
  }
  rt.silenceNudgeTimer = setTimeout(() => {
    if (rt.seq !== deps.getActiveSeq()) {
      return;
    }
    const state = deps.get();
    if (
      state.sessionState === 'Ready' &&
      state.readySubState === 'WaitingAI' &&
      state.activeMode !== 'exam_sim' &&
      state.activeMode !== 'interpret' &&
      state.activeMode !== 'diary' &&
      state.activeMode !== 'drill_432' &&
      state.activeMode !== 'reflex' &&
      state.activeMode !== 'pronunciation' &&
      state.activeMode !== 'retell'
    ) {
      transitionReadySubState(deps.set, deps.get, rt.nowFn, 'SilenceNudge');
    }
  }, SILENCE_NUDGE_MS);
}

/** Helper to append chunked text to `aiDraftText` safely. */
export function appendAiDraftChunk(set: StoreSet, text: string): void {
  set((prev) => ({
    aiDraftText: appendTranscriptChunk(prev.aiDraftText, text, prev.activeLanguage),
  }));
}
