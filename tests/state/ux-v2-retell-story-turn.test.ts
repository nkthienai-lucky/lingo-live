import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRetellSpeakingOps } from '../../src/state/runners/retellRunner';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { SessionRuntime, SessionRuntimeDeps } from '../../src/state/sessionTypes';

function makeRuntime() {
  const flushPlayback = vi.fn();
  const rt = {
    seq: 1,
    turnSeq: 4,
    nowFn: () => 10_000,
    drainTimer: null,
    silenceNudgeTimer: null,
    awaitingRetellStory: true,
    replayingAi: true,
    aiAudioLock: true,
    aiTurnActive: true,
    pendingTurnComplete: false,
    activeAiStartedAtMs: 7_000,
    lastCompletedAiCacheTurnSeq: null,
    activeUserTurn: null,
    micSuspensions: [],
    turnRecorder: { startTurn: vi.fn() },
    wsClient: { sendActivityStart: vi.fn() },
    adapters: {
      audio: { flushPlayback, setMicGate: vi.fn(), isPlaying: () => false },
    },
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

function seedListenStory(aiDraftText: string) {
  useSessionStore.setState({
    sessionState: 'Ready',
    readySubState: 'Listening',
    activeMode: 'retell',
    activeLanguage: 'en',
    aiDraftText,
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

describe('UX-MODE-17 (a): story still playing when the learner starts retelling', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => vi.restoreAllMocks());

  it('commits the in-flight story draft as an AI turn that storyTurnCount covers', () => {
    seedListenStory('Once upon a time there was a fox.');
    const { rt, deps } = makeRuntime();

    startRetellSpeakingOps(deps, rt);

    const state = useSessionStore.getState();
    const aiTurns = state.turns.filter((turn) => turn.speaker === 'ai');
    expect(aiTurns).toHaveLength(1);
    expect(aiTurns[0]?.text).toBe('Once upon a time there was a fox.');
    expect(state.aiDraftText).toBe('');
    expect(state.retellState?.phase).toBe('user_retell');
    expect(state.retellState?.storyTurnCount).toBe(1);
  });

  it('keeps storyTurnCount at the committed AI turns when there is no pending draft', () => {
    seedListenStory('');
    useSessionStore.setState({
      turns: [
        {
          id: 'turn-ai-1',
          speaker: 'ai',
          text: 'Story.',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 1,
        },
      ],
    });
    const { rt, deps } = makeRuntime();

    startRetellSpeakingOps(deps, rt);

    expect(useSessionStore.getState().retellState?.storyTurnCount).toBe(1);
    expect(useSessionStore.getState().turns).toHaveLength(1);
  });
});
