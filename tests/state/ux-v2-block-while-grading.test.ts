import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { ApiKeyProfile, SessionRecord } from '../../src/core/storage/types';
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

function installAdapters() {
  const initOnUserGesture = vi.fn(async () => undefined);
  const getActiveKey = vi.fn(async () => ({ profile, rawApiKey: 'AIzaSyTEST_MOCK_KEY_BLK' }));
  const getAudioBlob = vi.fn(async () => null);
  const adapters = {
    target: 'web',
    audio: {
      initOnUserGesture,
      setPlaybackRate: vi.fn(),
      setMicGate: vi.fn(),
      flushPlayback: vi.fn(),
      stopCapture: vi.fn(async () => undefined),
      onPlaybackDrained: vi.fn(() => () => undefined),
      onError: vi.fn(() => () => undefined),
      onInterruption: vi.fn(() => () => undefined),
      onRouteChange: vi.fn(() => () => undefined),
      dispose: vi.fn(async () => undefined),
    },
    localDb: {
      getSettings: vi.fn(async () => useAppStore.getState().settings),
      listMistakes: vi.fn(async () => []),
      getAudioBlob,
    },
    keyStorage: { getActiveKey },
    cloudSync: {},
  } as unknown as PlatformAdapters;
  useAppStore.setState({
    adapters,
    bootstrapped: true,
    isSecureContext: true,
    apiKeys: [profile],
    activeKeyId: profile.id,
  });
  return { getActiveKey, getAudioBlob, initOnUserGesture };
}

const fakeSession = { id: 's1', turns: [] } as unknown as SessionRecord;

describe('block new session while background grading (WP-2.3 delta, BR-17)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    resetAppStoreForTesting();
    resetToastStoreForTesting();
  });
  afterEach(async () => {
    // The store lazy-imports its runtime: let it finish before the environment is torn down.
    await vi.dynamicImportSettled();
    resetSessionStoreForTesting();
  });

  it('startSession returns early without touching state or adapters while Evaluating', async () => {
    const { getActiveKey, initOnUserGesture } = installAdapters();
    useSessionStore.setState({ sessionState: 'Evaluating' });
    const before = useSessionStore.getState();

    await useSessionStore.getState().startSession();

    const after = useSessionStore.getState();
    expect(after.sessionState).toBe('Evaluating');
    expect(after.error).toBeNull();
    expect(after.diagnosticEvents).toBe(before.diagnosticEvents);
    expect(getActiveKey).not.toHaveBeenCalled();
    expect(initOnUserGesture).not.toHaveBeenCalled();
  });

  it('startSession pushes exactly one info toast with the blocked reason', async () => {
    installAdapters();
    useSessionStore.setState({ sessionState: 'Evaluating' });

    await useSessionStore.getState().startSession();

    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.tone).toBe('info');
    expect(toasts[0]?.message).toMatch(/chấm/i);
  });

  it('viewPastSession is also refused while Evaluating (no state change, no blob loads)', async () => {
    const { getAudioBlob } = installAdapters();
    useSessionStore.setState({ sessionState: 'Evaluating' });

    await useSessionStore.getState().viewPastSession(fakeSession);

    expect(useSessionStore.getState().sessionState).toBe('Evaluating');
    expect(getAudioBlob).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it('does not bump the runtime sequence: a second guarded call stays a no-op', async () => {
    installAdapters();
    useSessionStore.setState({ sessionState: 'Evaluating' });
    await useSessionStore.getState().startSession();
    await useSessionStore.getState().startSession();
    expect(useSessionStore.getState().sessionState).toBe('Evaluating');
  });

  it('still starts normally from Idle (guard only applies to Evaluating)', async () => {
    const { initOnUserGesture } = installAdapters();
    void useSessionStore.getState().startSession({
      wsFactory: () => ({
        binaryType: 'arraybuffer',
        readyState: 0,
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
        send: vi.fn(),
        close: vi.fn(),
      }),
    });
    expect(initOnUserGesture).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(useSessionStore.getState().sessionState).toBe('Connecting');
    });
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
