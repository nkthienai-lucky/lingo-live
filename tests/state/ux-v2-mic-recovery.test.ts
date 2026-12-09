import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { LiveWsLike } from '../../src/core/gemini/LiveWsClient';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { resetToastStoreForTesting, useToastStore } from '../../src/state/toastStore';

const profile: ApiKeyProfile = {
  id: 'key-1',
  label: 'Primary',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['gemini-4-live'],
  discoveredEvalModels: ['gemini-4-flash'],
  updatedAt: 1000,
};

interface AudioMocks {
  startCapture: ReturnType<typeof vi.fn>;
  setMicGate: ReturnType<typeof vi.fn>;
  isPlaying: ReturnType<typeof vi.fn>;
  drainedCallbacks: Array<() => void>;
  routeCallbacks: Array<(route: string) => void>;
}

function installAdapters(startCapture = vi.fn(async () => undefined)): AudioMocks {
  const mocks: AudioMocks = {
    startCapture,
    setMicGate: vi.fn(),
    isPlaying: vi.fn(() => false),
    drainedCallbacks: [],
    routeCallbacks: [],
  };
  const adapters = {
    target: 'web',
    audio: {
      requestPermission: vi.fn(async () => true),
      initOnUserGesture: vi.fn(async () => undefined),
      startCapture,
      stopCapture: vi.fn(async () => undefined),
      setMicGate: mocks.setMicGate,
      isMicGateOpen: vi.fn(() => false),
      getSampleRate: vi.fn(() => 48000),
      setPlaybackRate: vi.fn(),
      isPlaying: mocks.isPlaying,
      flushPlayback: vi.fn(),
      onPlaybackDrained: vi.fn((cb: () => void) => {
        mocks.drainedCallbacks.push(cb);
        return () => undefined;
      }),
      onError: vi.fn(() => () => undefined),
      onInterruption: vi.fn(() => () => undefined),
      onRouteChange: vi.fn((cb: (route: string) => void) => {
        mocks.routeCallbacks.push(cb);
        return () => undefined;
      }),
      enqueuePcmChunk: vi.fn(),
      stop: vi.fn(async () => undefined),
      dispose: vi.fn(async () => undefined),
    },
    localDb: {
      getSettings: vi.fn(async () => useAppStore.getState().settings),
      listMistakes: vi.fn(async () => []),
    },
    keyStorage: {
      getActiveKey: vi.fn(async () => ({ profile, rawApiKey: 'AIzaSyTEST_MOCK_KEY_REC' })),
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
  return mocks;
}

const neverOpeningSocket = (): LiveWsLike => ({
  binaryType: 'arraybuffer',
  readyState: 0,
  onopen: null,
  onmessage: null,
  onclose: null,
  onerror: null,
  send: vi.fn(),
  close: vi.fn(),
});

async function startRuntime(mocks: AudioMocks): Promise<void> {
  void useSessionStore.getState().startSession({
    wsFactory: neverOpeningSocket,
    restClient: {} as unknown as GeminiRestClient,
  });
  // The runtime exists once the lazy bundle resolved and the adapters subscribed.
  await vi.waitFor(() => {
    expect(mocks.drainedCallbacks.length).toBeGreaterThan(0);
  });
}

describe('mic recovery & display-only turn state (WP-2.1, UX-STG-11, UX-STG-23)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    resetToastStoreForTesting();
  });

  afterEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    resetToastStoreForTesting();
  });

  it('restartMicCapture is a safe no-op without a runtime', () => {
    expect(() => useSessionStore.getState().restartMicCapture()).not.toThrow();
  });

  it('restartMicCapture starts capture synchronously inside the click and clears LL-AUD-306 once capture is back', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    mocks.startCapture.mockClear();
    useSessionStore.setState({ sessionState: 'Ready', error: createAppError('LL-AUD-306') });

    useSessionStore.getState().restartMicCapture();

    // Same tick: user-gesture rules (AudioContext resume inside startCapture) need a sync call.
    expect(mocks.startCapture).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(useSessionStore.getState().error).toBeNull();
    });
    expect(mocks.setMicGate).toHaveBeenCalled();
  });

  it('keeps the error visible when restarting capture fails', async () => {
    const mocks = installAdapters(vi.fn(async () => undefined));
    await startRuntime(mocks);
    mocks.startCapture.mockReset();
    mocks.startCapture.mockRejectedValueOnce(createAppError('LL-AUD-302'));
    useSessionStore.setState({ sessionState: 'Ready', error: createAppError('LL-AUD-306') });

    useSessionStore.getState().restartMicCapture();
    await vi.waitFor(() => {
      expect(useSessionStore.getState().error?.code).toBe('LL-AUD-302');
    });
  });

  it('never opens the mic gate on restart while the AI audio lock keeps it closed (BR-07)', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    mocks.isPlaying.mockReturnValue(true);
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'AiSpeaking',
      micMode: 'hands_free',
      error: createAppError('LL-AUD-306'),
    });
    mocks.setMicGate.mockClear();
    useSessionStore.getState().restartMicCapture();
    await vi.waitFor(() => {
      expect(useSessionStore.getState().error).toBeNull();
    });
    expect(mocks.setMicGate).not.toHaveBeenCalledWith(true);
  });

  it('marks aiFinishing when the playback queue drains during AiSpeaking (display only)', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    useSessionStore.setState({ sessionState: 'Ready', readySubState: 'AiSpeaking' });
    for (const cb of mocks.drainedCallbacks) cb();
    expect(useSessionStore.getState().aiFinishing).toBe(true);
  });

  it('does not mark aiFinishing outside AiSpeaking', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    useSessionStore.setState({ sessionState: 'Ready', readySubState: 'Listening' });
    for (const cb of mocks.drainedCallbacks) cb();
    expect(useSessionStore.getState().aiFinishing).toBe(false);
  });

  it('pushes an info toast (no device labels) when the audio route changes in a live session', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    useSessionStore.setState({ sessionState: 'Ready' });
    for (const cb of mocks.routeCallbacks) cb('bluetooth');
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.tone).toBe('info');
    expect(toasts[0]?.message).toMatch(/thiết bị/i);
    expect(toasts[0]?.message).not.toMatch(/bluetooth/i);
    // The restart button only exists after LL-AUD-306, so this toast must not point at it.
    expect(toasts[0]?.message).not.toMatch(/Bật lại micro/);
  });

  it('starts with neutral reconnect/finishing display fields', async () => {
    const mocks = installAdapters();
    await startRuntime(mocks);
    expect(useSessionStore.getState().reconnectReason).toBeNull();
    expect(useSessionStore.getState().reconnectAttempt).toBe(0);
    expect(useSessionStore.getState().aiFinishing).toBe(false);
  });
});
