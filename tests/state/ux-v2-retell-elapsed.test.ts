import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import {
  finishRetellSpeakingOps,
  startRetellSpeakingOps,
} from '../../src/state/runners/retellRunner';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { SessionRuntime, SessionRuntimeDeps } from '../../src/state/sessionTypes';

function makeRuntime() {
  const rt = {
    seq: 1,
    turnSeq: 0,
    nowFn: () => 10_000,
    isEnding: false,
    intentionalDisconnect: false,
    monologueTimer: null,
    drainTimer: null,
    silenceNudgeTimer: null,
    awaitingRetellStory: false,
    replayingAi: false,
    aiAudioLock: false,
    aiTurnActive: false,
    pendingTurnComplete: false,
    activeAiStartedAtMs: null,
    lastCompletedAiCacheTurnSeq: null,
    activeUserTurn: null,
    micSuspensions: [],
    turnRecorder: { startTurn: vi.fn(), finishTurn: vi.fn(() => null) },
    wsClient: { sendActivityStart: vi.fn(), sendActivityEnd: vi.fn(), sendClientContent: vi.fn() },
    adapters: { audio: { flushPlayback: vi.fn(), setMicGate: vi.fn(), isPlaying: () => false } },
  } as unknown as SessionRuntime;
  const deps: SessionRuntimeDeps = {
    get: useSessionStore.getState,
    set: useSessionStore.setState as SessionRuntimeDeps['set'],
    getActiveSeq: () => 1,
    endSession: async () => undefined,
    clearRuntime: () => undefined,
  };
  return { rt, deps };
}

function seedListenStory() {
  useSessionStore.setState({
    sessionState: 'Ready',
    readySubState: 'Listening',
    activeMode: 'retell',
    activeLanguage: 'en',
    turns: [],
    retellState: {
      phase: 'listen_story',
      qaTurnsCompleted: 0,
      isSpeakingRetell: false,
      fallbackUsed: false,
      passage: {
        titleVi: 'Truyện',
        storyText: 'Once upon a time there was a fox.',
        keyPoints: ['a', 'b'],
      },
    },
  });
}

describe('UX-MODE-23: Retell elapsed time lives in the store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('counts up in the store while the learner retells, independent of any component', () => {
    seedListenStory();
    const { rt, deps } = makeRuntime();
    startRetellSpeakingOps(deps, rt);
    expect(useSessionStore.getState().retellState?.elapsedSec).toBe(0);

    vi.advanceTimersByTime(65_000);

    expect(useSessionStore.getState().retellState?.elapsedSec).toBe(65);
  });

  it('stops while the mic is paused and when the retell ends', () => {
    seedListenStory();
    const { rt, deps } = makeRuntime();
    startRetellSpeakingOps(deps, rt);
    vi.advanceTimersByTime(10_000);
    useSessionStore.setState({ isMicPaused: true });
    vi.advanceTimersByTime(10_000);
    expect(useSessionStore.getState().retellState?.elapsedSec).toBe(10);

    useSessionStore.setState({ isMicPaused: false });
    vi.advanceTimersByTime(5_000);
    finishRetellSpeakingOps(deps, rt);
    vi.advanceTimersByTime(20_000);
    expect(useSessionStore.getState().retellState?.elapsedSec).toBe(15);
    expect(rt.monologueTimer).toBeNull();
  });
});
