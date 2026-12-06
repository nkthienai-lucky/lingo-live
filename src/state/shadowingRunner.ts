import { stripJaRubyAnnotations } from '../core/languages/JaRubyParser';
import { readBlobBytes, toSessionAppError } from './sessionHelpers';
import {
  clearTimer,
  recordDiagnostic,
  syncMicGate,
  transitionReadySubState,
} from './sessionStateOps';
import type {
  SessionRuntime,
  SessionRuntimeDeps,
  ShadowingPhase,
  ShadowingTurnEntry,
} from './sessionTypes';

/** Resolves the clean non-playing Shadowing phase for a sentence entry. */
export function resolveRestoredShadowingPhase(
  entry: ShadowingTurnEntry | undefined,
): ShadowingPhase {
  if (!entry) {
    return 'ShadowingUser';
  }
  if (entry.hasUserAudio) {
    return 'ShadowingCompare';
  }
  if (entry.hasModelAudio) {
    return 'ShadowingUser';
  }
  return 'ShadowingModel';
}

function resetShadowingTurnTransport(rt: SessionRuntime): void {
  rt.shadowingPlaybackToken += 1;
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.replayingAi = false;
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.awaitingShadowingModelPrompt = false;
  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.aiCache.discardCurrentTurn();
}

/** Sends the active sentence wrapped in `<read_aloud>` via `clientContent` with mic locked (`TC-35`). */
export function sendShadowingSentencePrompt(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  sentenceIndex?: number,
): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'shadowing') {
    return;
  }
  const targetIndex = sentenceIndex ?? state.selectedSentenceIndex;
  const entry = state.shadowingTurns[targetIndex];
  if (!entry) {
    return;
  }

  resetShadowingTurnTransport(rt);
  rt.awaitingShadowingModelPrompt = true;
  rt.activeShadowingIndex = targetIndex;

  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ShadowingModel', {
    selectedSentenceIndex: targetIndex,
    shadowingPhase: 'ShadowingModel',
    isShadowingPlaying: true,
    isPttPressed: false,
  });

  const spokenText = stripJaRubyAnnotations(entry.promptText);
  const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
  const sent = rt.wsClient.sendClientContent(
    [
      {
        role: 'user',
        parts: [{ text: `<read_aloud>${spokenText}</read_aloud>` }],
      },
    ],
    true,
    isIdle,
  );
  if (!sent) {
    rt.awaitingShadowingModelPrompt = false;
    const restored = resolveRestoredShadowingPhase(entry);
    transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
      shadowingPhase: restored,
      isShadowingPlaying: false,
    });
    syncMicGate(deps.get, rt);
  }
}

/** Aborts any active Shadowing Model or A/B playback cleanly and restores mic lock state. */
export function stopShadowingPlaybackOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'shadowing') {
    return;
  }
  resetShadowingTurnTransport(rt);

  const restored = resolveRestoredShadowingPhase(state.shadowingTurns[state.selectedSentenceIndex]);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
    shadowingPhase: restored,
    isShadowingPlaying: false,
  });
  syncMicGate(deps.get, rt);
}

/** Switches the active Shadowing sentence, aborting any in-flight playback or pending drain safely. */
export function selectShadowingSentenceOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  sentenceIndex: number,
): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'shadowing') {
    return;
  }
  const entry = state.shadowingTurns[sentenceIndex];
  if (!entry) {
    return;
  }

  resetShadowingTurnTransport(rt);

  const nextPhase = resolveRestoredShadowingPhase(entry);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, nextPhase, {
    selectedSentenceIndex: sentenceIndex,
    shadowingPhase: nextPhase,
    isShadowingPlaying: false,
    isPttPressed: false,
  });
  syncMicGate(deps.get, rt);
}

/**
 * Plays either the cached 24kHz AI Model sample (`mode: 'model'`) or sequential A/B Comparison
 * (`mode: 'ab'`: Model at `0.85x|1.0x` followed by User WAV at `1.0x`), keeping mic locked (`TC-35`).
 */
export async function playShadowingSample(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  opts: {
    mode: 'model' | 'ab';
    turnId?: string;
    turnIndex?: number;
    rate?: 0.85 | 1.0;
  },
): Promise<void> {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'shadowing') {
    return;
  }

  const targetIndex = opts.turnIndex ?? state.selectedSentenceIndex;
  const entry = state.shadowingTurns[targetIndex];
  const cacheTurnId = opts.turnId ?? entry?.modelCacheTurnId ?? null;
  const modelChunks = cacheTurnId ? rt.aiCache.getTurnChunks(cacheTurnId) : null;

  if (entry?.modelCacheTurnId && rt.aiCache.getTurnChunks(entry.modelCacheTurnId) === null) {
    const evictedEntry: ShadowingTurnEntry = {
      ...entry,
      modelCacheTurnId: null,
      hasModelAudio: false,
    };
    const nextTurns = state.shadowingTurns.map((item, idx) =>
      idx === targetIndex ? evictedEntry : item,
    );
    if (!entry.hasUserAudio && state.selectedSentenceIndex === targetIndex) {
      const restored = resolveRestoredShadowingPhase(evictedEntry);
      transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
        shadowingTurns: nextTurns,
        shadowingPhase: restored,
      });
    } else {
      deps.set(() => ({ shadowingTurns: nextTurns }));
    }
  }

  if (opts.mode === 'model' && (!modelChunks || modelChunks.length === 0)) {
    sendShadowingSentencePrompt(deps, rt, targetIndex);
    return;
  }

  const userBlob =
    opts.mode === 'ab' && entry?.userTurnId
      ? deps.get().turnAudioBlobsById[entry.userTurnId]
      : undefined;

  if ((!modelChunks || modelChunks.length === 0) && !userBlob) {
    return;
  }

  rt.shadowingPlaybackToken += 1;
  const token = rt.shadowingPlaybackToken;
  const isStale = () =>
    rt.seq !== deps.getActiveSeq() ||
    rt.shadowingPlaybackToken !== token ||
    deps.get().sessionState !== 'Ready' ||
    rt.isEnding ||
    rt.intentionalDisconnect;

  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.adapters.audio.flushPlayback();
  rt.adapters.audio.setMicGate(false);
  rt.replayingAi = true;

  const activePhase: ShadowingPhase = opts.mode === 'ab' ? 'ShadowingCompare' : 'ShadowingModel';
  transitionReadySubState(deps.set, deps.get, rt.nowFn, activePhase, {
    selectedSentenceIndex: targetIndex,
    shadowingPhase: activePhase,
    isShadowingPlaying: true,
    isPttPressed: false,
  });

  const effectiveRate = opts.rate ?? state.slowModeRate;

  try {
    if (modelChunks && modelChunks.length > 0) {
      await rt.adapters.audio.playPcm24kChunks(modelChunks, { rate: effectiveRate });
      if (isStale()) {
        return;
      }
    }

    if (opts.mode === 'ab' && userBlob) {
      const wavBytes = await readBlobBytes(userBlob.blob);
      if (isStale()) {
        return;
      }
      await rt.adapters.audio.playWavBytes(wavBytes, { rate: 1.0 });
    }
  } catch (err) {
    if (!isStale()) {
      const appErr = toSessionAppError(err, 'LL-AUD-304');
      deps.set(() => ({ error: appErr }));
      recordDiagnostic(deps.set, rt.nowFn, {
        fromState: `Ready:${activePhase}`,
        toState: `Ready:${activePhase}`,
        errorCode: appErr.code,
      });
    }
  } finally {
    if (!isStale()) {
      rt.replayingAi = false;
      const latestEntry = deps.get().shadowingTurns[targetIndex];
      const restored = resolveRestoredShadowingPhase(latestEntry);
      transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
        shadowingPhase: restored,
        isShadowingPlaying: false,
      });
      syncMicGate(deps.get, rt);
    }
  }
}
