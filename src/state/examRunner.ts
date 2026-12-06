import { createAppError, LingoAppError } from '../core/errors/AppError';
import type { LiveClientContentTurn } from '../core/gemini/LiveWsClient';
import type { ExamPack, ExamQuestionItem } from '../core/storage/types';
import { useAppStore } from './appStore';
import { buildExamPromptText, formatMilestoneAnnouncement } from './sessionHelpers';
import {
  clearTimer,
  commitAiDraftTurn,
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

const EXAM_READING_WATCHDOG_MS = 15_000;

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

/** Ends the active Gemini Live exam activity stream only if one is currently open. */
export function closeExamActivity(rt: SessionRuntime): void {
  if (rt.examActivityOpen) {
    rt.examActivityOpen = false;
    rt.wsClient.sendActivityEnd();
  }
}

function advanceToNextExamQuestionOrEnd(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  currentIndex: number,
): void {
  const latestExam = deps.get().examState;
  const nextIndex = currentIndex + 1;
  if (latestExam && nextIndex < latestExam.questions.length) {
    void startExamQuestion(deps, rt, nextIndex, true);
  } else {
    void deps.endSession();
  }
}

/** Clears any active Exam Sim 1-second interval timer. */
export function clearExamTimer(rt: SessionRuntime): void {
  if (rt.examTimer !== null) {
    clearInterval(rt.examTimer);
    rt.examTimer = null;
  }
}

/** Clears any active Exam Sim ReadingPrompt watchdog timer. */
export function clearReadingWatchdog(rt: SessionRuntime): void {
  rt.readingWatchdogTimer = clearTimer(rt.readingWatchdogTimer);
}

function armReadingWatchdog(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  questionToken: number,
): void {
  clearReadingWatchdog(rt);
  rt.readingWatchdogTimer = setTimeout(() => {
    rt.readingWatchdogTimer = null;
    if (rt.seq !== deps.getActiveSeq() || rt.examQuestionToken !== questionToken) {
      return;
    }
    const state = deps.get();
    if (
      state.sessionState !== 'Ready' ||
      state.activeMode !== 'exam_sim' ||
      state.examState?.phase !== 'reading'
    ) {
      return;
    }
    if (rt.adapters.audio.isPlaying()) {
      armReadingWatchdog(deps, rt, questionToken);
      return;
    }
    rt.adapters.audio.flushPlayback();
    rt.aiTurnActive = false;
    rt.aiAudioLock = false;
    rt.pendingTurnComplete = false;
    rt.aiCache.discardCurrentTurn();
    commitAiDraftTurn(deps, rt);
    recordDiagnostic(deps.set, rt.nowFn, {
      fromState: 'Ready:ReadingPrompt',
      toState: 'Ready:ReadingPrompt',
      errorCode: 'LL-LIVE-402',
    });
    advanceExamAfterReading(deps, rt);
  }, EXAM_READING_WATCHDOG_MS);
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
      scratchpadByKey: {},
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
  const timeUpLabel = formatMilestoneAnnouncement(0);
  if (timeUpLabel && prevAnnouncementText === timeUpLabel) {
    return '';
  }
  return undefined;
}

function resolvePhaseTransitionAnnouncement(
  prevAnnouncementText: string,
  preserveZeroAnnouncement: boolean,
): string {
  const timeUpLabel = formatMilestoneAnnouncement(0);
  return preserveZeroAnnouncement && timeUpLabel && prevAnnouncementText === timeUpLabel
    ? timeUpLabel
    : '';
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
  clearReadingWatchdog(rt);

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
  const isFlexiblePttWait =
    question.turnControlMode === 'flexible_ptt' && deps.get().micMode === 'push_to_talk';
  if (isFlexiblePttWait) {
    rt.examActivityOpen = false;
    rt.adapters.audio.setMicGate(false);
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  } else {
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
    ensureActiveUserTurn(deps.get, rt);
    rt.adapters.audio.setMicGate(true);
    rt.wsClient.sendActivityStart();
    rt.examActivityOpen = true;
  }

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
      closeExamActivity(rt);
      deps.set(() => ({ isPttPressed: false }));
      finalizeActiveUserTurn(deps, rt);
      advanceToNextExamQuestionOrEnd(deps, rt, current.questionIndex);
    }
  }, 1_000);
}

/** Finishes an IELTS P1/P3 `flexible_ptt` answer (`[Xong câu trả lời]`) and advances to the next question. */
export function completeFlexibleExamTurn(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (!isFlexibleExamSpeakActive(state) || !state.examState) {
    return;
  }
  const currentIndex = state.examState.questionIndex;
  clearExamTimer(rt);
  rt.adapters.audio.setMicGate(false);
  closeExamActivity(rt);
  deps.set(() => ({ isPttPressed: false }));
  finalizeActiveUserTurn(deps, rt);
  advanceToNextExamQuestionOrEnd(deps, rt, currentIndex);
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
  clearReadingWatchdog(rt);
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
  clearReadingWatchdog(rt);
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

  rt.examQuestionToken += 1;
  const questionToken = rt.examQuestionToken;

  clearExamTimer(rt);
  clearReadingWatchdog(rt);
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.examActivityOpen = false;
  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.aiCache.discardCurrentTurn();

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

  if (question.promptSource === 'static_audio') {
    if (!question.audioAssetPath) {
      recordDiagnostic(deps.set, rt.nowFn, {
        fromState: 'Ready:ReadingPrompt',
        toState: 'Ready:ReadingPrompt',
        errorCode: 'LL-CNT-703',
      });
      advanceExamAfterReading(deps, rt);
      return;
    }

    rt.aiAudioLock = true;
    rt.pendingTurnComplete = true;
    rt.lastAudioErrorCode = null;
    armReadingWatchdog(deps, rt, questionToken);

    void rt.adapters.audio
      .playStaticAudioUrl(question.audioAssetPath, { rate: 1.0 })
      .then(() => {
        if (
          rt.seq !== deps.getActiveSeq() ||
          rt.examQuestionToken !== questionToken ||
          rt.isEnding ||
          rt.intentionalDisconnect
        ) {
          return;
        }
        if (rt.pendingTurnComplete && !rt.adapters.audio.isPlaying()) {
          rt.pendingTurnComplete = false;
          rt.aiAudioLock = false;
          clearReadingWatchdog(rt);
          advanceExamAfterReading(deps, rt);
        }
      })
      .catch((err) => {
        if (
          rt.seq !== deps.getActiveSeq() ||
          rt.examQuestionToken !== questionToken ||
          rt.isEnding ||
          rt.intentionalDisconnect
        ) {
          return;
        }
        rt.pendingTurnComplete = false;
        rt.aiAudioLock = false;
        clearReadingWatchdog(rt);
        const appErr = err instanceof LingoAppError ? err : createAppError('LL-CNT-703');
        if (rt.lastAudioErrorCode !== appErr.code) {
          recordDiagnostic(deps.set, rt.nowFn, {
            fromState: 'Ready:ReadingPrompt',
            toState: 'Ready:ReadingPrompt',
            errorCode: appErr.code,
          });
        }
        rt.lastAudioErrorCode = null;
        advanceExamAfterReading(deps, rt);
      });
    return;
  }

  armReadingWatchdog(deps, rt, questionToken);

  const parts: LiveClientContentTurn['parts'] = [];
  if (question.imageAssetPath) {
    try {
      const img = await useAppStore
        .getState()
        .packLoader.loadImageAsBase64(question.imageAssetPath);
      if (rt.seq !== deps.getActiveSeq() || rt.examQuestionToken !== questionToken) {
        return;
      }
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.dataBase64 } });
    } catch (err) {
      if (rt.seq !== deps.getActiveSeq() || rt.examQuestionToken !== questionToken) {
        return;
      }
      const appErr = err instanceof LingoAppError ? err : createAppError('LL-CNT-703');
      recordDiagnostic(deps.set, rt.nowFn, {
        fromState: 'Ready:ReadingPrompt',
        toState: 'Ready:ReadingPrompt',
        errorCode: appErr.code,
      });
    }
  }

  if (rt.seq !== deps.getActiveSeq() || rt.examQuestionToken !== questionToken) {
    return;
  }

  parts.push({ text: buildExamPromptText(question) });
  const isSessionIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
  rt.wsClient.sendClientContent([{ role: 'user', parts }], true, isSessionIdle);
}
