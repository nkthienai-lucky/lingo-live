import { vi } from 'vitest';
import type { ExamQuestionItem } from '../../src/core/storage/types';
import type {
  ExamRuntimeState,
  SessionRuntime,
  SessionRuntimeDeps,
} from '../../src/state/sessionTypes';

export function makeQuestion(over: Partial<ExamQuestionItem> = {}): ExamQuestionItem {
  return {
    qNum: 1,
    partId: 'p1',
    prepSeconds: 5,
    speakSeconds: 30,
    hasScratchpad: false,
    promptText: 'Describe your day.',
    ...over,
  };
}

/** Minimal in-memory store + runtime double for `examRunner` unit tests (no Zustand, no WebSocket). */
export function makeExamHarness(opts: { questions?: ExamQuestionItem[] } = {}) {
  const questions = opts.questions ?? [makeQuestion(), makeQuestion({ qNum: 2 })];
  const calls: string[] = [];
  let playing = false;
  const state: Record<string, unknown> = {
    sessionState: 'Ready',
    readySubState: 'ReadingPrompt',
    activeMode: 'exam_sim',
    micMode: 'hands_free',
    isPttPressed: false,
    examState: {
      examId: 'x',
      titleVi: 'x',
      questions,
      questionIndex: 0,
      phase: 'reading',
      remainingSec: 0,
      scratchpadByQNum: {},
      announcementText: '',
    } satisfies ExamRuntimeState,
    diagnosticEvents: [],
  };
  const set = (patch: unknown) => {
    const next = typeof patch === 'function' ? (patch as (s: unknown) => object)(state) : patch;
    Object.assign(state, next);
  };
  const resolvers: Array<() => void> = [];
  const audio = {
    setMicGate: vi.fn((open: boolean) => calls.push(`gate:${open}`)),
    isPlaying: vi.fn(() => playing),
    flushPlayback: vi.fn(() => {
      playing = false;
    }),
    playStaticAudioUrl: vi.fn(
      (url: string) =>
        new Promise<void>((resolve) => {
          calls.push(`play:${url}`);
          playing = true;
          resolvers.push(() => {
            playing = false;
            calls.push('drained');
            resolve();
          });
        }),
    ),
  };
  const ws = {
    sendActivityStart: vi.fn(() => calls.push('activityStart')),
    sendActivityEnd: vi.fn(() => calls.push('activityEnd')),
  };
  const rt = {
    seq: 1,
    examTimer: null,
    examActivityOpen: false,
    examQuestionToken: 1,
    readingWatchdogTimer: null,
    activeUserTurn: null,
    turnSeq: 0,
    pendingTranscriptUserTurnId: null,
    aiAudioLock: false,
    replayingAi: false,
    micSuspensions: [],
    nowFn: () => 0,
    adapters: { audio },
    wsClient: ws,
    turnRecorder: { startTurn: vi.fn(), finishTurn: vi.fn(() => null) },
  } as unknown as SessionRuntime;
  const deps: SessionRuntimeDeps = {
    set: set as SessionRuntimeDeps['set'],
    get: (() => state) as unknown as SessionRuntimeDeps['get'],
    getActiveSeq: () => 1,
    endSession: vi.fn(async () => undefined),
    clearRuntime: vi.fn(),
  };
  return {
    state,
    rt,
    deps,
    audio,
    ws,
    calls,
    finishBeep: () => resolvers.shift()?.(),
    exam: () => state.examState as ExamRuntimeState,
  };
}
