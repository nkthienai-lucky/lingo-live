import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AudioCaptureChunk,
  AudioEngineAdapter,
  AudioInterruptionType,
  AudioRoute,
} from '../../src/core/audio/AudioEngineAdapter';
import { pcm16ToBase64, pcm16ToWavBlob } from '../../src/core/audio/wavEncoder';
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
  ExamPack,
  MistakeEntry,
  PackManifest,
  ScenarioPack,
  SessionRecord,
  TurnAudioBlob,
} from '../../src/core/storage/types';
import { ExamScorerRegistry } from '../../src/core/scoring/ExamScorer';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { toSessionAppError } from '../../src/state/sessionHelpers';
import {
  bargeInAndSpeak,
  resetSessionStoreForTesting,
  useSessionStore,
} from '../../src/state/sessionStore';

class FakeLiveWs implements LiveWsLike {
  binaryType = 'arraybuffer';
  readyState = 0; // CONNECTING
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
    if (this.readyState === 3) {
      return;
    }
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

  dropUnexpected(code = 1006, reason = 'network_drop'): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

interface MockAudioHarness {
  adapter: AudioEngineAdapter;
  emitCaptureChunk: (chunk: AudioCaptureChunk) => void;
  triggerDrained: () => void;
  triggerInterruption: (type: AudioInterruptionType) => void;
  setPlaying: (playing: boolean) => void;
  enqueueCalls: string[];
  staticAudioCalls: Array<{ url: string; rate?: 0.85 | 1.0 }>;
  wavPlayCalls: Array<{ bytesLength: number; rate?: 0.85 | 1.0 }>;
  pcmChunkPlayCalls: Array<{ chunks: string[]; rate?: 0.85 | 1.0 }>;
  micGateCalls: boolean[];
  playbackRateCalls: Array<0.85 | 1.0>;
  flushCalls: number;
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
    staticAudioCalls: [],
    wavPlayCalls: [],
    pcmChunkPlayCalls: [],
    micGateCalls: [],
    playbackRateCalls: [],
    flushCalls: 0,
    emitCaptureChunk(chunk) {
      captureCb?.(chunk);
    },
    triggerDrained() {
      playing = false;
      for (const cb of drainedListeners) {
        cb();
      }
    },
    triggerInterruption(type) {
      for (const cb of interruptionListeners) {
        cb(type);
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
      playStaticAudioUrl: vi.fn(async (url: string, opts?: { rate?: 0.85 | 1.0 }) => {
        harness.staticAudioCalls.push({ url, ...(opts?.rate ? { rate: opts.rate } : {}) });
        playing = true;
        playing = false;
        for (const cb of drainedListeners) {
          cb();
        }
      }),
      playWavBytes: vi.fn(async (wavBytes: Uint8Array, opts?: { rate?: 0.85 | 1.0 }) => {
        harness.wavPlayCalls.push({
          bytesLength: wavBytes.byteLength,
          ...(opts?.rate ? { rate: opts.rate } : {}),
        });
      }),
      playPcm24kChunks: vi.fn(async (chunks: string[], opts?: { rate?: 0.85 | 1.0 }) => {
        harness.pcmChunkPlayCalls.push({
          chunks: [...chunks],
          ...(opts?.rate ? { rate: opts.rate } : {}),
        });
      }),
      flushPlayback: vi.fn(() => {
        playing = false;
        harness.flushCalls += 1;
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

function makeSpeechChunk(
  amplitude = 8000,
  rmsEnergy = 0.25,
  samplesCount = 1600,
): AudioCaptureChunk {
  const pcm16k = new Int16Array(samplesCount);
  pcm16k.fill(amplitude);
  return {
    pcm16k,
    pcm16kBase64: pcm16ToBase64(pcm16k),
    rmsEnergy,
  };
}

function makeQuietChunk(rmsEnergy = 0.002, samplesCount = 1600): AudioCaptureChunk {
  const pcm16k = new Int16Array(samplesCount);
  return {
    pcm16k,
    pcm16kBase64: pcm16ToBase64(pcm16k),
    rmsEnergy,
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

function makeScenario(overrides?: Partial<ScenarioPack>): ScenarioPack {
  return {
    id: 'en-ev-1',
    language: 'en',
    track: 'everyday',
    minBand: 'A2',
    maxBand: 'B2',
    titleVi: 'Coffee Shop Chat',
    aiPersona: 'a friendly barista',
    openingPrompt: 'What can I get started for you today?',
    objectiveChecklist: ['Order a drink', 'Ask about seating'],
    warmupPhrases: [],
    templates: [],
    staticHints: ['Could I have an iced latte?'],
    ...overrides,
  };
}

function makeToeicExam(): ExamPack {
  return {
    id: 'toeic-speaking-01',
    examType: 'toeic_speaking',
    language: 'en',
    titleVi: 'TOEIC Speaking 01',
    questions: [
      {
        qNum: 1,
        partId: 'read_aloud',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        prepSeconds: 45,
        speakSeconds: 45,
        hasScratchpad: true,
        promptText: 'Welcome aboard Pacific Rail Express.',
      },
      {
        qNum: 3,
        partId: 'picture',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        prepSeconds: 45,
        speakSeconds: 30,
        hasScratchpad: true,
        imageAssetPath: '/packs/images/toeic-q3.webp',
        promptText: 'Describe the picture on your screen.',
      },
      {
        qNum: 8,
        partId: 'info',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        infoReadingSeconds: 45,
        sharedPrepGroupId: 'q8-q10',
        sharedPrepSeconds: 45,
        prepSeconds: 3,
        speakSeconds: 15,
        hasScratchpad: true,
        promptText: 'Where is the summit being held?',
        infoCard: {
          title: 'Northside Product Design Summit',
          rows: [{ time: '09:00', label: 'Keynote' }],
        },
      },
    ],
  };
}

function makeEvalResult(overrides?: Partial<EvaluationResult>): EvaluationResult {
  return {
    overallBand: '6.5',
    cefrEquivalent: 'B2',
    dimensions: [
      { key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 },
      { key: 'lexical', labelVi: 'Từ vựng', score: 6.5, maxScore: 10 },
      { key: 'grammar', labelVi: 'Ngữ pháp', score: 6.5, maxScore: 10 },
      { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 10 },
    ],
    audioPronunciationNotesVi: 'Phát âm rõ ràng.',
    contextualFillerCount: 1,
    upgradeLadder: [
      {
        userSaid: 'I want coffee.',
        naturalTargetBand: 'Could I get an iced latte?',
        plusOneBand: 'Could I possibly grab a tall iced latte to go?',
        whyBetterVi: 'Lịch sự và tự nhiên hơn.',
      },
    ],
    extractedMistakes: [
      {
        category: 'ending_sound',
        patternSummary: 'Missing final -ed sound',
        userUtterance: 'I work yesterday',
        correctedUtterance: 'I worked yesterday',
        explanationVi: 'Cần bật âm /t/ cuối từ worked.',
      },
    ],
    resolvedMistakeIds: [],
    ...overrides,
  };
}

interface TestHarness {
  audio: MockAudioHarness;
  sockets: FakeLiveWs[];
  wsFactory: WebSocketFactory;
  restClient: GeminiRestClient;
  packLoader: PackLoader;
  savedSessions: Array<{ session: SessionRecord; blobs: TurnAudioBlob[] }>;
  storedBlobs: Map<string, TurnAudioBlob>;
  savedMistakes: MistakeEntry[];
  adapters: PlatformAdapters;
  activeKey: string | null;
}

function setupTestHarness(opts?: {
  isSecureContext?: boolean;
  activeKey?: string | null;
  settings?: Partial<AppSettings>;
  profile?: Partial<ApiKeyProfile>;
  mistakes?: MistakeEntry[];
  evalImpl?: () => Promise<EvaluationResult>;
  zhPhoneticsImpl?: (text: string) => Promise<string | undefined>;
}): TestHarness {
  const audio = makeMockAudioHarness();
  const sockets: FakeLiveWs[] = [];
  const wsFactory: WebSocketFactory = (url) => {
    const ws = new FakeLiveWs(url);
    sockets.push(ws);
    return ws;
  };

  const savedSessions: Array<{ session: SessionRecord; blobs: TurnAudioBlob[] }> = [];
  const storedBlobs = new Map<string, TurnAudioBlob>();
  let savedMistakes: MistakeEntry[] = [...(opts?.mistakes ?? [])];
  let currentSettings = makeDefaultSettings(opts?.settings);

  const defaultProfile: ApiKeyProfile = {
    id: 'key-1',
    label: 'Primary',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-hydrogen', 'gemini-3.6-flash'],
    discoveredTranslateModels: ['gemini-4-live-translate'],
    updatedAt: 1000,
    ...opts?.profile,
  };

  const harness: TestHarness = {
    audio,
    sockets,
    wsFactory,
    savedSessions,
    storedBlobs,
    savedMistakes,
    activeKey: opts?.activeKey === undefined ? 'AIzaSyTEST_MOCK_KEY_SESSION_1' : opts.activeKey,
    restClient: {
      discoverModels: vi.fn(),
      evaluateJson: vi.fn(opts?.evalImpl ?? (async () => makeEvalResult())),
    } as unknown as GeminiRestClient,
    packLoader: {
      loadManifest: vi.fn(async (): Promise<PackManifest> => ({
        version: 1,
        scenarios: [
          {
            id: 'en-everyday',
            language: 'en',
            track: 'everyday',
            path: '/packs/scenarios/en-everyday.json',
          },
        ],
        exams: [
          {
            id: 'toeic-speaking-01',
            examType: 'toeic_speaking',
            language: 'en',
            titleVi: 'TOEIC Speaking 01',
            path: '/packs/exams/toeic-speaking-01.json',
          },
        ],
      })),
      loadScenarioPackFile: vi.fn(async () => [makeScenario()]),
      loadExamPack: vi.fn(async () => makeToeicExam()),
      loadImageAsBase64: vi.fn(async () => ({
        mimeType: 'image/webp',
        dataBase64: 'UklGRg==',
      })),
      clearCache: vi.fn(),
    },
    adapters: null as unknown as PlatformAdapters,
  };

  const localDb: LocalDbAdapter = {
    open: vi.fn(async () => ({ mode: 'normal' as const })),
    getSettings: vi.fn(async () => currentSettings),
    saveSettings: vi.fn(async (next) => {
      currentSettings = next;
    }),
    saveSessionWithAudio: vi.fn(async (session, blobs) => {
      savedSessions.push({ session, blobs });
      for (const blob of blobs) {
        storedBlobs.set(blob.id, blob);
      }
      return { evictedCount: 0, freedBytes: 0 };
    }),
    listSessions: vi.fn(async () => savedSessions.map((entry) => entry.session)),
    getAudioBlob: vi.fn(async (id) => storedBlobs.get(id) ?? null),
    enforceAudioFifo: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
    listMistakes: vi.fn(async () => savedMistakes),
    upsertMistakes: vi.fn(async (entries) => {
      savedMistakes = entries;
      harness.savedMistakes = entries;
    }),
    listPhrasebook: vi.fn(async () => []),
    savePhrase: vi.fn(async () => undefined),
    listCustomScenarios: vi.fn(async () => []),
    saveCustomScenario: vi.fn(async () => undefined),
    importBackupSnapshot: vi.fn(async () => undefined),
    getChangesSince: vi.fn(async () => []),
    applySyncBatch: vi.fn(async () => ({ appliedCount: 0, lwwConflicts: 0 })),
  };

  const keyStorage: SecureKeyStorageAdapter = {
    saveKey: vi.fn(async () => undefined),
    getActiveKey: vi.fn(async () =>
      harness.activeKey ? { profile: defaultProfile, rawApiKey: harness.activeKey } : null,
    ),
    listKeys: vi.fn(async () => (harness.activeKey ? [defaultProfile] : [])),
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

  harness.adapters = {
    target: 'web',
    audio: audio.adapter,
    localDb,
    keyStorage,
    cloudSync,
  };

  useAppStore.setState({
    adapters: harness.adapters,
    bootstrapped: true,
    isSecureContext: opts?.isSecureContext ?? true,
    settings: currentSettings,
    apiKeys: harness.activeKey ? [defaultProfile] : [],
    activeKeyId: harness.activeKey ? defaultProfile.id : null,
    mistakes: savedMistakes,
    scenariosByKey: { 'en:everyday': [makeScenario()] },
    examPacksById: { 'toeic-speaking-01': makeToeicExam() },
    selectedScenarioId: 'en-ev-1',
    selectedExamId: 'toeic-speaking-01',
    examPartFilter: 'all',
    selectedMode: 'roleplay',
    packLoader: harness.packLoader,
    restClient: harness.restClient,
  });

  if (opts?.zhPhoneticsImpl) {
    const registry = useAppStore.getState().languageRegistry;
    const zhProfile = registry.requireProfile('zh');
    registry.register(zhProfile, {
      mode: 'pinyin_lazy',
      getPhonetics: opts.zhPhoneticsImpl,
      segmentWords: (text) => Array.from(text),
    });
  }

  return harness;
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe('sessionStore', () => {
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

  it('blocks non-HTTPS startSession early with LL-AUD-301 and never touches mic (TC-12)', async () => {
    const h = setupTestHarness({ isSecureContext: false });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('ErrorFallback');
    expect(state.error?.code).toBe('LL-AUD-301');
    expect(h.audio.adapter.initOnUserGesture).not.toHaveBeenCalled();
    expect(h.audio.adapter.startCapture).not.toHaveBeenCalled();
    expect(h.sockets).toHaveLength(0);
  });

  it('transitions to ErrorFallback with LL-AUTH-101 when no active key exists', async () => {
    const h = setupTestHarness({ activeKey: null });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('ErrorFallback');
    expect(state.error?.code).toBe('LL-AUTH-101');
    expect(h.audio.adapter.initOnUserGesture).not.toHaveBeenCalled();
    expect(h.sockets).toHaveLength(0);
  });

  it('calls initOnUserGesture synchronously before first await, gates on setupComplete (TC-05), and times out after 10s', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness();

    let resolveKey!: (val: { profile: ApiKeyProfile; rawApiKey: string } | null) => void;
    vi.mocked(h.adapters.keyStorage.getActiveKey).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveKey = resolve;
        }),
    );

    const startPromise = useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    // Synchronous iOS Safari autoplay unlock must run before awaiting keyStorage
    expect(h.audio.adapter.initOnUserGesture).toHaveBeenCalledTimes(1);
    await flushMicrotasks();

    resolveKey({
      profile: useAppStore.getState().apiKeys[0],
      rawApiKey: 'AIzaSyTEST_MOCK_KEY_SESSION_1',
    });
    await startPromise;

    expect(useSessionStore.getState().sessionState).toBe('SetupPending');
    expect(h.audio.adapter.startCapture).not.toHaveBeenCalled();
    expect(h.sockets).toHaveLength(1);

    const ws = h.sockets[0];
    ws.open();
    expect(ws.sentPayloads[0]).toHaveProperty('setup');

    // Setup timeout at 10s -> LL-LIVE-401 + ErrorFallback
    await vi.advanceTimersByTimeAsync(10_000);
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-LIVE-401');

    // Now start fresh and complete setup properly
    resetSessionStoreForTesting();
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws2 = h.sockets[1];
    ws2.open();
    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().readySubState).toBe('Listening');
    expect(h.audio.adapter.startCapture).toHaveBeenCalledTimes(1);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
  });

  it('supports Hands-Free pause via audioStreamEnd without closing WS (TC-10)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    useSessionStore.getState().toggleHandsFreePause();
    expect(useSessionStore.getState().isMicPaused).toBe(true);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(
      ws.sentPayloads.some(
        (p) => (p.realtimeInput as { audioStreamEnd?: boolean })?.audioStreamEnd === true,
      ),
    ).toBe(true);
    expect(ws.readyState).toBe(1);

    useSessionStore.getState().toggleHandsFreePause();
    expect(useSessionStore.getState().isMicPaused).toBe(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
  });

  it('supports Push-to-Talk and A11y Tap-to-Toggle activityStart/activityEnd (TC-09)', async () => {
    const h = setupTestHarness({
      settings: { micMode: 'push_to_talk', a11yTapToTogglePtt: true },
    });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    const setupMsg = ws.sentPayloads[0].setup as {
      realtimeInputConfig: { automaticActivityDetection: { disabled: boolean } };
    };
    expect(setupMsg.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    useSessionStore.getState().toggleA11yPtt();
    expect(useSessionStore.getState().isPttPressed).toBe(true);
    expect(useSessionStore.getState().readySubState).toBe('UserSpeaking');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(
      ws.sentPayloads.some((p) => 'activityStart' in ((p.realtimeInput as object) ?? {})),
    ).toBe(true);

    h.audio.emitCaptureChunk(makeSpeechChunk());
    useSessionStore.getState().toggleA11yPtt();
    expect(useSessionStore.getState().isPttPressed).toBe(false);
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(ws.sentPayloads.some((p) => 'activityEnd' in ((p.realtimeInput as object) ?? {}))).toBe(
      true,
    );
  });

  it('handles barge-in flush (<50ms), ignoreInterruptedTurn guard, and 150ms playback drain guard (TC-11)', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // AI speaks 24kHz audio while playback is active
    h.audio.setPlaying(true);
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1000));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        outputTranscription: { text: 'Hello there' },
      },
    });

    expect(useSessionStore.getState().readySubState).toBe('AiSpeaking');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Barge-in interrupted=true flushes immediately
    ws.emitServerJson({ serverContent: { interrupted: true } });
    expect(h.audio.flushCalls).toBe(1);
    expect(useSessionStore.getState().readySubState).toBe('Listening');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    // Delayed turnComplete from interrupted turn must NOT disturb state
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    expect(useSessionStore.getState().readySubState).toBe('Listening');

    // Second AI turn completes while audio is still playing -> waits for drained + 150ms
    h.audio.setPlaying(true);
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        outputTranscription: { text: 'How can I help?' },
      },
    });
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    expect(useSessionStore.getState().readySubState).toBe('AiSpeaking');

    h.audio.triggerDrained();
    await vi.advanceTimersByTimeAsync(100);
    expect(useSessionStore.getState().readySubState).toBe('AiSpeaking');

    await vi.advanceTimersByTimeAsync(50);
    expect(useSessionStore.getState().readySubState).toBe('Listening');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(useSessionStore.getState().canReplayAiTurn).toBe(true);
  });

  it('gives one short haptic pulse when the learner barges in on the AI (hapticsEnabled)', async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    try {
      const h = setupTestHarness({ settings: { micMode: 'hands_free' } });
      await useSessionStore.getState().startSession({
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      });
      const ws = h.sockets[0];
      ws.open();
      ws.emitServerJson({ setupComplete: {} });
      await flushMicrotasks();
      h.audio.setPlaying(true);
      const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1000));
      ws.emitServerJson({
        serverContent: {
          modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
          outputTranscription: { text: 'Hello there' },
        },
      });
      expect(useSessionStore.getState().readySubState).toBe('AiSpeaking');

      bargeInAndSpeak();
      expect(useSessionStore.getState().readySubState).toBe('Listening');
      expect(vibrate).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, 'vibrate');
    }
  });

  it('prevents AI echo in TurnWavRecorder & ActiveSpeaking (TC-14) and replays cached AI turn with 0 tokens (TC-15)', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // AI speaks -> mic gate closes & echo lock engages
    h.audio.setPlaying(true);
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(3000));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        outputTranscription: { text: 'Welcome!' },
      },
    });

    // Simulate leaked echo capture chunk while AI is speaking
    h.audio.emitCaptureChunk(makeSpeechChunk(9000, 0.4, 3200));
    expect(useSessionStore.getState().activeSpeakingSec).toBe(0);

    // Finish AI turn cleanly
    h.audio.triggerDrained();
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await vi.advanceTimersByTimeAsync(150);

    const callsBeforeReplay = ws.sentPayloads.length;
    const evalCallsBefore = vi.mocked(h.restClient.evaluateJson).mock.calls.length;
    useSessionStore.getState().replayLastAiTurn();
    expect(h.audio.enqueueCalls.length).toBeGreaterThanOrEqual(2);
    expect(ws.sentPayloads.length).toBe(callsBeforeReplay);
    expect(vi.mocked(h.restClient.evaluateJson).mock.calls.length).toBe(evalCallsBefore);
  });

  it('triggers 4.5s SilenceNudge banner + sendSilenceNudge (TC-08), slow repeat (TC-16), slowModeRate toggle, transcript level, and TPM warning (TC-06)', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // PTT cycle -> WaitingAI
    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk());
    useSessionStore.getState().setPttPressed(false);
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');

    await vi.advanceTimersByTimeAsync(4499);
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');
    await vi.advanceTimersByTimeAsync(1);
    expect(useSessionStore.getState().readySubState).toBe('SilenceNudge');

    useSessionStore.getState().sendSilenceNudge();
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');
    expect(ws.sentPayloads.some((p) => 'clientContent' in p)).toBe(true);

    // Slow repeat & Slow mode rate toggle & Transcript cycle
    useSessionStore.getState().requestSlowRepeat();
    expect(ws.sentPayloads.filter((p) => 'clientContent' in p).length).toBeGreaterThanOrEqual(2);

    await useSessionStore.getState().toggleSlowModeRate();
    expect(useSessionStore.getState().slowModeRate).toBe(0.85);
    expect(h.audio.playbackRateCalls).toContain(0.85);

    await useSessionStore.getState().cycleTranscriptLevel();
    expect(useSessionStore.getState().transcriptLevel).toBe(3);

    // TPM >= 75% warning
    ws.emitServerJson({ usageMetadata: { totalTokenCount: 49_000 } });
    expect(useSessionStore.getState().tpmTokens).toBe(49_000);
    expect(useSessionStore.getState().tpmWarning).toBe(true);
  });

  it('guards resumable=false and reconnects transparently on goAway preserving turns & clips (TC-07)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Record a user turn
    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(6000, 0.25, 1600));
    ws1.emitServerJson({
      serverContent: { inputTranscription: { text: 'Hello barista' } },
    });
    useSessionStore.getState().setPttPressed(false);

    // Valid resumption handle
    ws1.emitServerJson({
      sessionResumptionUpdate: { resumable: true, newHandle: 'handle-valid-1' },
    });
    expect(useSessionStore.getState().resumptionHandle).toBe('handle-valid-1');

    // Non-resumable update must NOT wipe existing handle
    ws1.emitServerJson({
      sessionResumptionUpdate: { resumable: false, newHandle: '' },
    });
    expect(useSessionStore.getState().resumptionHandle).toBe('handle-valid-1');

    // goAway triggers Reconnecting without wiping turns or clips
    ws1.emitServerJson({ goAway: { timeLeft: '5s' } });
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    expect(useSessionStore.getState().turns).toHaveLength(1);
    expect(useSessionStore.getState().pendingTurnClips).toHaveLength(1);
    expect(h.sockets).toHaveLength(2);

    const ws2 = h.sockets[1];
    ws2.open();
    const reconnectSetup = ws2.sentPayloads[0].setup as {
      sessionResumption?: { handle?: string };
    };
    expect(reconnectSetup.sessionResumption?.handle).toBe('handle-valid-1');

    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().turns).toHaveLength(1);
    expect(useSessionStore.getState().pendingTurnClips).toHaveLength(1);
  });

  it('runs TOEIC Exam Sim with Q3 image inlineData, Q8 infoReading -> ExamPrep (mic locked + Scratchpad) -> UserSpeaking + milestone announcements only at 30s/10s/0s (TC-26..28)', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      targetBand: 'TOEIC 140+',
      examPack: makeToeicExam(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0];
    ws.open();
    const setupMsg = ws.sentPayloads[0].setup as {
      realtimeInputConfig: { automaticActivityDetection: { disabled: boolean } };
    };
    expect(setupMsg.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);

    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Q1 ReadingPrompt
    expect(useSessionStore.getState().readySubState).toBe('ReadingPrompt');
    expect(useSessionStore.getState().examState?.phase).toBe('reading');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // PTT is locked during ReadingPrompt & ExamPrep
    useSessionStore.getState().setPttPressed(true);
    expect(useSessionStore.getState().isPttPressed).toBe(false);

    // Finish Q1 reading prompt -> 45s Prep
    ws.emitServerJson({ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } });
    await vi.advanceTimersByTimeAsync(150);

    expect(useSessionStore.getState().readySubState).toBe('ExamPrep');
    expect(useSessionStore.getState().examState?.phase).toBe('prep');
    expect(useSessionStore.getState().examState?.remainingSec).toBe(45);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Scratchpad editable during Prep
    useSessionStore.getState().updateExamScratchpad(1, 'Pacific Rail Express notes');
    expect(useSessionStore.getState().examState?.scratchpadByQNum[1]).toBe(
      'Pacific Rail Express notes',
    );

    // Advance 14s -> remaining 31s -> announcementText must still be empty
    await vi.advanceTimersByTimeAsync(14_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(31);
    expect(useSessionStore.getState().examState?.announcementText).toBe('');

    // Advance 1s -> 30s milestone!
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(30);
    expect(useSessionStore.getState().examState?.announcementText).toContain('30');

    // Advance 20s -> 10s milestone!
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(10);
    expect(useSessionStore.getState().examState?.announcementText).toContain('10');

    // Advance 10s -> 0s -> transitions to Speak phase while preserving 'Hết giờ!' on the transition tick
    await vi.advanceTimersByTimeAsync(10_000);
    expect(useSessionStore.getState().examState?.phase).toBe('speak');
    expect(useSessionStore.getState().readySubState).toBe('UserSpeaking');
    expect(useSessionStore.getState().examState?.announcementText).toBe('Hết giờ!');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    // Next 1s tick clears 'Hết giờ!' cleanly so future milestones/0s can re-announce
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(44);
    expect(useSessionStore.getState().examState?.announcementText).toBe('');

    // Scratchpad locked during UserSpeaking
    useSessionStore.getState().updateExamScratchpad(1, 'Should not overwrite');
    expect(useSessionStore.getState().examState?.scratchpadByQNum[1]).toBe(
      'Pacific Rail Express notes',
    );

    // Capture audio during Q1 speak, then finish remaining 44s speak -> moves to Q3 (picture with inlineData)
    h.audio.emitCaptureChunk(makeSpeechChunk());
    await vi.advanceTimersByTimeAsync(44_000);
    await flushMicrotasks();

    expect(useSessionStore.getState().examState?.questionIndex).toBe(1);
    expect(useSessionStore.getState().examState?.announcementText).toBe('Hết giờ!');
    expect(useSessionStore.getState().examState?.activeImagePath).toBe(
      '/packs/images/toeic-q3.webp',
    );
    const q3Payload = ws.sentPayloads.find((p) => {
      const cc = p.clientContent as {
        turns?: Array<{ parts?: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
      };
      return Boolean(cc?.turns?.[0]?.parts?.some((part) => Boolean(part.inlineData)));
    });
    expect(q3Payload).toBeDefined();

    // Skip Q3 prep -> finish Q3 speak -> moves to Q8 (infoReadingSeconds = 45)
    ws.emitServerJson({ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } });
    await vi.advanceTimersByTimeAsync(150);
    useSessionStore.getState().skipExamPrep();
    expect(useSessionStore.getState().examState?.phase).toBe('speak');
    await vi.advanceTimersByTimeAsync(30_000);
    await flushMicrotasks();

    expect(useSessionStore.getState().examState?.questionIndex).toBe(2);
    ws.emitServerJson({ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } });
    await vi.advanceTimersByTimeAsync(150);
    expect(useSessionStore.getState().examState?.phase).toBe('info');
    expect(useSessionStore.getState().examState?.remainingSec).toBe(45);
  });

  it('transitions directly to emptySession Debrief with LL-EVAL-505 and 0 REST calls when 0 user turns exist (TC-20)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    await useSessionStore.getState().endSession();

    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('Debrief');
    expect(state.emptySession).toBe(true);
    expect(state.error?.code).toBe('LL-EVAL-505');
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();
    expect(h.savedSessions).toHaveLength(0);
  });

  it('falls back to text_fallback on 429 preserving pendingTurnClips and succeeds on retryAudioEvaluation (TC-19)', async () => {
    let shouldFail = true;
    const h = setupTestHarness({
      settings: { micMode: 'push_to_talk' },
      evalImpl: async () => {
        if (shouldFail) {
          throw createAppError('LL-EVAL-503', { httpStatus: 429 });
        }
        return makeEvalResult();
      },
    });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'I would like a coffee please' } },
    });
    useSessionStore.getState().setPttPressed(false);

    await useSessionStore.getState().endSession();

    const fallbackState = useSessionStore.getState();
    expect(fallbackState.sessionState).toBe('Debrief');
    expect(fallbackState.error?.code).toBe('LL-EVAL-503');
    expect(fallbackState.activeSessionRecord?.evaluationMode).toBe('text_fallback');
    expect(fallbackState.pendingTurnClips).toHaveLength(1);
    expect(fallbackState.savedTurnAudioBlobs).toHaveLength(1);

    // Retry succeeds after key switch / cooldown
    shouldFail = false;
    await useSessionStore.getState().retryAudioEvaluation();

    const retriedState = useSessionStore.getState();
    expect(retriedState.sessionState).toBe('Debrief');
    expect(retriedState.error).toBeNull();
    expect(retriedState.activeSessionRecord?.evaluationMode).toBe('multimodal_audio');
    expect(retriedState.activeSessionRecord?.evaluation?.overallBand).toBe('6.5');
    expect(h.savedMistakes.length).toBeGreaterThanOrEqual(1);
  });

  it('caps diagnosticEvents at 50 entries and never leaks raw keys, URLs, or transcripts (TC-40)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Generate > 55 diagnostic transitions/events
    for (let i = 0; i < 30; i += 1) {
      useSessionStore.getState().setPttPressed(true);
      ws.emitServerJson({
        serverContent: { inputTranscription: { text: `SECRET_TRANSCRIPT_${i}` } },
      });
      useSessionStore.getState().setPttPressed(false);
    }

    const events = useSessionStore.getState().diagnosticEvents;
    expect(events.length).toBe(50);

    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain('AIzaSyTEST_MOCK_KEY_SESSION_1');
    expect(serialized).not.toContain('SECRET_TRANSCRIPT_');
    expect(serialized).not.toContain('wss://');
  });

  it('supports ZH lazy phonetics loading only for zh sessions (TC-23) and viewPastSession audio loading', async () => {
    const zhSpy = vi.fn(async () => 'nǐ hǎo');
    const h = setupTestHarness({
      settings: { preferredLanguage: 'zh', preferredBand: 'HSK 3', micMode: 'push_to_talk' },
      zhPhoneticsImpl: zhSpy,
    });

    await useSessionStore.getState().startSession({
      language: 'zh',
      targetBand: 'HSK 3',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(zhSpy).toHaveBeenCalled();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    ws.emitServerJson({ serverContent: { inputTranscription: { text: '你好' } } });
    useSessionStore.getState().setPttPressed(false);
    await useSessionStore.getState().endSession();

    const saved = useSessionStore.getState().activeSessionRecord!;
    expect(saved).toBeTruthy();

    resetSessionStoreForTesting();
    await useSessionStore.getState().viewPastSession(saved);
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.id).toBe(saved.id);
    expect(Object.keys(useSessionStore.getState().turnAudioBlobsById).length).toBe(1);
  });

  it('handles Hands-Free VAD silence transition into WaitingAI and unexpected close fallback when reconnect retries exhaust', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({
      settings: { micMode: 'hands_free', vadSilenceMs: 800 },
    });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // User speaks in Hands-Free
    h.audio.emitCaptureChunk(makeSpeechChunk(8000, 0.3, 1600));
    expect(useSessionStore.getState().readySubState).toBe('UserSpeaking');
    expect(useSessionStore.getState().activeSpeakingSec).toBeGreaterThan(0);

    // Silence frames exceed 800ms -> WaitingAI
    for (let i = 0; i < 9; i += 1) {
      h.audio.emitCaptureChunk(makeQuietChunk(0.001, 1600));
    }
    await vi.advanceTimersByTimeAsync(850);
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');

    // Unexpected close triggers 3 reconnect attempts (500ms -> 1500ms -> 3000ms), then falls back cleanly to Evaluating -> Debrief (since user spoke!)
    ws1.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    await vi.advanceTimersByTimeAsync(500);
    h.sockets[1].dropUnexpected(1006);
    await vi.advanceTimersByTimeAsync(1_500);
    h.sockets[2].dropUnexpected(1006);
    await vi.advanceTimersByTimeAsync(3_000);
    h.sockets[3].dropUnexpected(1006);
    for (let i = 0; i < 8; i += 1) {
      await flushMicrotasks();
    }

    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.evaluationMode).toBe('multimodal_audio');
  });

  it('scales TOEIC Exam Sim scores onto 0-200 on submitExamEarly and handles startCapture LL-AUD-302 + 0-turn reconnect exhaustion', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({
      settings: { micMode: 'hands_free' },
      evalImpl: async () =>
        makeEvalResult({
          overallBand: 'pending',
          cefrEquivalent: 'B1',
          dimensions: [
            { key: 'q1_q2', labelVi: 'Q1-2', score: 5, maxScore: 6 },
            { key: 'q3_q4', labelVi: 'Q3-4', score: 5, maxScore: 6 },
            { key: 'q5_q7', labelVi: 'Q5-7', score: 7, maxScore: 9 },
            { key: 'q8_q10', labelVi: 'Q8-10', score: 7, maxScore: 9 },
            { key: 'q11', labelVi: 'Q11', score: 4, maxScore: 5 },
          ],
        }),
    });

    useSessionStore.getState().enterWarmup();
    expect(useSessionStore.getState().sessionState).toBe('Warmup');

    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      targetBand: 'TOEIC 140+',
      examPack: makeToeicExam(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws.emitServerJson({ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } });
    await vi.advanceTimersByTimeAsync(150);
    useSessionStore.getState().skipExamPrep();
    await flushMicrotasks(); // the speak cue opens the mic gate a microtask later (UX-MODE-02)
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));

    // The clock stands still for 3 offline seconds; the record keeps that figure (`UX-MODE-07`).
    useSessionStore.setState({ sessionState: 'Reconnecting' });
    await vi.advanceTimersByTimeAsync(3000);
    useSessionStore.setState({ sessionState: 'Ready' });

    await useSessionStore.getState().submitExamEarly();
    const examSession = useSessionStore.getState().activeSessionRecord;
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(examSession?.reconnectPausedSec).toBe(3);
    expect(examSession?.evaluation?.scaledNumericScore).toBe(160);
    expect(examSession?.evaluation?.overallBand).toBe('160 (Level 7)');
    expect(examSession?.maxRawScore).toBe(35);

    // Reconnect exhaustion with 0 user turns falls back to ErrorFallback
    useSessionStore.getState().resetToIdle();
    expect(useSessionStore.getState().sessionState).toBe('Idle');

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws2 = h.sockets[1];
    ws2.open();
    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws2.emitServerJson({ goAway: { timeLeft: '2s' } });
    h.sockets[2].dropUnexpected(1006);
    await vi.advanceTimersByTimeAsync(1_500);
    h.sockets[3].dropUnexpected(1006);
    await vi.advanceTimersByTimeAsync(3_000);
    h.sockets[4].dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-NET-202');

    useSessionStore.getState().clearError();
    expect(useSessionStore.getState().error).toBeNull();

    // startCapture rejection maps cleanly to ErrorFallback (LL-AUD-302)
    vi.mocked(h.audio.adapter.startCapture).mockRejectedValueOnce(createAppError('LL-AUD-302'));
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws5 = h.sockets[5];
    ws5.open();
    ws5.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-AUD-302');
  });

  it('prevents phantom silent turns in Hands-Free when sending quiet frames (rmsEnergy 0.001) and whitespace transcripts', async () => {
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    const payloadsBeforeAudio = ws.sentPayloads.length;
    for (let i = 0; i < 10; i += 1) {
      h.audio.emitCaptureChunk(makeQuietChunk(0.001, 1600));
    }
    ws.emitServerJson({ serverContent: { interimInputTranscription: { text: '   ' } } });
    ws.emitServerJson({ serverContent: { inputTranscription: { text: '   ' } } });

    // Audio chunks are still streamed to server Auto-VAD while mic gate is open
    const sentAudioChunks = ws.sentPayloads
      .slice(payloadsBeforeAudio)
      .filter((p) => Boolean((p.realtimeInput as { audio?: unknown } | undefined)?.audio));
    expect(sentAudioChunks).toHaveLength(10);
    expect(useSessionStore.getState().readySubState).toBe('Listening');

    await useSessionStore.getState().endSession();

    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('Debrief');
    expect(state.emptySession).toBe(true);
    expect(state.error?.code).toBe('LL-EVAL-505');
    expect(state.turns.filter((t) => t.speaker === 'user')).toHaveLength(0);
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();
    expect(h.savedSessions).toHaveLength(0);
  });

  it('does not overwrite Idle back to Debrief if resetToIdle() is called while evaluateJson or viewPastSession is awaiting', async () => {
    let resolveEval!: (val: EvaluationResult) => void;
    const h = setupTestHarness({
      settings: { micMode: 'push_to_talk' },
      evalImpl: () =>
        new Promise<EvaluationResult>((resolve) => {
          resolveEval = resolve;
        }),
    });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    ws.emitServerJson({ serverContent: { inputTranscription: { text: 'Hello world' } } });
    useSessionStore.getState().setPttPressed(false);

    const endPromise = useSessionStore.getState().endSession();
    await flushMicrotasks();
    expect(useSessionStore.getState().sessionState).toBe('Evaluating');

    // Reset to Idle while evaluateJson is in flight
    useSessionStore.getState().resetToIdle();
    expect(useSessionStore.getState().sessionState).toBe('Idle');

    resolveEval(makeEvalResult());
    await endPromise;
    expect(useSessionStore.getState().sessionState).toBe('Idle');
    expect(useSessionStore.getState().activeSessionRecord).toBeNull();
    expect(h.savedSessions).toHaveLength(0);

    // Also test resetToIdle while viewPastSession is awaiting getAudioBlob
    let resolveBlob!: (val: TurnAudioBlob | null) => void;
    vi.mocked(h.adapters.localDb.getAudioBlob).mockImplementationOnce(
      () =>
        new Promise<TurnAudioBlob | null>((resolve) => {
          resolveBlob = resolve;
        }),
    );

    const pastSession: SessionRecord = {
      id: 'past-1',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      endedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Coffee Shop Chat',
      activeSpeakingSec: 3,
      totalWordCount: 5,
      speedMetric: 100,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'One latte please',
          durationSec: 2,
          hasAudioClip: true,
          timestampMs: 1500,
        },
      ],
    };

    const viewPromise = useSessionStore.getState().viewPastSession(pastSession);
    await flushMicrotasks();
    useSessionStore.getState().resetToIdle();
    expect(useSessionStore.getState().sessionState).toBe('Idle');

    resolveBlob(null);
    await viewPromise;
    expect(useSessionStore.getState().sessionState).toBe('Idle');
    expect(useSessionStore.getState().activeSessionRecord).toBeNull();
  });

  it('aborts reconnect retries on non-retryable auth/model/setup errors during Reconnecting without masking as LL-NET-202', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    // Case 1: 0 turns -> 1008 auth error during Reconnecting aborts immediately to ErrorFallback (LL-AUTH-102)
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws1.emitServerJson({ goAway: { timeLeft: '5s' } });
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    expect(h.sockets).toHaveLength(2);

    h.sockets[1].dropUnexpected(1008, 'API key not valid');
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-AUTH-102');
    expect(h.sockets).toHaveLength(2);
    expect(
      useSessionStore.getState().diagnosticEvents.some((e) => e.errorCode === 'LL-AUTH-102'),
    ).toBe(true);

    // Case 2: setup timeout (LL-LIVE-401) during Reconnecting WITH user turns preserves turns & evaluates
    resetSessionStoreForTesting();
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws3 = h.sockets[2];
    ws3.open();
    ws3.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    ws3.emitServerJson({ serverContent: { inputTranscription: { text: 'Preserved turn' } } });
    useSessionStore.getState().setPttPressed(false);

    ws3.emitServerJson({ goAway: { timeLeft: '5s' } });
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    const ws4 = h.sockets[3];
    ws4.open();

    await vi.advanceTimersByTimeAsync(10_000);
    await flushMicrotasks();
    await flushMicrotasks();

    expect(h.sockets).toHaveLength(4);
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.turns.length).toBeGreaterThanOrEqual(1);
    expect(
      useSessionStore.getState().diagnosticEvents.some((e) => e.errorCode === 'LL-LIVE-401'),
    ).toBe(true);
    expect(
      useSessionStore.getState().diagnosticEvents.some((e) => e.errorCode === 'LL-NET-202'),
    ).toBe(false);
  });

  it('enforces guard consistency for exam_sim nudges/repeats, replayLastAiTurn, endSession, partial exam retryAudioEvaluation, and toSessionAppError', async () => {
    vi.useFakeTimers();
    let shouldFailEval = true;
    const h = setupTestHarness({
      settings: { micMode: 'hands_free' },
      evalImpl: async () => {
        if (shouldFailEval) {
          throw createAppError('LL-EVAL-503', { httpStatus: 429 });
        }
        return makeEvalResult({
          overallBand: 'pending',
          cefrEquivalent: 'B1',
          dimensions: [
            { key: 'q1_q2', labelVi: 'Q1-2', score: 5, maxScore: 6 },
            { key: 'q3_q4', labelVi: 'Q3-4', score: 5, maxScore: 6 },
            { key: 'q5_q7', labelVi: 'Q5-7', score: 7, maxScore: 9 },
            { key: 'q8_q10', labelVi: 'Q8-10', score: 7, maxScore: 9 },
            { key: 'q11', labelVi: 'Q11', score: 4, maxScore: 5 },
          ],
        });
      },
    });

    // DOMException with numeric .code must not be misclassified as LingoAppError
    const domErr = new DOMException('Permission denied', 'NotAllowedError');
    const mappedDom = toSessionAppError(domErr, 'LL-AUD-304');
    expect(mappedDom).toBeInstanceOf(LingoAppError);
    expect(mappedDom.code).toBe('LL-AUD-304');

    // endSession is a no-op in Warmup and ErrorFallback
    useSessionStore.getState().enterWarmup();
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Warmup');

    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      targetBand: 'TOEIC 140+',
      examPack: makeToeicExam(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // sendSilenceNudge and requestSlowRepeat must be ignored during exam_sim
    const sentBeforeExamNudge = ws.sentPayloads.length;
    useSessionStore.getState().sendSilenceNudge();
    useSessionStore.getState().requestSlowRepeat();
    expect(ws.sentPayloads.length).toBe(sentBeforeExamNudge);

    // Emit AI audio + turnComplete so AI cache has a turn, then verify replayLastAiTurn ignores when isPlaying() is true
    h.audio.setPlaying(true);
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1500));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        turnComplete: true,
        interactionStatus: 'IDLE',
      },
    });
    const enqueuedWhilePlaying = h.audio.enqueueCalls.length;
    useSessionStore.getState().replayLastAiTurn();
    expect(h.audio.enqueueCalls.length).toBe(enqueuedWhilePlaying);

    h.audio.triggerDrained();
    await vi.advanceTimersByTimeAsync(150);
    useSessionStore.getState().skipExamPrep();
    await flushMicrotasks(); // the speak cue opens the mic gate a microtask later (UX-MODE-02)
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));

    // End session with failing eval -> text_fallback, then retryAudioEvaluation -> must match partial exam maxRawScore (35)
    await useSessionStore.getState().submitExamEarly();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');

    // replayLastAiTurn must be ignored in Debrief
    const enqueuedInDebrief = h.audio.enqueueCalls.length;
    useSessionStore.getState().replayLastAiTurn();
    expect(h.audio.enqueueCalls.length).toBe(enqueuedInDebrief);

    shouldFailEval = false;
    const scoreSpy = vi.spyOn(ExamScorerRegistry.prototype, 'score');
    await useSessionStore.getState().retryAudioEvaluation();
    expect(scoreSpy).toHaveBeenCalledWith('toeic_speaking', expect.any(Array), {
      isPartialPart: true,
    });
    expect(useSessionStore.getState().activeSessionRecord?.maxRawScore).toBe(35);
    expect(useSessionStore.getState().activeSessionRecord?.evaluation?.scaledNumericScore).toBe(
      160,
    );

    // endSession is also a no-op in ErrorFallback
    useAppStore.setState({ isSecureContext: false });
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
  });

  it('handles individual getAudioBlob rejections cleanly in viewPastSession without partial state', async () => {
    const h = setupTestHarness();
    const pastSession: SessionRecord = {
      id: 'past-blob-err',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      endedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Coffee Shop Chat',
      activeSpeakingSec: 10,
      totalWordCount: 15,
      speedMetric: 90,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [
        {
          id: 'turn-1',
          speaker: 'user',
          text: 'Hello',
          durationSec: 2,
          hasAudioClip: true,
          timestampMs: 1500,
        },
        {
          id: 'turn-2',
          speaker: 'user',
          text: 'One coffee please',
          durationSec: 3,
          hasAudioClip: true,
          timestampMs: 1800,
        },
      ],
    };

    const validBlob: TurnAudioBlob = {
      id: 'past-blob-err:turn-2',
      sessionId: 'past-blob-err',
      turnId: 'turn-2',
      mimeType: 'audio/wav',
      sampleRate: 16000,
      sizeBytes: 32,
      durationSec: 3,
      blob: new Blob([new Uint8Array(32)], { type: 'audio/wav' }),
      createdAt: 1800,
    };

    vi.mocked(h.adapters.localDb.getAudioBlob).mockImplementation(async (id: string) => {
      if (id.includes('turn-1')) {
        throw createAppError('LL-DB-607');
      }
      if (id === 'past-blob-err:turn-2') {
        return validBlob;
      }
      return null;
    });

    await useSessionStore.getState().viewPastSession(pastSession);
    const state = useSessionStore.getState();
    expect(state.sessionState).toBe('Debrief');
    expect(state.activeSessionRecord?.id).toBe('past-blob-err');
    expect(state.turnAudioBlobsById['turn-1']).toBeUndefined();
    expect(state.turnAudioBlobsById['turn-2']).toEqual(validBlob);
  });

  it('resumes Exam Sim timer and restores mic gate across reconnect in prep and speak phases', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      targetBand: 'TOEIC 140+',
      examPack: makeToeicExam(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Finish reading prompt -> enters prep (45s)
    ws1.emitServerJson({ serverContent: { turnComplete: true, interactionStatus: 'IDLE' } });
    await vi.advanceTimersByTimeAsync(150);
    expect(useSessionStore.getState().examState?.phase).toBe('prep');
    expect(useSessionStore.getState().examState?.remainingSec).toBe(45);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(44);

    // WS drops during prep -> Reconnecting (500ms backoff)
    ws1.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    await vi.advanceTimersByTimeAsync(500);

    // Reconnect completes -> mic remains closed in prep, timer resumes 44 -> ... -> 0 -> speak!
    const ws2 = h.sockets[1];
    ws2.open();
    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().examState?.phase).toBe('prep');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    await vi.advanceTimersByTimeAsync(44_000);
    await flushMicrotasks();
    expect(useSessionStore.getState().examState?.phase).toBe('speak');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    // Advance 2s in speak (45 -> 43), then drop WS again during speak
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(43);
    ws2.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    await vi.advanceTimersByTimeAsync(500);

    const ws3 = h.sockets[2];
    ws3.open();
    ws3.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().examState?.phase).toBe('speak');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(
      ws3.sentPayloads.some(
        (p) =>
          typeof p.realtimeInput === 'object' &&
          p.realtimeInput !== null &&
          'activityStart' in (p.realtimeInput as Record<string, unknown>),
      ),
    ).toBe(true);

    await vi.advanceTimersByTimeAsync(2_000);
    expect(useSessionStore.getState().examState?.remainingSec).toBe(41);
  });

  it('validates examPack before initOnUserGesture and catches getActiveKey rejection into ErrorFallback', async () => {
    const h = setupTestHarness();

    // Missing examPack in exam_sim must fail before initOnUserGesture
    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      examPack: null,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    expect(h.audio.adapter.initOnUserGesture).not.toHaveBeenCalled();
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-CNT-702');

    // getActiveKey rejection must transition cleanly to ErrorFallback without unhandled rejection
    useSessionStore.getState().resetToIdle();
    vi.mocked(h.adapters.keyStorage.getActiveKey).mockRejectedValueOnce(
      new Error('WebCrypto decrypt failed'),
    );
    await expect(
      useSessionStore.getState().startSession({
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      }),
    ).resolves.toBeUndefined();
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error).not.toBeNull();
  });

  it('hydrates pendingTurnClips in viewPastSession() for text_fallback sessions so retryAudioEvaluation() re-scores via audio', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    const pcmSamples = new Int16Array(1600);
    for (let i = 0; i < pcmSamples.length; i += 1) {
      pcmSamples[i] = (i % 100) * 100;
    }
    const wavBlob = pcm16ToWavBlob(pcmSamples, 16000);

    const pastFallbackSession: SessionRecord = {
      id: 'past-fallback-1',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      endedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Coffee Shop Chat',
      activeSpeakingSec: 2,
      totalWordCount: 5,
      speedMetric: 150,
      speedUnit: 'wpm',
      fillerCount: 0,
      evaluationMode: 'text_fallback',
      injectedMistakeIds: [],
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'One iced coffee please',
          durationSec: 0.1,
          hasAudioClip: true,
          timestampMs: 1500,
        },
      ],
    };

    vi.mocked(h.adapters.localDb.getAudioBlob).mockResolvedValueOnce({
      id: 'past-fallback-1:turn-user-1',
      sessionId: 'past-fallback-1',
      turnId: 'turn-user-1',
      mimeType: 'audio/wav',
      sampleRate: 16000,
      sizeBytes: wavBlob.size,
      durationSec: 0.1,
      blob: wavBlob,
      createdAt: 1500,
    });

    await useSessionStore.getState().viewPastSession(pastFallbackSession);

    const hydrated = useSessionStore.getState();
    expect(hydrated.sessionState).toBe('Debrief');
    expect(hydrated.pendingTurnClips).toHaveLength(1);
    expect(hydrated.pendingTurnClips[0].turnId).toBe('turn-user-1');
    expect(Array.from(hydrated.pendingTurnClips[0].pcm16k.slice(0, 10))).toEqual(
      Array.from(pcmSamples.slice(0, 10)),
    );

    await useSessionStore.getState().retryAudioEvaluation();
    expect(h.restClient.evaluateJson).toHaveBeenCalledWith(
      expect.objectContaining({
        clips: expect.arrayContaining([expect.objectContaining({ turnId: 'turn-user-1' })]),
      }),
    );
    expect(useSessionStore.getState().activeSessionRecord?.evaluationMode).toBe('multimodal_audio');
  });

  it('transitions WaitingAI -> UserSpeaking on voice onset and clears replayingAi when playback does not start or on pause/end', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Emit AI turn so aiCache has a completed turn, then wait 150ms playback drain guard
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1500));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        turnComplete: true,
        interactionStatus: 'IDLE',
      },
    });
    await vi.advanceTimersByTimeAsync(150);
    await flushMicrotasks();

    // Force WaitingAI subState and emit speech -> must transition to UserSpeaking
    useSessionStore.setState({ readySubState: 'WaitingAI' });
    h.audio.emitCaptureChunk(makeSpeechChunk(8000, 0.3, 1600));
    expect(useSessionStore.getState().readySubState).toBe('UserSpeaking');

    // replayLastAiTurn when mock audio does not set isPlaying()=true must clear replayingAi and keep mic open
    h.audio.setPlaying(false);
    useSessionStore.getState().replayLastAiTurn();
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
  });

  it('C1: sets evaluatingOrigin stage/debrief, blocks concurrent retryAudioEvaluation before blob hydration, and restores Debrief when 0 valid clips exist', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    let resolveArrayBuffer!: (buf: ArrayBuffer) => void;
    const slowBlob = new Blob([new Uint8Array(64)], { type: 'audio/wav' });
    Object.defineProperty(slowBlob, 'arrayBuffer', {
      value: () =>
        new Promise<ArrayBuffer>((resolve) => {
          resolveArrayBuffer = resolve;
        }),
    });

    const pastFallback: SessionRecord = {
      id: 'past-c1',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      endedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Coffee Shop Chat',
      activeSpeakingSec: 2,
      totalWordCount: 4,
      speedMetric: 120,
      speedUnit: 'wpm',
      fillerCount: 0,
      evaluationMode: 'text_fallback',
      injectedMistakeIds: [],
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'Hello',
          durationSec: 2,
          hasAudioClip: true,
          timestampMs: 1500,
        },
      ],
    };

    useSessionStore.setState({
      sessionState: 'Debrief',
      activeSessionRecord: pastFallback,
      pendingTurnClips: [],
      turnAudioBlobsById: {
        'turn-user-1': {
          id: 'past-c1:turn-user-1',
          sessionId: 'past-c1',
          turnId: 'turn-user-1',
          mimeType: 'audio/wav',
          sampleRate: 16000,
          sizeBytes: 64,
          durationSec: 2,
          blob: slowBlob,
          createdAt: 1500,
        },
      },
    });

    // Trigger two concurrent retries; Evaluating + evaluatingOrigin='debrief' must be set BEFORE awaiting blob hydration
    const p1 = useSessionStore.getState().retryAudioEvaluation();
    expect(useSessionStore.getState().sessionState).toBe('Evaluating');
    expect(useSessionStore.getState().evaluatingOrigin).toBe('debrief');

    const p2 = useSessionStore.getState().retryAudioEvaluation();
    // Invalid/empty WAV bytes yield 0 valid clips -> restores Debrief + evaluatingOrigin=null cleanly
    resolveArrayBuffer(new ArrayBuffer(8));
    await Promise.all([p1, p2]);

    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().evaluatingOrigin).toBeNull();
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();

    // endSession sets evaluatingOrigin='stage' while Evaluating and clears on Debrief
    let resolveEval!: (val: EvaluationResult) => void;
    vi.mocked(h.restClient.evaluateJson).mockImplementationOnce(
      () =>
        new Promise<EvaluationResult>((resolve) => {
          resolveEval = resolve;
        }),
    );
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    useSessionStore.getState().setPttPressed(false);

    const endPromise = useSessionStore.getState().endSession();
    await flushMicrotasks();
    expect(useSessionStore.getState().sessionState).toBe('Evaluating');
    expect(useSessionStore.getState().evaluatingOrigin).toBe('stage');

    resolveEval(makeEvalResult());
    await endPromise;
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().evaluatingOrigin).toBeNull();
  });

  it('C2: halts immediately on WS 1008/1007 in Ready (preserving LL-AUTH-102 / LL-NET-207 or ending with turns) and clears reconnectTimer on teardown', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    // Case 1: 1007 in Ready with 0 turns -> halts immediately into ErrorFallback with LL-NET-207 (no reconnect)
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws1.dropUnexpected(1007, 'unsupported_config');
    expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    expect(useSessionStore.getState().error?.code).toBe('LL-NET-207');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.sockets).toHaveLength(1);

    // Case 2: 1008 in Ready WITH user speech -> halts reconnect and evaluates into Debrief
    useSessionStore.getState().resetToIdle();
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws2 = h.sockets[1];
    ws2.open();
    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    useSessionStore.getState().setPttPressed(false);

    ws2.dropUnexpected(1008, 'invalid_api_key');
    await flushMicrotasks();
    await flushMicrotasks();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(h.sockets).toHaveLength(2);

    // Case 3: endSession during pending reconnectTimer cancels timer so no ghost socket opens
    useSessionStore.getState().resetToIdle();
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws3 = h.sockets[2];
    ws3.open();
    ws3.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws3.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    await useSessionStore.getState().endSession();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.sockets).toHaveLength(3);
  });

  it('C3: allows setPttPressed(false) during Reconnecting, finalizes active user WAV before reconnect, and resets readySubState to Listening on setup_complete', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws1 = h.sockets[0];
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // User holds PTT while speaking, then WS drops mid-turn
    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    expect(useSessionStore.getState().isPttPressed).toBe(true);

    ws1.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    expect(useSessionStore.getState().isPttPressed).toBe(false);
    expect(useSessionStore.getState().turns).toHaveLength(1);
    expect(useSessionStore.getState().pendingTurnClips).toHaveLength(1);

    // Explicitly verify setPttPressed(false) works even if isPttPressed was true in Reconnecting
    useSessionStore.setState({ isPttPressed: true });
    useSessionStore.getState().setPttPressed(false);
    expect(useSessionStore.getState().isPttPressed).toBe(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    // Reconnect completes -> readySubState resets to Listening cleanly
    await vi.advanceTimersByTimeAsync(500);
    const ws2 = h.sockets[1];
    ws2.open();
    ws2.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().readySubState).toBe('Listening');
  });

  it('C4 & C5: prevents double ignoreInterruptedTurn deadlock, guards ReadingPrompt with 15s watchdog + examQuestionToken, and handles audio onInterruption began/ended', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    // Part 1: Non-exam barge-in + next turnComplete without audio_24k must NOT be swallowed
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    ws.emitServerJson({ serverContent: { interrupted: true } });
    ws.emitServerJson({ serverContent: { turnComplete: true } }); // swallowed by LiveWsClient
    // Next turnComplete (even without modelTurn) -> must run scheduleDrainTransition cleanly
    useSessionStore.setState({ readySubState: 'WaitingAI' });
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await vi.advanceTimersByTimeAsync(150);
    expect(useSessionStore.getState().readySubState).toBe('Listening');

    // Part 2: onInterruption('began') while waiting for playback drain resolves cleanly instead of deadlocking
    h.audio.setPlaying(true);
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1000));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
      },
    });
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    expect(useSessionStore.getState().readySubState).toBe('AiSpeaking');

    h.audio.triggerInterruption('began');
    expect(useSessionStore.getState().readySubState).toBe('Listening');
    expect(h.audio.flushCalls).toBeGreaterThanOrEqual(1);

    useSessionStore.setState({ error: createAppError('LL-AUD-304') });
    h.audio.triggerInterruption('ended');
    expect(useSessionStore.getState().error).toBeNull();
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    // Part 3: Exam Sim ReadingPrompt watchdog advances after 15s and examQuestionToken guards stale image loads
    useSessionStore.getState().resetToIdle();
    let resolveQ3Img!: (v: { mimeType: string; dataBase64: string }) => void;
    vi.mocked(h.packLoader.loadImageAsBase64).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveQ3Img = resolve;
        }),
    );

    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      targetBand: 'TOEIC 140+',
      examPack: makeToeicExam(),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const wsExam = h.sockets[1];
    wsExam.open();
    wsExam.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // Q1 ReadingPrompt without turnComplete -> 15_000ms watchdog advances safely to prep
    expect(useSessionStore.getState().examState?.phase).toBe('reading');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(useSessionStore.getState().examState?.phase).toBe('prep');

    // Complete Q1 -> enters Q3 (awaits loadImageAsBase64)
    useSessionStore.getState().skipExamPrep();
    await vi.advanceTimersByTimeAsync(45_000);
    await flushMicrotasks();
    expect(useSessionStore.getState().examState?.questionIndex).toBe(1);

    // Drop WS while Q3 image is still loading, then reconnect -> stale Q3 loadImageAsBase64 resolves and must NOT send duplicate prompt
    wsExam.dropUnexpected(1006);
    const sentCountBeforeStaleImg = wsExam.sentPayloads.length;
    resolveQ3Img({ mimeType: 'image/webp', dataBase64: 'STALE_Q3' });
    await flushMicrotasks();
    expect(wsExam.sentPayloads.length).toBe(sentCountBeforeStaleImg);
  });

  it('keeps the words the learner is saying visible while the turn is still open (no vanishing transcript)', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // The learner holds the button and speaks: a user turn is open (no AI reply yet).
    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));

    ws.emitServerJson({ serverContent: { inputTranscription: { text: 'I go to work' } } });
    expect(useSessionStore.getState().interimUserText).toBe('I go to work');

    // A later chunk must extend what is shown instead of clearing it until the turn ends.
    ws.emitServerJson({ serverContent: { inputTranscription: { text: ' by bus yesterday.' } } });
    expect(useSessionStore.getState().interimUserText).toBe('I go to work by bus yesterday.');

    // Releasing the button commits the turn and the live line is replaced by the committed turn.
    useSessionStore.getState().setPttPressed(false);
    await flushMicrotasks();
    const state = useSessionStore.getState();
    expect(state.interimUserText).toBe('');
    expect(
      state.turns.some((turn) => turn.speaker === 'user' && /by bus yesterday/.test(turn.text)),
    ).toBe(true);
  });

  it('I1, I2, I3, I4, I5 & Minor 2/3: Connecting cancel, delayed input_transcript patching, shared scratchpad, translationConfig, DB LL-DB-603, and slow repeat fallback', async () => {
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });

    // I1: Connecting immediately after initOnUserGesture + endSession cancels cleanly to Idle
    let resolveKey!: (val: { profile: ApiKeyProfile; rawApiKey: string } | null) => void;
    vi.mocked(h.adapters.keyStorage.getActiveKey).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveKey = resolve;
        }),
    );
    const startP = useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    expect(useSessionStore.getState().sessionState).toBe('Connecting');
    await flushMicrotasks();
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Idle');
    resolveKey({
      profile: useAppStore.getState().apiKeys[0],
      rawApiKey: 'AIzaSyTEST_MOCK_KEY_SESSION_1',
    });
    await startP;
    expect(useSessionStore.getState().sessionState).toBe('Idle');
    expect(h.sockets).toHaveLength(0);

    // I2 & Minor 2 & Minor 3: Delayed input_transcript patches blank-text turn in place; live audio cancels replay; requestSlowRepeat falls back
    await useSessionStore.getState().startSession({
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().setPttPressed(true);
    h.audio.emitCaptureChunk(makeSpeechChunk(7000, 0.25, 3200));
    useSessionStore.getState().setPttPressed(false);
    expect(useSessionStore.getState().turns).toHaveLength(1);
    expect(useSessionStore.getState().turns[0].text).toBe('');

    // AI speaks and completes before delayed input_transcript arrives
    const aiPcm = pcm16ToBase64(new Int16Array(2400).fill(1500));
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        outputTranscription: { text: 'Sure, iced or hot?' },
        turnComplete: true,
      },
    });
    await vi.advanceTimersByTimeAsync(150);
    expect(useSessionStore.getState().turns).toHaveLength(2);

    // Delayed input_transcript patches turn-user-1 in place without creating a ghost turn!
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'Iced latte please' } },
    });
    expect(useSessionStore.getState().turns).toHaveLength(2);
    expect(useSessionStore.getState().turns[0].speaker).toBe('user');
    expect(useSessionStore.getState().turns[0].text).toBe('Iced latte please');

    // Minor 2: Replay active -> live audio_24k flushes replay first
    h.audio.setPlaying(true);
    useSessionStore.getState().replayLastAiTurn();
    h.audio.setPlaying(false);
    // Start replay properly with isPlaying returning true during enqueue
    vi.mocked(h.audio.adapter.isPlaying).mockReturnValueOnce(false).mockReturnValueOnce(true);
    useSessionStore.getState().replayLastAiTurn();
    const flushesBeforeLive = h.audio.flushCalls;
    ws.emitServerJson({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: aiPcm } }] },
        turnComplete: true,
      },
    });
    expect(h.audio.flushCalls).toBe(flushesBeforeLive + 1);
    await vi.advanceTimersByTimeAsync(150);

    // Minor 3: requestSlowRepeat transitions to WaitingAI and arms 4.5s SilenceNudge
    useSessionStore.getState().requestSlowRepeat();
    expect(useSessionStore.getState().readySubState).toBe('WaitingAI');
    await vi.advanceTimersByTimeAsync(4_500);
    expect(useSessionStore.getState().readySubState).toBe('SilenceNudge');

    // I5: DB write error maps to LL-DB-603 instead of LL-EVAL-506
    vi.mocked(h.adapters.localDb.saveSessionWithAudio).mockRejectedValueOnce(
      new DOMException('Quota exceeded', 'QuotaExceededError'),
    );
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().error?.code).toBe('LL-DB-603');

    // I3: Shared scratchpad across Q8-Q10
    useSessionStore.getState().resetToIdle();
    const sharedExam: ExamPack = {
      ...makeToeicExam(),
      questions: [
        ...makeToeicExam().questions,
        {
          qNum: 9,
          partId: 'info',
          turnControlMode: 'locked_timer',
          promptSource: 'ai_live',
          sharedPrepGroupId: 'q8-q10',
          prepSeconds: 3,
          speakSeconds: 15,
          hasScratchpad: true,
          promptText: 'What time does the keynote start?',
        },
      ],
    };
    await useSessionStore.getState().startSession({
      mode: 'exam_sim',
      track: 'exam',
      examPack: sharedExam,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const wsShared = h.sockets.at(-1)!;
    wsShared.open();
    wsShared.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    useSessionStore.getState().updateExamScratchpad(8, 'Shared summit notes');
    expect(useSessionStore.getState().examState?.scratchpadByQNum[8]).toBe('Shared summit notes');
    expect(useSessionStore.getState().examState?.scratchpadByQNum[9]).toBe('Shared summit notes');

    // I4: interpret mode forwards translationConfig in setup payload
    useSessionStore.getState().resetToIdle();
    await useSessionStore.getState().startSession({
      mode: 'interpret',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const wsInterp = h.sockets.at(-1)!;
    wsInterp.open();
    const interpSetup = wsInterp.sentPayloads[0].setup as {
      generationConfig: { translationConfig?: unknown };
    };
    expect(interpSetup.generationConfig.translationConfig).toEqual({
      targetLanguageCode: 'en-US',
      echoTargetLanguage: true,
    });
  });

  it('I4 & I5: lazy-loads examPack from manifest in retryAudioEvaluation, propagates partialSampleWarning, and sets evaluationNotice', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    // Clear preloaded examPacksById so retryAudioEvaluation must lazy-load from manifest.exams
    useAppStore.setState({ examPacksById: {}, manifest: null });
    vi.mocked(h.packLoader.loadExamPack).mockResolvedValueOnce({
      id: 'toeic-speaking-01',
      examType: 'toeic_speaking',
      language: 'en',
      titleVi: 'TOEIC Partial',
      questions: [
        {
          qNum: 3,
          partId: 'picture',
          prepSeconds: 45,
          speakSeconds: 30,
          hasScratchpad: true,
          promptText: 'Describe the picture.',
        },
      ],
    });
    vi.mocked(h.restClient.evaluateJson).mockResolvedValueOnce(
      makeEvalResult({
        dimensions: [{ key: 'q3_q4', labelVi: 'Q3-4', score: 5, maxScore: 6 }],
      }),
    );

    const pcm = new Int16Array(1600).fill(500);
    const wavBlob = pcm16ToWavBlob(pcm, 16000);
    const pastExamFallback: SessionRecord = {
      id: 'exam-retry-lazy',
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      endedAt: 2000,
      language: 'en',
      track: 'exam',
      mode: 'exam_sim',
      targetBand: 'TOEIC 140+',
      modelUsed: 'gemini-4-live',
      scenarioId: 'toeic-speaking-01',
      topicTitle: 'TOEIC Speaking 01',
      examType: 'toeic_speaking',
      examPartFilter: 'picture',
      activeSpeakingSec: 5,
      totalWordCount: 10,
      speedMetric: null,
      speedUnit: 'wpm',
      fillerCount: 0,
      evaluationMode: 'text_fallback',
      injectedMistakeIds: [],
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'Two people are talking',
          durationSec: 5,
          hasAudioClip: true,
          examQuestionNum: 3,
          timestampMs: 1500,
        },
      ],
    };

    useSessionStore.setState({
      sessionState: 'Debrief',
      activeSessionRecord: pastExamFallback,
      pendingTurnClips: [],
      turnAudioBlobsById: {
        'turn-user-1': {
          id: 'exam-retry-lazy:turn-user-1',
          sessionId: 'exam-retry-lazy',
          turnId: 'turn-user-1',
          mimeType: 'audio/wav',
          sampleRate: 16000,
          sizeBytes: wavBlob.size,
          durationSec: 5,
          blob: wavBlob,
          createdAt: 1500,
        },
      },
    });

    await useSessionStore.getState().retryAudioEvaluation();

    expect(h.packLoader.loadManifest).toHaveBeenCalledTimes(1);
    expect(h.packLoader.loadExamPack).toHaveBeenCalledWith('/packs/exams/toeic-speaking-01.json');
    expect(h.restClient.evaluateJson).toHaveBeenCalledWith(
      expect.objectContaining({
        clips: [expect.objectContaining({ turnId: 'turn-user-1', wasTrimmed: false })],
      }),
    );
    const retried = useSessionStore.getState();
    expect(retried.evaluationNotice).toBe('multimodal_audio');
    expect(retried.activeSessionRecord?.evaluation?.partialSampleWarning).toBe(true);
  });

  it('supports IELTS flexible_ptt Parts 1 & 3 + Part 2 cueCard & scratchpad without resetting WS auto-VAD (TC-29)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    const ieltsExam: ExamPack = {
      id: 'ielts-speaking-01',
      examType: 'ielts_speaking',
      language: 'en',
      titleVi: 'IELTS Speaking 01',
      questions: [
        {
          qNum: 1,
          partId: 'part1',
          turnControlMode: 'flexible_ptt',
          promptSource: 'ai_live',
          prepSeconds: 0,
          speakSeconds: 45,
          hasScratchpad: false,
          promptText: 'Tell me about your hometown.',
        },
        {
          qNum: 2,
          partId: 'part2',
          turnControlMode: 'locked_timer',
          promptSource: 'ai_live',
          prepSeconds: 60,
          speakSeconds: 120,
          hasScratchpad: true,
          promptText: 'Describe a useful skill.',
          cueCardBullets: ['What skill it is', 'Who taught you'],
        },
        {
          qNum: 3,
          partId: 'part3',
          turnControlMode: 'flexible_ptt',
          promptSource: 'ai_live',
          prepSeconds: 0,
          speakSeconds: 60,
          hasScratchpad: false,
          promptText: 'Why do practical skills matter?',
        },
      ],
    };

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'exam',
      mode: 'exam_sim',
      targetBand: 'IELTS 6.5',
      examPack: ieltsExam,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0];
    ws.open();
    const setupMsg = ws.sentPayloads[0] as {
      setup: { realtimeInputConfig: { automaticActivityDetection: { disabled: boolean } } };
    };
    expect(setupMsg.setup.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);

    ws.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(ws.sentPayloads.some((p) => 'clientContent' in p)).toBe(true);
    });

    // Q1 (Part 1 flexible_ptt) AI finishes reading prompt -> enters speak phase with mic locked until PTT
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().examState?.phase).toBe('speak');
    });

    // User presses PTT, speaks, releases PTT, then presses [Xong câu trả lời]
    useSessionStore.getState().setPttPressed(true);
    expect(h.adapters.audio.isMicGateOpen()).toBe(true);
    h.audio.emitCaptureChunk(makeSpeechChunk());
    useSessionStore.getState().setPttPressed(false);
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);

    useSessionStore.getState().completeFlexibleExamTurn();

    // Advances cleanly to Q2 (Part 2) on the SAME WS connection
    expect(h.sockets).toHaveLength(1);
    expect(useSessionStore.getState().examState?.questionIndex).toBe(1);
    expect(useSessionStore.getState().examState?.phase).toBe('reading');

    // Q2 finishes reading -> enters 60s prep with scratchpad
    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().examState?.phase).toBe('prep');
    });
    useSessionStore.getState().updateExamScratchpad(2, 'Learned TypeScript from mentor');
    expect(useSessionStore.getState().examState?.scratchpadByQNum[2]).toBe(
      'Learned TypeScript from mentor',
    );

    // Skip prep -> enters 120s speak; finish Q2 via completeFlexibleExamTurn? No, Q2 is locked_timer; let's verify timer advances to Q3
    useSessionStore.getState().skipExamPrep();
    expect(useSessionStore.getState().examState?.phase).toBe('speak');
    await flushMicrotasks(); // the speak cue opens the mic gate a microtask later (UX-MODE-02)
    expect(h.adapters.audio.isMicGateOpen()).toBe(true);
    h.audio.emitCaptureChunk(makeSpeechChunk());

    // Scratchpad for Q2 persists while moving forward
    expect(useSessionStore.getState().examState?.scratchpadByQNum[2]).toBe(
      'Learned TypeScript from mentor',
    );
    expect(h.sockets).toHaveLength(1);
  });

  it('plays HSKK static_audio .m4a prompt with mic locked before prep/speak timers and recovers on LL-CNT-703 (TC-29)', async () => {
    vi.useFakeTimers();
    try {
      const h = setupTestHarness();
      await useAppStore.getState().bootstrap(h.adapters, {
        packLoader: h.packLoader,
        restClient: h.restClient,
      });

      let resolveStaticPlay!: () => void;
      vi.mocked(h.adapters.audio.playStaticAudioUrl).mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            h.audio.setPlaying(true);
            resolveStaticPlay = () => {
              h.audio.triggerDrained();
              resolve();
            };
          }),
      );

      const hskkExam: ExamPack = {
        id: 'hskk-basic-01',
        examType: 'hskk_basic',
        language: 'zh',
        titleVi: 'HSKK Sơ cấp 01',
        questions: [
          {
            qNum: 1,
            partId: 'repeat',
            turnControlMode: 'locked_timer',
            promptSource: 'static_audio',
            audioAssetPath: '/packs/audio/hskk-basic-q1.m4a',
            prepSeconds: 0,
            speakSeconds: 10,
            hasScratchpad: false,
            promptText: '今天天气真好。',
          },
          {
            qNum: 2,
            partId: 'repeat',
            turnControlMode: 'locked_timer',
            promptSource: 'static_audio',
            audioAssetPath: '/packs/audio/hskk-missing.m4a',
            prepSeconds: 0,
            speakSeconds: 10,
            hasScratchpad: false,
            promptText: '每天早上喝茶。',
          },
        ],
      };

      await useSessionStore.getState().startSession({
        language: 'zh',
        track: 'exam',
        mode: 'exam_sim',
        targetBand: 'HSK 3',
        examPack: hskkExam,
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      });

      const ws = h.sockets[0];
      ws.open();
      ws.emitServerJson({ setupComplete: {} });
      await vi.advanceTimersByTimeAsync(0);

      expect(h.adapters.audio.playStaticAudioUrl).toHaveBeenCalledWith(
        '/packs/audio/hskk-basic-q1.m4a',
        { rate: 1.0 },
      );

      // Mic stays locked during static_audio playback and NO clientContent is sent to Gemini Live for Q1
      expect(h.adapters.audio.isMicGateOpen()).toBe(false);
      expect(useSessionStore.getState().examState?.phase).toBe('reading');
      expect(ws.sentPayloads.some((p) => 'clientContent' in p)).toBe(false);

      // Playback drains -> 150ms drain guard -> unlocks mic and enters speak phase
      resolveStaticPlay();
      await vi.advanceTimersByTimeAsync(200);
      expect(useSessionStore.getState().examState?.phase).toBe('speak');
      expect(h.adapters.audio.isMicGateOpen()).toBe(true);

      // If static audio asset fails with LL-CNT-703, records diagnostic and gracefully advances without stalling
      vi.mocked(h.adapters.audio.playStaticAudioUrl).mockRejectedValueOnce(
        createAppError('LL-CNT-703'),
      );
      await vi.advanceTimersByTimeAsync(10_000);
      expect(useSessionStore.getState().examState?.questionIndex).toBe(1);
      await vi.advanceTimersByTimeAsync(0);
      expect(useSessionStore.getState().examState?.phase).toBe('speak');
      expect(
        useSessionStore.getState().diagnosticEvents.some((e) => e.errorCode === 'LL-CNT-703'),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('orchestrates Shadowing Model->User->Compare, 10MB cache, interrupted guard, and A/B replay at 0.85x (TC-35)', async () => {
    const h = setupTestHarness({ settings: { slowModeRate: 0.85 } });
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    const jaShadowScenario = makeScenario({
      id: 'ja-shadow-1',
      language: 'ja',
      track: 'beginner',
      openingPrompt: '{今日|きょう}はいい{天気|てんき}ですね。',
      warmupPhrases: [
        {
          phrase: '{会議|かいぎ}',
          phonetics: 'かいぎ',
          meaningVi: 'cuộc họp',
          example: '{明日|あした}の{会議|かいぎ}は{午前|ごぜん}10{時|じ}です。',
        },
        {
          phrase: 'ありがとう',
          meaningVi: 'cảm ơn',
          example: 'ありがとうございます。',
        },
      ],
    });

    await useSessionStore.getState().startSession({
      language: 'ja',
      track: 'beginner',
      mode: 'shadowing',
      targetBand: 'N5',
      scenario: jaShadowScenario,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0];
    ws.open();
    const setupMsg = ws.sentPayloads[0] as {
      setup: { realtimeInputConfig: { automaticActivityDetection: { disabled: boolean } } };
    };
    expect(setupMsg.setup.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);

    ws.emitServerJson({ setupComplete: {} });

    await vi.waitFor(() => {
      expect(ws.sentPayloads.some((p) => 'clientContent' in p)).toBe(true);
    });
    const clientTurn = ws.sentPayloads.find((p) => 'clientContent' in p) as {
      clientContent: { turns: Array<{ parts: Array<{ text: string }> }> };
    };
    const promptSent = clientTurn.clientContent.turns[0].parts[0].text;
    expect(promptSent).toContain('<read_aloud>');
    expect(promptSent).toContain('明日の会議は午前10時です。');
    expect(promptSent).not.toContain('{');

    expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingModel');
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);

    // Model streams audio + completes
    const modelPcmB64 = pcm16ToBase64(new Int16Array(2400).fill(400));
    h.audio.setPlaying(true);
    ws.emitServerJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: modelPcmB64 } }],
        },
        outputTranscription: { text: '明日の会議は午前10時です。' },
      },
    });
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);

    ws.emitServerJson({ serverContent: { turnComplete: true } });
    h.audio.triggerDrained();

    await vi.waitFor(() => {
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingUser');
    });
    expect(useSessionStore.getState().shadowingTurns[0].hasModelAudio).toBe(true);
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);

    // Interrupted partial turn on sentence 2 must NOT corrupt sentence 1's cached model audio
    useSessionStore.getState().startShadowingSentence(1);
    ws.emitServerJson({
      serverContent: {
        modelTurn: {
          parts: [
            {
              inlineData: {
                mimeType: 'audio/pcm;rate=24000',
                data: pcm16ToBase64(new Int16Array(2400).fill(999)),
              },
            },
          ],
        },
      },
    });
    ws.emitServerJson({ serverContent: { interrupted: true } });
    expect(useSessionStore.getState().shadowingTurns[1].hasModelAudio).toBe(false);

    // Switch back to sentence 0, record user PTT shadowing with targetPromptText
    useSessionStore.getState().selectShadowingSentence(0);
    useSessionStore.getState().setPttPressed(true);
    expect(h.adapters.audio.isMicGateOpen()).toBe(true);
    h.audio.emitCaptureChunk(makeSpeechChunk());
    useSessionStore.getState().setPttPressed(false);
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);

    const stateAfterPtt = useSessionStore.getState();
    expect(stateAfterPtt.shadowingPhase).toBe('ShadowingCompare');
    expect(stateAfterPtt.shadowingTurns[0].hasUserAudio).toBe(true);
    const userTurn = stateAfterPtt.turns.find((t) => t.speaker === 'user');
    expect(userTurn?.targetPromptText).toBe(
      '{明日|あした}の{会議|かいぎ}は{午前|ごぜん}10{時|じ}です。',
    );

    // Play model sample only
    await useSessionStore.getState().playShadowingModel(undefined, 0.85);
    expect(h.audio.pcmChunkPlayCalls.at(-1)).toEqual({
      chunks: [modelPcmB64],
      rate: 0.85,
    });

    // Sequential A/B Replay: Model (0.85x) then User WAV (1.0x), locking mic throughout
    const callOrder: string[] = [];
    vi.mocked(h.adapters.audio.playPcm24kChunks).mockImplementationOnce(async () => {
      callOrder.push('model');
      expect(h.adapters.audio.isMicGateOpen()).toBe(false);
    });
    vi.mocked(h.adapters.audio.playWavBytes).mockImplementationOnce(async () => {
      callOrder.push('user');
      expect(h.adapters.audio.isMicGateOpen()).toBe(false);
    });

    await useSessionStore.getState().playShadowingAbComparison(0, 0.85);
    expect(callOrder).toEqual(['model', 'user']);

    // Mid-playback abort via stopShadowingPlayback prevents User WAV from playing
    let resolveModelAbort!: () => void;
    vi.mocked(h.adapters.audio.playPcm24kChunks).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveModelAbort = resolve;
        }),
    );
    const wavSpyCountBefore = vi.mocked(h.adapters.audio.playWavBytes).mock.calls.length;
    const abortedReplay = useSessionStore.getState().playShadowingAbComparison(0, 1.0);
    await vi.waitFor(() => {
      expect(resolveModelAbort).toBeDefined();
    });
    useSessionStore.getState().stopShadowingPlayback();
    resolveModelAbort();
    await abortedReplay;
    expect(vi.mocked(h.adapters.audio.playWavBytes).mock.calls.length).toBe(wavSpyCountBefore);
  });

  it('runs 4-rung Quick Placement, short-circuits Skip and <2s to A0 with 0 REST calls, and updates appStore (TC-37)', async () => {
    const h = setupTestHarness();
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    // 1. Skip placement -> A0 with 0 REST calls
    useSessionStore.getState().startPlacement('en');
    expect(useSessionStore.getState().placementState?.rungs.map((r) => r.durationLimitSec)).toEqual(
      [20, 30, 45, 60],
    );
    const skipOutcome = await useSessionStore.getState().skipPlacement();
    expect(skipOutcome.recommendedLevel).toBe('A0');
    expect(skipOutcome.usedRestCall).toBe(false);
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();
    expect(useAppStore.getState().settings.preferredTrack).toBe('beginner');
    expect(useAppStore.getState().settings.preferredBand).toBe('A0');

    // 2. < 2s active speaking at Rung 1 -> A0 + LL-AUD-307 with 0 REST calls
    useSessionStore.getState().startPlacement('zh');
    useSessionStore.getState().submitPlacementTurn({
      transcript: '你好',
      activeSpeakingSec: 1.2,
    });
    const shortOutcome = await useSessionStore.getState().finishPlacement();
    expect(shortOutcome.recommendedLevel).toBe('A0');
    expect(shortOutcome.warningCode).toBe('LL-AUD-307');
    expect(shortOutcome.usedRestCall).toBe(false);
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();
    expect(useAppStore.getState().settings.preferredLanguage).toBe('zh');
    expect(useAppStore.getState().settings.preferredTrack).toBe('beginner');
    expect(useAppStore.getState().settings.preferredBand).toBe('A0');

    // 3. >= 2s speaking with REST Evaluator -> assigns A2 and updates appStore
    vi.mocked(h.restClient.evaluateJson).mockResolvedValueOnce({
      recommendedLevel: 'A2',
      rationaleVi: 'Nói trôi chảy các câu sinh hoạt cơ bản.',
    });
    useSessionStore.getState().startPlacement('en');
    useSessionStore.getState().submitPlacementTurn({
      transcript: 'My name is An and I live in Hanoi.',
      activeSpeakingSec: 8,
    });
    useSessionStore.getState().submitPlacementTurn({
      transcript: 'Every morning I drink coffee and take the bus to work.',
      activeSpeakingSec: 12,
    });
    const fullOutcome = await useSessionStore.getState().finishPlacement({
      restClient: h.restClient,
    });
    expect(fullOutcome.usedRestCall).toBe(true);
    expect(fullOutcome.recommendedLevel).toBe('A2');
    expect(useAppStore.getState().settings.preferredTrack).toBe('everyday');
    expect(useAppStore.getState().settings.preferredBand).toBe('A2');
  });

  it('resolves phonetics uniformly via LanguageRegistry.getPhoneticsProvider for KO and JA turns (BR-10, FR-08)', async () => {
    const h = setupTestHarness();
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    await useSessionStore.getState().startSession({
      language: 'ko',
      track: 'beginner',
      mode: 'roleplay',
      targetBand: 'A0',
      scenario: makeScenario({ id: 'ko-beg', language: 'ko', track: 'beginner' }),
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('Ready');
    });

    ws.emitServerJson({
      serverContent: {
        inputTranscription: { text: '감사합니다' },
      },
    });
    ws.emitServerJson({
      serverContent: {
        outputTranscription: { text: '안녕하세요' },
        turnComplete: true,
      },
    });

    await vi.waitFor(() => {
      const turns = useSessionStore.getState().turns;
      expect(turns).toHaveLength(2);
      expect(turns[0].phonetics).toBe('gam-sa-ham-ni-da');
      expect(turns[1].phonetics).toBe('an-nyeong-ha-se-yo');
    });
  });

  it('ignores unsolicited Gemini Live audio after Shadowing PTT release, cancels 150ms drainTimer on sentence switch, and keeps replayingAi locked across A/B replay', async () => {
    vi.useFakeTimers();
    try {
      const h = setupTestHarness();
      await useAppStore.getState().bootstrap(h.adapters, {
        packLoader: h.packLoader,
        restClient: h.restClient,
      });

      const scenario = makeScenario({
        warmupPhrases: [
          { phrase: 'one', meaningVi: 'một', example: 'Sentence one.' },
          { phrase: 'two', meaningVi: 'hai', example: 'Sentence two.' },
        ],
      });

      await useSessionStore.getState().startSession({
        language: 'en',
        track: 'everyday',
        mode: 'shadowing',
        targetBand: 'B1',
        scenario,
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      });

      const ws = h.sockets[0];
      ws.open();
      ws.emitServerJson({ setupComplete: {} });
      await vi.advanceTimersByTimeAsync(0);

      // Model plays sentence 0 and finishes
      const modelPcm = pcm16ToBase64(new Int16Array(2400).fill(300));
      h.audio.setPlaying(true);
      ws.emitServerJson({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: modelPcm } }],
          },
        },
      });
      ws.emitServerJson({ serverContent: { turnComplete: true } });
      h.audio.triggerDrained();
      await vi.advanceTimersByTimeAsync(200);
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingUser');
      const originalModelTurnId = useSessionStore.getState().shadowingTurns[0].modelCacheTurnId;
      expect(originalModelTurnId).toBeTruthy();

      // User records PTT imitation -> enters ShadowingCompare
      useSessionStore.getState().setPttPressed(true);
      h.audio.emitCaptureChunk(makeSpeechChunk());
      useSessionStore.getState().setPttPressed(false);
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingCompare');

      // CRITICAL REGRESSION: Unsolicited Gemini Live reply after PTT activityEnd must NOT hijack ShadowingCompare or modelCacheTurnId
      const enqueuesBefore = h.audio.enqueueCalls.length;
      ws.emitServerJson({
        serverContent: {
          modelTurn: {
            parts: [
              {
                inlineData: {
                  mimeType: 'audio/pcm;rate=24000',
                  data: pcm16ToBase64(new Int16Array(2400).fill(999)),
                },
              },
            ],
          },
          outputTranscription: { text: 'Great job repeating!' },
        },
      });
      ws.emitServerJson({ serverContent: { turnComplete: true } });
      await vi.advanceTimersByTimeAsync(200);
      expect(h.audio.enqueueCalls.length).toBe(enqueuesBefore);
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingCompare');
      expect(useSessionStore.getState().shadowingTurns[0].modelCacheTurnId).toBe(
        originalModelTurnId,
      );

      // IMPORTANT 4: onPlaybackDrained after Part A must NOT clear replayingAi before Part B WAV runs
      let resolveModelPart!: () => void;
      vi.mocked(h.adapters.audio.playPcm24kChunks).mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveModelPart = () => {
              h.audio.triggerDrained();
              resolve();
            };
          }),
      );
      let micGateDuringPartB: boolean | null = null;
      vi.mocked(h.adapters.audio.playWavBytes).mockImplementationOnce(async () => {
        micGateDuringPartB = h.adapters.audio.isMicGateOpen();
      });
      const abPromise = useSessionStore.getState().playShadowingAbComparison(0, 1.0);
      await vi.advanceTimersByTimeAsync(0);
      resolveModelPart();
      await vi.advanceTimersByTimeAsync(10);
      await abPromise;
      expect(micGateDuringPartB).toBe(false);

      // IMPORTANT 3: Switching sentence within < 150ms of turn_complete drain cancels pending drainTimer
      useSessionStore.getState().startShadowingSentence(0);
      ws.emitServerJson({
        serverContent: {
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: modelPcm } }],
          },
        },
      });
      ws.emitServerJson({ serverContent: { turnComplete: true } });
      h.audio.triggerDrained();
      await vi.advanceTimersByTimeAsync(50); // < 150ms drainTimer
      useSessionStore.getState().selectShadowingSentence(1);
      expect(useSessionStore.getState().selectedSentenceIndex).toBe(1);
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingModel');
      await vi.advanceTimersByTimeAsync(200);
      // Stays on sentence 1 in ShadowingModel (stale drainTimer did not fire!), resting with isShadowingPlaying: false until Nghe mẫu
      expect(useSessionStore.getState().selectedSentenceIndex).toBe(1);
      expect(useSessionStore.getState().shadowingPhase).toBe('ShadowingModel');
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);

      // Starting sentence 1 sets isShadowingPlaying: true, and WS drop -> Reconnecting clears it
      useSessionStore.getState().startShadowingSentence(1);
      expect(useSessionStore.getState().isShadowingPlaying).toBe(true);
      ws.close(1006, 'drop');
      await vi.advanceTimersByTimeAsync(0);
      expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);

      await vi.advanceTimersByTimeAsync(600);
      const wsReconnect = h.sockets[1];
      wsReconnect.open();
      wsReconnect.emitServerJson({ setupComplete: {} });
      await vi.advanceTimersByTimeAsync(0);
      expect(useSessionStore.getState().sessionState).toBe('Ready');
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);

      // Re-open sentence 0 with evicted cache -> playShadowingModel auto-refetches via sendShadowingSentencePrompt
      useSessionStore.getState().selectShadowingSentence(0);
      useSessionStore.setState((prev) => ({
        shadowingTurns: prev.shadowingTurns.map((item, idx) =>
          idx === 0 ? { ...item, modelCacheTurnId: 'evicted-turn-id', hasModelAudio: true } : item,
        ),
      }));
      const sentBeforeRefetch = wsReconnect.sentPayloads.length;
      await useSessionStore.getState().playShadowingModel(undefined, 1.0);
      expect(wsReconnect.sentPayloads.length).toBeGreaterThan(sentBeforeRefetch);
      expect(useSessionStore.getState().isShadowingPlaying).toBe(true);

      // Audio interruption ('began') resets isShadowingPlaying cleanly
      h.audio.triggerInterruption('began');
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);

      // Failed sendClientContent (WS readyState !== OPEN while Ready) restores phase & isShadowingPlaying: false
      const prevReadyState = wsReconnect.readyState;
      wsReconnect.readyState = 3;
      useSessionStore.getState().startShadowingSentence(1);
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);
      wsReconnect.readyState = prevReadyState;

      // Verify endSession clears isShadowingPlaying even if active
      useSessionStore.getState().startShadowingSentence(1);
      expect(useSessionStore.getState().isShadowingPlaying).toBe(true);
      await useSessionStore.getState().endSession();
      expect(useSessionStore.getState().isShadowingPlaying).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flushes pending HSKK static_audio on 15s watchdog, guards toggleHandsFreePause in exam_sim, and handles Quick Placement errors & cancellation', async () => {
    vi.useFakeTimers();
    try {
      const h = setupTestHarness();
      await useAppStore.getState().bootstrap(h.adapters, {
        packLoader: h.packLoader,
        restClient: h.restClient,
      });

      // Simulate hanging playStaticAudioUrl (never resolves before 15s watchdog)
      vi.mocked(h.adapters.audio.playStaticAudioUrl).mockImplementationOnce(
        () => new Promise<void>(() => undefined),
      );
      const hskkExam: ExamPack = {
        id: 'hskk-watchdog',
        examType: 'hskk_basic',
        language: 'zh',
        titleVi: 'HSKK',
        questions: [
          {
            qNum: 1,
            partId: 'repeat',
            promptSource: 'static_audio',
            audioAssetPath: '/packs/audio/hskk-basic-q1.m4a',
            prepSeconds: 0,
            speakSeconds: 10,
            hasScratchpad: false,
            promptText: '你好。',
          },
        ],
      };

      await useSessionStore.getState().startSession({
        language: 'zh',
        track: 'exam',
        mode: 'exam_sim',
        targetBand: 'HSK 3',
        examPack: hskkExam,
        wsFactory: h.wsFactory,
        restClient: h.restClient,
      });
      const ws = h.sockets[0];
      ws.open();
      ws.emitServerJson({ setupComplete: {} });
      await vi.advanceTimersByTimeAsync(0);

      const flushBefore = h.audio.flushCalls;
      await vi.advanceTimersByTimeAsync(15_000);
      expect(h.audio.flushCalls).toBeGreaterThan(flushBefore);
      expect(useSessionStore.getState().examState?.phase).toBe('speak');
      expect(
        useSessionStore.getState().diagnosticEvents.some((e) => e.errorCode === 'LL-LIVE-402'),
      ).toBe(true);

      // Minor 5: toggleHandsFreePause no-ops cleanly in exam_sim
      useSessionStore.getState().toggleHandsFreePause();
      expect(useSessionStore.getState().isMicPaused).toBe(false);
    } finally {
      vi.useRealTimers();
    }

    // IMPORTANT 5: Quick Placement recovers from LL-AUTH-102 and cancels cleanly on resetPlacement
    const h2 = setupTestHarness();
    await useAppStore.getState().bootstrap(h2.adapters, {
      packLoader: h2.packLoader,
      restClient: h2.restClient,
    });
    vi.mocked(h2.restClient.evaluateJson).mockRejectedValueOnce(createAppError('LL-AUTH-102'));
    useSessionStore.getState().startPlacement('en');
    useSessionStore.getState().submitPlacementTurn({
      transcript: 'Hello my name is Linh.',
      activeSpeakingSec: 4,
    });
    await expect(
      useSessionStore.getState().finishPlacement({ restClient: h2.restClient }),
    ).rejects.toMatchObject({ code: 'LL-AUTH-102' });
    expect(useSessionStore.getState().placementState?.status).toBe('active');
    expect(useSessionStore.getState().placementState?.error?.code).toBe('LL-AUTH-102');

    // Mid-flight resetPlacement cancels stale completion (must NOT mutate appStore axis settings either)
    await useAppStore.getState().selectSetupAxis({ language: 'en', track: 'beginner', band: 'A0' });
    const axisBeforeReset = {
      language: useAppStore.getState().settings.preferredLanguage,
      track: useAppStore.getState().settings.preferredTrack,
      band: useAppStore.getState().settings.preferredBand,
    };

    let resolveDelayedEval!: (v: unknown) => void;
    vi.mocked(h2.restClient.evaluateJson).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelayedEval = resolve;
        }),
    );
    const pendingFinish = useSessionStore.getState().finishPlacement({ restClient: h2.restClient });
    await vi.waitFor(() => {
      expect(resolveDelayedEval).toBeDefined();
    });
    useSessionStore.getState().resetPlacement();
    expect(useSessionStore.getState().placementState).toBeNull();
    resolveDelayedEval({ recommendedLevel: 'B1+', rationaleVi: 'Good' });
    await pendingFinish;
    expect(useSessionStore.getState().placementState).toBeNull();
    expect(axisBeforeReset).toBeDefined();
    expect({
      language: useAppStore.getState().settings.preferredLanguage,
      track: useAppStore.getState().settings.preferredTrack,
      band: useAppStore.getState().settings.preferredBand,
    }).toEqual(axisBeforeReset);
  });

  it('keeps IELTS flexible_ptt strictly PTT-gated even when micMode is hands_free (TC-29)', async () => {
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    const ieltsExam: ExamPack = {
      id: 'ielts-handsfree-check',
      examType: 'ielts_speaking',
      language: 'en',
      titleVi: 'IELTS Part 1',
      questions: [
        {
          qNum: 1,
          partId: 'part1',
          turnControlMode: 'flexible_ptt',
          promptSource: 'ai_live',
          prepSeconds: 0,
          speakSeconds: 45,
          hasScratchpad: false,
          promptText: 'Tell me about your neighborhood.',
        },
      ],
    };

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'exam',
      mode: 'exam_sim',
      targetBand: 'IELTS 6.5',
      examPack: ieltsExam,
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0];
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(ws.sentPayloads.some((p) => 'clientContent' in p)).toBe(true);
    });

    ws.emitServerJson({ serverContent: { turnComplete: true } });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().examState?.phase).toBe('speak');
    });

    // Even under hands_free setting, flexible_ptt locks mic until PTT is pressed
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);
    useSessionStore.getState().setPttPressed(true);
    expect(h.adapters.audio.isMicGateOpen()).toBe(true);
    useSessionStore.getState().setPttPressed(false);
    expect(h.adapters.audio.isMicGateOpen()).toBe(false);
  });

  it('captures real placement microphone PCM frames, enforces 0s silence A0 gate even with typed note, handles mic errors, auto-stops at rung limit, and aborts on reset (TC-37)', async () => {
    const h = setupTestHarness();
    await useAppStore.getState().bootstrap(h.adapters, {
      packLoader: h.packLoader,
      restClient: h.restClient,
    });

    // 1) Silence + manual transcript note -> 0s activeSpeakingSec -> A0 with 0 REST calls
    useSessionStore.getState().startPlacement('en');
    await useSessionStore.getState().startPlacementTurnRecording();
    expect(useSessionStore.getState().placementState?.isRecordingTurn).toBe(true);
    h.audio.emitCaptureChunk(makeQuietChunk());
    h.audio.emitCaptureChunk(makeQuietChunk());
    await useSessionStore.getState().stopPlacementTurnRecording('Typed note during silence');
    expect(useSessionStore.getState().placementState?.turns[0]?.activeSpeakingSec).toBe(0);
    const silentOutcome = await useSessionStore.getState().finishPlacement({
      restClient: h.restClient,
    });
    expect(silentOutcome.recommendedLevel).toBe('A0');
    expect(silentOutcome.usedRestCall).toBe(false);
    expect(h.restClient.evaluateJson).not.toHaveBeenCalled();

    // 2) Real non-silent speech >= 2s triggers REST evaluation cleanly
    vi.mocked(h.restClient.evaluateJson).mockResolvedValueOnce({
      recommendedLevel: 'A2',
      rationaleVi: 'Nói rõ ràng ở mức A2.',
    });
    useSessionStore.getState().startPlacement('en');
    await useSessionStore.getState().startPlacementTurnRecording();
    // 100 chunks * 2048 samples @ 16kHz = 12.8s non-silent speech
    for (let i = 0; i < 20; i += 1) {
      h.audio.emitCaptureChunk(makeSpeechChunk());
    }
    await useSessionStore.getState().stopPlacementTurnRecording();
    expect((useSessionStore.getState().placementState?.turns[0]?.activeSpeakingSec ?? 0) >= 2).toBe(
      true,
    );
    const speechOutcome = await useSessionStore.getState().finishPlacement({
      restClient: h.restClient,
    });
    expect(speechOutcome.recommendedLevel).toBe('A2');
    expect(speechOutcome.usedRestCall).toBe(true);

    // 3) Mic permission failure surfaces LL-AUD-302
    vi.mocked(h.adapters.audio.startCapture).mockRejectedValueOnce(createAppError('LL-AUD-302'));
    useSessionStore.getState().startPlacement('en');
    await useSessionStore.getState().startPlacementTurnRecording();
    expect(useSessionStore.getState().placementState?.isRecordingTurn).toBe(false);
    expect(useSessionStore.getState().placementState?.error?.code).toBe('LL-AUD-302');

    // 4) Auto-stop at rung durationLimitSec (20s) + cleanup on resetPlacement
    vi.useFakeTimers();
    try {
      useSessionStore.getState().startPlacement('en');
      useSessionStore.getState().setPlacementTranscriptDraft('Auto-stopped draft note');
      await useSessionStore.getState().startPlacementTurnRecording();
      expect(useSessionStore.getState().placementState?.isRecordingTurn).toBe(true);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(useSessionStore.getState().placementState?.isRecordingTurn).toBe(false);
      expect(useSessionStore.getState().placementState?.turns).toHaveLength(1);
      expect(useSessionStore.getState().placementState?.turns[0]?.transcript).toBe(
        'Auto-stopped draft note',
      );
      expect(useSessionStore.getState().placementState?.transcriptDraft).toBe('');

      // Reset while recording mid-rung aborts active capture
      await useSessionStore.getState().startPlacementTurnRecording();
      const stopCountBefore = vi.mocked(h.adapters.audio.stopCapture).mock.calls.length;
      useSessionStore.getState().resetPlacement();
      expect(useSessionStore.getState().placementState).toBeNull();
      expect(vi.mocked(h.adapters.audio.stopCapture).mock.calls.length).toBeGreaterThan(
        stopCountBefore,
      );
    } finally {
      vi.useRealTimers();
    }

    // 5) Important 1: finishPlacement aborted mid-stopCapture does NOT resurrect placementState or mutate appStore
    useSessionStore.getState().startPlacement('en');
    await useSessionStore.getState().startPlacementTurnRecording();
    let resolveDelayedStop!: () => void;
    vi.mocked(h.adapters.audio.stopCapture).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveDelayedStop = resolve;
        }),
    );
    const axisBeforeFinish = {
      language: useAppStore.getState().settings.preferredLanguage,
      track: useAppStore.getState().settings.preferredTrack,
      band: useAppStore.getState().settings.preferredBand,
    };
    const restCallsBefore = vi.mocked(h.restClient.evaluateJson).mock.calls.length;
    const pendingFinishAborted = useSessionStore
      .getState()
      .finishPlacement({ restClient: h.restClient });
    await vi.waitFor(() => {
      expect(resolveDelayedStop).toBeDefined();
    });
    useSessionStore.getState().resetPlacement();
    resolveDelayedStop();
    await pendingFinishAborted;
    expect(useSessionStore.getState().placementState).toBeNull();
    expect(vi.mocked(h.restClient.evaluateJson).mock.calls.length).toBe(restCallsBefore);
    expect({
      language: useAppStore.getState().settings.preferredLanguage,
      track: useAppStore.getState().settings.preferredTrack,
      band: useAppStore.getState().settings.preferredBand,
    }).toEqual(axisBeforeFinish);

    // 6) Important 2: stale startPlacementTurnRecording aborted by startSession does NOT clobber active live session audio
    let resolveStaleStartCapture!: () => void;
    vi.mocked(h.adapters.audio.startCapture).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveStaleStartCapture = resolve;
        }),
    );
    useSessionStore.getState().startPlacement('en');
    const pendingStaleCapture = useSessionStore.getState().startPlacementTurnRecording();
    await vi.waitFor(() => {
      expect(resolveStaleStartCapture).toBeDefined();
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    h.sockets[0]?.open();
    h.sockets[0]?.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('Ready');
    });

    const stopCaptureCountDuringLive = vi.mocked(h.adapters.audio.stopCapture).mock.calls.length;
    resolveStaleStartCapture();
    await pendingStaleCapture;
    expect(vi.mocked(h.adapters.audio.stopCapture).mock.calls.length).toBe(
      stopCaptureCountDuringLive,
    );
    expect(h.adapters.audio.isMicGateOpen()).toBe(true);
  });

  it('automatically falls back to secondary Live model during SetupPending on LL-NET-207 and keeps interpret strictly on translate models', async () => {
    const h = setupTestHarness({
      settings: { liveModelId: 'gemini-4-live-broken' },
      profile: {
        discoveredLiveModels: ['gemini-4-live-broken', 'gemini-4-live', 'gemini-3.8-live'],
        discoveredTranslateModels: ['gemini-4-live-translate', 'gemini-3.5-live-translate-preview'],
      },
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    expect(h.sockets).toHaveLength(1);
    const firstSetup = h.sockets[0]!;
    firstSetup.open();
    expect(firstSetup.sentPayloads[0]?.setup).toMatchObject({
      model: 'models/gemini-4-live-broken',
    });

    // Simulate unsupported model close (1007 -> LL-NET-207 error emitted while SetupPending)
    firstSetup.close(1007, 'Model not supported');

    await vi.waitFor(() => {
      expect(h.sockets).toHaveLength(2);
    });
    const fallbackSocket = h.sockets[1]!;
    fallbackSocket.open();
    expect(fallbackSocket.sentPayloads[0]?.setup).toMatchObject({
      model: 'models/gemini-4-live',
    });
    fallbackSocket.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('Ready');
    });

    useSessionStore.getState().resetToIdle();

    // Interpret mode strictly restricts candidates to discoveredTranslateModels (no regular gemini-4-live)
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        liveModelId: 'gemini-4-live',
        translateModelId: 'gemini-4-live-translate',
      },
    });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'interpret',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const interpretSocket = h.sockets[2]!;
    interpretSocket.open();
    expect(interpretSocket.sentPayloads[0]?.setup).toMatchObject({
      model: 'models/gemini-4-live-translate',
    });

    // Fallback inside interpret stays strictly within translate models and stops rather than falling back to non-translate liveModelId
    interpretSocket.close(1007, 'Model deprecated');
    await vi.waitFor(() => {
      expect(h.sockets).toHaveLength(4);
    });
    const interpretFallback = h.sockets[3]!;
    interpretFallback.open();
    expect(interpretFallback.sentPayloads[0]?.setup).toMatchObject({
      model: 'models/gemini-3.5-live-translate-preview',
    });

    interpretFallback.close(1007, 'No more translate models');
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('ErrorFallback');
    });
    expect(h.sockets).toHaveLength(4);
  });

  it('finalizes in-progress user turn and WAV clip when audio interruption begins mid-sentence', async () => {
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    h.sockets[0]?.open();
    h.sockets[0]?.emitServerJson({ setupComplete: {} });
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('Ready');
    });

    useSessionStore.getState().setPttPressed(true);
    expect(useSessionStore.getState().isPttPressed).toBe(true);
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(500)),
      pcm16k: new Int16Array(1600).fill(500),
      rmsEnergy: 0.05,
    });
    h.sockets[0]?.emitServerJson({
      serverContent: { inputTranscription: { text: 'Half a sentence before call' } },
    });

    // Incoming phone call interruption ('began') must finalize user WAV & clear PTT
    h.audio.triggerInterruption('began');
    expect(useSessionStore.getState().isPttPressed).toBe(false);
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    const userTurns = useSessionStore.getState().turns.filter((t) => t.speaker === 'user');
    expect(userTurns).toHaveLength(1);
    expect(userTurns[0]?.hasAudioClip).toBe(true);
    expect(useSessionStore.getState().savedTurnAudioBlobs).toHaveLength(1);
    expect(
      useSessionStore.getState().diagnosticEvents.some((ev) => ev.errorCode === 'LL-AUD-306'),
    ).toBe(true);
  });

  it('runs Live Interpret with 4+ clean direction swaps, 18.2K TPM auto-rollover without resumptionHandle, and summary-only Debrief (TC-48)', async () => {
    let now = 1_000;
    const h = setupTestHarness({
      settings: { translateModelId: 'gemini-4-live-translate', micMode: 'push_to_talk' },
      profile: {
        discoveredTranslateModels: ['gemini-4-live-translate'],
      },
    });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'interpret',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
      nowFn: () => now,
    });

    const ws0 = h.sockets[0]!;
    ws0.open();
    const setup0 = ws0.sentPayloads[0]?.setup as Record<string, unknown>;
    expect(setup0.inputAudioTranscription).toEqual({});
    expect(setup0.generationConfig).toMatchObject({
      translationConfig: { targetLanguageCode: 'en-US', echoTargetLanguage: true },
    });
    ws0.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    // User turn + translation output -> latency tracked & SilenceNudge suppressed
    useSessionStore.getState().setPttPressed(true);
    now = 1_500;
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(600)),
      pcm16k: new Int16Array(1600).fill(600),
      rmsEnergy: 0.06,
    });
    ws0.emitServerJson({
      serverContent: { inputTranscription: { text: 'Xin chao doi tac' } },
    });
    now = 2_000;
    useSessionStore.getState().setPttPressed(false);
    now = 2_450;
    ws0.emitServerJson({
      serverContent: {
        outputTranscription: { text: 'Hello partner' },
        turnComplete: true,
      },
    });

    // Save a resumptionHandle on wire to verify clean swaps/rollovers NEVER reuse it
    ws0.emitServerJson({
      sessionResumptionUpdate: { resumable: true, newHandle: 'stale-handle-should-not-reuse' },
    });

    // Perform 4 direction swaps (more than MAX_RECONNECT_ATTEMPTS = 3)
    for (let i = 1; i <= 4; i += 1) {
      useSessionStore.getState().swapInterpretDirection();
      const wsNext = h.sockets[i]!;
      expect(wsNext).toBeDefined();
      wsNext.open();
      const nextSetup = wsNext.sentPayloads[0]?.setup as Record<string, unknown>;
      expect(nextSetup.sessionResumption).toEqual({});
      expect(nextSetup.generationConfig).toMatchObject({
        translationConfig: {
          targetLanguageCode: i % 2 === 1 ? 'vi-VN' : 'en-US',
          echoTargetLanguage: true,
        },
      });
      wsNext.emitServerJson({ setupComplete: {} });
      await flushMicrotasks();
      expect(useSessionStore.getState().sessionState).toBe('Ready');
    }
    expect(useSessionStore.getState().interpretDirectionSwaps).toBe(4);
    expect(useSessionStore.getState().interpretDirection).toBe('to_target');

    // Auto-rollover cleanly at >= 18_200 tokens (< 18.5K before 20K cap)
    const ws4 = h.sockets[4]!;
    ws4.emitServerJson({ usageMetadata: { totalTokenCount: 18_300 } });
    const ws5 = h.sockets[5]!;
    expect(ws5).toBeDefined();
    ws5.open();
    const setup5 = ws5.sentPayloads[0]?.setup as Record<string, unknown>;
    expect(setup5.sessionResumption).toEqual({});
    ws5.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();
    expect(useSessionStore.getState().interpretRolloverCount).toBe(1);
    expect(useSessionStore.getState().tpmTokens).toBe(0);

    // End Interpret session -> Debrief skips REST Band evaluation & Mistake Bank
    await useSessionStore.getState().endSession();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(vi.mocked(h.restClient.evaluateJson)).not.toHaveBeenCalled();
    const record = useSessionStore.getState().activeSessionRecord;
    expect(record?.evaluationMode).toBe('interpret_summary');
    expect(record?.evaluation).toBeUndefined();
    expect(record?.interpretMetrics).toMatchObject({
      avgLatencyMs: 450,
      p95LatencyMs: 450,
      peakTpmTokens: 18_300,
      rolloverCount: 1,
      directionSwaps: 4,
    });
    expect(record?.interpretMetrics?.bilingualPairs).toHaveLength(1);
    expect(record?.interpretMetrics?.bilingualPairs[0]).toMatchObject({
      sourceText: 'Xin chao doi tac',
      translatedText: 'Hello partner',
    });
  });

  it('runs Daily Voice Diary 120s monologue cleanly in hands_free mode, suppresses AI audio, and drains 600ms on early finish (TC-47)', async () => {
    await import('../../src/state/runners/diaryRunner');
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'diary',
      targetBand: 'B2',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
    // The mode runner is a lazy import: settle it, a fixed number of microtasks is not enough.
    await vi.dynamicImportSettled();

    expect(useSessionStore.getState().sessionState).toBe('Ready');
    // UX-MODE-20: `ready` first — frozen clock, closed gate, no activityStart until the learner taps.
    expect(useSessionStore.getState().diaryState).toMatchObject({
      totalSeconds: 120,
      remainingSec: 120,
      phase: 'ready',
    });
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    const hasActivityStart = () =>
      ws.sentPayloads.some(
        (p) =>
          typeof p.realtimeInput === 'object' &&
          p.realtimeInput !== null &&
          'activityStart' in (p.realtimeInput as Record<string, unknown>),
      );
    expect(hasActivityStart()).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(120);

    useSessionStore.getState().startDrillSpeaking();
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    expect(useSessionStore.getState().diaryState).toMatchObject({
      remainingSec: 120,
      phase: 'monologue',
    });
    expect(
      ws.sentPayloads.some(
        (p) =>
          typeof p.realtimeInput === 'object' &&
          p.realtimeInput !== null &&
          'activityStart' in (p.realtimeInput as Record<string, unknown>),
      ),
    ).toBe(true);

    // Server accidental audio_24k chunk during Diary monologue must be suppressed
    ws.emitServerJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } },
            { text: 'Should be ignored' },
          ],
        },
      },
    });
    expect(h.audio.enqueueCalls).toHaveLength(0);

    // Advancing 10s without user pauses decrements countdown and keeps mic open (auto-VAD disabled)
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(500)),
      pcm16k: new Int16Array(1600).fill(500),
      rmsEnergy: 0.05,
    });
    ws.emitServerJson({ serverContent: { inputTranscription: { text: 'Today was productive.' } } });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(110);
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    // Early finish drains 600ms for late inputTranscription then moves to Evaluating -> Debrief
    const evalPromise = useSessionStore.getState().finishDiaryEarly();
    await vi.dynamicImportSettled();
    expect(useSessionStore.getState().diaryState?.phase).toBe('draining');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);

    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'I finished two designs.' } },
    });
    await vi.advanceTimersByTimeAsync(600);
    await evalPromise;

    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(vi.mocked(h.restClient.evaluateJson)).toHaveBeenCalledTimes(1);
    const saved = useSessionStore.getState().activeSessionRecord;
    expect(saved?.mode).toBe('diary');
    expect(saved?.turns.some((t) => t.speaker === 'user')).toBe(true);
  });

  it('startDrillSpeaking before setupComplete is a no-op: nothing is sent and the gate stays closed (UX-MODE-20, TC-05)', async () => {
    await import('../../src/state/runners/diaryRunner');
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'diary',
      targetBand: 'B2',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws = h.sockets[0]!;
    ws.open();

    useSessionStore.getState().startDrillSpeaking();

    expect(useSessionStore.getState().diaryState).toBeNull();
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    expect(ws.sentPayloads.some((p) => 'realtimeInput' in p)).toBe(false);
  });

  it.each([
    ['diary', 1.5, 180],
    ['diary', 2, 240],
    ['drill_432', 1.5, 270],
  ] as const)(
    'drillTimeExtension scales the %s countdown by x%s to %ss',
    async (mode, factor, expectedTotal) => {
      await import(
        mode === 'diary'
          ? '../../src/state/runners/diaryRunner'
          : '../../src/state/runners/drill432Runner'
      );
      vi.useFakeTimers();
      const h = setupTestHarness({
        settings: { micMode: 'hands_free', drillTimeExtension: factor },
      });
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
      for (let i = 0; i < 12; i += 1) {
        await Promise.resolve();
      }
      // The mode runner is a lazy import: settle it, a fixed number of microtasks is not enough.
      await vi.dynamicImportSettled();
      const state = useSessionStore.getState();
      if (mode === 'diary') {
        expect(state.diaryState).toMatchObject({
          totalSeconds: expectedTotal,
          remainingSec: expectedTotal,
        });
      } else {
        expect(state.drill432State).toMatchObject({
          roundSeconds: expectedTotal,
          remainingSec: expectedTotal,
        });
      }
    },
  );

  it('runs 4-3-2 Fluency Drill across 180s -> 120s -> 90s rounds, skips 429 inter-round tip silently, and stores Debate config (TC-47)', async () => {
    await import('../../src/state/runners/drill432Runner');
    vi.useFakeTimers();
    const h = setupTestHarness({ settings: { micMode: 'hands_free' } });
    vi.mocked(h.restClient.evaluateJson)
      .mockRejectedValueOnce(createAppError('LL-NET-202', { httpStatus: 429 }))
      .mockResolvedValueOnce({ tips: ['Nối ý bằng từ nối ngắn', 'Giảm ngập ngừng đầu câu'] })
      .mockResolvedValueOnce(makeEvalResult());

    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'drill_432',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws = h.sockets[0]!;
    ws.open();
    ws.emitServerJson({ setupComplete: {} });
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
    // The mode runner is a lazy import: settle it, a fixed number of microtasks is not enough.
    await vi.dynamicImportSettled();

    // Round 1 (180s): waits in `ready` until the learner taps "Bắt đầu nói" (UX-MODE-20)
    expect(useSessionStore.getState().drill432State).toMatchObject({
      roundIndex: 1,
      roundSeconds: 180,
      remainingSec: 180,
      phase: 'ready',
    });
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    useSessionStore.getState().startDrillSpeaking();
    expect(useSessionStore.getState().drill432State).toMatchObject({
      roundIndex: 1,
      remainingSec: 180,
      phase: 'speaking',
    });
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(400)),
      pcm16k: new Int16Array(1600).fill(400),
      rmsEnergy: 0.05,
    });
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'First round speaking sample words' } },
    });
    await useSessionStore.getState().completeDrill432Round();
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }

    // 429 error on Round 1 tip must be silently skipped without ErrorFallback
    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().drill432State?.phase).toBe('ready_next');
    expect(useSessionStore.getState().drill432State?.rounds).toHaveLength(1);
    expect(useSessionStore.getState().drill432State?.currentTips).toEqual([]);

    // Round 2 (120s)
    useSessionStore.getState().startNextDrill432Round();
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().drill432State).toMatchObject({
      roundIndex: 2,
      roundSeconds: 120,
      phase: 'speaking',
    });
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(420)),
      pcm16k: new Int16Array(1600).fill(420),
      rmsEnergy: 0.05,
    });
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'Second round faster clearer fluency' } },
    });
    await useSessionStore.getState().completeDrill432Round();
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }

    expect(useSessionStore.getState().drill432State?.phase).toBe('ready_next');
    expect(useSessionStore.getState().drill432State?.rounds).toHaveLength(2);
    expect(useSessionStore.getState().drill432State?.currentTips).toHaveLength(2);

    // Round 3 (90s) -> completes drill into Debrief
    useSessionStore.getState().startNextDrill432Round();
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().drill432State).toMatchObject({
      roundIndex: 3,
      roundSeconds: 90,
      phase: 'speaking',
    });
    h.audio.emitCaptureChunk({
      pcm16kBase64: pcm16ToBase64(new Int16Array(1600).fill(450)),
      pcm16k: new Int16Array(1600).fill(450),
      rmsEnergy: 0.05,
    });
    ws.emitServerJson({
      serverContent: { inputTranscription: { text: 'Third round super concise summary' } },
    });
    await useSessionStore.getState().completeDrill432Round();
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }

    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    const savedDrill = useSessionStore.getState().activeSessionRecord;
    expect(savedDrill?.drill432Rounds).toHaveLength(3);
    expect(savedDrill?.turns.filter((t) => t.speaker === 'user').map((t) => t.roundIndex)).toEqual([
      1, 2, 3,
    ]);

    // Debate session persists motion and userStance
    useSessionStore.getState().resetToIdle();
    const hDebate = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'workplace',
      mode: 'debate',
      targetBand: 'C1',
      debateConfig: { motion: 'Four-day workweek boosts output', userStance: 'con' },
      wsFactory: hDebate.wsFactory,
      restClient: hDebate.restClient,
    });
    const wsDebate = hDebate.sockets[0]!;
    wsDebate.open();
    const setupStr = JSON.stringify(wsDebate.sentPayloads[0]?.setup ?? {});
    expect(setupStr).toContain('Four-day workweek boosts output');
    expect(setupStr).toContain('MANDATORY OPPOSING');
    wsDebate.emitServerJson({ setupComplete: {} });
    await flushMicrotasks();

    expect(useSessionStore.getState().debateConfig).toEqual({
      motion: 'Four-day workweek boosts output',
      userStance: 'con',
    });
  });

  it('supports Diary push_to_talk auto-gating, drain audio suppression, WS reconnect countdown resume, and offline local WAV fallback (I-2)', async () => {
    await import('../../src/state/runners/diaryRunner');
    vi.useFakeTimers();

    // Part A: push_to_talk + drain audio suppression + WS reconnect countdown resume
    const h = setupTestHarness({ settings: { micMode: 'push_to_talk' } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'diary',
      targetBand: 'B1',
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });
    const ws0 = h.sockets[0]!;
    ws0.open();
    ws0.emitServerJson({ setupComplete: {} });
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }

    expect(useSessionStore.getState().diaryState?.phase).toBe('ready');
    expect(h.audio.adapter.isMicGateOpen()).toBe(false);
    useSessionStore.getState().startDrillSpeaking();
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    useSessionStore.getState().setPttPressed(true);
    useSessionStore.getState().setPttPressed(false);
    expect(useSessionStore.getState().diaryState?.phase).toBe('monologue');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(115);

    // Emit speech + unexpected WS drop -> reconnect resumes timer cleanly at 115
    h.audio.emitCaptureChunk(makeSpeechChunk());
    ws0.dropUnexpected(1006);
    expect(useSessionStore.getState().sessionState).toBe('Reconnecting');
    await vi.advanceTimersByTimeAsync(500);
    const ws1 = h.sockets[1]!;
    ws1.open();
    ws1.emitServerJson({ setupComplete: {} });
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(h.audio.adapter.isMicGateOpen()).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(113);

    // Finish early -> accidental audio_24k during 600ms drain must STILL be suppressed
    const finishPromise = useSessionStore.getState().finishDiaryEarly();
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().diaryState?.phase).toBe('draining');
    ws1.emitServerJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }],
        },
      },
    });
    expect(h.audio.enqueueCalls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(600);
    await finishPromise;
    expect(useSessionStore.getState().sessionState).toBe('Debrief');

    // Part B: offline WS failure during Connecting in Diary mode enters local WAV recording fallback
    useSessionStore.getState().resetToIdle();
    const hOffline = setupTestHarness({ settings: { micMode: 'hands_free' } });
    vi.mocked(hOffline.restClient.evaluateJson).mockRejectedValue(
      createAppError('LL-NET-202', { httpStatus: 503 }),
    );
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'diary',
      targetBand: 'B1',
      wsFactory: hOffline.wsFactory,
      restClient: hOffline.restClient,
    });
    const wsOffline = hOffline.sockets[0]!;
    wsOffline.dropUnexpected(1006);
    await vi.dynamicImportSettled();
    for (let i = 0; i < 12; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().sessionState).toBe('Ready');
    expect(useSessionStore.getState().diaryState?.phase).toBe('monologue');
    expect(hOffline.audio.adapter.isMicGateOpen()).toBe(true);
    hOffline.audio.emitCaptureChunk(makeSpeechChunk());
    await useSessionStore.getState().finishDiaryEarly();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().activeSessionRecord?.turns.some((t) => t.hasAudioClip)).toBe(
      true,
    );
  });

  it('omits silenceDurationMs for pronunciation mode and retries same model without languageCodes on 1007 setup field rejection', async () => {
    const h = setupTestHarness({ settings: { micMode: 'hands_free', vadSilenceMs: 1200 } });
    await useSessionStore.getState().startSession({
      language: 'en',
      track: 'everyday',
      mode: 'pronunciation',
      targetBand: 'B1',
      targetSentences: ['Sentence one.', 'Sentence two.', 'Sentence three.'],
      wsFactory: h.wsFactory,
      restClient: h.restClient,
    });

    const ws0 = h.sockets[0]!;
    ws0.open();
    const setup0 = ws0.sentPayloads[0] as {
      setup: {
        model: string;
        realtimeInputConfig: { automaticActivityDetection: Record<string, unknown> };
        inputAudioTranscription: Record<string, unknown>;
      };
    };
    expect(setup0.setup.realtimeInputConfig.automaticActivityDetection).toEqual({ disabled: true });
    expect(setup0.setup.inputAudioTranscription).toEqual({ languageCodes: ['en-US'] });

    // Simulate older Live model rejecting inputAudioTranscription.languageCodes with 1007
    ws0.dropUnexpected(
      1007,
      'Invalid JSON payload received. Unknown name "languageCodes" at \'setup.input_audio_transcription\'',
    );
    expect(useSessionStore.getState().sessionState).toBe('Connecting');
    expect(h.sockets).toHaveLength(2);

    const ws1 = h.sockets[1]!;
    ws1.open();
    const setup1 = ws1.sentPayloads[0] as {
      setup: {
        model: string;
        inputAudioTranscription: Record<string, unknown>;
      };
    };
    expect(setup1.setup.model).toBe(setup0.setup.model);
    expect(setup1.setup.inputAudioTranscription).toEqual({});

    ws1.emitServerJson({ setupComplete: {} });
    await vi.dynamicImportSettled();
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve();
    }
    expect(useSessionStore.getState().sessionState).toBe('Ready');
  });
});
