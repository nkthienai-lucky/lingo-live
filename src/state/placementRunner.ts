import type { AudioEngineAdapter } from '../core/audio/AudioEngineAdapter';
import { TurnWavRecorder } from '../core/audio/TurnWavRecorder';
import { createAppError } from '../core/errors/AppError';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../core/gemini/modelFallback';
import { selectAndTrimEvaluatorClips, type GeminiRestClient } from '../core/gemini/RestClient';
import { ActiveSpeakingCalculator } from '../core/scoring/ActiveSpeakingCalculator';
import { mapCefrToTargetBand } from '../core/languages/LanguageRegistry';
import { PLACEMENT_RUNGS, type PlacementOutcome } from '../core/scoring/PlacementEvaluator';
import type { TrackId } from '../core/storage/types';
import { t } from '../locales';
import { useAppStore, type SetupAxisPatch } from './appStore';
import {
  appendPlacementTurn,
  createInitialPlacementState,
  toSessionAppError,
} from './sessionHelpers';
import type { PlacementRuntimeState, StoreGet, StoreSet } from './sessionTypes';

export { appendPlacementTurn, createInitialPlacementState };

interface ActivePlacementCapture {
  seq: number;
  rungIndex: 1 | 2 | 3 | 4;
  durationLimitSec: number;
  audio: AudioEngineAdapter;
  speakingCalc: ActiveSpeakingCalculator;
  turnRecorder: TurnWavRecorder;
  timer: ReturnType<typeof setInterval> | null;
  unsubscribers: Array<() => void>;
}

let placementCaptureSeq = 0;
let activeCapture: ActivePlacementCapture | null = null;

function clearCaptureResources(capture: ActivePlacementCapture | null, stopAudio: boolean): void {
  if (!capture) {
    return;
  }
  if (capture.timer !== null) {
    clearInterval(capture.timer);
    capture.timer = null;
  }
  for (const unsub of capture.unsubscribers) {
    try {
      unsub();
    } catch {
      // Ignore cleanup errors
    }
  }
  capture.unsubscribers = [];
  capture.turnRecorder.discardTurn();
  if (stopAudio) {
    capture.audio.setMicGate(false);
    void capture.audio.stopCapture().catch(() => undefined);
  }
  if (activeCapture === capture) {
    activeCapture = null;
  }
}

/** Aborts any active Quick Placement microphone capture cleanly (e.g. on modal close/skip/reset). */
export function abortPlacementCapture(): void {
  placementCaptureSeq += 1;
  clearCaptureResources(activeCapture, true);
}

/** Returns true when an active live session currently owns `adapters.audio`. */
function isLiveSessionOwningAudio(sessionState: string): boolean {
  return (
    sessionState === 'Connecting' ||
    sessionState === 'SetupPending' ||
    sessionState === 'Ready' ||
    sessionState === 'Reconnecting'
  );
}

/**
 * Starts real microphone capture via `adapters.audio` for the active Quick Placement rung (`TC-37`).
 * Tracks genuine non-silent active speech via `ActiveSpeakingCalculator`, records 16kHz PCM via
 * `TurnWavRecorder`, enforces the rung duration cap (`20s/30s/45s/60s`), and surfaces `LL-AUD-*` errors.
 */
export async function startPlacementCaptureOps(
  set: StoreSet,
  get: StoreGet,
  preInitPromise?: Promise<void>,
): Promise<void> {
  const state = get();
  const placement = state.placementState;
  if (
    !placement ||
    placement.status !== 'active' ||
    placement.isRecordingTurn ||
    placement.currentRungIndex >= placement.rungs.length
  ) {
    return;
  }
  if (
    state.sessionState === 'Connecting' ||
    state.sessionState === 'SetupPending' ||
    state.sessionState === 'Ready' ||
    state.sessionState === 'Reconnecting'
  ) {
    return;
  }

  const appState = useAppStore.getState();
  if (!appState.isSecureContext) {
    set((prev) => ({
      placementState: prev.placementState
        ? { ...prev.placementState, error: createAppError('LL-AUD-301'), isRecordingTurn: false }
        : null,
    }));
    return;
  }

  const adapters = appState.adapters;
  if (!adapters) {
    set((prev) => ({
      placementState: prev.placementState
        ? { ...prev.placementState, error: createAppError('LL-DB-607'), isRecordingTurn: false }
        : null,
    }));
    return;
  }

  abortPlacementCapture();
  const seq = ++placementCaptureSeq;
  const rung = placement.rungs[placement.currentRungIndex];
  const speakingCalc = new ActiveSpeakingCalculator();
  const turnRecorder = new TurnWavRecorder();
  turnRecorder.startTurn(`placement-rung-${rung.rungIndex}`);

  const capture: ActivePlacementCapture = {
    seq,
    rungIndex: rung.rungIndex,
    durationLimitSec: rung.durationLimitSec,
    audio: adapters.audio,
    speakingCalc,
    turnRecorder,
    timer: null,
    unsubscribers: [],
  };
  activeCapture = capture;

  set((prev) => ({
    placementState: prev.placementState
      ? { ...prev.placementState, isRecordingTurn: true, recordingElapsedSec: 0, error: null }
      : null,
  }));

  try {
    // Must invoke initOnUserGesture synchronously inside user click turn for iOS Safari autoplay policy.
    const initPromise = preInitPromise ?? adapters.audio.initOnUserGesture();
    await initPromise;
    if (seq !== placementCaptureSeq || activeCapture !== capture) {
      clearCaptureResources(capture, false);
      return;
    }

    capture.unsubscribers.push(
      adapters.audio.onError((audioErr) => {
        if (seq !== placementCaptureSeq || activeCapture !== capture) {
          return;
        }
        clearCaptureResources(capture, true);
        set((prev) => ({
          placementState: prev.placementState
            ? {
                ...prev.placementState,
                isRecordingTurn: false,
                recordingElapsedSec: 0,
                error: audioErr,
              }
            : null,
        }));
      }),
      adapters.audio.onInterruption((type) => {
        if (type === 'began' && seq === placementCaptureSeq && activeCapture === capture) {
          void stopPlacementCaptureOps(set, get);
        }
      }),
    );

    adapters.audio.setMicGate(true);
    await adapters.audio.startCapture((chunk) => {
      if (seq !== placementCaptureSeq || activeCapture !== capture) {
        return;
      }
      speakingCalc.pushFrame({
        rmsEnergy: chunk.rmsEnergy,
        isMicGateOpen: true,
        isAiPlaying: false,
      });
      turnRecorder.pushChunk(chunk, {
        isMicGateOpen: true,
        isAiPlaying: false,
      });
    });

    if (seq !== placementCaptureSeq || activeCapture !== capture) {
      clearCaptureResources(capture, false);
      if (activeCapture === null && !isLiveSessionOwningAudio(get().sessionState)) {
        adapters.audio.setMicGate(false);
        await adapters.audio.stopCapture().catch(() => undefined);
      }
      return;
    }

    capture.timer = setInterval(() => {
      if (seq !== placementCaptureSeq || activeCapture !== capture) {
        return;
      }
      const cur = get().placementState;
      if (!cur || !cur.isRecordingTurn) {
        return;
      }
      const nextElapsed = cur.recordingElapsedSec + 1;
      set((prev) => ({
        placementState: prev.placementState
          ? { ...prev.placementState, recordingElapsedSec: nextElapsed }
          : null,
      }));
      if (nextElapsed >= capture.durationLimitSec) {
        void stopPlacementCaptureOps(set, get);
      }
    }, 1_000);
  } catch (err) {
    if (seq !== placementCaptureSeq || activeCapture !== capture) {
      clearCaptureResources(capture, false);
      return;
    }
    clearCaptureResources(capture, true);
    const appErr = toSessionAppError(err, 'LL-AUD-304');
    set((prev) => ({
      placementState: prev.placementState
        ? {
            ...prev.placementState,
            isRecordingTurn: false,
            recordingElapsedSec: 0,
            error: appErr,
          }
        : null,
    }));
  }
}

/**
 * Stops the active Quick Placement mic capture and records the rung's genuine `activeSpeakingSec`
 * and buffered `pcm16k` clip. Silence with typed transcript yields `activeSpeakingSec = 0` so
 * `PlacementEvaluator` enforces `LL-AUD-307` -> `A0` (`0` REST calls).
 */
export async function stopPlacementCaptureOps(
  set: StoreSet,
  get: StoreGet,
  transcript?: string,
): Promise<void> {
  const capture = activeCapture;
  const placement = get().placementState;
  if (!capture && !placement?.isRecordingTurn) {
    return;
  }

  const effectiveTranscript =
    transcript !== undefined ? transcript : (placement?.transcriptDraft ?? '');

  placementCaptureSeq += 1;
  let activeSpeakingSec = 0;
  let pcm16k: Int16Array | undefined;

  if (capture) {
    if (capture.timer !== null) {
      clearInterval(capture.timer);
      capture.timer = null;
    }
    for (const unsub of capture.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    capture.unsubscribers = [];
    if (activeCapture === capture) {
      activeCapture = null;
    }

    capture.audio.setMicGate(false);
    await capture.audio.stopCapture().catch(() => undefined);

    activeSpeakingSec = Number(capture.speakingCalc.activeSpeakingSec.toFixed(2));
    const completed = capture.turnRecorder.finishTurn();
    if (activeSpeakingSec > 0 && completed && completed.pcm.length > 0) {
      pcm16k = completed.pcm;
    }
  }

  set((prev) => ({
    placementState: prev.placementState
      ? appendPlacementTurn(prev.placementState, {
          transcript: effectiveTranscript,
          activeSpeakingSec,
          ...(pcm16k ? { pcm16k } : {}),
        })
      : null,
  }));
}

/**
 * Verified placement journey anchor (`WP-1.5c`, spec §5.5), or `undefined`: only when the test was
 * not skipped, real clips were scored by the REST evaluator, with no fallback and no warning.
 * `'B1+'` (evaluator or Decision) maps to `'B1'`; custom languages keep the evaluated level.
 */
export function placementJourneyAnchor(
  state: PlacementRuntimeState,
  skipped: boolean,
  outcome: PlacementOutcome,
): SetupAxisPatch['journeyAnchor'] {
  return !skipped &&
    outcome.usedRestCall &&
    !outcome.fallbackUsed &&
    !outcome.warningCode &&
    state.clips.length > 0
    ? {
        language: state.language,
        cefr: outcome.recommendedLevel === 'B1+' ? 'B1' : outcome.recommendedLevel,
        source: 'placement',
      }
    : undefined;
}

/**
 * Evaluates Quick Placement (`skip` or 4-rung turns), assigning `'A0'` with `0` REST calls
 * on skip or `< 2s` speaking (`LL-AUD-307`), without mutating `useAppStore` directly (`TC-37`).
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
  let decisionModelId = '';
  const needsRestLookup = !params.skipped && params.state.activeSpeakingSec >= 2;

  let evalCandidates: string[] = [];
  if (needsRestLookup && appState.adapters) {
    const activeKeyData = await appState.adapters.keyStorage.getActiveKey().catch(() => null);
    apiKey = activeKeyData?.rawApiKey;
    evalCandidates = resolveModelFallbackCandidates(
      appState.settings.evaluatorModelId,
      activeKeyData?.profile.discoveredEvalModels ?? [],
      3,
      DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
    );
    modelId = evalCandidates[0];
    if (appState.settings.decisionEnabled !== false && activeKeyData?.rawApiKey.trim()) {
      decisionModelId =
        appState.settings.decisionModelId?.trim() ||
        activeKeyData.profile.discoveredDecisionModels?.[0]?.trim() ||
        '';
    }
  }

  const baseRestClient = params.restClient ?? appState.restClient;
  const fallbackRestClient: Pick<GeminiRestClient, 'evaluateJson'> | undefined = baseRestClient
    ? {
        evaluateJson: async <T>(reqParams: Parameters<GeminiRestClient['evaluateJson']>[0]) => {
          const candidates = evalCandidates.length > 0 ? evalCandidates : [reqParams.modelId];
          const { result } = await runWithEvalModelFallback(candidates, (candidateModelId) =>
            baseRestClient.evaluateJson<T>({
              ...reqParams,
              modelId: candidateModelId,
            }),
          );
          return result;
        },
      }
    : undefined;

  const selectedClips =
    needsRestLookup && params.state.clips.length > 0
      ? selectAndTrimEvaluatorClips(params.state.clips).clips
      : undefined;

  const decisionPromise =
    decisionModelId && apiKey?.trim()
      ? import('../core/gemini/DecisionClient')
          .then((mod) =>
            mod.evaluatePlacementDecision({
              apiKey: apiKey!,
              modelId: decisionModelId,
              language: params.state.language,
              turns: params.state.turns.map((t) => ({
                rungLevel:
                  PLACEMENT_RUNGS.find((r) => r.rungIndex === t.rungIndex)?.labelVi ??
                  `Rung ${t.rungIndex}`,
                promptText:
                  PLACEMENT_RUNGS.find((r) => r.rungIndex === t.rungIndex)?.promptHintVi ?? '',
                transcript: t.transcript,
                activeSpeakingSec: t.activeSpeakingSec,
              })),
              clips: selectedClips,
            }),
          )
          .catch(() => null)
      : Promise.resolve(null);

  const { evaluatePlacementResponse } = await import('../core/scoring/PlacementEvaluator');
  const [rawOutcome, decisionResult] = await Promise.all([
    evaluatePlacementResponse({
      language: params.state.language,
      targetProfile,
      turns: params.state.turns,
      skipped: params.skipped,
      activeSpeakingSec: params.state.activeSpeakingSec,
      clips: selectedClips,
      apiKey,
      modelId,
      restClient: fallbackRestClient,
    }),
    decisionPromise,
  ]);

  let outcome = rawOutcome;
  if (
    decisionResult &&
    !params.skipped &&
    (outcome.fallbackUsed || decisionResult.confidence >= 0.6)
  ) {
    const calibratedLevel: PlacementOutcome['recommendedLevel'] =
      decisionResult.cefr === 'A0' || decisionResult.cefr === 'A1' || decisionResult.cefr === 'A2'
        ? decisionResult.cefr
        : decisionResult.confidence >= 0.6 &&
            (decisionResult.cefr === 'B2' ||
              decisionResult.cefr === 'C1' ||
              decisionResult.cefr === 'C2')
          ? decisionResult.cefr
          : 'B1+';
    const mappedBand = mapCefrToTargetBand(params.state.language, decisionResult.cefr);
    const preferredTrack: TrackId =
      calibratedLevel === 'A0' || calibratedLevel === 'A1' ? 'beginner' : 'everyday';
    const recommendedTrack =
      targetProfile && targetProfile.availableTracks.length > 0
        ? targetProfile.availableTracks.includes(preferredTrack)
          ? preferredTrack
          : targetProfile.availableTracks[0]
        : preferredTrack;
    const pct = Math.round(decisionResult.confidence * 100);
    outcome = {
      ...outcome,
      recommendedLevel: calibratedLevel,
      recommendedBand: mappedBand,
      recommendedTrack,
      usedRestCall: true,
      ...(outcome.fallbackUsed ? { fallbackUsed: undefined } : {}),
      rationaleVi: t('uxHome.placement.rationale.calibrated', {
        base: outcome.rationaleVi,
        cefr: decisionResult.cefr,
        pct,
      }),
    };
  }

  const nextState: PlacementRuntimeState = {
    ...params.state,
    status: 'completed',
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    outcome,
    error: outcome.warningCode ? createAppError(outcome.warningCode) : null,
  };

  return { outcome, nextState };
}
