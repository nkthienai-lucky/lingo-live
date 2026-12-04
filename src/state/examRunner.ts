import { createAppError, LingoAppError } from '../core/errors/AppError';
import type { LiveClientContentTurn } from '../core/gemini/LiveWsClient';
import type { ExamPack, ExamQuestionItem } from '../core/storage/types';
import { useAppStore } from './appStore';
import { buildExamPromptText, formatMilestoneAnnouncement } from './sessionHelpers';
import {
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  recordDiagnostic,
  transitionReadySubState,
} from './sessionStateOps';
import type {
  ExamRuntimeState,
  SessionRuntime,
  SessionRuntimeDeps,
  SessionStoreState,
} from './sessionTypes';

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

/** Clears any active Exam Sim 1-second interval timer. */
export function clearExamTimer(rt: SessionRuntime): void {
  if (rt.examTimer !== null) {
    clearInterval(rt.examTimer);
    rt.examTimer = null;
  }
}

/** Builds the initial `ExamRuntimeState` and filtered `ExamPack` for an Exam Sim session. */
export function buildInitialExamSetup(
  rawExamPack: ExamPack,
  examPartFilter: string,
): { examPack: ExamPack; examState: ExamRuntimeState } {
  const filtered =
    examPartFilter !== 'all'
      ? rawExamPack.questions.filter((q) => q.partId === examPartFilter)
      : rawExamPack.questions;
  const questions = filtered.length > 0 ? filtered : rawExamPack.questions;
  return {
    examPack: { ...rawExamPack, questions },
    examState: {
      examId: rawExamPack.id,
      titleVi: rawExamPack.titleVi,
      questions,
      questionIndex: 0,
      phase: 'reading',
      remainingSec: 0,
      scratchpadByQNum: {},
      announcementText: '',
      activeImagePath: questions[0]?.imageAssetPath,
    },
  };
}

function nextCountdownAnnouncement(
  nextSec: number,
  prevAnnouncementText: string,
): string | undefined {
  const milestone = formatMilestoneAnnouncement(nextSec);
  if (milestone !== null) {
    return milestone;
  }
  if (prevAnnouncementText === 'Hết giờ') {
    return '';
  }
  return undefined;
}

function resolvePhaseTransitionAnnouncement(
  prevAnnouncementText: string,
  preserveZeroAnnouncement: boolean,
): string {
  return preserveZeroAnnouncement && prevAnnouncementText === 'Hết giờ' ? 'Hết giờ' : '';
}

/** Enters the timed `speak` phase for the active Exam Sim question and opens the mic gate. */
export function enterExamSpeakPhase(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  question: ExamQuestionItem,
  preserveZeroAnnouncement = false,
  resumeRemainingSec?: number,
): void {
  if (rt.seq !== deps.getActiveSeq()) {
    return;
  }
  clearExamTimer(rt);

  const initialSec = resumeRemainingSec ?? question.speakSeconds;
  deps.set((prev) => ({
    examState: prev.examState
      ? {
          ...prev.examState,
          phase: 'speak',
          remainingSec: initialSec,
          ...(resumeRemainingSec === undefined
            ? {
                announcementText: resolvePhaseTransitionAnnouncement(
                  prev.examState.announcementText,
                  preserveZeroAnnouncement,
                ),
              }
            : {}),
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');

  ensureActiveUserTurn(deps.get, rt);
  rt.adapters.audio.setMicGate(true);
  rt.wsClient.sendActivityStart();

  rt.examTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq()) {
      clearExamTimer(rt);
      return;
    }
    const current = deps.get().examState;
    if (!current || current.phase !== 'speak') {
      clearExamTimer(rt);
      return;
    }

    const nextSec = Math.max(0, current.remainingSec - 1);
    const announcement = nextCountdownAnnouncement(nextSec, current.announcementText);

    deps.set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            remainingSec: nextSec,
            ...(announcement !== undefined ? { announcementText: announcement } : {}),
          }
        : null,
    }));

    if (nextSec <= 0) {
      clearExamTimer(rt);
      rt.adapters.audio.setMicGate(false);
      rt.wsClient.sendActivityEnd();
      finalizeActiveUserTurn(deps, rt);

      const latestExam = deps.get().examState;
      const nextIndex = (latestExam?.questionIndex ?? 0) + 1;
      if (latestExam && nextIndex < latestExam.questions.length) {
        void startExamQuestion(deps, rt, nextIndex, true);
      } else {
        void deps.endSession();
      }
    }
  }, 1_000);
}

/** Runs a timed `info` or `prep` Exam Sim countdown with mic locked and 30s/10s/0s announcements. */
export function startExamCountdownPhase(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  question: ExamQuestionItem,
  phase: 'info' | 'prep',
  seconds: number,
  preserveZeroAnnouncement = false,
  isResume = false,
): void {
  if (rt.seq !== deps.getActiveSeq()) {
    return;
  }
  clearExamTimer(rt);
  rt.adapters.audio.setMicGate(false);

  deps.set((prev) => ({
    examState: prev.examState
      ? {
          ...prev.examState,
          phase,
          remainingSec: seconds,
          ...(isResume
            ? {}
            : {
                announcementText: resolvePhaseTransitionAnnouncement(
                  prev.examState.announcementText,
                  preserveZeroAnnouncement,
                ),
              }),
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ExamPrep');

  rt.examTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq()) {
      clearExamTimer(rt);
      return;
    }
    const current = deps.get().examState;
    if (!current || current.phase !== phase) {
      clearExamTimer(rt);
      return;
    }

    const nextSec = Math.max(0, current.remainingSec - 1);
    const announcement = nextCountdownAnnouncement(nextSec, current.announcementText);

    deps.set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            remainingSec: nextSec,
            ...(announcement !== undefined ? { announcementText: announcement } : {}),
          }
        : null,
    }));

    if (nextSec <= 0) {
      clearExamTimer(rt);
      if (phase === 'info' && question.prepSeconds > 0) {
        startExamCountdownPhase(deps, rt, question, 'prep', question.prepSeconds, true);
      } else {
        enterExamSpeakPhase(deps, rt, question, true);
      }
    }
  }, 1_000);
}

/** Resumes Exam Sim timers/prompt flow after a WebSocket reconnect (`setup_complete`). */
export function resumeExamAfterReconnect(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'exam_sim' || !state.examState) {
    return;
  }
  const { examState } = state;
  const question = examState.questions[examState.questionIndex];
  if (!question) {
    void deps.endSession();
    return;
  }

  if (examState.phase === 'reading') {
    void startExamQuestion(deps, rt, examState.questionIndex);
    return;
  }

  if (examState.phase === 'info' || examState.phase === 'prep') {
    if (examState.remainingSec <= 0) {
      if (examState.phase === 'info' && question.prepSeconds > 0) {
        startExamCountdownPhase(deps, rt, question, 'prep', question.prepSeconds, true);
      } else {
        enterExamSpeakPhase(deps, rt, question, true);
      }
      return;
    }
    startExamCountdownPhase(
      deps,
      rt,
      question,
      examState.phase,
      examState.remainingSec,
      false,
      true,
    );
    return;
  }

  if (examState.remainingSec <= 0) {
    const nextIndex = examState.questionIndex + 1;
    if (nextIndex < examState.questions.length) {
      void startExamQuestion(deps, rt, nextIndex, true);
    } else {
      void deps.endSession();
    }
    return;
  }

  enterExamSpeakPhase(deps, rt, question, false, examState.remainingSec);
}

/** Advances from `ReadingPrompt` to `info`, `prep`, or `speak` once prompt playback drains. */
export function advanceExamAfterReading(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const examState = deps.get().examState;
  if (!examState || examState.phase !== 'reading') {
    return;
  }
  const question = examState.questions[examState.questionIndex];
  if (!question) {
    void deps.endSession();
    return;
  }

  if (question.infoReadingSeconds && question.infoReadingSeconds > 0) {
    startExamCountdownPhase(deps, rt, question, 'info', question.infoReadingSeconds);
  } else if (question.prepSeconds > 0) {
    startExamCountdownPhase(deps, rt, question, 'prep', question.prepSeconds);
  } else {
    enterExamSpeakPhase(deps, rt, question);
  }
}

/** Starts an Exam Sim question, loading any static image asset and sending `clientContent` prompt. */
export async function startExamQuestion(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  questionIndex: number,
  preserveZeroAnnouncement = false,
): Promise<void> {
  const examState = deps.get().examState;
  if (!examState || rt.seq !== deps.getActiveSeq()) {
    return;
  }
  const question = examState.questions[questionIndex];
  if (!question) {
    await deps.endSession();
    return;
  }

  clearExamTimer(rt);
  rt.adapters.audio.setMicGate(false);

  deps.set((prev) => ({
    isPttPressed: false,
    examState: prev.examState
      ? {
          ...prev.examState,
          questionIndex,
          phase: 'reading',
          remainingSec: 0,
          announcementText: resolvePhaseTransitionAnnouncement(
            prev.examState.announcementText,
            preserveZeroAnnouncement,
          ),
          activeImagePath: question.imageAssetPath,
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ReadingPrompt');

  if (question.promptSource === 'text_only') {
    advanceExamAfterReading(deps, rt);
    return;
  }

  const parts: LiveClientContentTurn['parts'] = [];
  if (question.imageAssetPath) {
    try {
      const img = await useAppStore
        .getState()
        .packLoader.loadImageAsBase64(question.imageAssetPath);
      if (rt.seq !== deps.getActiveSeq()) {
        return;
      }
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.dataBase64 } });
    } catch (err) {
      const appErr = err instanceof LingoAppError ? err : createAppError('LL-CNT-703');
      recordDiagnostic(deps.set, rt.nowFn, {
        fromState: 'Ready:ReadingPrompt',
        toState: 'Ready:ReadingPrompt',
        errorCode: appErr.code,
      });
    }
  }

  parts.push({ text: buildExamPromptText(question) });
  rt.wsClient.sendClientContent([{ role: 'user', parts }], true, true);
}
