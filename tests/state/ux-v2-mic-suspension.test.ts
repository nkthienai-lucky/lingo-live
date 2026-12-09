import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveWsLike } from '../../src/core/gemini/LiveWsClient';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { selectMicUiState, type MicUiInput } from '../../src/state/selectMicUiState';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { shouldMicGateBeOpen, suspendMicGateOnRuntime } from '../../src/state/sessionStateOps';
import type {
  ExamRuntimeState,
  SessionRuntime,
  SessionStoreState,
} from '../../src/state/sessionTypes';
import { buildInitialSessionState } from '../../src/state/sessionTypes';

interface FakeRuntimeOptions {
  aiAudioLock?: boolean;
  replayingAi?: boolean;
  playing?: boolean;
  seq?: number;
}

function makeRuntime(opts: FakeRuntimeOptions = {}) {
  const setMicGate = vi.fn();
  const rt = {
    seq: opts.seq ?? 1,
    aiAudioLock: opts.aiAudioLock ?? false,
    replayingAi: opts.replayingAi ?? false,
    micSuspensions: [],
    adapters: { audio: { isPlaying: () => opts.playing ?? false, setMicGate } },
  } as unknown as SessionRuntime;
  return { rt, setMicGate };
}

function readyState(patch: Partial<SessionStoreState> = {}): SessionStoreState {
  return {
    ...buildInitialSessionState(),
    sessionState: 'Ready',
    readySubState: 'Listening',
    ...patch,
  } as unknown as SessionStoreState;
}

function examSpeakState(): ExamRuntimeState {
  return {
    examId: 'toeic-01',
    titleVi: 'Đề thi thử',
    questions: [
      {
        qNum: 1,
        partId: 'read_aloud',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        prepSeconds: 45,
        speakSeconds: 45,
        hasScratchpad: false,
        promptText: 'Read the text aloud.',
      },
    ],
    questionIndex: 0,
    phase: 'speak',
    remainingSec: 30,
    scratchpadByQNum: {},
    announcementText: '',
  } as unknown as ExamRuntimeState;
}

/** One state per capture path of `shouldMicGateBeOpen` that is open when nothing locks it. */
const OPEN_CASES: Array<{ name: string; patch: Partial<SessionStoreState> }> = [
  { name: 'hands-free roleplay', patch: { activeMode: 'roleplay', micMode: 'hands_free' } },
  {
    name: 'push-to-talk held',
    patch: { activeMode: 'roleplay', micMode: 'push_to_talk', isPttPressed: true },
  },
  { name: 'exam speak (auto)', patch: { activeMode: 'exam_sim', examState: examSpeakState() } },
  {
    name: 'diary monologue',
    patch: {
      activeMode: 'diary',
      diaryState: { totalSeconds: 120, remainingSec: 100, phase: 'monologue' },
    },
  },
  {
    name: 'shadowing user',
    patch: { activeMode: 'shadowing', shadowingPhase: 'ShadowingUser', isPttPressed: true },
  },
];

describe('suspendMicGate (UX-STG-08, WP-1.0)', () => {
  it('closes an open gate while suspended and restores the exact previous value on release (PTT held)', () => {
    const state = readyState({ micMode: 'push_to_talk', isPttPressed: true });
    const { rt, setMicGate } = makeRuntime();
    const deps = { get: () => state, getActiveSeq: () => rt.seq };

    expect(shouldMicGateBeOpen(state, rt)).toBe(true);

    const release = suspendMicGateOnRuntime(deps, rt, 'sheet_open');
    expect(shouldMicGateBeOpen(state, rt)).toBe(false);
    expect(setMicGate).toHaveBeenLastCalledWith(false);

    release();
    expect(shouldMicGateBeOpen(state, rt)).toBe(true);
    expect(setMicGate).toHaveBeenLastCalledWith(true);
  });

  it.each(OPEN_CASES)('never opens, only closes: $name', ({ patch }) => {
    const state = readyState(patch);
    const { rt } = makeRuntime();
    const deps = { get: () => state, getActiveSeq: () => rt.seq };
    expect(shouldMicGateBeOpen(state, rt)).toBe(true);
    const release = suspendMicGateOnRuntime(deps, rt, 'dialog');
    expect(shouldMicGateBeOpen(state, rt)).toBe(false);
    release();
    expect(shouldMicGateBeOpen(state, rt)).toBe(true);
  });

  it('reference-counts nested suspensions and ignores a double release', () => {
    const state = readyState({ micMode: 'hands_free' });
    const { rt, setMicGate } = makeRuntime();
    const deps = { get: () => state, getActiveSeq: () => rt.seq };

    const releaseA = suspendMicGateOnRuntime(deps, rt, 'a');
    const releaseB = suspendMicGateOnRuntime(deps, rt, 'b');
    expect(rt.micSuspensions).toEqual(['a', 'b']);

    releaseA();
    releaseA();
    expect(rt.micSuspensions).toEqual(['b']);
    expect(shouldMicGateBeOpen(state, rt)).toBe(false);

    releaseB();
    expect(rt.micSuspensions).toEqual([]);
    expect(shouldMicGateBeOpen(state, rt)).toBe(true);
    expect(setMicGate).toHaveBeenLastCalledWith(true);
  });

  it.each([
    ['aiAudioLock', { aiAudioLock: true }],
    ['replayingAi', { replayingAi: true }],
    ['adapter isPlaying()', { playing: true }],
  ] as const)('releasing never opens the gate while %s holds it (BR-07)', (_name, lock) => {
    const state = readyState({ micMode: 'hands_free' });
    const { rt, setMicGate } = makeRuntime(lock);
    const deps = { get: () => state, getActiveSeq: () => rt.seq };

    const release = suspendMicGateOnRuntime(deps, rt, 'sheet');
    release();

    expect(shouldMicGateBeOpen(state, rt)).toBe(false);
    expect(setMicGate).not.toHaveBeenCalledWith(true);
  });

  it('does not open a gate that was closed before the suspension (PTT released)', () => {
    const state = readyState({ micMode: 'push_to_talk', isPttPressed: false });
    const { rt, setMicGate } = makeRuntime();
    const deps = { get: () => state, getActiveSeq: () => rt.seq };

    const release = suspendMicGateOnRuntime(deps, rt, 'sheet');
    release();

    expect(shouldMicGateBeOpen(state, rt)).toBe(false);
    expect(setMicGate).not.toHaveBeenCalledWith(true);
  });

  it('a release from a superseded runtime never touches the shared audio adapter', () => {
    const state = readyState({ micMode: 'hands_free' });
    const { rt, setMicGate } = makeRuntime({ seq: 1 });
    let activeSeq = 1;
    const deps = { get: () => state, getActiveSeq: () => activeSeq };

    const release = suspendMicGateOnRuntime(deps, rt, 'sheet');
    setMicGate.mockClear();
    activeSeq = 2; // a new session replaced this runtime
    release();

    expect(rt.micSuspensions).toEqual([]);
    expect(setMicGate).not.toHaveBeenCalled();
  });

  it('keeps the existing selectMicUiState matrix untouched (derived UI ignores suspension)', () => {
    const state = readyState({ micMode: 'push_to_talk', isPttPressed: true });
    const ui = selectMicUiState(state as unknown as MicUiInput);
    expect(ui.micGateOpen).toBe(true);
    expect(ui.kind).toBe('user_speaking');
  });
});

describe('startSession examStrictness pass-through and store suspendMicGate (WP-1.0)', () => {
  const profile: ApiKeyProfile = {
    id: 'key-1',
    label: 'Primary',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-flash'],
    updatedAt: 1000,
  };

  function installAdapters(setMicGate: ReturnType<typeof vi.fn>): void {
    const adapters = {
      target: 'web',
      audio: {
        requestPermission: vi.fn(async () => true),
        initOnUserGesture: vi.fn(async () => undefined),
        startCapture: vi.fn(async () => undefined),
        stopCapture: vi.fn(async () => undefined),
        setMicGate,
        isMicGateOpen: vi.fn(() => false),
        getSampleRate: vi.fn(() => 48000),
        setPlaybackRate: vi.fn(),
        isPlaying: vi.fn(() => false),
        flushPlayback: vi.fn(),
        onPlaybackDrained: vi.fn(() => () => undefined),
        onError: vi.fn(() => () => undefined),
        onInterruption: vi.fn(() => () => undefined),
        onRouteChange: vi.fn(() => () => undefined),
        enqueuePcmChunk: vi.fn(),
        stop: vi.fn(async () => undefined),
        dispose: vi.fn(async () => undefined),
      },
      localDb: {
        getSettings: vi.fn(async () => useAppStore.getState().settings),
        listMistakes: vi.fn(async () => []),
      },
      keyStorage: {
        getActiveKey: vi.fn(async () => ({ profile, rawApiKey: 'AIzaSyTEST_MOCK_KEY_MIC' })),
      },
      cloudSync: {},
    } as unknown as PlatformAdapters;
    useAppStore.setState({
      adapters,
      bootstrapped: true,
      isSecureContext: true,
      apiKeys: [profile],
      activeKeyId: profile.id,
    });
  }

  const neverOpeningSocket = () => {
    const ws: LiveWsLike = {
      binaryType: 'arraybuffer',
      readyState: 0,
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      send: vi.fn(),
      close: vi.fn(),
    };
    return ws;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
  });

  afterEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    vi.useRealTimers();
  });

  it('defaults examStrictness to practice in the initial session state', () => {
    expect(buildInitialSessionState().examStrictness).toBe('practice');
  });

  it('passes StartSessionParams.examStrictness into state (no behavior attached yet)', async () => {
    installAdapters(vi.fn());
    void useSessionStore.getState().startSession({
      examStrictness: 'strict',
      wsFactory: neverOpeningSocket,
      restClient: {} as unknown as GeminiRestClient,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(useSessionStore.getState().examStrictness).toBe('strict');
  });

  it('falls back to settings.examStrictnessDefault when the params omit it', async () => {
    installAdapters(vi.fn());
    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, examStrictnessDefault: 'strict' },
    });
    void useSessionStore.getState().startSession({
      wsFactory: neverOpeningSocket,
      restClient: {} as unknown as GeminiRestClient,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(useSessionStore.getState().examStrictness).toBe('strict');
  });

  it('store.suspendMicGate returns a safe no-op release when no runtime exists', () => {
    const release = useSessionStore.getState().suspendMicGate('no_runtime');
    expect(typeof release).toBe('function');
    expect(() => release()).not.toThrow();
  });

  it('store.suspendMicGate pushes a closed gate to the audio adapter for the live runtime', async () => {
    vi.useRealTimers();
    const setMicGate = vi.fn();
    installAdapters(setMicGate);
    void useSessionStore.getState().startSession({
      wsFactory: neverOpeningSocket,
      restClient: {} as unknown as GeminiRestClient,
    });

    // The runtime is created after the lazy runtime bundle resolves; retry until it exists.
    let release: () => void = () => undefined;
    await vi.waitFor(() => {
      setMicGate.mockClear();
      release = useSessionStore.getState().suspendMicGate('hint_sheet');
      expect(setMicGate).toHaveBeenLastCalledWith(false);
    });

    setMicGate.mockClear();
    release();
    // Session is still Connecting here, so the gate stays closed after release (never opens early).
    expect(setMicGate).not.toHaveBeenCalledWith(true);
  });
});
