import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearExamTimer,
  enterExamSpeakPhase,
  EXAM_BEEP_URL,
  resetExamClockHolds,
} from '../../src/state/examRunner';
import { makeExamHarness, makeQuestion } from './ux-v2-exam-fakes';

describe('UX-MODE-02 speak cue (BR-07: the beep never reaches the WAV)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetExamClockHolds();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays the beep with the gate closed, then opens the gate, then sends activityStart', async () => {
    const q = makeQuestion();
    const h = makeExamHarness({ questions: [q] });
    enterExamSpeakPhase(h.deps, h.rt, q);

    expect(h.calls).toContain(`play:${EXAM_BEEP_URL}`);
    expect(h.calls).not.toContain('gate:true');
    expect(h.ws.sendActivityStart).not.toHaveBeenCalled();
    expect(h.audio.isPlaying()).toBe(true);

    h.finishBeep();
    await vi.advanceTimersByTimeAsync(0);

    expect(h.calls.filter((c) => c !== 'gate:false')).toEqual([
      `play:${EXAM_BEEP_URL}`,
      'drained',
      'gate:true',
      'activityStart',
    ]);
    expect(h.rt.examActivityOpen).toBe(true);
    expect(h.deps.get().readySubState).toBe('UserSpeaking');
    clearExamTimer(h.rt);
  });

  it('still opens the mic when the beep cannot play (never blocks the exam)', async () => {
    const q = makeQuestion();
    const h = makeExamHarness({ questions: [q] });
    h.audio.playStaticAudioUrl.mockRejectedValueOnce(new Error('decode'));
    enterExamSpeakPhase(h.deps, h.rt, q);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).toContain('gate:true');
    expect(h.calls.indexOf('gate:true')).toBeLessThan(h.calls.indexOf('activityStart'));
    clearExamTimer(h.rt);
  });

  it('falls back to opening the mic when the beep never finishes', async () => {
    const q = makeQuestion();
    const h = makeExamHarness({ questions: [q] });
    enterExamSpeakPhase(h.deps, h.rt, q);
    await vi.advanceTimersByTimeAsync(1_600);
    expect(h.calls).toContain('gate:true');
    clearExamTimer(h.rt);
  });

  it('does not open the mic if the question already moved on during the beep', async () => {
    const q = makeQuestion();
    const h = makeExamHarness({ questions: [q] });
    enterExamSpeakPhase(h.deps, h.rt, q);
    h.rt.examQuestionToken += 1;
    h.finishBeep();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.calls).not.toContain('gate:true');
    clearExamTimer(h.rt);
  });

  it('does not beep on a reconnect resume and does not beep for flexible_ptt', () => {
    const q = makeQuestion();
    const h = makeExamHarness({ questions: [q] });
    enterExamSpeakPhase(h.deps, h.rt, q, false, 12);
    expect(h.audio.playStaticAudioUrl).not.toHaveBeenCalled();
    expect(h.calls).toContain('gate:true');
    clearExamTimer(h.rt);

    const flexible = makeQuestion({ turnControlMode: 'flexible_ptt' });
    const f = makeExamHarness({ questions: [flexible] });
    enterExamSpeakPhase(f.deps, f.rt, flexible);
    expect(f.audio.playStaticAudioUrl).not.toHaveBeenCalled();
    clearExamTimer(f.rt);
  });
});
