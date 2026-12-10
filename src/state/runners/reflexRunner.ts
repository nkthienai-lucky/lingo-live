import { clearTimer, syncMicGate, transitionReadySubState } from '../sessionStateOps';
import type { ReflexRuntimeState, SessionRuntime, SessionRuntimeDeps } from '../sessionTypes';

const DEFAULT_REFLEX_LIMIT_SEC: 8 | 12 | 20 = 12;

/** Clears the active 1-second Reflex turn countdown interval if running. */
export function clearReflexTimer(rt: SessionRuntime): void {
  if (rt.reflexTimer !== null) {
    clearInterval(rt.reflexTimer);
    rt.reflexTimer = null;
  }
}

function recordMissedReflexTurn(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (!state.reflexState || state.reflexState.turnStartedAtMs === null || rt.reflexTurnMeasured) {
    return;
  }
  rt.reflexTurnMeasured = true;
  const limitMs = state.reflexState.turnTimeLimitSec * 1000;
  deps.set((prev) => {
    if (!prev.reflexState) {
      return {};
    }
    return {
      reflexState: {
        ...prev.reflexState,
        turnStartedAtMs: null,
        totalTurns: prev.reflexState.totalTurns + 1,
        latenciesMs: [...prev.reflexState.latenciesMs, limitMs],
        lateWarning: true,
      },
    };
  });
}

function startReflexCountdownInterval(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearReflexTimer(rt);

  rt.reflexTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
      clearReflexTimer(rt);
      return;
    }
    const state = deps.get();
    if (state.sessionState !== 'Ready' || state.activeMode !== 'reflex' || !state.reflexState) {
      clearReflexTimer(rt);
      return;
    }
    if (rt.reflexTurnMeasured || state.isMicPaused) {
      return;
    }
    const nextRemaining = Math.max(0, state.reflexState.remainingSec - 1);
    deps.set((prev) => ({
      reflexState: prev.reflexState
        ? {
            ...prev.reflexState,
            remainingSec: nextRemaining,
            ...(nextRemaining === 0 ? { lateWarning: true } : {}),
          }
        : null,
    }));

    if (nextRemaining === 0) {
      clearReflexTimer(rt);
      rt.reflexTurnExpired = true;
      const latest = deps.get();
      const userCurrentlySpeaking =
        latest.readySubState === 'UserSpeaking' ||
        rt.activeUserTurn !== null ||
        latest.isPttPressed;
      if (
        !userCurrentlySpeaking &&
        !rt.aiAudioLock &&
        !rt.adapters.audio.isPlaying() &&
        rt.strategy.allowClientContent
      ) {
        rt.wsClient.sendClientContent(
          [
            {
              role: 'user',
              parts: [
                {
                  text: 'Reflex timer expired before I answered. Briefly acknowledge and ask the next short spontaneous question.',
                },
              ],
            },
          ],
          true,
          true,
        );
      }
    }
  }, 1_000);
}

/** Initializes `reflexState` when a `reflex` session enters `Ready`. */
export function initReflexSession(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  turnTimeLimitSec: 8 | 12 | 20 = DEFAULT_REFLEX_LIMIT_SEC,
): void {
  clearReflexTimer(rt);
  rt.reflexTurnMeasured = false;
  rt.reflexTurnExpired = false;
  rt.reflexActiveFrameStreak = 0;
  const initial: ReflexRuntimeState = {
    turnTimeLimitSec,
    remainingSec: turnTimeLimitSec,
    turnStartedAtMs: null,
    totalTurns: 0,
    onTimeTurns: 0,
    latenciesMs: [],
    lateWarning: false,
  };
  deps.set(() => ({ reflexState: initial }));

  if (
    !rt.reflexInitialPromptSent &&
    rt.strategy.allowClientContent &&
    !rt.aiAudioLock &&
    !rt.adapters.audio.isPlaying()
  ) {
    const sent = rt.wsClient.sendClientContent(
      [
        {
          role: 'user',
          parts: [
            {
              text: 'Please ask your first very brief 1-sentence spontaneous question in the target language to start the reflex drill.',
            },
          ],
        },
      ],
      true,
      true,
    );
    if (sent) {
      rt.reflexInitialPromptSent = true;
      transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');
      syncMicGate(deps.get, rt);
    }
  }
}

/** Starts the turn countdown as soon as the AI finishes speaking and enters `Listening`. */
export function onReflexListeningReady(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'reflex' || !state.reflexState) {
    return;
  }
  rt.reflexTurnMeasured = false;
  rt.reflexTurnExpired = false;
  rt.reflexActiveFrameStreak = 0;
  deps.set((prev) => {
    if (!prev.reflexState) {
      return {};
    }
    return {
      reflexState: {
        ...prev.reflexState,
        remainingSec: prev.reflexState.turnTimeLimitSec,
        turnStartedAtMs: rt.nowFn(),
        lateWarning: false,
      },
    };
  });
  startReflexCountdownInterval(deps, rt);
}

/** Records user response latency on the first speech activity or PTT press after AI finishes. */
export function onReflexUserSpeechStart(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearReflexTimer(rt);
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'reflex' ||
    !state.reflexState ||
    rt.reflexTurnMeasured
  ) {
    return;
  }
  const startedAt = state.reflexState.turnStartedAtMs;
  if (startedAt === null) {
    return;
  }
  rt.reflexTurnMeasured = true;
  const latencyMs = Math.max(0, rt.nowFn() - startedAt);
  const isOnTime = !rt.reflexTurnExpired && latencyMs <= state.reflexState.turnTimeLimitSec * 1000;
  deps.set((prev) => {
    if (!prev.reflexState) {
      return {};
    }
    return {
      reflexState: {
        ...prev.reflexState,
        turnStartedAtMs: null,
        totalTurns: prev.reflexState.totalTurns + 1,
        onTimeTurns: prev.reflexState.onTimeTurns + (isOnTime ? 1 : 0),
        latenciesMs: [...prev.reflexState.latenciesMs, latencyMs],
        lateWarning: !isOnTime,
      },
    };
  });
}

/** Pauses the countdown when AI begins a new audio turn and logs any unreturned expired turn. */
export function onReflexAiTurnStart(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearReflexTimer(rt);
  rt.reflexActiveFrameStreak = 0;
  if (rt.reflexTurnExpired && !rt.reflexTurnMeasured) {
    recordMissedReflexTurn(deps, rt);
  }
}

/** Updates the active turn countdown limit (`8s | 12s | 20s`). */
export function setReflexTimeLimitOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  turnTimeLimitSec: 8 | 12 | 20,
): void {
  const state = deps.get();
  if (state.activeMode !== 'reflex' || !state.reflexState) {
    return;
  }
  // `UX-MODE-26`: the limit can only change between turns; changing it while the clock runs would
  // silently reset the countdown.
  if (
    rt.reflexTimer !== null &&
    !rt.reflexTurnMeasured &&
    !rt.reflexTurnExpired &&
    state.reflexState.remainingSec > 0
  ) {
    return;
  }
  const shouldRestartCountdown =
    state.sessionState === 'Ready' &&
    !rt.reflexTurnMeasured &&
    (rt.reflexTimer !== null ||
      (state.readySubState === 'Listening' &&
        (rt.reflexTurnExpired || state.reflexState.turnStartedAtMs !== null)));
  rt.reflexTurnExpired = false;
  deps.set((prev) => {
    if (!prev.reflexState) {
      return {};
    }
    return {
      reflexState: {
        ...prev.reflexState,
        turnTimeLimitSec,
        remainingSec: turnTimeLimitSec,
        lateWarning: false,
        ...(shouldRestartCountdown ? { turnStartedAtMs: rt.nowFn() } : {}),
      },
    };
  });
  if (shouldRestartCountdown) {
    startReflexCountdownInterval(deps, rt);
  }
}

/** Restores `reflex` countdown cleanly after WebSocket reconnect. */
export function resumeReflexAfterReconnect(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'reflex' || !state.reflexState) {
    return;
  }
  if (
    state.reflexState.turnStartedAtMs !== null &&
    !rt.reflexTurnMeasured &&
    !rt.reflexTurnExpired
  ) {
    startReflexCountdownInterval(deps, rt);
  }
}
