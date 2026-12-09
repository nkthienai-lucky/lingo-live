import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AudioCaptureChunk,
  AudioEngineAdapter,
  AudioInterruptionType,
  AudioRoute,
} from '../../src/core/audio/AudioEngineAdapter';
import { encodePcm16kToWav, pcm16ToBase64, wavBytesToBlob } from '../../src/core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../../src/core/errors/AppError';
import type { LiveWsLike, WebSocketFactory } from '../../src/core/gemini/LiveWsClient';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import type {
  CloudSyncAdapter,
  LocalDbAdapter,
  PlatformAdapters,
  SecureKeyStorageAdapter,
} from '../../src/core/storage/ports';
import type {
  ApiKeyProfile,
  AppSettings,
  EvaluationResult,
  MistakeEntry,
  PackManifest,
  ScenarioPack,
  SessionRecord,
  TurnAudioBlob,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { shouldMicGateBeOpen } from '../../src/state/sessionStateOps';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { useStageShortcuts, usesSpacePttControl } from '../../src/ui/hooks/useStageShortcuts';
import { formatTrainingModeLabel } from '../../src/ui/utils/languageHelpers';

class FakeLiveWs implements LiveWsLike {
  binaryType = 'arraybuffer';
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  readonly sentPayloads: Array<Record<string, unknown>> = [];
  readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    this.sentPayloads.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code = 1000, reason = ''): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }

  emitServerJson(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

interface MockAudioHarness {
  adapter: AudioEngineAdapter;
  emitCaptureChunk: (chunk: AudioCaptureChunk) => void;
  triggerDrained: () => void;
  setPlaying: (playing: boolean) => void;
  enqueueCalls: string[];
  playbackRateCalls: Array<0.85 | 1.0>;
  micGateCalls: boolean[];
}

function makeMockAudioHarness(): MockAudioHarness {
  let gateOpen = false;
  let playing = false;
  let captureCb: ((chunk: AudioCaptureChunk) => void) | null = null;
  const drainedListeners = new Set<() => void>();
  const errorListeners = new Set<(err: LingoAppError) => void>();
  const interruptionListeners = new Set<(type: AudioInterruptionType) => void>();
  const routeListeners = new Set<(route: AudioRoute) => void>();

  const harness: MockAudioHarness = {
    enqueueCalls: [],
    playbackRateCalls: [],
    micGateCalls: [],
    emitCaptureChunk(chunk) {
      captureCb?.(chunk);
    },
    triggerDrained() {
      playing = false;
      for (const cb of drainedListeners) {
        cb();
      }
    },
    setPlaying(next) {
      playing = next;
    },
    adapter: {
      requestPermission: vi.fn(async () => true),
      initOnUserGesture: vi.fn(async () => undefined),
      startCapture: vi.fn(async (cb) => {
        captureCb = cb;
      }),
      stopCapture: vi.fn(async () => {
        captureCb = null;
      }),
      setMicGate: vi.fn((open: boolean) => {
        gateOpen = open;
        harness.micGateCalls.push(open);
      }),
      isMicGateOpen: vi.fn(() => gateOpen),
      getSampleRate: vi.fn(() => 48000),
      setPlaybackRate: vi.fn((rate: 0.85 | 1.0) => {
        harness.playbackRateCalls.push(rate);
      }),
      enqueuePlaybackPcm24k: vi.fn((b64: string) => {
        harness.enqueueCalls.push(b64);
      }),
      playStaticAudioUrl: vi.fn(async () => undefined),
      playWavBytes: vi.fn(async () => undefined),
      playPcm24kChunks: vi.fn(async () => undefined),
      flushPlayback: vi.fn(() => {
        playing = false;
      }),
      isPlaying: vi.fn(() => playing),
      onPlaybackDrained: vi.fn((cb) => {
        drainedListeners.add(cb);
        return () => drainedListeners.delete(cb);
      }),
      onInterruption: vi.fn((cb) => {
        interruptionListeners.add(cb);
        return () => interruptionListeners.delete(cb);
      }),
      onRouteChange: vi.fn((cb) => {
        routeListeners.add(cb);
        return () => routeListeners.delete(cb);
      }),
      onError: vi.fn((cb) => {
        errorListeners.add(cb);
        return () => errorListeners.delete(cb);
      }),
      dispose: vi.fn(async () => undefined),
    },
  };
  return harness;
}

function makeSpeechChunk(samplesCount = 1600, amplitude = 8000): AudioCaptureChunk {
  const pcm16k = new Int16Array(samplesCount);
  pcm16k.fill(amplitude);
  return {
    pcm16k,
    pcm16kBase64: pcm16ToBase64(pcm16k),
    rmsEnergy: 0.25,
  };
}

function makeDefaultSettings(overrides?: Partial<AppSettings>): AppSettings {
  return {
    id: 'default',
    liveModelId: 'gemini-4-live',
    evaluatorModelId: 'gemini-3.6-flash',
    translateModelId: 'gemini-4-live-translate',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    voiceByLanguage: {},
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    syncCursor: null,
    lastSyncedAt: null,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeCatalogCompiledScenario(id = 'en-a1-001'): ScenarioPack {
  return {
    id,
    language: 'en',
    track: 'beginner',
    minBand: 'A1',
    maxBand: 'A1',
    titleVi: 'Đặt cà phê buổi sáng',
    aiPersona: 'Friendly barista',
    openingPrompt: 'Hi, what can I get for you?',
    objectiveChecklist: ['Order a coffee', 'Pick a size', 'Confirm price'],
    warmupPhrases: [],
    templates: [],
    staticHints: ['Speak slowly'],
    catalogMeta: {
      id,
      num: 1,
      language: 'en',
      level: 'A1',
      domain: 'food_shopping',
      titleVi: 'Đặt cà phê buổi sáng',
      setting: 'Local coffee shop',
      userRole: 'Khách hàng',
      aiRole: 'Barista',
      goalVi: 'Gọi món và xác nhận kích cỡ',
      twists: ['Hết sữa tươi', 'Máy thẻ bị lỗi', 'Đổi sang mang đi'],
      starterSentences: [
        'Could I have an iced latte?',
        'Medium size please.',
        'How much is that in total?',
      ],
    },
  };
}

function makeEvalResult(overrides?: Partial<EvaluationResult>): EvaluationResult {
  return {
    overallBand: 'B1',
    cefrEquivalent: 'B1',
    dimensions: [
      { key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 },
      { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
      { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 10 },
      { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 10 },
    ],
    audioPronunciationNotesVi: 'Tốt.',
    contextualFillerCount: 0,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
    ...overrides,
  };
}

function setupHarness(opts?: {
  settings?: Partial<AppSettings>;
  mistakes?: MistakeEntry[];
  evalImpl?: (req: { promptText: string }) => Promise<unknown>;
}) {
  const audio = makeMockAudioHarness();
  const sockets: FakeLiveWs[] = [];
  const wsFactory: WebSocketFactory = (url) => {
    const ws = new FakeLiveWs(url);
    sockets.push(ws);
    return ws;
  };
  let savedSettings = makeDefaultSettings(opts?.settings);
  let savedMistakes = [...(opts?.mistakes ?? [])];
  const savedSessions: SessionRecord[] = [];
  const storedBlobs = new Map<string, TurnAudioBlob>();

  const defaultProfile: ApiKeyProfile = {
    id: 'k1',
    label: 'Primary',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-hydrogen', 'gemini-3.6-flash'],
    discoveredTranslateModels: ['gemini-4-live-translate'],
    updatedAt: 1000,
  };

  const restClient = {
    discoverModels: vi.fn(),
    evaluateJson: vi.fn(opts?.evalImpl ?? (async () => makeEvalResult())),
  } as unknown as GeminiRestClient;

  const packLoader: PackLoader = {
    loadManifest: vi.fn(async (): Promise<PackManifest> => ({
      version: 1,
      scenarios: [],
      exams: [],
    })),
    loadScenarioPackFile: vi.fn(async () => [makeCatalogCompiledScenario()]),
    loadExamPack: vi.fn(),
    loadImageAsBase64: vi.fn(),
    clearCache: vi.fn(),
  };

  const localDb: LocalDbAdapter = {
    open: vi.fn(async () => ({ mode: 'normal' as const })),
    getSettings: vi.fn(async () => savedSettings),
    saveSettings: vi.fn(async (next) => {
      savedSettings = next;
    }),
    saveSessionWithAudio: vi.fn(async (session, blobs) => {
      savedSessions.push(session);
      for (const b of blobs) storedBlobs.set(b.id, b);
      return { evictedCount: 0, freedBytes: 0 };
    }),
    listSessions: vi.fn(async () => savedSessions),
    getAudioBlob: vi.fn(async (id) => storedBlobs.get(id) ?? null),
    enforceAudioFifo: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
    listMistakes: vi.fn(async () => savedMistakes),
    upsertMistakes: vi.fn(async (entries) => {
      savedMistakes = entries;
    }),
    listPhrasebook: vi.fn(async () => []),
    savePhrase: vi.fn(async () => undefined),
    listCustomScenarios: vi.fn(async () => []),
    saveCustomScenario: vi.fn(async () => undefined),
    getChangesSince: vi.fn(async () => []),
    applySyncBatch: vi.fn(async () => ({ appliedCount: 0, lwwConflicts: 0 })),
    importBackupSnapshot: vi.fn(async () => undefined),
  };

  const keyStorage: SecureKeyStorageAdapter = {
    saveKey: vi.fn(async () => undefined),
    getActiveKey: vi.fn(async () => ({
      profile: defaultProfile,
      rawApiKey: 'AIzaSyMOCK_M4_TEST_KEY',
    })),
    listKeys: vi.fn(async () => [defaultProfile]),
    setActiveKey: vi.fn(async () => undefined),
    deleteKey: vi.fn(async () => undefined),
    exportRawKeys: vi.fn(async () => []),
    importRawKeys: vi.fn(async () => undefined),
    saveLocalSecret: vi.fn(async () => undefined),
    getLocalSecret: vi.fn(async () => null),
    deleteLocalSecret: vi.fn(async () => undefined),
  };

  const cloudSync: CloudSyncAdapter = {
    syncDelta: vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 })),
    testConnection: vi.fn(async () => ({ ok: true })),
    getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
  };

  const adapters: PlatformAdapters = {
    target: 'web',
    localDb,
    keyStorage,
    audio: audio.adapter,
    cloudSync,
  };

  useAppStore.setState({
    adapters,
    restClient,
    packLoader,
    settings: savedSettings,
    apiKeys: [defaultProfile],
    activeKeyId: defaultProfile.id,
    mistakes: savedMistakes,
    isSecureContext: true,
    scenariosByKey: { 'en:everyday': [makeCatalogCompiledScenario()] },
  });

  return { audio, sockets, wsFactory, restClient, localDb, savedSessions };
}

async function flushMicrotasks(): Promise<void> {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 12; i += 1) {
    await Promise.resolve();
  }
}

describe('M4 Runners, [CRIT-1] VAD/PTT Gating, [CRIT-4] Retry Drill & [HIGH-3] Multi-Clip Eval', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
  });

  afterEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs Reflex mode: measures reaction latency, handles timeout without cutting active speaker, suppresses SilenceNudge, and persists reflexMetrics', async () => {
    await import('../../src/state/runners/reflexRunner');
    vi.useFakeTimers();
    let now = 10_000;
    const h = setupHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'reflex',
      targetBand: 'B1',
      reflexTurnTimeLimitSec: 8,
      scenario: makeCatalogCompiledScenario(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
      nowFn: () => now,
    });

    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().reflexState?.turnTimeLimitSec).toBe(8);

    // AI finishes a question -> countdown starts when Ready:Listening is reached
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        outputTranscription: { text: 'What did you have for breakfast?' },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    expect(useSessionStore.getState().readySubState).toBe('Listening');
    expect(useSessionStore.getState().reflexState?.turnStartedAtMs).toBe(10_000);

    // User responds after 2,000ms (< 8s) with >= 2 active frames -> recorded as on-time!
    now = 12_000;
    await vi.advanceTimersByTimeAsync(2_000);
    h.audio.emitCaptureChunk(makeSpeechChunk());
    h.audio.emitCaptureChunk(makeSpeechChunk());
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'I had toast and coffee.' } },
    });

    expect(useSessionStore.getState().reflexState).toMatchObject({
      totalTurns: 1,
      onTimeTurns: 1,
      lateWarning: false,
    });

    // End user speech -> WaitingAI; SilenceNudge MUST stay suppressed even after 6 seconds!
    await vi.advanceTimersByTimeAsync(7_000);
    expect(useSessionStore.getState().readySubState).not.toBe('SilenceNudge');

    // Change limit to 12s and verify next AI turn expires at 0s with lateWarning: true
    useSessionStore.getState().setReflexTimeLimit(12);
    expect(useSessionStore.getState().reflexState?.turnTimeLimitSec).toBe(12);

    now = 20_000;
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        outputTranscription: { text: 'Where are you going next?' },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    await vi.advanceTimersByTimeAsync(12_000);

    expect(useSessionStore.getState().reflexState?.remainingSec).toBe(0);
    expect(useSessionStore.getState().reflexState?.lateWarning).toBe(true);
    // Timeout prompt sent because user was silent
    expect(
      ws.sentPayloads.some(
        (p) =>
          typeof p.clientContent === 'object' &&
          JSON.stringify(p.clientContent).includes('Reflex timer expired'),
      ),
    ).toBe(true);

    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.reflexMetrics).toMatchObject({
      turnTimeLimitSec: 12,
      totalTurns: 1,
      onTimeTurns: 1,
    });
  });

  it('[CRIT-1][HIGH-3] runs Pronunciation mode in hands_free: forces disableAutoVad PTT gating, stamps targetPromptText, keeps up to 8 clips, and merges Evaluator sentence results', async () => {
    await import('../../src/state/runners/pronunciationRunner');
    vi.useFakeTimers();
    const sentences = Array.from({ length: 8 }, (_, idx) => `Practice sentence ${idx + 1}.`);
    const h = setupHarness({
      settings: { micMode: 'hands_free' },
      evalImpl: async () =>
        makeEvalResult({
          pronunciationSentenceResults: sentences.map((promptText, idx) => ({
            promptText,
            passed: idx !== 1,
            attempts: idx === 0 ? 2 : 1,
            feedbackVi: idx === 1 ? 'Chú ý âm cuối.' : 'Chuẩn.',
          })),
        }),
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'pronunciation',
      targetBand: 'B1',
      targetSentences: sentences,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0]!;
    ws.open();
    const setupPayload = ws.sentPayloads[0]?.setup as {
      realtimeInputConfig?: { automaticActivityDetection?: { disabled?: boolean } };
    };
    expect(setupPayload.realtimeInputConfig?.automaticActivityDetection?.disabled).toBe(true);

    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Model audio phase locks mic even under hands_free
    expect(useSessionStore.getState().pronunciationState?.phase).toBe('model_audio');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    // toggleHandsFreePause must be blocked in pronunciation
    useSessionStore.getState().toggleHandsFreePause();
    expect(useSessionStore.getState().isMicPaused).toBe(false);

    // Spacebar must NOT open mic during model_audio
    const { unmount } = renderHook(() =>
      useStageShortcuts({
        hasBlockingDialog: false,
        isHintOpen: false,
        onToggleHint: vi.fn(),
        onCloseActiveModal: vi.fn(),
        onRequestEndSession: vi.fn(),
      }),
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    expect(useSessionStore.getState().isPttPressed).toBe(false);

    // AI finishes reading sentence 0 -> phase moves to user_speak, mic STILL locked until PTT
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    expect(useSessionStore.getState().pronunciationState?.phase).toBe('user_speak');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Drill all 8 sentences (with 2 attempts on sentence 0) using Spacebar / PTT
    for (let idx = 0; idx < 8; idx += 1) {
      const attemptsForSentence = idx === 0 ? 2 : 1;
      for (let attempt = 0; attempt < attemptsForSentence; attempt += 1) {
        if (attempt > 0) {
          useSessionStore.getState().retryCurrentPronunciationSentence();
          expect(useSessionStore.getState().pronunciationState?.phase).toBe('user_speak');
        }
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
        expect(useSessionStore.getState().isPttPressed).toBe(true);
        expect(h.audio.adapter.isMicGateOpen()).toBe(true);

        h.audio.emitCaptureChunk(makeSpeechChunk(1600, 7000 + attempt * 500));
        ws.emitServerJson({
          serverContent: { inputTranscription: { text: `Practice sentence ${idx + 1}.` } },
        });
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' }));
        expect(useSessionStore.getState().isPttPressed).toBe(false);
        expect(h.audio.adapter.isMicGateOpen()).toBe(false);
        expect(useSessionStore.getState().pronunciationState?.phase).toBe('ai_feedback');

        // Verify TurnRecord.targetPromptText stamped to exact sentence
        const userTurns = useSessionStore.getState().turns.filter((t) => t.speaker === 'user');
        expect(userTurns[userTurns.length - 1]?.targetPromptText).toBe(sentences[idx]);

        // AI gives 1 focused tip
        ws.emitServerJson({
          serverContent: {
            outputTranscription: { text: 'Focus on final consonant.' },
            turnComplete: true,
          },
        });
        await vi.advanceTimersByTimeAsync(160);
      }

      if (idx < 7) {
        useSessionStore.getState().nextPronunciationSentence();
        ws.emitServerJson({
          serverContent: {
            modelTurn: {
              parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }],
            },
            turnComplete: true,
          },
        });
        await vi.advanceTimersByTimeAsync(160);
      } else {
        useSessionStore.getState().nextPronunciationSentence();
      }
    }

    unmount();
    expect(useSessionStore.getState().pronunciationState?.phase).toBe('done');

    // End session -> Evaluator MUST receive 8 clips (latest per sentence) and merge results
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(vi.mocked(h.restClient.evaluateJson)).toHaveBeenCalledTimes(1);
    const evalCall = vi.mocked(h.restClient.evaluateJson).mock.calls[0]?.[0];
    expect(evalCall?.clips).toHaveLength(8);
    expect(evalCall?.promptText).toContain('Practice sentence 8.');

    const pronMetrics = useSessionStore.getState().activeSessionRecord?.pronunciationMetrics;
    expect(pronMetrics?.totalSentences).toBe(8);
    expect(pronMetrics?.passedCount).toBe(7);
    expect(pronMetrics?.sentences[0]?.attempts).toBe(2);
    expect(pronMetrics?.sentences[1]?.passed).toBe(false);
    expect(pronMetrics?.sentences[1]?.feedbackVi).toBe('Chú ý âm cuối.');
  });

  it('[CRIT-1] runs Retell 3-phase flow in hands_free with single WS connection, static offline fallback, and phase-gated mic', async () => {
    await import('../../src/state/runners/retellRunner');
    vi.useFakeTimers();
    // Simulate REST 429 on passage generation, then normal evaluation at Debrief
    const h = setupHarness({
      settings: { micMode: 'hands_free' },
      evalImpl: vi.fn(async (req) => {
        if (req.promptText.includes('Listen & Retell')) {
          throw createAppError('LL-EVAL-503', { httpStatus: 429 });
        }
        return makeEvalResult({
          retellKeyPointsCovered: {
            covered: 3,
            total: 4,
            missedPointsVi: ['Đến muộn 5 phút'],
          },
        });
      }),
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    // Zero WS reconnects: only 1 WS created across all 3 phases
    expect(h.sockets).toHaveLength(1);
    const ws = h.sockets[0]!;
    ws.open();
    const setupPayload = ws.sentPayloads[0]?.setup as {
      realtimeInputConfig?: { automaticActivityDetection?: { disabled?: boolean } };
    };
    expect(setupPayload.realtimeInputConfig?.automaticActivityDetection?.disabled).toBe(true);

    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Phase 1: listen_story — fallback static passage loaded, <read_aloud> sent, mic locked false
    const retellState1 = useSessionStore.getState().retellState;
    expect(retellState1?.phase).toBe('listen_story');
    expect(retellState1?.fallbackUsed).toBe(true);
    expect(retellState1?.passage.keyPoints.length).toBeGreaterThanOrEqual(3);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(
      ws.sentPayloads.some(
        (p) =>
          typeof p.clientContent === 'object' &&
          JSON.stringify(p.clientContent).includes('<read_aloud>'),
      ),
    ).toBe(true);

    // AI reads story
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Replay story at 0.85x works from cached chunks
    useSessionStore.getState().replayRetellStory(0.85);
    expect(h.audio.playbackRateCalls).toContain(0.85);
    h.audio.triggerDrained();

    // Phase 2: user_retell — startRetellSpeaking unlocks mic + sends activityStart
    useSessionStore.getState().startRetellSpeaking();
    expect(useSessionStore.getState().retellState?.phase).toBe('user_retell');
    expect(useSessionStore.getState().retellState?.isSpeakingRetell).toBe(true);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(
      ws.sentPayloads.some(
        (p) =>
          typeof p.realtimeInput === 'object' &&
          'activityStart' in (p.realtimeInput as Record<string, unknown>),
      ),
    ).toBe(true);

    // Accidental AI audio during continuous retell must be suppressed
    const enqueueBefore = h.audio.enqueueCalls.length;
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'BBBB' } }] },
      },
    });
    expect(h.audio.enqueueCalls.length).toBe(enqueueBefore);

    // Continuous capture chunks must NOT trigger auto-VAD turn end
    h.audio.emitCaptureChunk(makeSpeechChunk());
    await vi.advanceTimersByTimeAsync(3_000);
    expect(useSessionStore.getState().retellState?.phase).toBe('user_retell');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'Minh woke up late and took a bus.' } },
    });

    // finishRetellSpeaking locks mic + sends activityEnd -> moves to Phase 3 (qa)
    useSessionStore.getState().finishRetellSpeaking();
    expect(useSessionStore.getState().retellState?.phase).toBe('qa');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Unpressed PTT in retell qa must ignore spurious interim_input_transcript
    ws.emitServerJson({
      serverContent: { interimInputTranscription: { text: 'accidental noise' } },
    });
    expect(useSessionStore.getState().interimUserText).toBe('');
    expect(useSessionStore.getState().readySubState).not.toBe('UserSpeaking');
    expect(
      ws.sentPayloads.some(
        (p) =>
          typeof p.realtimeInput === 'object' &&
          'activityEnd' in (p.realtimeInput as Record<string, unknown>),
      ),
    ).toBe(true);

    // AI asks Q1
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        outputTranscription: { text: 'Why did Minh take the bus?' },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    // Still locked in qa until user presses PTT!
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Phase 3 PTT Q&A
    useSessionStore.getState().setPttPressed(true);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    h.audio.emitCaptureChunk(makeSpeechChunk());
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'Because the train already left.' } },
    });
    useSessionStore.getState().setPttPressed(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(useSessionStore.getState().retellState?.qaTurnsCompleted).toBe(1);

    // Still only 1 WS connection!
    expect(h.sockets).toHaveLength(1);

    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(
      useSessionStore.getState().activeSessionRecord?.evaluation?.retellKeyPointsCovered,
    ).toEqual({
      covered: 3,
      total: 4,
      missedPointsVi: ['Đến muộn 5 phút'],
    });
  });

  it('[CRIT-4] Retry Drill bypasses top-2 truncation, applies BR-19 resolution, and auto-marks completedSituationIds when activeSpeakingSec >= 30', async () => {
    const mistakes: MistakeEntry[] = [
      {
        id: 'm-top-non-target-1',
        language: 'en',
        category: 'word_choice',
        patternSummary: 'Non-target frequent 1',
        userUtterance: 'a',
        correctedUtterance: 'b',
        explanationVi: 'c',
        occurrences: 99,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'm-top-non-target-2',
        language: 'en',
        category: 'word_choice',
        patternSummary: 'Non-target frequent 2',
        userUtterance: 'a',
        correctedUtterance: 'b',
        explanationVi: 'c',
        occurrences: 88,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'm-retry-1',
        language: 'en',
        category: 'ending_sound',
        patternSummary: 'Targeted ending -ed',
        userUtterance: 'I walk home',
        correctedUtterance: 'I walked home',
        explanationVi: 'Dùng quá khứ.',
        occurrences: 1,
        resolvedCount: 2,
        status: 'open',
        lastSeenAt: 900,
        updatedAt: 900,
      },
      {
        id: 'm-retry-2',
        language: 'en',
        category: 'grammar_tense',
        patternSummary: 'Targeted present perfect',
        userUtterance: 'I am here since 2020',
        correctedUtterance: 'I have been here since 2020',
        explanationVi: 'Dùng thì hiện tại hoàn thành.',
        occurrences: 1,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 900,
        updatedAt: 900,
      },
      {
        id: 'm-retry-3',
        language: 'en',
        category: 'particle',
        patternSummary: 'Targeted preposition at',
        userUtterance: 'arrive to station',
        correctedUtterance: 'arrive at the station',
        explanationVi: 'Dùng arrive at.',
        occurrences: 1,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 900,
        updatedAt: 900,
      },
    ];

    const h = setupHarness({
      mistakes,
      evalImpl: async () =>
        makeEvalResult({
          resolvedMistakeIds: ['m-retry-1'],
        }),
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'coach',
      targetBand: 'B1',
      scenario: makeCatalogCompiledScenario('en-a1-001'),
      situationId: 'en-a1-001',
      twistApplied: 'Hết sữa tươi',
      targetMistakeIds: ['m-retry-1', 'm-retry-2', 'm-retry-3'],
      targetSentences: ['I walked home yesterday.', 'I have been here since 2020.'],
      aiPartnerOverrides: {
        correctionIntensity: 'strict',
        aiPaceStyle: 'slow_clear',
        personaMood: 'skeptical',
      },
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0]!;
    ws.open();
    const setupInstruction =
      (
        ws.sentPayloads[0]?.setup as {
          systemInstruction?: { parts?: Array<{ text?: string }> };
        }
      )?.systemInstruction?.parts?.[0]?.text ?? '';

    expect(setupInstruction).toContain('Targeted ending -ed');
    expect(setupInstruction).toContain('Targeted present perfect');
    expect(setupInstruction).toContain('Targeted preposition at');
    expect(setupInstruction).not.toContain('Non-target frequent 1');
    expect(setupInstruction).toContain('I walked home yesterday.');
    expect(setupInstruction).toContain('Correction Intensity (strict)');
    // UX-BM-03: the store forwards the (default `light`) correction level; Coach = elicitation.
    expect(setupInstruction).toContain('[Correction Policy]');
    expect(setupInstruction).toMatch(/retry it ONCE/i);
    expect(setupInstruction).toContain('Speaking Pace (slow_clear)');
    expect(setupInstruction).toContain('Partner Mood (skeptical)');

    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Emit >= 30s of active speech chunks (100ms per chunk => 310 chunks = 31s)
    for (let i = 0; i < 310; i += 1) {
      h.audio.emitCaptureChunk(makeSpeechChunk(1600, 9000));
    }
    ws.emitServerJson({
      serverContent: {
        inputTranscription: { text: 'I walked home and have been here since 2020.' },
      },
    });

    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');

    const record = useSessionStore.getState().activeSessionRecord;
    expect(record?.situationId).toBe('en-a1-001');
    expect(record?.twistApplied).toBe('Hết sữa tươi');
    expect(record?.activeSpeakingSec).toBeGreaterThanOrEqual(30);

    // BR-19: m-retry-1 incremented from 2 -> 3 and marked resolved
    const updatedRetry1 = useAppStore.getState().mistakes.find((m) => m.id === 'm-retry-1');
    expect(updatedRetry1?.resolvedCount).toBe(3);
    expect(updatedRetry1?.status).toBe('resolved');

    // Situation auto-marked completed when activeSpeakingSec >= 30
    expect(useAppStore.getState().settings.completedSituationIds).toContain('en-a1-001');

    // Mode labels and shouldMicGateBeOpen sanity checks
    expect(formatTrainingModeLabel('reflex')).toBe('Phản xạ nhanh');
    expect(formatTrainingModeLabel('pronunciation')).toBe('Phát âm & Nhịp');
    expect(formatTrainingModeLabel('retell')).toBe('Nghe & Kể lại');
    expect(typeof shouldMicGateBeOpen).toBe('function');
  });

  it('hydrates partId sentence-<i> from targetPromptText when viewing past fallback pronunciation session', async () => {
    const h = setupHarness();
    const wavBytes = encodePcm16kToWav(new Int16Array(1600).fill(500), 16000);
    const pastPronSession: SessionRecord = {
      id: 'past-pron-1',
      createdAt: 1000,
      updatedAt: 2000,
      endedAt: 2000,
      deletedAt: null,
      language: 'en',
      track: 'everyday',
      mode: 'pronunciation',
      targetBand: 'B1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'sc-1',
      topicTitle: 'Pronunciation Retry',
      activeSpeakingSec: 8,
      totalWordCount: 12,
      speedMetric: 90,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      evaluationMode: 'text_fallback',
      pronunciationMetrics: {
        sentences: [
          { promptText: 'First sentence.', attempts: 1, passed: false },
          { promptText: 'Second sentence.', attempts: 1, passed: false },
        ],
        passedCount: 0,
        totalSentences: 2,
      },
      turns: [
        {
          id: 'turn-pron-2',
          speaker: 'user',
          text: 'Second sentence.',
          targetPromptText: 'Second sentence.',
          durationSec: 2,
          hasAudioClip: true,
          timestampMs: 1500,
        },
      ],
    };

    const blobRecord: TurnAudioBlob = {
      id: 'past-pron-1:turn-pron-2',
      sessionId: 'past-pron-1',
      turnId: 'turn-pron-2',
      mimeType: 'audio/wav',
      sampleRate: 16000,
      sizeBytes: wavBytes.byteLength,
      durationSec: 2,
      blob: wavBytesToBlob(wavBytes),
      createdAt: 1500,
    };

    vi.mocked(h.localDb.getAudioBlob).mockImplementation(async (id: string) =>
      id === 'past-pron-1:turn-pron-2' ? blobRecord : null,
    );

    await useSessionStore.getState().viewPastSession(pastPronSession);
    const hydrated = useSessionStore.getState().pendingTurnClips;
    expect(hydrated).toHaveLength(1);
    expect(hydrated[0]?.turnId).toBe('turn-pron-2');
    expect(hydrated[0]?.partId).toBe('sentence-1');
  });

  it('[HIGH #1] toggles pause/resume and mic gate in retell user_retell under push_to_talk and routes Spacebar cleanly', async () => {
    await import('../../src/state/runners/retellRunner');
    vi.useFakeTimers();
    const h = setupHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().startRetellSpeaking();
    expect(useSessionStore.getState().retellState?.phase).toBe('user_retell');
    expect(useSessionStore.getState().micMode).toBe('push_to_talk');
    expect(useSessionStore.getState().isMicPaused).toBe(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(usesSpacePttControl(useSessionStore.getState())).toBe(false);

    // Direct store toggleHandsFreePause pauses and closes mic gate
    useSessionStore.getState().toggleHandsFreePause();
    expect(useSessionStore.getState().isMicPaused).toBe(true);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(h.audio.micGateCalls).toContain(false);

    // Spacebar via useStageShortcuts resumes and opens mic gate
    const { unmount } = renderHook(() =>
      useStageShortcuts({
        hasBlockingDialog: false,
        isHintOpen: false,
        onToggleHint: vi.fn(),
        onCloseActiveModal: vi.fn(),
        onRequestEndSession: vi.fn(),
      }),
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    expect(useSessionStore.getState().isMicPaused).toBe(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(h.audio.micGateCalls).toContain(true);
    unmount();
  });

  it('[HIGH #2] ignores stale selectedSituationTwistIndex from Scenario A when starting Scenario B with twistApplied: undefined', async () => {
    const h = setupHarness();
    const scenarioB = makeCatalogCompiledScenario('en-a1-002');
    useAppStore.setState({
      selectedScenarioId: 'en-a1-001',
      selectedSituationTwistIndex: 2,
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'beginner',
      mode: 'roleplay',
      targetBand: 'A1',
      scenario: scenarioB,
      situationId: 'en-a1-002',
      twistApplied: undefined,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    expect(useSessionStore.getState().activeSituationId).toBe('en-a1-002');
    expect(useSessionStore.getState().activeTwistApplied).toBeNull();
  });

  it('[MEDIUM #1] clamps track and targetBand for cross-language and exam-track Retry Drill without requiring explicit track/band', async () => {
    await import('../../src/state/runners/pronunciationRunner');
    const h = setupHarness({
      settings: {
        preferredLanguage: 'ja',
        preferredTrack: 'everyday',
        preferredBand: 'N3',
      },
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      mode: 'pronunciation',
      targetMistakeIds: ['m-en-1'],
      targetSentences: ['I walked home yesterday.'],
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    expect(useSessionStore.getState().activeLanguage).toBe('en');
    expect(useSessionStore.getState().activeTrack).toBe('everyday');
    expect(useSessionStore.getState().activeTargetBand).toBe('B1');

    resetSessionStoreForTesting();
    const hExam = setupHarness({
      settings: {
        preferredLanguage: 'en',
        preferredTrack: 'exam',
        preferredBand: 'TOEIC 140+',
      },
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      mode: 'pronunciation',
      targetMistakeIds: ['m-en-2'],
      targetSentences: ['Please confirm the schedule.'],
      wsFactory: hExam.wsFactory,
      restClient: hExam.restClient,
    });

    expect(useSessionStore.getState().activeTrack).toBe('everyday');
    expect(useSessionStore.getState().activeTargetBand).toBe('B1');
  });

  it('[LOW] restarts Reflex countdown on 8s/12s/20s change after expiry, blocks unpressed PTT interim transcripts in pronunciation, and transitions cached retell replay via ReadingPrompt', async () => {
    await import('../../src/state/runners/reflexRunner');
    await import('../../src/state/runners/pronunciationRunner');
    await import('../../src/state/runners/retellRunner');
    vi.useFakeTimers();

    // 1) Reflex timer expiry -> change limit to 20s in Listening -> restarts countdown & resets expired flag
    let now = 10_000;
    const hReflex = setupHarness({ settings: { micMode: 'hands_free' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'reflex',
      targetBand: 'B1',
      reflexTurnTimeLimitSec: 8,
      scenario: makeCatalogCompiledScenario(),
      wsFactory: hReflex.wsFactory,
      restClient: hReflex.restClient,
      nowFn: () => now,
    });
    const wsReflex = hReflex.sockets[0]!;
    wsReflex.open();
    wsReflex.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    wsReflex.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(useSessionStore.getState().reflexState?.remainingSec).toBe(0);
    expect(useSessionStore.getState().reflexState?.lateWarning).toBe(true);

    now = 20_000;
    useSessionStore.getState().setReflexTimeLimit(20);
    expect(useSessionStore.getState().reflexState?.turnTimeLimitSec).toBe(20);
    expect(useSessionStore.getState().reflexState?.remainingSec).toBe(20);
    expect(useSessionStore.getState().reflexState?.lateWarning).toBe(false);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(useSessionStore.getState().reflexState?.remainingSec).toBe(18);
    now = 22_000;
    hReflex.audio.emitCaptureChunk(makeSpeechChunk());
    hReflex.audio.emitCaptureChunk(makeSpeechChunk());
    expect(useSessionStore.getState().reflexState?.onTimeTurns).toBe(1);
    expect(useSessionStore.getState().reflexState?.lateWarning).toBe(false);

    // 2) Unpressed PTT in pronunciation user_speak ignores interim_input_transcript
    resetSessionStoreForTesting();
    const hPron = setupHarness({ settings: { micMode: 'hands_free' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'pronunciation',
      targetBand: 'B1',
      targetSentences: ['Check this sentence.'],
      wsFactory: hPron.wsFactory,
      restClient: hPron.restClient,
    });
    const wsPron = hPron.sockets[0]!;
    wsPron.open();
    wsPron.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();
    wsPron.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    expect(useSessionStore.getState().pronunciationState?.phase).toBe('user_speak');
    wsPron.emitServerJson({
      serverContent: { interimInputTranscription: { text: 'noise while unpressed' } },
    });
    expect(useSessionStore.getState().interimUserText).toBe('');
    expect(useSessionStore.getState().readySubState).not.toBe('UserSpeaking');

    // 3) Cached retell replay enters ReadingPrompt while playing and returns to Listening on drain
    resetSessionStoreForTesting();
    const hRetell = setupHarness({ settings: { micMode: 'hands_free' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      wsFactory: hRetell.wsFactory,
      restClient: hRetell.restClient,
    });
    const wsRetell = hRetell.sockets[0]!;
    wsRetell.open();
    wsRetell.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();
    wsRetell.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }] },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(160);
    expect(useSessionStore.getState().readySubState).toBe('Listening');

    vi.mocked(hRetell.audio.adapter.enqueuePlaybackPcm24k).mockImplementationOnce((b64: string) => {
      hRetell.audio.enqueueCalls.push(b64);
      hRetell.audio.setPlaying(true);
    });
    useSessionStore.getState().replayRetellStory(0.85);
    expect(useSessionStore.getState().readySubState).toBe('ReadingPrompt');
    hRetell.audio.triggerDrained();
    expect(useSessionStore.getState().readySubState).toBe('Listening');
  });
  it.each([
    ['diary', 'diaryRunner'],
    ['drill_432', 'drill432Runner'],
  ] as const)(
    'toggleHandsFreePause really pauses/resumes %s monologue and the mic gate under micMode=push_to_talk',
    async (mode, runnerFile) => {
      await import(`../../src/state/runners/${runnerFile}`);
      vi.useFakeTimers();
      const h = setupHarness({ settings: { micMode: 'push_to_talk' } });

      await useSessionStore.getState().startSession({
        language: 'en',
        track: 'everyday',
        mode,
        targetBand: 'B1',
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      });
      const ws = h.sockets[0]!;
      ws.open();
      ws.emitServerJson({ setupComplete: {} });
      await flushMicrotasks();

      const st = () => useSessionStore.getState();
      // UX-MODE-20: the drill waits in `ready` (gate closed) until the learner taps "Bắt đầu nói".
      expect(h.audio.adapter.isMicGateOpen()).toBe(false);
      st().startDrillSpeaking();
      expect(st().micMode).toBe('push_to_talk');
      expect(st().isMicPaused).toBe(false);
      expect(h.audio.adapter.isMicGateOpen()).toBe(true);

      st().toggleHandsFreePause();
      expect(st().isMicPaused).toBe(true);
      expect(h.audio.adapter.isMicGateOpen()).toBe(false);

      st().toggleHandsFreePause();
      expect(st().isMicPaused).toBe(false);
      expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    },
  );
  it('records storyTurnCount (AI turns so far) when Retell moves to user_retell', async () => {
    await import('../../src/state/runners/retellRunner');
    vi.useFakeTimers();
    const h = setupHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.setState({
      turns: [
        {
          id: 'story-1',
          speaker: 'ai',
          text: 'Story part one.',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 1000,
        },
        {
          id: 'story-2',
          speaker: 'ai',
          text: 'Story part two.',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 2000,
        },
      ],
    });
    useSessionStore.getState().startRetellSpeaking();
    expect(useSessionStore.getState().retellState?.phase).toBe('user_retell');
    expect(useSessionStore.getState().retellState?.storyTurnCount).toBe(2);
  });
  it('keeps a story chunk that arrives after finishRetellSpeaking masked, and the first real Q&A question visible (§0.5 #12)', async () => {
    await import('../../src/state/runners/retellRunner');
    vi.useFakeTimers();
    const h = setupHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Story still streaming when the learner starts and quickly finishes retelling.
    ws.emitServerJson({ serverContent: { outputTranscription: { text: 'Minh woke up late.' } } });
    useSessionStore.getState().startRetellSpeaking();
    useSessionStore.getState().finishRetellSpeaking();
    expect(useSessionStore.getState().retellState?.phase).toBe('qa');
    expect(useSessionStore.getState().retellState?.storyTurnCount).toBe(1);

    // Late story tail + its turnComplete land in the `qa` phase.
    ws.emitServerJson({ serverContent: { outputTranscription: { text: 'He took a bus.' } } });
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await flushMicrotasks();
    expect(useSessionStore.getState().retellState?.storyTurnCount).toBe(2);

    // The real question arrives afterwards: it is not a story turn.
    ws.emitServerJson({ serverContent: { outputTranscription: { text: 'Why was he late?' } } });
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await flushMicrotasks();
    const state = useSessionStore.getState();
    expect(state.retellState?.storyTurnCount).toBe(2);
    expect(state.turns.filter((turn) => turn.speaker === 'ai')).toHaveLength(3);
  });
});
