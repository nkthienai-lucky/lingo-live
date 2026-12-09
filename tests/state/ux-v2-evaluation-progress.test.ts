import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { ApiKeyProfile, SessionRecord, TurnAudioBlob } from '../../src/core/storage/types';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { runEvaluatorAndPersist } from '../../src/state/evaluationRunner';
import {
  beginEvaluation,
  endEvaluation,
  getEvaluationSteps,
  requestQuickView,
  resetEvaluationProgressForTesting,
  setEvaluationPhase,
  useEvaluationProgressStore,
  type EvaluationPhase,
} from '../../src/state/evaluationProgressStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

const KEY: ApiKeyProfile = {
  id: 'k1',
  label: 'Primary',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: [],
  discoveredEvalModels: ['gemini-eval-a', 'gemini-eval-b'],
  discoveredTranslateModels: [],
  updatedAt: 1,
};

function makeAdapters() {
  const saveSessionWithAudio = vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 }));
  const adapters = {
    target: 'web',
    localDb: {
      saveSessionWithAudio,
      upsertMistakes: vi.fn(async () => undefined),
    },
    keyStorage: {
      getActiveKey: vi.fn(async () => ({ profile: KEY, rawApiKey: 'unit-test-key-0000' })),
    },
  } as unknown as PlatformAdapters;
  return { adapters, saveSessionWithAudio };
}

function makeSession(): SessionRecord {
  return {
    id: 'sess-progress',
    createdAt: 1000,
    updatedAt: 1000,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'gemini-live',
    scenarioId: 'sc-1',
    topicTitle: 'Coffee',
    activeSpeakingSec: 20,
    totalWordCount: 40,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'u1',
        speaker: 'user',
        text: 'I would like a coffee please.',
        durationSec: 5,
        hasAudioClip: true,
        timestampMs: 1001,
      },
    ],
  };
}

const WAV_BLOB: TurnAudioBlob = {
  id: 'sess-progress:u1',
  sessionId: 'sess-progress',
  turnId: 'u1',
  blob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }),
  sizeBytes: 64,
  createdAt: 1,
} as unknown as TurnAudioBlob;

const VALID_EVAL = {
  overallBand: '6.0',
  cefrEquivalent: 'B1',
  dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 6, maxScore: 9 }],
  audioPronunciationNotesVi: 'Tốt.',
  contextualFillerCount: 0,
  upgradeLadder: [],
  extractedMistakes: [],
  resolvedMistakeIds: [],
};

function baseParams(
  rest: GeminiRestClient,
  extra: { pendingClips?: Array<{ turnId: string; pcm16k: Int16Array }> } = {},
) {
  const { adapters, saveSessionWithAudio } = makeAdapters();
  return {
    saveSessionWithAudio,
    params: {
      set: useSessionStore.setState,
      get: useSessionStore.getState,
      seqAtStart: 0,
      getActiveSeq: () => 0,
      adapters,
      restClient: rest,
      baseSession: makeSession(),
      pendingClips: extra.pendingClips ?? [{ turnId: 'u1', pcm16k: new Int16Array(1600) }],
      wavBlobsToPersist: [WAV_BLOB],
      injectedMistakes: [],
      nowFn: () => 2000,
      isPartialExam: false,
    },
  };
}

describe('evaluationProgressStore (UX-DBF-16 real progress events)', () => {
  beforeEach(() => {
    resetEvaluationProgressForTesting();
  });

  it('starts idle and exposes the elapsed-clock origin once an evaluation begins', () => {
    expect(useEvaluationProgressStore.getState().active).toBe(false);
    const run = beginEvaluation(1_000);
    const state = useEvaluationProgressStore.getState();
    expect(state.active).toBe(true);
    expect(state.startedAtMs).toBe(1_000);
    expect(state.phase).toBe('preparing');
    expect(run.signal.aborted).toBe(false);
  });

  it('derives steps from phases and omits the audio step when there are 0 clips', () => {
    beginEvaluation(0);
    setEvaluationPhase('sending', { clipCount: 0, clipBytes: 0 });
    const textOnly = getEvaluationSteps(useEvaluationProgressStore.getState());
    expect(textOnly.map((s) => s.id)).toEqual(['prepare', 'send', 'score', 'save']);
    expect(textOnly.find((s) => s.id === 'prepare')).toMatchObject({ audio: false });
    expect(textOnly.map((s) => s.status)).toEqual(['done', 'active', 'pending', 'pending']);

    setEvaluationPhase('sending', { clipCount: 4, clipBytes: 2_100_000 });
    const withAudio = getEvaluationSteps(useEvaluationProgressStore.getState());
    expect(withAudio.find((s) => s.id === 'prepare')).toMatchObject({
      audio: true,
      clipCount: 4,
      clipBytes: 2_100_000,
    });
  });

  it('only advances forward and ignores a stale run ending a newer one', () => {
    const first = beginEvaluation(0);
    setEvaluationPhase('scoring');
    setEvaluationPhase('sending');
    expect(useEvaluationProgressStore.getState().phase).toBe('scoring');

    const second = beginEvaluation(5);
    endEvaluation(first.token);
    expect(useEvaluationProgressStore.getState().active).toBe(true);
    endEvaluation(second.token);
    expect(useEvaluationProgressStore.getState().active).toBe(false);
  });

  it('requestQuickView aborts the signal exactly while the request is in flight', () => {
    const run = beginEvaluation(0);
    expect(requestQuickView()).toBe(false);
    setEvaluationPhase('sending');
    expect(requestQuickView()).toBe(true);
    expect(run.signal.aborted).toBe(true);
    expect(useEvaluationProgressStore.getState().quickViewRequested).toBe(true);

    const next = beginEvaluation(10);
    setEvaluationPhase('scoring');
    expect(requestQuickView()).toBe(false);
    expect(next.signal.aborted).toBe(false);
  });
});

describe('runEvaluatorAndPersist progress, abort and BR-17 (UX-DBF-16)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports preparing -> sending -> scoring -> saving from real events, then clears', async () => {
    const seen: EvaluationPhase[] = [];
    const unsub = useEvaluationProgressStore.subscribe((s) => {
      if (s.active && seen[seen.length - 1] !== s.phase) {
        seen.push(s.phase);
      }
    });
    const rest = {
      evaluateJson: vi.fn(async () => VALID_EVAL),
    } as unknown as GeminiRestClient;
    const { params } = baseParams(rest);

    await runEvaluatorAndPersist(params);
    unsub();

    expect(seen).toEqual(['preparing', 'sending', 'scoring', 'saving']);
    expect(useEvaluationProgressStore.getState().active).toBe(false);
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.evaluationMode).toBe('multimodal_audio');
  });

  it('records clip count and size on the progress store before sending', async () => {
    let snapshot: { clipCount: number; clipBytes: number; phase: string } | null = null;
    const rest = {
      evaluateJson: vi.fn(async () => {
        const s = useEvaluationProgressStore.getState();
        snapshot = { clipCount: s.clipCount, clipBytes: s.clipBytes, phase: s.phase };
        return VALID_EVAL;
      }),
    } as unknown as GeminiRestClient;
    const { params } = baseParams(rest);
    await runEvaluatorAndPersist(params);
    expect(snapshot).toMatchObject({ phase: 'sending', clipCount: 1 });
    expect(snapshot!.clipBytes).toBeGreaterThan(0);
  });

  it('quick view aborts the request, builds a text fallback WITHOUT error and keeps the WAVs', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const rest = {
      evaluateJson: vi.fn(
        (p: { signal?: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            signals.push(p.signal);
            p.signal?.addEventListener('abort', () =>
              reject(
                createAppError('LL-EVAL-506', {
                  safeContext: { operation: 'evaluateJson', reason: 'aborted' },
                }),
              ),
            );
          }),
      ),
    } as unknown as GeminiRestClient;
    const { params, saveSessionWithAudio } = baseParams(rest);

    const run = runEvaluatorAndPersist(params);
    await vi.waitFor(() => expect(useEvaluationProgressStore.getState().phase).toBe('sending'));
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    expect(requestQuickView()).toBe(true);
    await run;

    expect(rest.evaluateJson).toHaveBeenCalledTimes(1); // no next-model fallback after a user abort
    expect(signals[0]?.aborted).toBe(true);
    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('Debrief');
    expect(state.error).toBeNull();
    expect(state.evaluationNotice).toBe('text_fallback');
    expect(state.activeSessionRecord?.evaluationMode).toBe('text_fallback');
    expect(state.activeSessionRecord?.evaluation?.isLocalPlaceholder).toBe(true);
    // BR-17: the WAV clips are persisted so the audio re-grade stays possible.
    expect(saveSessionWithAudio).toHaveBeenCalledTimes(1);
    expect((saveSessionWithAudio.mock.calls[0] as unknown[])[1]).toEqual([WAV_BLOB]);
    expect(useEvaluationProgressStore.getState().active).toBe(false);
  });

  it('a genuine evaluator failure still surfaces its error code (not treated as a quick view)', async () => {
    const rest = {
      evaluateJson: vi.fn(async () => {
        throw createAppError('LL-EVAL-503', { httpStatus: 429 });
      }),
    } as unknown as GeminiRestClient;
    const { params } = baseParams(rest);
    await runEvaluatorAndPersist(params);
    const state = useSessionStore.getState();
    expect(state.error?.code).toBe('LL-EVAL-503');
    expect(state.evaluationNotice).toBe('text_fallback');
    expect(state.activeSessionRecord?.evaluationMode).toBe('text_fallback');
  });

  it('a stale run (new session started) neither transitions nor leaves the progress store active', async () => {
    let seq = 0;
    const rest = {
      evaluateJson: vi.fn(async () => {
        seq = 1; // a new session bumps the runtime sequence mid-request
        return VALID_EVAL;
      }),
    } as unknown as GeminiRestClient;
    const { params, saveSessionWithAudio } = baseParams(rest);
    useSessionStore.setState({ sessionState: 'Evaluating' });
    await runEvaluatorAndPersist({ ...params, getActiveSeq: () => seq });
    expect(useSessionStore.getState().sessionState).toBe('Evaluating');
    expect(saveSessionWithAudio).not.toHaveBeenCalled();
    expect(useEvaluationProgressStore.getState().active).toBe(false);
  });
});
