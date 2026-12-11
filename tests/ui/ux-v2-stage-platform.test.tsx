import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { StageScreen } from '../../src/ui/screens/StageScreen';

const openAppSettings = vi.fn(async () => undefined);
vi.mock('../../src/adapters/capacitor/LingoAudioPlugin', () => ({
  getDefaultLingoAudioPlugin: () => ({ openAppSettings: () => openAppSettings() }),
}));

function stubAdapters(): PlatformAdapters {
  return {
    target: 'web',
    audio: {
      requestPermission: vi.fn(async () => true),
      initOnUserGesture: vi.fn(async () => undefined),
      startCapture: vi.fn(async () => undefined),
      stopCapture: vi.fn(async () => undefined),
      setMicGate: vi.fn(),
      isMicGateOpen: vi.fn(() => false),
      isPlaying: vi.fn(() => false),
      flushPlayback: vi.fn(),
      setPlaybackRate: vi.fn(),
      getSampleRate: vi.fn(() => 16000),
      onPlaybackDrained: vi.fn(() => () => undefined),
      onInterruption: vi.fn(() => () => undefined),
      onRouteChange: vi.fn(() => () => undefined),
      onError: vi.fn(() => () => undefined),
      dispose: vi.fn(async () => undefined),
    },
    localDb: {
      listMistakes: vi.fn(async () => []),
      listPhrasebook: vi.fn(async () => []),
      getSettings: vi.fn(),
    },
    keyStorage: {},
    cloudSync: {},
  } as unknown as PlatformAdapters;
}

describe('Stage platform extras (WP-3.4)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      adapters: stubAdapters(),
      isSecureContext: true,
      activeScreen: 'stage',
    });
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeLanguage: 'en',
      activeTrack: 'everyday',
      activeMode: 'roleplay',
      activeTargetBand: 'B1',
      micMode: 'hands_free',
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(navigator, 'wakeLock');
    openAppSettings.mockClear();
  });

  it('shows the global hotkey in the footer only on the Tauri build', () => {
    const { unmount } = render(<StageScreen />);
    expect(screen.queryByTestId('stage-global-hotkey-hint')).toBeNull();
    unmount();
    vi.stubEnv('VITE_TARGET', 'tauri');
    render(<StageScreen />);
    expect(screen.getByTestId('stage-global-hotkey-hint')).toHaveTextContent(
      'Ctrl/Cmd+Shift+Space',
    );
  });

  it('suggests a phone mic when the default input looks like Bluetooth, and says it is a guess', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: async () => [
          { kind: 'audioinput', deviceId: 'default', label: 'Default - AirPods Pro' },
        ],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
      configurable: true,
    });
    render(<StageScreen />);
    const banner = await screen.findByTestId('bluetooth-input-warning');
    expect(banner).toHaveTextContent(/suy đoán/);
  });

  it('requests a screen wake lock while Ready', async () => {
    const request = vi.fn(async () => ({ release: vi.fn(async () => undefined) }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    render(<StageScreen />);
    await act(async () => undefined);
    expect(request).toHaveBeenCalledWith('screen');
  });

  it('offers "open app settings" for a denied mic on native builds only', async () => {
    useSessionStore.setState({ error: createAppError('LL-AUD-302') });
    const { unmount } = render(<StageScreen />);
    expect(screen.queryByTestId('mic-open-app-settings-btn')).toBeNull();
    unmount();

    vi.stubEnv('VITE_TARGET', 'capacitor');
    render(<StageScreen />);
    const button = screen.getByTestId('mic-open-app-settings-btn');
    await act(async () => {
      button.click();
    });
    await vi.waitFor(() => expect(openAppSettings).toHaveBeenCalledTimes(1));
  });
});
