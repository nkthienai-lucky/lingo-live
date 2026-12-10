import { describe, expect, it } from 'vitest';
import { buildExamSteps, resolveExamStrictness } from '../../src/state/examHelpers';
import { makeQuestion } from './ux-v2-exam-fakes';

describe('UX-MODE-05 stepper follows the real question configuration', () => {
  it('skips steps whose duration is 0', () => {
    expect(buildExamSteps(makeQuestion({ prepSeconds: 0 }))).toEqual(['reading', 'speak']);
    expect(buildExamSteps(makeQuestion({ prepSeconds: 45 }))).toEqual(['reading', 'prep', 'speak']);
  });

  it('puts the silent info reading first and never steps backwards (TOEIC Q8)', () => {
    const steps = buildExamSteps(makeQuestion({ infoReadingSeconds: 45, prepSeconds: 30 }));
    expect(steps).toEqual(['info', 'reading', 'prep', 'speak']);
  });
});

describe('UX-MODE-06 exam strictness', () => {
  it('uses the session value for non-beginner tracks', () => {
    expect(resolveExamStrictness({ examStrictness: 'strict', activeTrack: 'exam' })).toBe('strict');
    expect(resolveExamStrictness({ examStrictness: 'practice', activeTrack: 'exam' })).toBe(
      'practice',
    );
  });

  it('is always practice for the beginner track', () => {
    expect(resolveExamStrictness({ examStrictness: 'strict', activeTrack: 'beginner' })).toBe(
      'practice',
    );
  });
});
