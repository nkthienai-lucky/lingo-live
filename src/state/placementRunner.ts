import type { AudioEngineAdapter } from '../core/audio/AudioEngineAdapter';
import { TurnWavRecorder } from '../core/audio/TurnWavRecorder';
import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { createAppError } from '../core/errors/AppError';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
  selectAndTrimEvaluatorClips,
  type GeminiRestClient,
  type TurnAudioInput,
} from '../core/gemini/RestClient';
import { ActiveSpeakingCalculator } from '../core/scoring/ActiveSpeakingCalculator';
import type {
  PlacementOutcome,
  PlacementRungSpec,
  PlacementTurnInput,
} from '../core/scoring/PlacementEvaluator';
import type { LanguageCode } from '../core/storage/types';
import { useAppStore } from './appStore';
import { toSessionAppError } from './sessionHelpers';
import type {
  PlacementRuntimeState,
  PlacementTurnSubmission,
  StoreGet,
  StoreSet,
} from './sessionTypes';

const PLACEMENT_RUNGS_SPEC: ReadonlyArray<PlacementRungSpec> = [
  {
    rungIndex: 1,
    durationLimitSec: 20,
    labelVi: 'Nấc 1 · Chào hỏi & giới thiệu (20s)',
    promptHintVi: 'Nói tên, nghề nghiệp hoặc nơi sống trong 1–2 câu ngắn.',
  },
  {
    rungIndex: 2,
    durationLimitSec: 30,
    labelVi: 'Nấc 2 · Thói quen hằng ngày (30s)',
    promptHintVi: 'Kể bạn thường làm gì vào buổi sáng hoặc cuối tuần.',
  },
  {
    rungIndex: 3,
    durationLimitSec: 45,
    labelVi: 'Nấc 3 · Kể chuyện quá khứ (45s)',
    promptHintVi: 'Kể ngắn một trải nghiệm hoặc chuyến đi đáng nhớ gần đây.',
  },
  {
    rungIndex: 4,
    durationLimitSec: 60,
    labelVi: 'Nấc 4 · Ý kiến ngắn (60s)',
    promptHintVi: 'Nêu quan điểm và 1 lý do về thói quen học hoặc làm việc từ xa.',
  },
];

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

/** Creates an active 4-rung (`20s/30s/45s/60s`) Quick Placement session state (`TC-37`). */
export function createInitialPlacementState(language: LanguageCode): PlacementRuntimeState {
  return {
    status: 'active',
    language,
    rungs: PLACEMENT_RUNGS_SPEC,
    currentRungIndex: 0,
    turns: [],
    clips: [],
    activeSpeakingSec: 0,
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    transcriptDraft: '',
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
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    transcriptDraft: '',
  };
}

/**
 * Starts real microphone capture via `adapters.audio` for the active Quick Placement rung (`TC-37`).
 * Tracks genuine non-silent active speech via `ActiveSpeakingCalculator`, records 16kHz PCM via
 * `TurnWavRecorder`, enforces the rung duration cap (`20s/30s/45s/60s`), and surfaces `LL-AUD-*` errors.
 */
export async function startPlacementCaptureOps(set: StoreSet, get: StoreGet): Promise<void> {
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
    const initPromise = adapters.audio.initOnUserGesture();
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

  const { evaluatePlacementResponse } = await import('../core/scoring/PlacementEvaluator');
  const outcome = await evaluatePlacementResponse({
    language: params.state.language,
    targetProfile,
    turns: params.state.turns,
    skipped: params.skipped,
    activeSpeakingSec: params.state.activeSpeakingSec,
    clips: selectedClips,
    apiKey,
    modelId,
    restClient: fallbackRestClient,
  });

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
