import { buildDrill432InterRoundTipPrompt } from '../../core/gemini/PromptBuilder';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../../core/gemini/modelFallback';
import { calculateSpeedMetric } from '../../core/scoring/WpmSpmCpmCalculator';
import type { Drill432RoundMetric } from '../../core/storage/types';
import { useAppStore } from '../appStore';
import {
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  syncMicGate,
  transitionReadySubState,
} from '../sessionStateOps';
import { extendDrillSeconds } from '../drillTime';
import type { SessionRuntime, SessionRuntimeDeps } from '../sessionTypes';

const DRILL_ROUND_SECONDS: Record<1 | 2 | 3, 180 | 120 | 90> = {
  1: 180,
  2: 120,
  3: 90,
};
const INTER_ROUND_TIP_TIMEOUT_MS = 5_000;

export function clearDrill432Timers(rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }
  rt.drill432RoundActive = false;
}

function startDrill432Interval(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }

  rt.monologueTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
      clearDrill432Timers(rt);
      return;
    }
    const state = deps.get();
    if (
      state.sessionState !== 'Ready' ||
      !state.drill432State ||
      state.drill432State.phase !== 'speaking'
    ) {
      return;
    }
    if (state.isMicPaused) {
      return;
    }
    const nextRemaining = Math.max(0, state.drill432State.remainingSec - 1);
    deps.set((prev) => ({
      drill432State: prev.drill432State
        ? { ...prev.drill432State, remainingSec: nextRemaining }
        : null,
    }));
    if (nextRemaining === 0) {
      void finishCurrentDrill432Round(deps, rt);
    }
  }, 1_000);
}

function beginRoundInternal(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  roundIndex: 1 | 2 | 3,
  existingRounds: Drill432RoundMetric[],
): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }

  const roundSeconds = extendDrillSeconds(DRILL_ROUND_SECONDS[roundIndex]);
  rt.drill432RoundActive = true;

  deps.set(() => ({
    drill432State: {
      roundIndex,
      roundSeconds,
      remainingSec: roundSeconds,
      phase: 'speaking',
      rounds: existingRounds,
      currentTips: [],
    },
    isMicPaused: false,
  }));

  ensureActiveUserTurn(deps.get, rt);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
  syncMicGate(deps.get, rt);
  rt.wsClient.sendActivityStart();
  startDrill432Interval(deps, rt);
}

/** Enters the `ready` phase of Round 1 (`UX-MODE-20`): frozen clock, closed gate, no activityStart. */
export function initDrill432Ready(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  clearDrill432Timers(rt);
  const roundSeconds = extendDrillSeconds(DRILL_ROUND_SECONDS[1]);
  deps.set(() => ({
    drill432State: {
      roundIndex: 1,
      roundSeconds,
      remainingSec: roundSeconds,
      phase: 'ready',
      rounds: [],
      currentTips: [],
    },
    isMicPaused: false,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/** Starts Round 1 (`180s`) once the learner taps "Bắt đầu nói" (or from the offline fallback). */
export function startInitialDrill432Round(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  beginRoundInternal(deps, rt, 1, []);
}

/** Resumes active 4-3-2 speaking countdown & mic gate cleanly after WS reconnect. */
export function resumeDrill432AfterReconnect(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const cur = deps.get();
  if (!cur.drill432State || cur.drill432State.phase !== 'speaking') {
    return;
  }
  ensureActiveUserTurn(deps.get, rt);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
  syncMicGate(deps.get, rt);
  rt.wsClient.sendActivityStart();
  startDrill432Interval(deps, rt);
}

/** Advances cleanly to the next round (`120s` or `90s`) when in `ready_next`. */
export function startNextDrill432RoundOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const cur = deps.get();
  if (!cur.drill432State || cur.drill432State.phase !== 'ready_next') {
    return;
  }
  const nextIndex = (cur.drill432State.roundIndex + 1) as 1 | 2 | 3;
  if (nextIndex > 3) {
    return;
  }
  beginRoundInternal(deps, rt, nextIndex, cur.drill432State.rounds);
}

/**
 * Ends the active 4-3-2 round (`180s -> 120s -> 90s`), computes round fluency growth,
 * fetches `<= 2` REST tips within 5s (silently skipped on `429`/`503`/timeout),
 * or ends into Debrief after Round 3 (`TC-47`, `BR-29`).
 */
export async function finishCurrentDrill432Round(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): Promise<void> {
  if (rt.seq !== deps.getActiveSeq() || rt.isEnding) {
    return;
  }
  const state = deps.get();
  const drill = state.drill432State;
  if (!drill || drill.phase !== 'speaking') {
    return;
  }

  clearDrill432Timers(rt);
  rt.adapters.audio.setMicGate(false);
  rt.wsClient.sendActivityEnd();
  finalizeActiveUserTurn(deps, rt);

  const roundIdx = drill.roundIndex;
  const roundLimit = drill.roundSeconds;
  const latestState = deps.get();
  const roundTurns = latestState.turns.filter(
    (turn) => turn.speaker === 'user' && turn.roundIndex === roundIdx,
  );
  const roundText = roundTurns
    .map((t) => t.text)
    .filter(Boolean)
    .join(' ');
  const roundSec = Math.max(
    1,
    Math.min(
      roundLimit,
      roundTurns.reduce((sum, t) => sum + t.durationSec, 0) || roundLimit - drill.remainingSec,
    ),
  );
  const profile = useAppStore.getState().languageRegistry.getProfile(latestState.activeLanguage);
  const speed = calculateSpeedMetric(
    latestState.activeLanguage,
    roundText,
    roundSec,
    profile?.speedUnit,
  );

  let roundTips: string[] = [];
  if (roundIdx < 3) {
    deps.set((prev) => ({
      isPttPressed: false,
      drill432State: prev.drill432State
        ? { ...prev.drill432State, phase: 'inter_round_tip' }
        : null,
    }));
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');

    try {
      const appState = useAppStore.getState();
      const keyData = await rt.adapters.keyStorage.getActiveKey().catch(() => null);
      if (rt.seq !== deps.getActiveSeq() || rt.isEnding) {
        return;
      }
      if (keyData?.rawApiKey?.trim()) {
        const evalCandidates = resolveModelFallbackCandidates(
          appState.settings.evaluatorModelId,
          keyData.profile.discoveredEvalModels,
          1,
          DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
        );
        const prompt = buildDrill432InterRoundTipPrompt({
          language: latestState.activeLanguage,
          languageLabel: profile?.nameVi,
          roundIndex: roundIdx as 1 | 2,
          transcript: roundText,
          speedMetric: speed.speedMetric,
          speedUnit: speed.speedUnit,
        });
        const tipRes = await runWithEvalModelFallback(evalCandidates, (modelId) =>
          rt.restClient.evaluateJson<{ tips?: unknown }>({
            apiKey: keyData.rawApiKey,
            modelId,
            promptText: prompt.promptText,
            responseSchema: prompt.responseSchema,
            timeoutMs: INTER_ROUND_TIP_TIMEOUT_MS,
            retryOnTimeout: false,
          }),
        );
        if (Array.isArray(tipRes.result?.tips)) {
          roundTips = tipRes.result.tips
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 2);
        }
      }
    } catch {
      // BR-29: Silent skip on 429/503/timeout so fluency cadence never stalls.
      roundTips = [];
    }
  }

  if (rt.seq !== deps.getActiveSeq() || rt.isEnding) {
    return;
  }

  const metric: Drill432RoundMetric = {
    roundIndex: roundIdx,
    // Nominal round length: the persisted schema only allows 180/120/90 even when time is extended.
    durationLimitSec: DRILL_ROUND_SECONDS[roundIdx],
    activeSpeakingSec: Number(roundSec.toFixed(2)),
    wordCount: speed.tokenCount,
    speedMetric: speed.speedMetric,
    speedUnit: speed.speedUnit,
    ...(roundTips.length > 0 ? { interRoundTips: roundTips } : {}),
  };

  const nextRounds = [...drill.rounds, metric];
  if (roundIdx < 3) {
    deps.set((prev) => ({
      isPttPressed: false,
      drill432State: prev.drill432State
        ? {
            ...prev.drill432State,
            phase: 'ready_next',
            rounds: nextRounds,
            currentTips: roundTips,
          }
        : null,
    }));
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
    syncMicGate(deps.get, rt);
    return;
  }

  deps.set((prev) => ({
    isPttPressed: false,
    drill432State: prev.drill432State
      ? {
          ...prev.drill432State,
          rounds: nextRounds,
          currentTips: [],
        }
      : null,
  }));
  await deps.endSession();
}
