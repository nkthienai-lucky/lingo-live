import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { initDiaryReady, startDiaryMonologue } from '../../src/state/runners/diaryRunner';
import {
  initDrill432Ready,
  startInitialDrill432Round,
} from '../../src/state/runners/drill432Runner';
import { setReflexTimeLimitOps } from '../../src/state/runners/reflexRunner';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { SessionRuntime, SessionRuntimeDeps } from '../../src/state/sessionTypes';

function makeRuntime() {
  const setMicGate = vi.fn();
  const sendActivityStart = vi.fn();
  const rt = {
    seq: 1,
    turnSeq: 0,
    nowFn: () => 10_000,
    isEnding: false,
    intentionalDisconnect: false,
    diaryOfflineMode: false,
    monologueTimer: null,
    drill432RoundActive: false,
    aiAudioLock: false,
    replayingAi: false,
    micSuspensions: [],
    activeUserTurn: null,
    turnRecorder: { startTurn: vi.fn() },
    wsClient: { sendActivityStart, isSetupComplete: () => true },
    adapters: { audio: { setMicGate, isPlaying: () => false } },
  } as unknown as SessionRuntime;
  const deps: SessionRuntimeDeps = {
    get: useSessionStore.getState,
    set: useSessionStore.setState as SessionRuntimeDeps['set'],
    getActiveSeq: () => 1,
    endSession: async () => undefined,
    clearRuntime: () => undefined,
  };
  return { rt, deps, setMicGate, sendActivityStart };
}

function seedReady(mode: 'diary' | 'drill_432') {
  useSessionStore.setState({
    sessionState: 'Ready',
    readySubState: 'Listening',
    activeMode: mode,
    activeLanguage: 'en',
    isMicPaused: false,
  });
}

describe('UX-MODE-20: Diary / 4-3-2 wait in a `ready` phase until the learner starts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Diary: ready keeps the timer frozen, the gate closed and sends no activityStart', () => {
    seedReady('diary');
    const { rt, deps, setMicGate, sendActivityStart } = makeRuntime();

    initDiaryReady(deps, rt);

    expect(useSessionStore.getState().diaryState).toMatchObject({
      phase: 'ready',
      totalSeconds: 120,
      remainingSec: 120,
    });
    expect(setMicGate).toHaveBeenLastCalledWith(false);
    expect(sendActivityStart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(120);
  });

  it('Diary: starting opens the gate in the same call, sends activityStart and runs the clock', () => {
    seedReady('diary');
    const { rt, deps, setMicGate, sendActivityStart } = makeRuntime();
    initDiaryReady(deps, rt);

    startDiaryMonologue(deps, rt);

    expect(setMicGate).toHaveBeenLastCalledWith(true);
    expect(sendActivityStart).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().diaryState?.phase).toBe('monologue');
    vi.advanceTimersByTime(3_000);
    expect(useSessionStore.getState().diaryState?.remainingSec).toBe(117);
  });

  it('Diary: drillTimeExtension x1.5 applies to the ready total as well', () => {
    useAppStore.setState((s) => ({ settings: { ...s.settings, drillTimeExtension: 1.5 } }));
    seedReady('diary');
    const { rt, deps } = makeRuntime();
    initDiaryReady(deps, rt);
    expect(useSessionStore.getState().diaryState).toMatchObject({
      totalSeconds: 180,
      remainingSec: 180,
    });
  });

  it('4-3-2: ready shows round 1 untouched until the learner starts', () => {
    seedReady('drill_432');
    const { rt, deps, setMicGate, sendActivityStart } = makeRuntime();

    initDrill432Ready(deps, rt);

    expect(useSessionStore.getState().drill432State).toMatchObject({
      phase: 'ready',
      roundIndex: 1,
      roundSeconds: 180,
      remainingSec: 180,
    });
    expect(setMicGate).toHaveBeenLastCalledWith(false);
    expect(sendActivityStart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20_000);
    expect(useSessionStore.getState().drill432State?.remainingSec).toBe(180);

    startInitialDrill432Round(deps, rt);

    expect(setMicGate).toHaveBeenLastCalledWith(true);
    expect(sendActivityStart).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().drill432State?.phase).toBe('speaking');
  });
});

describe('UX-MODE-26: Reflex limit only changes between turns', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  function seedReflex(over: { remainingSec?: number; turnStartedAtMs?: number | null }) {
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'reflex',
      reflexState: {
        turnTimeLimitSec: 12,
        remainingSec: 7,
        turnStartedAtMs: 5_000,
        totalTurns: 0,
        onTimeTurns: 0,
        latenciesMs: [],
        lateWarning: false,
        ...over,
      },
    });
  }

  it('ignores a limit change while the countdown interval is running', () => {
    seedReflex({});
    const { rt, deps } = makeRuntime();
    const timer = setInterval(() => undefined, 1_000);
    Object.assign(rt, { reflexTimer: timer, reflexTurnMeasured: false, reflexTurnExpired: false });

    setReflexTimeLimitOps(deps, rt, 8);

    expect(useSessionStore.getState().reflexState).toMatchObject({
      turnTimeLimitSec: 12,
      remainingSec: 7,
    });
    clearInterval(timer);
  });

  it('applies the new limit when no countdown is running (between turns)', () => {
    seedReflex({ turnStartedAtMs: null, remainingSec: 12 });
    const { rt, deps } = makeRuntime();
    Object.assign(rt, { reflexTimer: null, reflexTurnMeasured: false, reflexTurnExpired: false });

    setReflexTimeLimitOps(deps, rt, 8);

    expect(useSessionStore.getState().reflexState).toMatchObject({
      turnTimeLimitSec: 8,
      remainingSec: 8,
    });
  });
});
