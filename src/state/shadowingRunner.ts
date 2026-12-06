import { stripJaRubyAnnotations } from '../core/languages/JaRubyParser';
import { readBlobBytes } from './sessionHelpers';
import { syncMicGate, transitionReadySubState } from './sessionStateOps';
import type {
  SessionRuntime,
  SessionRuntimeDeps,
  ShadowingPhase,
  ShadowingTurnEntry,
} from './sessionTypes';

function resolveRestoredShadowingPhase(entry: ShadowingTurnEntry | undefined): ShadowingPhase {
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

  rt.shadowingPlaybackToken += 1;
  rt.replayingAi = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.aiTurnActive = false;
  rt.activeShadowingIndex = targetIndex;

  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.aiCache.discardCurrentTurn();

  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ShadowingModel', {
    selectedSentenceIndex: targetIndex,
    shadowingPhase: 'ShadowingModel',
    isPttPressed: false,
  });

  const spokenText = stripJaRubyAnnotations(entry.promptText);
  const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
  rt.wsClient.sendClientContent(
    [
      {
        role: 'user',
        parts: [{ text: `<read_aloud>${spokenText}</read_aloud>` }],
      },
    ],
    true,
    isIdle,
  );
}

/** Aborts any active Shadowing Model or A/B playback cleanly and restores mic lock state. */
export function stopShadowingPlaybackOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'shadowing') {
    return;
  }
  rt.shadowingPlaybackToken += 1;
  rt.replayingAi = false;
  rt.adapters.audio.flushPlayback();

  const restored = resolveRestoredShadowingPhase(state.shadowingTurns[state.selectedSentenceIndex]);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
    shadowingPhase: restored,
  });
  syncMicGate(deps.get, rt);
}

/** Switches the active Shadowing sentence, aborting any in-flight playback safely. */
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

  rt.shadowingPlaybackToken += 1;
  rt.replayingAi = false;
  rt.adapters.audio.flushPlayback();

  const nextPhase = resolveRestoredShadowingPhase(entry);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, nextPhase, {
    selectedSentenceIndex: sentenceIndex,
    shadowingPhase: nextPhase,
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
    rt.isEnding ||
    rt.intentionalDisconnect;

  rt.adapters.audio.flushPlayback();
  rt.adapters.audio.setMicGate(false);
  rt.replayingAi = true;

  const activePhase: ShadowingPhase = opts.mode === 'ab' ? 'ShadowingCompare' : 'ShadowingModel';
  transitionReadySubState(deps.set, deps.get, rt.nowFn, activePhase, {
    selectedSentenceIndex: targetIndex,
    shadowingPhase: activePhase,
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
  } finally {
    if (!isStale()) {
      rt.replayingAi = false;
      const latestEntry = deps.get().shadowingTurns[targetIndex];
      const restored = resolveRestoredShadowingPhase(latestEntry);
      transitionReadySubState(deps.set, deps.get, rt.nowFn, restored, {
        shadowingPhase: restored,
      });
      syncMicGate(deps.get, rt);
    }
  }
}
