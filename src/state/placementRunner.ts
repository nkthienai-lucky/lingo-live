import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { createAppError } from '../core/errors/AppError';
import {
  selectAndTrimEvaluatorClips,
  type GeminiRestClient,
  type TurnAudioInput,
} from '../core/gemini/RestClient';
import {
  evaluatePlacementResponse,
  PLACEMENT_RUNGS,
  type PlacementOutcome,
  type PlacementTurnInput,
} from '../core/scoring/PlacementEvaluator';
import type { LanguageCode } from '../core/storage/types';
import { useAppStore } from './appStore';
import type { PlacementRuntimeState, PlacementTurnSubmission } from './sessionTypes';

/** Creates an active 4-rung (`20s/30s/45s/60s`) Quick Placement session state (`TC-37`). */
export function createInitialPlacementState(language: LanguageCode): PlacementRuntimeState {
  return {
    status: 'active',
    language,
    rungs: PLACEMENT_RUNGS,
    currentRungIndex: 0,
    turns: [],
    clips: [],
    activeSpeakingSec: 0,
    outcome: null,
    error: null,
  };
}

function buildPlacementClip(
  rungIndex: number,
  submission: PlacementTurnSubmission,
): TurnAudioInput | null {
  let pcm: Int16Array | null = null;
  if (submission.pcm16k && submission.pcm16k.length > 0) {
    pcm = submission.pcm16k.slice();
  } else if (submission.wavBytes && submission.wavBytes.byteLength > 0) {
    const decoded = decodeWavPcm16(submission.wavBytes);
    if (decoded.length > 0) {
      pcm = decoded;
    }
  }
  if (!pcm) {
    return null;
  }
  return {
    turnId: `placement-rung-${rungIndex}`,
    pcm16k: pcm,
  };
}

/** Appends a single Quick Placement rung turn and optional audio clip, advancing `currentRungIndex`. */
export function appendPlacementTurn(
  current: PlacementRuntimeState,
  submission: PlacementTurnSubmission,
): PlacementRuntimeState {
  if (current.status !== 'active' || current.currentRungIndex >= current.rungs.length) {
    return current;
  }

  const rung = current.rungs[current.currentRungIndex];
  const activeSec = Math.max(0, submission.activeSpeakingSec);
  const clip = buildPlacementClip(rung.rungIndex, submission);

  const turn: PlacementTurnInput = {
    rungIndex: rung.rungIndex,
    durationLimitSec: rung.durationLimitSec,
    transcript: submission.transcript,
    activeSpeakingSec: activeSec,
    hasAudioClip: Boolean(clip),
  };

  return {
    ...current,
    currentRungIndex: current.currentRungIndex + 1,
    turns: [...current.turns, turn],
    clips: clip ? [...current.clips, clip].slice(0, 4) : current.clips,
    activeSpeakingSec: Number((current.activeSpeakingSec + activeSec).toFixed(2)),
  };
}

/**
 * Evaluates Quick Placement (`skip` or 4-rung turns), assigning `'A0'` with `0` REST calls
 * on skip or `< 2s` speaking (`LL-AUD-307`), and updates `useAppStore` target track & band (`TC-37`).
 */
export async function executePlacementEvaluation(params: {
  state: PlacementRuntimeState;
  skipped: boolean;
  restClient?: Pick<GeminiRestClient, 'evaluateJson'>;
}): Promise<{ outcome: PlacementOutcome; nextState: PlacementRuntimeState }> {
  const appState = useAppStore.getState();
  const targetProfile = appState.languageRegistry.getProfile(params.state.language);

  let apiKey: string | undefined;
  let modelId: string | undefined;
  const needsRestLookup = !params.skipped && params.state.activeSpeakingSec >= 2;

  if (needsRestLookup && appState.adapters) {
    const activeKeyData = await appState.adapters.keyStorage.getActiveKey().catch(() => null);
    apiKey = activeKeyData?.rawApiKey;
    modelId =
      appState.settings.evaluatorModelId.trim() ||
      activeKeyData?.profile.discoveredEvalModels[0] ||
      'gemini-2.5-flash';
  }

  const selectedClips =
    needsRestLookup && params.state.clips.length > 0
      ? selectAndTrimEvaluatorClips(params.state.clips).clips
      : undefined;

  const outcome = await evaluatePlacementResponse({
    language: params.state.language,
    targetProfile,
    turns: params.state.turns,
    skipped: params.skipped,
    activeSpeakingSec: params.state.activeSpeakingSec,
    clips: selectedClips,
    apiKey,
    modelId,
    restClient: params.restClient ?? appState.restClient,
  });

  await appState.selectSetupAxis({
    language: params.state.language,
    track: outcome.recommendedTrack,
    band: outcome.recommendedBand,
  });

  const nextState: PlacementRuntimeState = {
    ...params.state,
    status: 'completed',
    outcome,
    error: outcome.warningCode ? createAppError(outcome.warningCode) : null,
  };

  return { outcome, nextState };
}
