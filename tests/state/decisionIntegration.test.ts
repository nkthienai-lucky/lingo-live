import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import type { LiveWsLike } from '../../src/core/gemini/LiveWsClient';
import type { DiscoveredModels, GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { cloneDefaultSettings } from '../../src/core/storage/settingsSync';
import type { ApiKeyProfile, SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { runEvaluatorAndPersist } from '../../src/state/evaluationRunner';
import {
  executePlacementEvaluation,
  createInitialPlacementState,
} from '../../src/state/placementRunner';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function makeAdaptersStub(apiKey: ApiKeyProfile): PlatformAdapters {
  const settings = {
    ...cloneDefaultSettings(),
    decisionModelId: 'gemini-decision-1',
    decisionEnabled: true,
  };
  const audio: AudioEngineAdapter = {
    requestPermission: vi.fn(async () => true),
    initOnUserGesture: vi.fn(async () => undefined),
    startCapture: vi.fn(async () => undefined),
    stopCapture: vi.fn(async () => undefined),
    setMicGate: vi.fn(),
    isMicGateOpen: vi.fn(() => false),
    getSampleRate: vi.fn(() => 16000),
    setPlaybackRate: vi.fn(),
    enqueuePlaybackPcm24k: vi.fn(),
    playStaticAudioUrl: vi.fn(async () => undefined),
    playWavBytes: vi.fn(async () => undefined),
    playPcm24kChunks: vi.fn(async () => undefined),
    flushPlayback: vi.fn(),
    isPlaying: vi.fn(() => false),
    onPlaybackDrained: vi.fn(() => () => undefined),
    onInterruption: vi.fn(() => () => undefined),
    onRouteChange: vi.fn(() => () => undefined),
    onError: vi.fn(() => () => undefined),
    dispose: vi.fn(async () => undefined),
  };

  return {
    target: 'web',
    audio,
    localDb: {
      open: vi.fn(async () => ({ mode: 'normal' as const })),
      getSettings: vi.fn(async () => settings),
      saveSettings: vi.fn(async () => undefined),
      saveSessionWithAudio: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
      listSessions: vi.fn(async () => []),
      getAudioBlob: vi.fn(async () => null),
      enforceAudioFifo: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
      listMistakes: vi.fn(async () => []),
      upsertMistakes: vi.fn(async () => undefined),
      listPhrasebook: vi.fn(async () => []),
      savePhrase: vi.fn(async () => undefined),
      listCustomScenarios: vi.fn(async () => []),
      saveCustomScenario: vi.fn(async () => undefined),
      importBackupSnapshot: vi.fn(async () => undefined),
      getChangesSince: vi.fn(async () => []),
      applySyncBatch: vi.fn(async () => ({ appliedCount: 0, lwwConflicts: 0 })),
    },
    keyStorage: {
      listKeys: vi.fn(async () => [apiKey]),
      getActiveKey: vi.fn(async () => ({
        profile: apiKey,
        rawApiKey: 'mock-decision-api-key-9999',
      })),
      saveKey: vi.fn(async () => undefined),
      setActiveKey: vi.fn(async () => undefined),
      deleteKey: vi.fn(async () => undefined),
      exportRawKeys: vi.fn(async () => []),
      importRawKeys: vi.fn(async () => undefined),
      saveLocalSecret: vi.fn(async () => undefined),
      getLocalSecret: vi.fn(async () => null),
      deleteLocalSecret: vi.fn(async () => undefined),
    },
    cloudSync: {
      syncDelta: vi.fn(async () => ({
        pushed: 0,
        pulled: 0,
        lwwConflicts: 0,
      })),
      testConnection: vi.fn(async () => ({ ok: true })),
      getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
    },
  };
}

class MockSocket implements LiveWsLike {
  binaryType: BinaryType = 'arraybuffer';
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  close = vi.fn();
  send = (data: string) => {
    this.sent.push(data);
  };
  emitMessage(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('Gemini Decision Deep Integration (Hybrid Eval, Stage Checklist & Placement)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    vi.restoreAllMocks();
  });

  it('addAndTestApiKey stores discoveredDecisionModels and enables Decision 1 settings cleanly', async () => {
    const keyProfile: ApiKeyProfile = {
      id: 'k1',
      label: 'Primary',
      apiKey: '',
      isActive: true,
      discoveredLiveModels: ['gemini-4-live'],
      discoveredEvalModels: ['gemini-4-hydrogen'],
      discoveredTranslateModels: ['gemini-4-live-translate'],
      discoveredDecisionModels: ['gemini-decision-1'],
      updatedAt: 100,
    };
    const adapters = makeAdaptersStub(keyProfile);
    const restStub: Partial<GeminiRestClient> = {
      discoverModels: vi.fn(async (): Promise<DiscoveredModels> => ({
        liveModels: ['gemini-4-live', 'gemini-3.8-live-extended-thinking'],
        evalModels: ['gemini-4-hydrogen', 'gemini-3.8-flash'],
        translateModels: ['gemini-4-live-translate'],
        decisionModels: ['gemini-decision-1'],
        recommendedLiveModel: 'gemini-4-live',
        recommendedEvalModel: 'gemini-4-hydrogen',
        recommendedTranslateModel: 'gemini-4-live-translate',
        recommendedDecisionModel: 'gemini-decision-1',
      })),
    };
    useAppStore.setState({
      adapters,
      restClient: restStub as GeminiRestClient,
      bootstrapped: true,
    });

    const res = await useAppStore.getState().addAndTestApiKey('Test', 'mock-raw-key-1234');
    expect(res.discovered.recommendedDecisionModel).toBe('gemini-decision-1');
    expect(useAppStore.getState().settings.decisionModelId).toBe('gemini-decision-1');
    expect(useAppStore.getState().settings.decisionEnabled).toBe(true);
  });

  it('runEvaluatorAndPersist merges parallel Gemini Decision 1 calibration & rescues text_fallback on Gemini 4 429', async () => {
    const keyProfile: ApiKeyProfile = {
      id: 'k1',
      label: 'Primary',
      apiKey: '',
      isActive: true,
      discoveredLiveModels: ['gemini-4-live'],
      discoveredEvalModels: ['gemini-4-hydrogen'],
      discoveredDecisionModels: ['gemini-decision-1'],
      updatedAt: 100,
    };
    const adapters = makeAdaptersStub(keyProfile);

    useAppStore.setState({
      adapters,
      apiKeys: [keyProfile],
      activeKeyId: 'k1',
      settings: {
        ...cloneDefaultSettings(),
        evaluatorModelId: 'gemini-4-hydrogen',
        decisionModelId: 'gemini-decision-1',
        decisionEnabled: true,
      },
      mistakes: [
        {
          id: 'mistake-existing-1',
          language: 'en',
          category: 'grammar_tense',
          patternSummary: 'Use past tense yesterday',
          userUtterance: 'I go yesterday',
          correctedUtterance: 'I went yesterday',
          explanationVi: 'Thì quá khứ đơn',
          occurrences: 1,
          resolvedCount: 0,
          status: 'open',
          lastSeenAt: 1,
          updatedAt: 1,
        },
      ],
    });

    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          answers: {
            cefr_level: {
              type: 'choice',
              choice: 'B2',
              probabilities: { A2: 0.05, B1: 0.15, B2: 0.78, C1: 0.02 },
              confidence: 0.78,
            },
            rubric_fluency: {
              type: 'score',
              score: 3.4,
              probabilities: { '3': 0.6, '4': 0.4 },
              confidence: 0.6,
            },
            rubric_pronunciation: {
              type: 'score',
              score: 3.2,
              probabilities: { '3': 0.8, '4': 0.2 },
              confidence: 0.8,
            },
            rubric_grammar_vocab: {
              type: 'score',
              score: 3.0,
              probabilities: { '3': 1 },
              confidence: 1,
            },
            rubric_task_completion: {
              type: 'score',
              score: 3.6,
              probabilities: { '3': 0.4, '4': 0.6 },
              confidence: 0.6,
            },
            mistake_resolved_0: { type: 'noul', noul: 0.92, confidence: 0.92 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const restFails: Partial<GeminiRestClient> = {
      evaluateJson: vi.fn(async () => {
        throw new Error('429 overloaded');
      }),
    };

    const baseSession: SessionRecord = {
      id: 'sess-dec-rescue',
      createdAt: 1000,
      updatedAt: 1000,
      endedAt: 1010,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'sc-1',
      topicTitle: 'Coffee Order',
      activeSpeakingSec: 12,
      totalWordCount: 35,
      speedMetric: 110,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: ['mistake-existing-1'],
      turns: [
        {
          id: 'u1',
          speaker: 'user',
          text: 'I went there yesterday and ordered iced coffee.',
          durationSec: 5,
          hasAudioClip: true,
          timestampMs: 1001,
        },
      ],
    };

    await runEvaluatorAndPersist({
      set: useSessionStore.setState,
      get: useSessionStore.getState,
      seqAtStart: 0,
      getActiveSeq: () => 0,
      adapters,
      restClient: restFails as GeminiRestClient,
      baseSession,
      pendingClips: [{ turnId: 'u1', pcm16k: new Int16Array(1600) }],
      wavBlobsToPersist: [],
      injectedMistakes: [useAppStore.getState().mistakes[0]!],
      nowFn: () => 2000,
      isPartialExam: false,
    });

    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('Debrief');
    expect(state.activeSessionRecord?.evaluationMode).toBe('text_fallback');
    expect(state.activeSessionRecord?.evaluation?.cefrEquivalent).toBe('B2');
    expect(state.activeSessionRecord?.evaluation?.overallBand).toBe('B2');
    expect(state.activeSessionRecord?.evaluation?.resolvedMistakeIds).toContain(
      'mistake-existing-1',
    );
    expect(state.activeSessionRecord?.evaluation?.decisionCalibration).toMatchObject({
      modelUsed: 'gemini-decision-1',
      calibratedCefr: 'B2',
    });
  });

  it('auto-checks Stage ObjectiveChecklist items via Gemini Decision 1 after turn_complete', async () => {
    const keyProfile: ApiKeyProfile = {
      id: 'k1',
      label: 'Primary',
      apiKey: '',
      isActive: true,
      discoveredLiveModels: ['gemini-4-live'],
      discoveredEvalModels: ['gemini-4-hydrogen'],
      discoveredDecisionModels: ['gemini-decision-1'],
      updatedAt: 100,
    };
    const adapters = makeAdaptersStub(keyProfile);
    useAppStore.setState({
      adapters,
      isSecureContext: true,
      apiKeys: [keyProfile],
      activeKeyId: 'k1',
      settings: {
        ...cloneDefaultSettings(),
        liveModelId: 'gemini-4-live',
        evaluatorModelId: 'gemini-4-hydrogen',
        decisionModelId: 'gemini-decision-1',
        decisionEnabled: true,
      },
      scenariosByKey: {
        'en:everyday': [
          {
            id: 'sc-obj',
            language: 'en',
            track: 'everyday',
            minBand: 'A2',
            maxBand: 'B2',
            titleVi: 'Đặt cà phê',
            aiPersona: 'Barista',
            openingPrompt: 'Hello!',
            objectiveChecklist: ['Chọn loại cà phê', 'Yêu cầu ít đường'],
            warmupPhrases: [],
            templates: [],
            staticHints: ['Nêu đồ uống rõ ràng'],
          },
        ],
      },
      selectedScenarioId: 'sc-obj',
    });

    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          answers: {
            obj_0: { type: 'noul', noul: 0.94, confidence: 0.94 },
            obj_1: { type: 'noul', noul: 0.35, confidence: 0.65 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    let sock: MockSocket | null = null;
    await useSessionStore.getState().startSession({
      wsFactory: () => {
        sock = new MockSocket();
        queueMicrotask(() => sock?.onopen?.());
        return sock;
      },
    });
    sock!.emitMessage({ setupComplete: {} });
    await flushMicrotasks();

    sock!.emitMessage({
      serverContent: {
        inputTranscription: { text: 'I would like an iced latte please.' },
      },
    });
    sock!.emitMessage({
      serverContent: {
        modelTurn: { parts: [{ text: 'Sure, iced latte!' }] },
        turnComplete: true,
      },
    });

    await vi.waitFor(() => {
      expect(useSessionStore.getState().checkedObjectives[0]).toBe(true);
    });
    expect(useSessionStore.getState().checkedObjectives[1]).toBe(false);
    expect(useSessionStore.getState().autoCheckedObjectives[0]?.confidence).toBeCloseTo(0.94);

    await useSessionStore.getState().endSession();
  });

  it('calibrates Quick Placement output using parallel Gemini Decision 1 choice probabilities', async () => {
    const keyProfile: ApiKeyProfile = {
      id: 'k1',
      label: 'Primary',
      apiKey: '',
      isActive: true,
      discoveredLiveModels: ['gemini-4-live'],
      discoveredEvalModels: ['gemini-4-hydrogen'],
      discoveredDecisionModels: ['gemini-decision-1'],
      updatedAt: 100,
    };
    const adapters = makeAdaptersStub(keyProfile);
    useAppStore.setState({
      adapters,
      apiKeys: [keyProfile],
      activeKeyId: 'k1',
      settings: {
        ...cloneDefaultSettings(),
        evaluatorModelId: 'gemini-4-hydrogen',
        decisionModelId: 'gemini-decision-1',
        decisionEnabled: true,
      },
    });

    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          answers: {
            cefr_level: {
              type: 'choice',
              choice: 'B1',
              probabilities: { B1: 0.84, A2: 0.16 },
              confidence: 0.84,
            },
            intelligible_speech: { type: 'noul', noul: 0.96, confidence: 0.96 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const restClient: Pick<GeminiRestClient, 'evaluateJson'> = {
      evaluateJson: vi.fn(async () => ({
        recommendedLevel: 'A2',
        rationaleVi: 'Nói khá ổn.',
      })) as unknown as GeminiRestClient['evaluateJson'],
    };

    const pState = {
      ...createInitialPlacementState('en'),
      activeSpeakingSec: 12,
      turns: [
        {
          rungIndex: 1 as const,
          durationLimitSec: 20 as const,
          transcript: 'Hi, I am Nam from Hanoi.',
          activeSpeakingSec: 6,
        },
        {
          rungIndex: 2 as const,
          durationLimitSec: 30 as const,
          transcript: 'Every morning I review backend systems.',
          activeSpeakingSec: 6,
        },
      ],
    };

    const { outcome } = await executePlacementEvaluation({
      state: pState,
      skipped: false,
      restClient,
    });

    expect(outcome.recommendedLevel).toBe('B1+');
    expect(outcome.recommendedBand).toBe('B1');
    expect(outcome.rationaleVi).toContain('Gemini Decision 1 hiệu chuẩn: B1 · 84% tin cậy');
  });
});
