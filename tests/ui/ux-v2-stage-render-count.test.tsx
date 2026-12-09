import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { StageScreen } from '../../src/ui/screens/StageScreen';

const adapters = {
  target: 'web',
  audio: {
    isPlaying: vi.fn(() => false),
    isMicGateOpen: vi.fn(() => true),
    setMicGate: vi.fn(),
    onPlaybackDrained: vi.fn(() => () => undefined),
    onInterruption: vi.fn(() => () => undefined),
    onRouteChange: vi.fn(() => () => undefined),
    onError: vi.fn(() => () => undefined),
  },
  localDb: { listMistakes: vi.fn(async () => []), listPhrasebook: vi.fn(async () => []) },
  keyStorage: {},
  cloudSync: {},
} as unknown as PlatformAdapters;

/**
 * `UX-STG-15`, `UX-XC-35` (T9): while the learner talks the session store updates `activeSpeakingSec`
 * and `rmsEnergy` ~10x per second. The Stage must not commit on each of those frames.
 */
describe('Stage render count while the learner speaks (UX-STG-15, UX-XC-35)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({ adapters, isSecureContext: true, activeScreen: 'stage' });
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'UserSpeaking',
      activeLanguage: 'en',
      activeTrack: 'everyday',
      activeMode: 'roleplay',
      activeTargetBand: 'B1',
      micMode: 'hands_free',
      activeSpeakingSec: 42,
      rmsEnergy: 0.05,
    });
  });
  afterEach(cleanup);

  it('commits at most twice for 10 frames of activeSpeakingSec and rmsEnergy updates', () => {
    let commits = 0;
    render(
      <Profiler
        id="stage"
        onRender={() => {
          commits += 1;
        }}
      >
        <StageScreen />
      </Profiler>,
    );
    expect(screen.getByTestId('active-clock')).toHaveTextContent('00:42');
    commits = 0;

    for (let frame = 1; frame <= 10; frame += 1) {
      act(() => {
        useSessionStore.setState({
          activeSpeakingSec: Number((42 + frame / 10).toFixed(2)),
          rmsEnergy: 0.02 + frame * 0.01,
        });
      });
    }

    expect(screen.getByTestId('active-clock')).toHaveTextContent('00:43');
    expect(commits).toBeLessThanOrEqual(2);
  });

  it('does not re-render the Stage tree for rmsEnergy alone', () => {
    let commits = 0;
    render(
      <Profiler
        id="stage"
        onRender={() => {
          commits += 1;
        }}
      >
        <StageScreen />
      </Profiler>,
    );
    commits = 0;
    for (let frame = 1; frame <= 10; frame += 1) {
      act(() => {
        useSessionStore.setState({ rmsEnergy: frame / 20 });
      });
    }
    expect(commits).toBe(0);
  });
});
