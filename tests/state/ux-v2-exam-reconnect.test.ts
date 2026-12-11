import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearExamTimer,
  enterExamSpeakPhase,
  getExamReconnectPausedSec,
  resetExamClockHolds,
  setExamClockPausedByModal,
  startExamCountdownPhase,
} from '../../src/state/examRunner';
import { makeExamHarness, makeQuestion } from './ux-v2-exam-fakes';

describe('UX-MODE-07/08 exam clock holds', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetExamClockHolds();
  });
  afterEach(() => {
    resetExamClockHolds();
    vi.useRealTimers();
  });

  it('does not tick or advance while the session is Reconnecting, and counts the paused seconds', () => {
    const q = makeQuestion({ prepSeconds: 20 });
    const h = makeExamHarness({ questions: [q] });
    startExamCountdownPhase(h.deps, h.rt, q, 'prep', 20);
    vi.advanceTimersByTime(3_000);
    expect(h.exam().remainingSec).toBe(17);

    h.state.sessionState = 'Reconnecting';
    vi.advanceTimersByTime(5_000);
    expect(h.exam().remainingSec).toBe(17);
    expect(h.exam().phase).toBe('prep');
    expect(getExamReconnectPausedSec()).toBe(5);

    h.state.sessionState = 'Ready';
    vi.advanceTimersByTime(2_000);
    expect(h.exam().remainingSec).toBe(15);
    clearExamTimer(h.rt);
  });

  it('never moves to the next question while Reconnecting, even at 0s', () => {
    const q = makeQuestion({ speakSeconds: 2 });
    const h = makeExamHarness({ questions: [q, makeQuestion({ qNum: 2 })] });
    h.exam().phase = 'speak';
    enterExamSpeakPhase(h.deps, h.rt, q, false, 2);
    h.state.sessionState = 'Reconnecting';
    vi.advanceTimersByTime(10_000);
    expect(h.exam().questionIndex).toBe(0);
    expect(h.exam().remainingSec).toBe(2);
    expect(h.deps.endSession).not.toHaveBeenCalled();
    clearExamTimer(h.rt);
  });

  it('stands still while a practice "Nộp bài" confirmation is open, then resumes', () => {
    const q = makeQuestion({ prepSeconds: 20 });
    const h = makeExamHarness({ questions: [q] });
    startExamCountdownPhase(h.deps, h.rt, q, 'prep', 20);
    setExamClockPausedByModal(true);
    vi.advanceTimersByTime(4_000);
    expect(h.exam().remainingSec).toBe(20);
    expect(getExamReconnectPausedSec()).toBe(0);
    setExamClockPausedByModal(false);
    vi.advanceTimersByTime(1_000);
    expect(h.exam().remainingSec).toBe(19);
    clearExamTimer(h.rt);
  });
});
