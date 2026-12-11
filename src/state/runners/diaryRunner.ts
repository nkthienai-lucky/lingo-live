import {
  clearTimer,
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  syncMicGate,
  transitionReadySubState,
} from '../sessionStateOps';
import { extendDrillSeconds } from '../drillTime';
import type { SessionRuntime, SessionRuntimeDeps } from '../sessionTypes';

const DIARY_DURATION_SECONDS = 120;
const DIARY_TRANSCRIPT_DRAIN_MS = 600;

export function clearDiaryTimers(rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }
  rt.diaryDrainTimer = clearTimer(rt.diaryDrainTimer);
}

function startDiaryInterval(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }

  rt.monologueTimer = setInterval(() => {
    if (
      rt.seq !== deps.getActiveSeq() ||
      rt.isEnding ||
      (rt.intentionalDisconnect && !rt.diaryOfflineMode)
    ) {
      clearDiaryTimers(rt);
      return;
    }
    const state = deps.get();
    if (
      state.sessionState !== 'Ready' ||
      !state.diaryState ||
      state.diaryState.phase !== 'monologue'
    ) {
      return;
    }
    if (state.isMicPaused) {
      return;
    }
    const nextRemaining = Math.max(0, state.diaryState.remainingSec - 1);
    deps.set((prev) => ({
      diaryState: prev.diaryState ? { ...prev.diaryState, remainingSec: nextRemaining } : null,
    }));
    if (nextRemaining === 0) {
      void finishDiaryMonologue(deps, rt);
    }
  }, 1_000);
}

/**
 * Enters the `ready` phase (`UX-MODE-20`): topic and rules are visible, the clock is frozen, the mic
 * gate stays closed and nothing is sent until the learner taps "Bắt đầu nói".
 */
export function initDiaryReady(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearDiaryTimers(rt);
  const totalSeconds = extendDrillSeconds(DIARY_DURATION_SECONDS);
  deps.set(() => ({
    diaryState: { totalSeconds, remainingSec: totalSeconds, phase: 'ready' },
    isMicPaused: false,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/**
 * Starts the 120s Daily Voice Diary monologue loop (`FR-16`, `TC-47`):
 * forces `activityStart` regardless of `hands_free`/`push_to_talk`, keeps AI audio suppressed,
 * decrements while mic is unpaused, and drains up to 600ms of final transcription before Debrief.
 */
export function startDiaryMonologue(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearDiaryTimers(rt);
  const totalSeconds = extendDrillSeconds(DIARY_DURATION_SECONDS);
  deps.set(() => ({
    diaryState: {
      totalSeconds,
      remainingSec: totalSeconds,
      phase: 'monologue',
    },
    isMicPaused: false,
  }));
  ensureActiveUserTurn(deps.get, rt);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
  syncMicGate(deps.get, rt);
  if (!rt.diaryOfflineMode) {
    rt.wsClient.sendActivityStart();
  }
  startDiaryInterval(deps, rt);
}

/** Resumes the 120s Diary countdown & mic gate cleanly after WS reconnect (`wasReconnecting`). */
export function resumeDiaryAfterReconnect(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const cur = deps.get();
  if (!cur.diaryState || cur.diaryState.phase !== 'monologue') {
    return;
  }
  ensureActiveUserTurn(deps.get, rt);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
  syncMicGate(deps.get, rt);
  if (!rt.diaryOfflineMode) {
    rt.wsClient.sendActivityStart();
  }
  startDiaryInterval(deps, rt);
}

/** Finalizes the 120s Diary turn, waits up to 600ms for final inputTranscription, and ends session. */
export async function finishDiaryMonologue(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): Promise<void> {
  if (rt.seq !== deps.getActiveSeq() || rt.isEnding) {
    return;
  }
  const cur = deps.get();
  if (!cur.diaryState || cur.diaryState.phase === 'draining') {
    return;
  }

  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }

  rt.adapters.audio.setMicGate(false);
  if (!rt.diaryOfflineMode) {
    rt.wsClient.sendActivityEnd();
  }
  finalizeActiveUserTurn(deps, rt);

  deps.set((prev) => ({
    isPttPressed: false,
    diaryState: prev.diaryState ? { ...prev.diaryState, phase: 'draining' } : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');

  const drainMs = rt.diaryOfflineMode ? 0 : DIARY_TRANSCRIPT_DRAIN_MS;
  if (drainMs > 0) {
    await new Promise<void>((resolve) => {
      rt.diaryDrainTimer = setTimeout(() => {
        rt.diaryDrainTimer = null;
        resolve();
      }, drainMs);
    });
  }

  if (rt.seq !== deps.getActiveSeq() || rt.isEnding) {
    return;
  }
  await deps.endSession();
}
