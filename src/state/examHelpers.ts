import type { ExamQuestionItem, ExamStrictness, TrackId } from '../core/storage/types';
import type { ExamRuntimeState, SessionStoreState } from './sessionTypes';

/** Computes the scratchpad storage key for an exam question (`sharedPrepGroupId` or `qNum`). */
export function getExamScratchpadKey(
  question: Pick<ExamQuestionItem, 'qNum' | 'sharedPrepGroupId'>,
): string {
  return question.sharedPrepGroupId ?? String(question.qNum);
}

/** Reads scratchpad text for an exam question, supporting both group-shared keys and `qNum`. */
export function readExamScratchpad(
  examState: ExamRuntimeState,
  question: Pick<ExamQuestionItem, 'qNum' | 'sharedPrepGroupId'>,
): string {
  const key = getExamScratchpadKey(question);
  return examState.scratchpadByKey?.[key] ?? examState.scratchpadByQNum[question.qNum] ?? '';
}

/** Returns `true` when Exam Sim is in a mic-locked phase (`reading`, `info`, or `prep`). */
export function isExamMicLocked(state: SessionStoreState): boolean {
  return (
    state.activeMode === 'exam_sim' &&
    state.examState !== null &&
    (state.examState.phase === 'reading' ||
      state.examState.phase === 'info' ||
      state.examState.phase === 'prep')
  );
}

/** Returns `true` when Exam Sim is actively in a `flexible_ptt` speaking phase (e.g. IELTS P1/P3). */
export function isFlexibleExamSpeakActive(state: SessionStoreState): boolean {
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'exam_sim' ||
    state.examState?.phase !== 'speak'
  ) {
    return false;
  }
  const currentQ = state.examState.questions[state.examState.questionIndex];
  return currentQ?.turnControlMode === 'flexible_ptt';
}

export type ExamStepId = 'info' | 'reading' | 'prep' | 'speak';

/**
 * Steps of one question in the order the runner really visits them (`info?` -> `reading` -> `prep?`
 * -> `speak`), skipping 0-length ones, so the stepper never moves backwards (`UX-MODE-05`).
 */
export function buildExamSteps(
  question: Pick<ExamQuestionItem, 'infoReadingSeconds' | 'prepSeconds'>,
): ExamStepId[] {
  const steps: ExamStepId[] = [];
  if ((question.infoReadingSeconds ?? 0) > 0) {
    steps.push('info');
  }
  steps.push('reading');
  if (question.prepSeconds > 0) {
    steps.push('prep');
  }
  steps.push('speak');
  return steps;
}

/** Effective exam rigor: the Beginner track is always `practice` (`UX-MODE-06`). */
export function resolveExamStrictness(state: {
  examStrictness?: ExamStrictness;
  activeTrack: TrackId;
}): ExamStrictness {
  if (state.activeTrack === 'beginner') {
    return 'practice';
  }
  return state.examStrictness === 'strict' ? 'strict' : 'practice';
}
