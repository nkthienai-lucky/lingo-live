import { createAppError, LingoAppError } from '../core/errors/AppError';
import type { LiveClientContentTurn } from '../core/gemini/LiveWsClient';
import { isSafePackAssetPath } from '../core/storage/schemas';
import type { ExamPack, ExamQuestionItem } from '../core/storage/types';
import { useAppStore } from './appStore';
import {
  getExamScratchpadKey,
  isExamMicLocked,
  isFlexibleExamSpeakActive,
  readExamScratchpad,
} from './examHelpers';
import { buildExamPromptText, formatMilestoneAnnouncement } from './sessionHelpers';

export { getExamScratchpadKey, isExamMicLocked, isFlexibleExamSpeakActive, readExamScratchpad };
import {
  clearTimer,
  commitAiDraftTurn,
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  recordDiagnostic,
  shouldMicGateBeOpen,
  transitionReadySubState,
} from './sessionStateOps';
import type { ExamRuntimeState, SessionRuntime, SessionRuntimeDeps } from './sessionTypes';

const EXAM_READING_WATCHDOG_MS = 15_000;

/** Static `'self'` cue played before the mic opens for a timed answer (`UX-MODE-02`). */
export const EXAM_BEEP_URL = '/audio/exam-beep.wav';
const EXAM_BEEP_MAX_WAIT_MS = 1_500;

/**
 * Exam clock holds. One exam session exists at a time, so module state is enough and keeps
 * `ExamRuntimeState` untouched. `modalPaused` is a practice-mode "Nộp bài" confirmation;
 * `reconnectPausedSec` is how long the clock stood still while the connection was down.
 */
let examClockPausedByModal = false;
let examReconnectPausedSec = 0;

/** Clears both holds; called when an exam session is built. */
export function resetExamClockHolds(): void {
  examClockPausedByModal = false;
  examReconnectPausedSec = 0;
}

/** Practice mode only: the clock stands still while the early-submit dialog is open (`UX-MODE-08`). */
export function setExamClockPausedByModal(paused: boolean): void {
  examClockPausedByModal = paused;
}

/** Seconds the clock was held because of a lost connection this session (`UX-MODE-07`). */
export function getExamReconnectPausedSec(): number {
  return examReconnectPausedSec;
}

/** True when this 1s tick must not count: not `Ready` (e.g. `Reconnecting`) or a practice dialog is open. */
function holdExamClockTick(deps: SessionRuntimeDeps): boolean {
  const { sessionState } = deps.get();
  if (sessionState !== 'Ready') {
    if (sessionState === 'Reconnecting') {
      examReconnectPausedSec += 1;
    }
    return true;
  }
  return examClockPausedByModal;
}

/** Plays the speak cue with the gate still closed; resolves when done, failed or after a cap. */
async function playExamBeep(rt: SessionRuntime): Promise<void> {
  const audio = rt.adapters.audio;
  if (typeof audio.playStaticAudioUrl !== 'function') {
    return;
  }
  let capTimer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  try {
    await Promise.race([
      audio.playStaticAudioUrl(EXAM_BEEP_URL, { rate: 1.0 }),
      new Promise<void>((resolve) => {
        capTimer = setTimeout(() => {
          timedOut = true;
          resolve();
        }, EXAM_BEEP_MAX_WAIT_MS);
      }),
    ]);
  } catch {
    // The cue is a convenience; a failed beep must never block the answer.
  } finally {
    clearTimeout(capTimer);
    if (timedOut) {
      // A stuck cue would keep `isPlaying()` true and the gate closed for good (BR-07).
      audio.flushPlayback();
    }
  }
}
const MAX_PREFETCHED_STATIC_AUDIO = 24;
const prefetchedStaticAudioCache = new Map<string, ArrayBuffer>();
const prefetchedStaticAudioInFlight = new Set<string>();

function prefetchUpcomingExamAudio(
  questions: ReadonlyArray<ExamQuestionItem>,
  startIndex: number,
): void {
  if (typeof globalThis.fetch !== 'function') {
    return;
  }
  const endIndex = Math.min(questions.length, Math.max(0, startIndex) + 2);
  for (let i = Math.max(0, startIndex); i < endIndex; i += 1) {
    const q = questions[i];
    if (q.promptSource !== 'static_audio' || !q.audioAssetPath) {
      continue;
    }
    const assetPath = q.audioAssetPath.trim();
    if (
      !isSafePackAssetPath(assetPath) ||
      prefetchedStaticAudioCache.has(assetPath) ||
      prefetchedStaticAudioInFlight.has(assetPath)
    ) {
      continue;
    }
    prefetchedStaticAudioInFlight.add(assetPath);
    void Promise.resolve()
      .then(() => globalThis.fetch(assetPath))
      .then(async (res) => {
        if (!res || !res.ok || typeof res.arrayBuffer !== 'function') {
          return;
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0) {
          if (prefetchedStaticAudioCache.size >= MAX_PREFETCHED_STATIC_AUDIO) {
            const oldest = prefetchedStaticAudioCache.keys().next().value;
            if (oldest !== undefined) {
              prefetchedStaticAudioCache.delete(oldest);
            }
          }
          prefetchedStaticAudioCache.set(assetPath, buf);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        prefetchedStaticAudioInFlight.delete(assetPath);
      });
  }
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
  resetExamClockHolds();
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
  // The beep keeps the mic closed for up to 1.5 s: the answer clock must not run meanwhile.
  let awaitingBeep = false;
  const isFlexiblePttWait = question.turnControlMode === 'flexible_ptt';
  if (isFlexiblePttWait) {
    rt.examActivityOpen = false;
    rt.adapters.audio.setMicGate(false);
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  } else {
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
    ensureActiveUserTurn(deps.get, rt);
    const openSpeakMic = () => {
      rt.adapters.audio.setMicGate(shouldMicGateBeOpen(deps.get(), rt));
      rt.wsClient.sendActivityStart();
      rt.examActivityOpen = true;
    };
    if (resumeRemainingSec !== undefined) {
      openSpeakMic();
    } else {
      // BR-07: cue first with the gate closed, open the mic only after it has drained.
      rt.adapters.audio.setMicGate(false);
      const questionToken = rt.examQuestionToken;
      const questionIndex = deps.get().examState?.questionIndex;
      awaitingBeep = true;
      void playExamBeep(rt).then(() => {
        awaitingBeep = false;
        const live = deps.get();
        if (
          rt.seq !== deps.getActiveSeq() ||
          rt.examQuestionToken !== questionToken ||
          live.sessionState !== 'Ready' ||
          live.examState?.phase !== 'speak' ||
          live.examState.questionIndex !== questionIndex ||
          rt.examActivityOpen
        ) {
          return;
        }
        openSpeakMic();
      });
    }
  }

  rt.examTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq()) {
      clearExamTimer(rt);
      return;
    }
    if (awaitingBeep || holdExamClockTick(deps)) {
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
    if (holdExamClockTick(deps)) {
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
      if (phase === 'info') {
        void beginExamReadingPhase(deps, rt, current.questionIndex, true);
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
    void beginExamReadingPhase(deps, rt, examState.questionIndex);
    return;
  }

  if (examState.phase === 'info' || examState.phase === 'prep') {
    if (examState.remainingSec <= 0) {
      if (examState.phase === 'info') {
        void beginExamReadingPhase(deps, rt, examState.questionIndex, true);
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

/** Advances from `ReadingPrompt` to `prep` or `speak` once prompt playback drains. */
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

  if (question.prepSeconds > 0) {
    startExamCountdownPhase(deps, rt, question, 'prep', question.prepSeconds);
  } else {
    enterExamSpeakPhase(deps, rt, question);
  }
}

/** Enters `ReadingPrompt` for the active question, loading any static asset and sending the spoken prompt. */
export async function beginExamReadingPhase(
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

  prefetchUpcomingExamAudio(examState.questions, questionIndex + 1);

  rt.examQuestionToken += 1;
  const questionToken = rt.examQuestionToken;

  clearExamTimer(rt);
  clearReadingWatchdog(rt);
  if (questionIndex === 0) {
    prefetchedStaticAudioCache.clear();
  }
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

    const cachedBuf = prefetchedStaticAudioCache.get(question.audioAssetPath.trim());
    const playPromise =
      cachedBuf && typeof rt.adapters.audio.playWavBytes === 'function'
        ? Promise.resolve()
            .then(() => {
              prefetchedStaticAudioCache.delete(question.audioAssetPath!.trim());
              return rt.adapters.audio.playWavBytes(new Uint8Array(cachedBuf), { rate: 1.0 });
            })
            .catch(() =>
              rt.adapters.audio.playStaticAudioUrl(question.audioAssetPath!, { rate: 1.0 }),
            )
        : rt.adapters.audio.playStaticAudioUrl(question.audioAssetPath, { rate: 1.0 });

    void playPromise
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

/** Starts an Exam Sim question, entering silent `info` reading first for TOEIC Q8 before `ReadingPrompt`. */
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

  if (question.infoReadingSeconds && question.infoReadingSeconds > 0) {
    prefetchUpcomingExamAudio(examState.questions, questionIndex);
    rt.examQuestionToken += 1;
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
            activeImagePath: question.imageAssetPath,
          }
        : null,
    }));
    startExamCountdownPhase(
      deps,
      rt,
      question,
      'info',
      question.infoReadingSeconds,
      preserveZeroAnnouncement,
    );
    return;
  }

  await beginExamReadingPhase(deps, rt, questionIndex, preserveZeroAnnouncement);
}
