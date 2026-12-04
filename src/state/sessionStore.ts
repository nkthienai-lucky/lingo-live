import { create } from 'zustand';
import { AiTurnAudioCache } from '../core/audio/AiTurnAudioCache';
import type { AudioCaptureChunk } from '../core/audio/AudioEngineAdapter';
import { TurnWavRecorder } from '../core/audio/TurnWavRecorder';
import { createAppError, LingoAppError, type LingoErrorCode } from '../core/errors/AppError';
import {
  LiveWsClient,
  type LiveClientContentTurn,
  type LiveClientEvent,
  type LiveSetupOptions,
  type LiveWsLike,
  type WebSocketFactory,
} from '../core/gemini/LiveWsClient';
import { createModeStrategy, type ModeStrategy } from '../core/gemini/ModeStrategy';
import { buildEvaluatorRequest, compileLiveSystemInstruction } from '../core/gemini/PromptBuilder';
import {
  GeminiRestClient,
  selectAndTrimEvaluatorClips,
  type TurnAudioInput,
} from '../core/gemini/RestClient';
import { ActiveSpeakingCalculator } from '../core/scoring/ActiveSpeakingCalculator';
import { ExamScorerRegistry } from '../core/scoring/ExamScorer';
import {
  mergeEvaluationMistakes,
  selectTopInjectedMistakes,
} from '../core/scoring/MistakeBankManager';
import { calculateSpeedMetric } from '../core/scoring/WpmSpmCpmCalculator';
import type { PlatformAdapters } from '../core/storage/ports';
import { EvaluationResultSchema, parseWithSchema } from '../core/storage/schemas';
import type {
  EvaluationResult,
  ExamPack,
  ExamQuestionItem,
  LanguageCode,
  MistakeEntry,
  ScenarioPack,
  SessionRecord,
  TrackId,
  TrainingMode,
  TurnAudioBlob,
  TurnRecord,
} from '../core/storage/types';
import { useAppStore } from './appStore';
import {
  appendDiagnosticEvent,
  appendTranscriptChunk,
  applyExamScoring,
  buildExamPromptText,
  buildTextFallbackEvaluation,
  formatMilestoneAnnouncement,
  generateSessionId,
  hasValidUserContent,
  toSessionAppError,
} from './sessionHelpers';

export type SessionState =
  | 'Idle'
  | 'Warmup'
  | 'Connecting'
  | 'SetupPending'
  | 'Ready'
  | 'Reconnecting'
  | 'Evaluating'
  | 'Debrief'
  | 'ErrorFallback';

export type ReadySubState =
  | 'Listening'
  | 'ReadingPrompt'
  | 'ExamPrep'
  | 'UserSpeaking'
  | 'WaitingAI'
  | 'AiSpeaking'
  | 'SilenceNudge';

export interface DiagnosticEvent {
  timestamp: number;
  fromState: string;
  toState: string;
  httpStatus?: number;
  wsCloseCode?: number;
  errorCode?: LingoErrorCode;
  estimatedTpm?: number;
}

export interface ExamRuntimeState {
  examId: string;
  titleVi: string;
  questions: ExamQuestionItem[];
  questionIndex: number;
  phase: 'reading' | 'info' | 'prep' | 'speak';
  remainingSec: number;
  scratchpadByQNum: Record<number, string>;
  announcementText: string;
  activeImagePath?: string;
}

export interface StartSessionParams {
  language?: LanguageCode;
  track?: TrackId;
  targetBand?: string;
  mode?: TrainingMode;
  scenario?: ScenarioPack | null;
  examPack?: ExamPack | null;
  examPartFilter?: string;
  customPersona?: string;
  wsFactory?: WebSocketFactory;
  restClient?: GeminiRestClient;
  nowFn?: () => number;
}

export interface SessionStoreState {
  sessionState: SessionState;
  readySubState: ReadySubState;
  turns: TurnRecord[];
  interimUserText: string;
  aiDraftText: string;
  rmsEnergy: number;
  activeSpeakingSec: number;
  tpmTokens: number;
  tpmLimit: number;
  tpmWarning: boolean;
  isMicPaused: boolean;
  isPttPressed: boolean;
  micMode: 'hands_free' | 'push_to_talk';
  a11yTapToTogglePtt: boolean;
  slowModeRate: 0.85 | 1.0;
  transcriptLevel: 0 | 1 | 2 | 3;
  resumptionHandle: string | null;
  diagnosticEvents: DiagnosticEvent[];
  activeSessionRecord: SessionRecord | null;
  pendingTurnClips: TurnAudioInput[];
  savedTurnAudioBlobs: TurnAudioBlob[];
  turnAudioBlobsById: Record<string, TurnAudioBlob>;
  emptySession: boolean;
  examState: ExamRuntimeState | null;
  activeScenario: ScenarioPack | null;
  activeLanguage: LanguageCode;
  activeTrack: TrackId;
  activeMode: TrainingMode;
  activeTargetBand: string;
  error: LingoAppError | null;
  canReplayAiTurn: boolean;

  enterWarmup: () => void;
  startSession: (params?: StartSessionParams) => Promise<void>;
  endSession: () => Promise<void>;
  retryAudioEvaluation: () => Promise<void>;
  reconnectSession: () => Promise<void>;
  setPttPressed: (pressed: boolean) => void;
  toggleA11yPtt: () => void;
  toggleHandsFreePause: () => void;
  sendSilenceNudge: () => void;
  replayLastAiTurn: () => void;
  requestSlowRepeat: () => void;
  toggleSlowModeRate: () => Promise<void>;
  cycleTranscriptLevel: () => Promise<void>;
  setTranscriptLevel: (level: 0 | 1 | 2 | 3) => Promise<void>;
  updateExamScratchpad: (qNum: number, text: string) => void;
  skipExamPrep: () => void;
  submitExamEarly: () => Promise<void>;
  viewPastSession: (session: SessionRecord) => Promise<void>;
  clearError: () => void;
  resetToIdle: () => void;
}

const SILENCE_NUDGE_MS = 4_500;
const PLAYBACK_DRAIN_GUARD_MS = 150;
const MAX_RECONNECT_ATTEMPTS = 2;
const DEFAULT_TPM_LIMIT = 65_000;

interface ActiveUserTurnDraft {
  id: string;
  text: string;
  startedAtMs: number;
  examQuestionNum?: number;
  targetPromptText?: string;
}

interface SessionRuntime {
  seq: number;
  sessionId: string;
  startedAtMs: number;
  nowFn: () => number;
  adapters: PlatformAdapters;
  wsFactory: WebSocketFactory;
  restClient: GeminiRestClient;
  wsClient: LiveWsClient;
  strategy: ModeStrategy;
  setupOpts: LiveSetupOptions;
  liveModelId: string;
  examPack: ExamPack | null;
  examPartFilter: string;
  injectedMistakes: MistakeEntry[];
  turnRecorder: TurnWavRecorder;
  activeSpeakingCalc: ActiveSpeakingCalculator;
  aiCache: AiTurnAudioCache;
  examScorerRegistry: ExamScorerRegistry;

  turnSeq: number;
  activeUserTurn: ActiveUserTurnDraft | null;
  activeAiStartedAtMs: number | null;
  aiTurnActive: boolean;
  aiAudioLock: boolean;
  ignoreInterruptedTurn: boolean;
  pendingTurnComplete: boolean;
  replayingAi: boolean;
  captureActive: boolean;
  intentionalDisconnect: boolean;
  intentionalReconnectClose: boolean;
  reconnectAttempts: number;
  isEnding: boolean;
  lastStartParams?: StartSessionParams;

  silenceNudgeTimer: ReturnType<typeof setTimeout> | null;
  vadSilenceTimer: ReturnType<typeof setTimeout> | null;
  drainTimer: ReturnType<typeof setTimeout> | null;
  examTimer: ReturnType<typeof setInterval> | null;
  unsubscribers: Array<() => void>;
}

let activeRuntimeSeq = 0;
let runtime: SessionRuntime | null = null;

function defaultWebSocketFactory(url: string): LiveWsLike {
  return new globalThis.WebSocket(url) as unknown as LiveWsLike;
}

function clearTimer(id: ReturnType<typeof setTimeout> | null): null {
  if (id !== null) {
    clearTimeout(id);
  }
  return null;
}

function clearAllTimers(rt: SessionRuntime): void {
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
  rt.drainTimer = clearTimer(rt.drainTimer);
  if (rt.examTimer !== null) {
    clearInterval(rt.examTimer);
    rt.examTimer = null;
  }
}

function teardownRuntime(rt: SessionRuntime | null, stopAudio = true): void {
  if (!rt) {
    return;
  }
  clearAllTimers(rt);
  for (const unsub of rt.unsubscribers) {
    try {
      unsub();
    } catch {
      // Ignore cleanup unsubscribe errors
    }
  }
  rt.unsubscribers = [];
  rt.intentionalDisconnect = true;
  rt.turnRecorder.discardTurn();
  rt.aiCache.clear();
  rt.wsClient.disconnect();
  if (stopAudio) {
    rt.adapters.audio.setMicGate(false);
    rt.adapters.audio.flushPlayback();
    if (rt.captureActive) {
      rt.captureActive = false;
      void rt.adapters.audio.stopCapture().catch(() => undefined);
    }
  }
}

function buildInitialSessionState() {
  return {
    sessionState: 'Idle' as SessionState,
    readySubState: 'Listening' as ReadySubState,
    turns: [] as TurnRecord[],
    interimUserText: '',
    aiDraftText: '',
    rmsEnergy: 0,
    activeSpeakingSec: 0,
    tpmTokens: 0,
    tpmLimit: DEFAULT_TPM_LIMIT,
    tpmWarning: false,
    isMicPaused: false,
    isPttPressed: false,
    micMode: 'hands_free' as 'hands_free' | 'push_to_talk',
    a11yTapToTogglePtt: false,
    slowModeRate: 1.0 as 0.85 | 1.0,
    transcriptLevel: 2 as 0 | 1 | 2 | 3,
    resumptionHandle: null as string | null,
    diagnosticEvents: [] as DiagnosticEvent[],
    activeSessionRecord: null as SessionRecord | null,
    pendingTurnClips: [] as TurnAudioInput[],
    savedTurnAudioBlobs: [] as TurnAudioBlob[],
    turnAudioBlobsById: {} as Record<string, TurnAudioBlob>,
    emptySession: false,
    examState: null as ExamRuntimeState | null,
    activeScenario: null as ScenarioPack | null,
    activeLanguage: 'en' as LanguageCode,
    activeTrack: 'everyday' as TrackId,
    activeMode: 'roleplay' as TrainingMode,
    activeTargetBand: 'B1',
    error: null as LingoAppError | null,
    canReplayAiTurn: false,
  };
}

function recordDiagnostic(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  nowFn: () => number,
  entry: Omit<DiagnosticEvent, 'timestamp'>,
): void {
  set((state) => ({
    diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
      ...entry,
      timestamp: nowFn(),
    }),
  }));
}

function transitionSessionState(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  nowFn: () => number,
  toState: SessionState,
  patch: Partial<SessionStoreState> = {},
  meta?: Omit<DiagnosticEvent, 'timestamp' | 'fromState' | 'toState'>,
): void {
  const fromState = get().sessionState;
  set((state) => ({
    ...patch,
    sessionState: toState,
    diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
      timestamp: nowFn(),
      fromState,
      toState,
      ...meta,
    }),
  }));
}

function transitionReadySubState(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  nowFn: () => number,
  toSubState: ReadySubState,
  patch: Partial<SessionStoreState> = {},
): void {
  const fromSubState = get().readySubState;
  set((state) => ({
    ...patch,
    readySubState: toSubState,
    ...(fromSubState !== toSubState
      ? {
          diagnosticEvents: appendDiagnosticEvent(state.diagnosticEvents, {
            timestamp: nowFn(),
            fromState: `Ready:${fromSubState}`,
            toState: `Ready:${toSubState}`,
          }),
        }
      : {}),
  }));
}

function resolveScenarioFromApp(
  appState: ReturnType<typeof useAppStore.getState>,
  language: LanguageCode,
  track: TrackId,
  override?: ScenarioPack | null,
): ScenarioPack | null {
  if (override !== undefined) {
    return override;
  }
  const selectedId = appState.selectedScenarioId;
  if (track === 'byo') {
    const byo = appState.customScenarios.find(
      (c) =>
        !c.deletedAt && c.pack.language === language && (!selectedId || c.pack.id === selectedId),
    );
    return byo?.pack ?? null;
  }
  const list = appState.scenariosByKey[`${language}:${track}`] ?? [];
  return list.find((s) => s.id === selectedId) ?? list[0] ?? null;
}

function resolveExamFromApp(
  appState: ReturnType<typeof useAppStore.getState>,
  mode: TrainingMode,
  override?: ExamPack | null,
): ExamPack | null {
  if (override !== undefined) {
    return override;
  }
  if (mode !== 'exam_sim') {
    return null;
  }
  return appState.examPacksById[appState.selectedExamId] ?? null;
}

function isExamMicLocked(state: SessionStoreState): boolean {
  return (
    state.activeMode === 'exam_sim' &&
    state.examState !== null &&
    (state.examState.phase === 'reading' ||
      state.examState.phase === 'info' ||
      state.examState.phase === 'prep')
  );
}

function shouldMicGateBeOpen(state: SessionStoreState, rt: SessionRuntime): boolean {
  if (state.sessionState !== 'Ready') {
    return false;
  }
  if (rt.aiAudioLock || rt.replayingAi || rt.adapters.audio.isPlaying()) {
    return false;
  }
  if (state.activeMode === 'exam_sim') {
    return state.examState?.phase === 'speak';
  }
  if (state.micMode === 'push_to_talk') {
    return state.isPttPressed;
  }
  return !state.isMicPaused;
}

function syncMicGate(get: () => SessionStoreState, rt: SessionRuntime): void {
  rt.adapters.audio.setMicGate(shouldMicGateBeOpen(get(), rt));
}

function ensureActiveUserTurn(
  get: () => SessionStoreState,
  rt: SessionRuntime,
): ActiveUserTurnDraft {
  if (rt.activeUserTurn) {
    return rt.activeUserTurn;
  }
  const state = get();
  rt.turnSeq += 1;
  const currentQ = state.examState && state.examState.questions[state.examState.questionIndex];
  const draft: ActiveUserTurnDraft = {
    id: `turn-user-${rt.turnSeq}`,
    text: '',
    startedAtMs: rt.nowFn(),
    ...(currentQ ? { examQuestionNum: currentQ.qNum, targetPromptText: currentQ.promptText } : {}),
  };
  rt.activeUserTurn = draft;
  rt.turnRecorder.startTurn(draft.id);
  return draft;
}

function scheduleZhPhoneticsPatch(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  rt: SessionRuntime,
  turnId: string,
  text: string,
  language: LanguageCode,
): void {
  if (language !== 'zh' || !text.trim()) {
    return;
  }
  void useAppStore
    .getState()
    .languageRegistry.getPhonetics('zh', text)
    .then((phonetics) => {
      if (!phonetics || rt.seq !== activeRuntimeSeq) {
        return;
      }
      set((state) => ({
        turns: state.turns.map((turn) => (turn.id === turnId ? { ...turn, phonetics } : turn)),
      }));
    })
    .catch(() => undefined);
}

function finalizeActiveUserTurn(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
): void {
  const draft = rt.activeUserTurn;
  const completedWav = rt.turnRecorder.finishTurn();
  rt.activeUserTurn = null;

  if (!draft && !completedWav) {
    set(() => ({ interimUserText: '' }));
    return;
  }

  const state = get();
  const turnId = completedWav?.turnId ?? draft!.id;
  const trimmedText = draft?.text.trim() ?? '';
  const hasAudioClip = Boolean(completedWav && completedWav.pcm.length > 0);

  if (!hasAudioClip && trimmedText.length === 0) {
    set(() => ({ interimUserText: '' }));
    return;
  }

  const now = rt.nowFn();
  const durationSec = completedWav
    ? Number(completedWav.durationSec.toFixed(2))
    : Math.max(0, Number(((now - (draft?.startedAtMs ?? now)) / 1000).toFixed(2)));

  const currentQ = state.examState && state.examState.questions[state.examState.questionIndex];
  const record: TurnRecord = {
    id: turnId,
    speaker: 'user',
    text: trimmedText,
    durationSec,
    hasAudioClip,
    ...(draft?.examQuestionNum !== undefined ? { examQuestionNum: draft.examQuestionNum } : {}),
    ...(draft?.targetPromptText ? { targetPromptText: draft.targetPromptText } : {}),
    timestampMs: now,
  };

  let newClip: TurnAudioInput | null = null;
  let newBlob: TurnAudioBlob | null = null;
  if (completedWav && completedWav.pcm.length > 0) {
    newClip = {
      turnId,
      pcm16k: completedWav.pcm,
      ...(currentQ?.partId ? { partId: currentQ.partId } : {}),
    };
    newBlob = {
      id: `${rt.sessionId}:${turnId}`,
      sessionId: rt.sessionId,
      turnId,
      mimeType: 'audio/wav',
      sampleRate: 16000,
      sizeBytes: completedWav.wavBytes.byteLength,
      durationSec: completedWav.durationSec,
      blob: completedWav.blob,
      createdAt: now,
    };
  }

  set((prev) => ({
    turns: [...prev.turns, record],
    interimUserText: '',
    ...(newClip ? { pendingTurnClips: [...prev.pendingTurnClips, newClip] } : {}),
    ...(newBlob
      ? {
          savedTurnAudioBlobs: [...prev.savedTurnAudioBlobs, newBlob],
          turnAudioBlobsById: { ...prev.turnAudioBlobsById, [turnId]: newBlob },
        }
      : {}),
  }));

  if (trimmedText) {
    scheduleZhPhoneticsPatch(set, rt, turnId, trimmedText, state.activeLanguage);
  }
}

function commitAiDraftTurn(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
): void {
  const state = get();
  const text = state.aiDraftText.trim();
  if (!text) {
    set(() => ({ aiDraftText: '' }));
    return;
  }

  rt.turnSeq += 1;
  const now = rt.nowFn();
  const turnId = `turn-ai-${rt.turnSeq}`;
  const durationSec =
    rt.activeAiStartedAtMs !== null
      ? Math.max(0, Number(((now - rt.activeAiStartedAtMs) / 1000).toFixed(2)))
      : 0;
  rt.activeAiStartedAtMs = null;

  const record: TurnRecord = {
    id: turnId,
    speaker: 'ai',
    text,
    durationSec,
    hasAudioClip: false,
    timestampMs: now,
  };

  set((prev) => ({
    turns: [...prev.turns, record],
    aiDraftText: '',
  }));

  scheduleZhPhoneticsPatch(set, rt, turnId, text, state.activeLanguage);
}

function armSilenceNudgeTimer(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
): void {
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.silenceNudgeTimer = setTimeout(() => {
    if (rt.seq !== activeRuntimeSeq) {
      return;
    }
    const state = get();
    if (
      state.sessionState === 'Ready' &&
      state.readySubState === 'WaitingAI' &&
      state.activeMode !== 'exam_sim'
    ) {
      transitionReadySubState(set, get, rt.nowFn, 'SilenceNudge');
    }
  }, SILENCE_NUDGE_MS);
}

function clearExamTimer(rt: SessionRuntime): void {
  if (rt.examTimer !== null) {
    clearInterval(rt.examTimer);
    rt.examTimer = null;
  }
}

function enterExamSpeakPhase(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  question: ExamQuestionItem,
): void {
  if (rt.seq !== activeRuntimeSeq) {
    return;
  }
  clearExamTimer(rt);

  set((prev) => ({
    examState: prev.examState
      ? {
          ...prev.examState,
          phase: 'speak',
          remainingSec: question.speakSeconds,
          announcementText: '',
        }
      : null,
  }));
  transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking');

  ensureActiveUserTurn(get, rt);
  rt.adapters.audio.setMicGate(true);
  rt.wsClient.sendActivityStart();

  rt.examTimer = setInterval(() => {
    if (rt.seq !== activeRuntimeSeq) {
      clearExamTimer(rt);
      return;
    }
    const current = get().examState;
    if (!current || current.phase !== 'speak') {
      clearExamTimer(rt);
      return;
    }

    const nextSec = Math.max(0, current.remainingSec - 1);
    const announcement = formatMilestoneAnnouncement(nextSec);

    set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            remainingSec: nextSec,
            ...(announcement !== null ? { announcementText: announcement } : {}),
          }
        : null,
    }));

    if (nextSec <= 0) {
      clearExamTimer(rt);
      rt.adapters.audio.setMicGate(false);
      rt.wsClient.sendActivityEnd();
      finalizeActiveUserTurn(set, get, rt);

      const latestExam = get().examState;
      const nextIndex = (latestExam?.questionIndex ?? 0) + 1;
      if (latestExam && nextIndex < latestExam.questions.length) {
        void startExamQuestion(set, get, rt, nextIndex);
      } else {
        void useSessionStore.getState().endSession();
      }
    }
  }, 1_000);
}

function startExamCountdownPhase(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  question: ExamQuestionItem,
  phase: 'info' | 'prep',
  seconds: number,
): void {
  if (rt.seq !== activeRuntimeSeq) {
    return;
  }
  clearExamTimer(rt);
  rt.adapters.audio.setMicGate(false);

  set((prev) => ({
    examState: prev.examState
      ? {
          ...prev.examState,
          phase,
          remainingSec: seconds,
          announcementText: '',
        }
      : null,
  }));
  transitionReadySubState(set, get, rt.nowFn, 'ExamPrep');

  rt.examTimer = setInterval(() => {
    if (rt.seq !== activeRuntimeSeq) {
      clearExamTimer(rt);
      return;
    }
    const current = get().examState;
    if (!current || current.phase !== phase) {
      clearExamTimer(rt);
      return;
    }

    const nextSec = Math.max(0, current.remainingSec - 1);
    const announcement = formatMilestoneAnnouncement(nextSec);

    set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            remainingSec: nextSec,
            ...(announcement !== null ? { announcementText: announcement } : {}),
          }
        : null,
    }));

    if (nextSec <= 0) {
      clearExamTimer(rt);
      if (phase === 'info' && question.prepSeconds > 0) {
        startExamCountdownPhase(set, get, rt, question, 'prep', question.prepSeconds);
      } else {
        enterExamSpeakPhase(set, get, rt, question);
      }
    }
  }, 1_000);
}

function advanceExamAfterReading(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
): void {
  const examState = get().examState;
  if (!examState || examState.phase !== 'reading') {
    return;
  }
  const question = examState.questions[examState.questionIndex];
  if (!question) {
    void useSessionStore.getState().endSession();
    return;
  }

  if (question.infoReadingSeconds && question.infoReadingSeconds > 0) {
    startExamCountdownPhase(set, get, rt, question, 'info', question.infoReadingSeconds);
  } else if (question.prepSeconds > 0) {
    startExamCountdownPhase(set, get, rt, question, 'prep', question.prepSeconds);
  } else {
    enterExamSpeakPhase(set, get, rt, question);
  }
}

async function startExamQuestion(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  questionIndex: number,
): Promise<void> {
  const examState = get().examState;
  if (!examState || rt.seq !== activeRuntimeSeq) {
    return;
  }
  const question = examState.questions[questionIndex];
  if (!question) {
    await useSessionStore.getState().endSession();
    return;
  }

  clearExamTimer(rt);
  rt.adapters.audio.setMicGate(false);

  set((prev) => ({
    isPttPressed: false,
    examState: prev.examState
      ? {
          ...prev.examState,
          questionIndex,
          phase: 'reading',
          remainingSec: 0,
          announcementText: '',
          activeImagePath: question.imageAssetPath,
        }
      : null,
  }));
  transitionReadySubState(set, get, rt.nowFn, 'ReadingPrompt');

  if (question.promptSource === 'text_only') {
    advanceExamAfterReading(set, get, rt);
    return;
  }

  const parts: LiveClientContentTurn['parts'] = [];
  if (question.imageAssetPath) {
    try {
      const img = await useAppStore
        .getState()
        .packLoader.loadImageAsBase64(question.imageAssetPath);
      if (rt.seq !== activeRuntimeSeq) {
        return;
      }
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.dataBase64 } });
    } catch (err) {
      const appErr = err instanceof LingoAppError ? err : createAppError('LL-CNT-703');
      recordDiagnostic(set, rt.nowFn, {
        fromState: 'Ready:ReadingPrompt',
        toState: 'Ready:ReadingPrompt',
        errorCode: appErr.code,
      });
    }
  }

  parts.push({ text: buildExamPromptText(question) });
  rt.wsClient.sendClientContent([{ role: 'user', parts }], true, true);
}

function scheduleDrainTransition(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
): void {
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.drainTimer = setTimeout(() => {
    if (rt.seq !== activeRuntimeSeq) {
      return;
    }
    if (rt.adapters.audio.isPlaying()) {
      rt.pendingTurnComplete = true;
      return;
    }

    rt.aiAudioLock = false;
    const state = get();
    if (state.sessionState !== 'Ready') {
      return;
    }

    if (state.activeMode === 'exam_sim' && state.examState?.phase === 'reading') {
      advanceExamAfterReading(set, get, rt);
      return;
    }

    const nextSubState: ReadySubState =
      state.micMode === 'push_to_talk' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
    transitionReadySubState(set, get, rt.nowFn, nextSubState);
    syncMicGate(get, rt);
  }, PLAYBACK_DRAIN_GUARD_MS);
}

function handleAttemptReconnect(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  trigger: 'go_away' | 'closed',
  closeCode?: number,
): void {
  if (rt.seq !== activeRuntimeSeq || rt.isEnding || rt.intentionalDisconnect) {
    return;
  }

  const state = get();
  if (
    state.sessionState === 'Evaluating' ||
    state.sessionState === 'Debrief' ||
    state.sessionState === 'Idle' ||
    state.sessionState === 'ErrorFallback'
  ) {
    return;
  }

  rt.reconnectAttempts += 1;
  if (rt.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
    clearAllTimers(rt);
    const hasTurns = hasValidUserContent(state.turns, state.pendingTurnClips.length);
    if (hasTurns) {
      void useSessionStore.getState().endSession();
      return;
    }

    const fallbackCode: LingoErrorCode = trigger === 'go_away' ? 'LL-NET-203' : 'LL-NET-202';
    const appErr = createAppError(fallbackCode, closeCode ? { wsCloseCode: closeCode } : {});
    teardownRuntime(rt);
    transitionSessionState(
      set,
      get,
      rt.nowFn,
      'ErrorFallback',
      { error: appErr, isPttPressed: false },
      { errorCode: appErr.code, ...(closeCode ? { wsCloseCode: closeCode } : {}) },
    );
    return;
  }

  clearAllTimers(rt);
  rt.adapters.audio.setMicGate(false);
  transitionSessionState(
    set,
    get,
    rt.nowFn,
    'Reconnecting',
    {},
    closeCode !== undefined ? { wsCloseCode: closeCode } : undefined,
  );

  const handle = get().resumptionHandle ?? rt.wsClient.getResumptionHandle() ?? undefined;
  rt.intentionalReconnectClose = true;
  rt.wsClient.disconnect();
  rt.intentionalReconnectClose = false;
  rt.intentionalDisconnect = false;

  rt.wsClient.connect({
    ...rt.setupOpts,
    ...(handle ? { resumptionHandle: handle } : {}),
  });
}

function handleCaptureChunk(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  chunk: AudioCaptureChunk,
): void {
  if (rt.seq !== activeRuntimeSeq) {
    return;
  }

  const state = get();
  if (state.sessionState !== 'Ready') {
    return;
  }

  const isGateOpen = rt.adapters.audio.isMicGateOpen();
  const isAiPlaying = rt.adapters.audio.isPlaying() || rt.aiAudioLock;

  const frameActive = rt.activeSpeakingCalc.pushFrame({
    rmsEnergy: chunk.rmsEnergy,
    isMicGateOpen: isGateOpen,
    isAiPlaying,
  });

  set(() => ({
    rmsEnergy: chunk.rmsEnergy,
    activeSpeakingSec: Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2)),
  }));

  if (!rt.wsClient.isSetupComplete() || !isGateOpen || isAiPlaying) {
    return;
  }

  if (state.micMode === 'hands_free' && state.activeMode !== 'exam_sim') {
    if (frameActive) {
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      if (state.readySubState === 'Listening' || state.readySubState === 'SilenceNudge') {
        rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
        ensureActiveUserTurn(get, rt);
        transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking');
      }
    } else if (state.readySubState === 'UserSpeaking' && rt.vadSilenceTimer === null) {
      const vadMs = useAppStore.getState().settings.vadSilenceMs;
      rt.vadSilenceTimer = setTimeout(() => {
        rt.vadSilenceTimer = null;
        if (rt.seq !== activeRuntimeSeq) {
          return;
        }
        const latest = get();
        if (
          latest.sessionState === 'Ready' &&
          latest.readySubState === 'UserSpeaking' &&
          latest.micMode === 'hands_free' &&
          latest.activeMode !== 'exam_sim'
        ) {
          finalizeActiveUserTurn(set, get, rt);
          transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
          armSilenceNudgeTimer(set, get, rt);
        }
      }, vadMs);
    }
  }

  ensureActiveUserTurn(get, rt);
  rt.wsClient.sendPcm16k(chunk.pcm16kBase64);

  const pushed = rt.turnRecorder.pushChunk(chunk, {
    isMicGateOpen: isGateOpen,
    isAiPlaying,
  });
  if (pushed.capError) {
    recordDiagnostic(set, rt.nowFn, {
      fromState: `Ready:${get().readySubState}`,
      toState: `Ready:${get().readySubState}`,
      errorCode: pushed.capError.code,
    });
    set(() => ({ error: pushed.capError! }));
    finalizeActiveUserTurn(set, get, rt);
  }
}

function handleLiveWsEvent(
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void,
  get: () => SessionStoreState,
  rt: SessionRuntime,
  ev: LiveClientEvent,
): void {
  if (rt.seq !== activeRuntimeSeq) {
    return;
  }

  switch (ev.type) {
    case 'setup_complete': {
      const wasReconnecting = get().sessionState === 'Reconnecting';
      rt.reconnectAttempts = 0;
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.ignoreInterruptedTurn = false;

      if (wasReconnecting) {
        transitionSessionState(set, get, rt.nowFn, 'Ready');
        syncMicGate(get, rt);
        return;
      }

      if (get().activeMode === 'exam_sim' && get().examState) {
        transitionSessionState(set, get, rt.nowFn, 'Ready', {
          readySubState: 'ReadingPrompt',
        });
        syncMicGate(get, rt);
      } else {
        transitionSessionState(set, get, rt.nowFn, 'Ready', {
          readySubState: 'Listening',
        });
        syncMicGate(get, rt);
      }

      void rt.adapters.audio
        .startCapture((chunk) => handleCaptureChunk(set, get, rt, chunk))
        .then(() => {
          if (rt.seq !== activeRuntimeSeq || rt.intentionalDisconnect) {
            void rt.adapters.audio.stopCapture().catch(() => undefined);
            return;
          }
          rt.captureActive = true;
          syncMicGate(get, rt);
          if (get().activeMode === 'exam_sim' && get().examState) {
            void startExamQuestion(set, get, rt, 0);
          }
        })
        .catch((err) => {
          if (rt.seq !== activeRuntimeSeq) {
            return;
          }
          const appErr = toSessionAppError(err, 'LL-AUD-304');
          teardownRuntime(rt);
          transitionSessionState(
            set,
            get,
            rt.nowFn,
            'ErrorFallback',
            { error: appErr, isPttPressed: false },
            { errorCode: appErr.code },
          );
        });
      break;
    }

    case 'audio_24k': {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.ignoreInterruptedTurn = false;
      rt.aiAudioLock = true;
      rt.adapters.audio.setMicGate(false);

      if (!rt.aiTurnActive) {
        rt.aiTurnActive = true;
        rt.pendingTurnComplete = false;
        rt.activeAiStartedAtMs = rt.nowFn();
        finalizeActiveUserTurn(set, get, rt);
        rt.turnSeq += 1;
        rt.aiCache.beginTurn(`ai-turn-${rt.turnSeq}`);
        if (get().examState?.phase !== 'reading') {
          transitionReadySubState(set, get, rt.nowFn, 'AiSpeaking');
        }
      }

      rt.aiCache.appendBase64Pcm24k(ev.base64Pcm);
      rt.adapters.audio.enqueuePlaybackPcm24k(ev.base64Pcm);
      break;
    }

    case 'interim_input_transcript': {
      const state = get();
      if (state.sessionState !== 'Ready' || isExamMicLocked(state)) {
        return;
      }
      if (state.readySubState === 'Listening' || state.readySubState === 'SilenceNudge') {
        rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
        ensureActiveUserTurn(get, rt);
        transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking', {
          interimUserText: ev.text,
        });
      } else {
        set(() => ({ interimUserText: ev.text }));
      }
      break;
    }

    case 'input_transcript': {
      const state = get();
      if (rt.activeUserTurn) {
        rt.activeUserTurn.text = appendTranscriptChunk(
          rt.activeUserTurn.text,
          ev.text,
          state.activeLanguage,
        );
        set(() => ({ interimUserText: '' }));
        return;
      }

      const lastTurn = state.turns[state.turns.length - 1];
      if (lastTurn && lastTurn.speaker === 'user') {
        const merged = appendTranscriptChunk(lastTurn.text, ev.text, state.activeLanguage);
        set((prev) => ({
          interimUserText: '',
          turns: prev.turns.map((t, idx) =>
            idx === prev.turns.length - 1 ? { ...t, text: merged } : t,
          ),
        }));
        scheduleZhPhoneticsPatch(set, rt, lastTurn.id, merged, state.activeLanguage);
        return;
      }

      const text = ev.text.trim();
      if (text) {
        rt.turnSeq += 1;
        const turnId = `turn-user-${rt.turnSeq}`;
        const record: TurnRecord = {
          id: turnId,
          speaker: 'user',
          text,
          durationSec: 0,
          hasAudioClip: false,
          timestampMs: rt.nowFn(),
        };
        set((prev) => ({
          interimUserText: '',
          turns: [...prev.turns, record],
        }));
        scheduleZhPhoneticsPatch(set, rt, turnId, text, state.activeLanguage);
      }
      break;
    }

    case 'output_transcript': {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.ignoreInterruptedTurn = false;
      if (rt.activeAiStartedAtMs === null) {
        rt.activeAiStartedAtMs = rt.nowFn();
      }
      set((prev) => ({
        aiDraftText: appendTranscriptChunk(prev.aiDraftText, ev.text, prev.activeLanguage),
      }));
      break;
    }

    case 'interrupted': {
      rt.aiTurnActive = false;
      rt.aiAudioLock = false;
      rt.pendingTurnComplete = false;
      rt.ignoreInterruptedTurn = true;
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.adapters.audio.flushPlayback();
      rt.aiCache.discardCurrentTurn();
      commitAiDraftTurn(set, get, rt);

      const state = get();
      if (state.sessionState === 'Ready' && state.activeMode !== 'exam_sim') {
        const nextSub: ReadySubState =
          state.micMode === 'push_to_talk' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
        transitionReadySubState(set, get, rt.nowFn, nextSub);
        syncMicGate(get, rt);
      }
      break;
    }

    case 'turn_complete': {
      rt.aiTurnActive = false;
      if (rt.ignoreInterruptedTurn) {
        rt.ignoreInterruptedTurn = false;
        return;
      }

      rt.aiCache.completeTurn();
      const canReplay = Boolean(rt.aiCache.getLastCompletedTurnChunks()?.length);
      commitAiDraftTurn(set, get, rt);
      set(() => ({ canReplayAiTurn: canReplay }));

      if (!rt.adapters.audio.isPlaying()) {
        rt.pendingTurnComplete = false;
        scheduleDrainTransition(set, get, rt);
      } else {
        rt.pendingTurnComplete = true;
      }
      break;
    }

    case 'resumption_update': {
      if (ev.handle.trim().length > 0) {
        set(() => ({ resumptionHandle: ev.handle }));
      }
      break;
    }

    case 'go_away': {
      handleAttemptReconnect(set, get, rt, 'go_away');
      break;
    }

    case 'usage_update': {
      set((prev) => ({
        tpmTokens: ev.totalTokens,
        tpmWarning: ev.tpmWarning,
        diagnosticEvents: appendDiagnosticEvent(prev.diagnosticEvents, {
          timestamp: rt.nowFn(),
          fromState: prev.sessionState,
          toState: prev.sessionState,
          estimatedTpm: ev.totalTokens,
          ...(ev.tpmWarning ? { errorCode: 'LL-LIVE-403' as const } : {}),
        }),
      }));
      break;
    }

    case 'error': {
      const currentState = get().sessionState;
      if (currentState === 'Connecting' || currentState === 'SetupPending') {
        teardownRuntime(rt);
        transitionSessionState(
          set,
          get,
          rt.nowFn,
          'ErrorFallback',
          { error: ev.error, isPttPressed: false },
          {
            errorCode: ev.error.code,
            ...(ev.error.httpStatus !== undefined ? { httpStatus: ev.error.httpStatus } : {}),
            ...(ev.error.wsCloseCode !== undefined ? { wsCloseCode: ev.error.wsCloseCode } : {}),
          },
        );
      } else if (currentState === 'Ready') {
        recordDiagnostic(set, rt.nowFn, {
          fromState: currentState,
          toState: currentState,
          errorCode: ev.error.code,
          ...(ev.error.wsCloseCode !== undefined ? { wsCloseCode: ev.error.wsCloseCode } : {}),
        });
      }
      break;
    }

    case 'closed': {
      if (rt.intentionalDisconnect || rt.intentionalReconnectClose) {
        return;
      }
      const currentState = get().sessionState;
      if (currentState === 'Ready' || currentState === 'Reconnecting') {
        handleAttemptReconnect(set, get, rt, 'closed', ev.code);
      } else if (currentState === 'Connecting' || currentState === 'SetupPending') {
        const mapped = createAppError('LL-NET-202', { wsCloseCode: ev.code });
        teardownRuntime(rt);
        transitionSessionState(
          set,
          get,
          rt.nowFn,
          'ErrorFallback',
          { error: mapped, isPttPressed: false },
          { errorCode: mapped.code, wsCloseCode: ev.code },
        );
      }
      break;
    }
  }
}

async function runEvaluatorAndPersist(params: {
  set: (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void;
  get: () => SessionStoreState;
  adapters: PlatformAdapters;
  restClient: GeminiRestClient;
  examScorerRegistry: ExamScorerRegistry;
  baseSession: SessionRecord;
  pendingClips: TurnAudioInput[];
  wavBlobsToPersist: TurnAudioBlob[];
  injectedMistakes: MistakeEntry[];
  nowFn: () => number;
  isPartialExam: boolean;
}): Promise<void> {
  const {
    set,
    get,
    adapters,
    restClient,
    examScorerRegistry,
    baseSession,
    pendingClips,
    wavBlobsToPersist,
    injectedMistakes,
    nowFn,
    isPartialExam,
  } = params;

  const { clips, warningCode } = selectAndTrimEvaluatorClips(pendingClips);
  if (warningCode) {
    recordDiagnostic(set, nowFn, {
      fromState: 'Evaluating',
      toState: 'Evaluating',
      errorCode: warningCode,
    });
  }

  const appState = useAppStore.getState();
  const activeKeyData = await adapters.keyStorage.getActiveKey();
  const evaluatorModelId =
    appState.settings.evaluatorModelId.trim() ||
    activeKeyData?.profile.discoveredEvalModels[0] ||
    'gemini-2.5-flash';

  let evaluation: EvaluationResult;
  let evaluationMode: SessionRecord['evaluationMode'];
  let maxRawScore: number | undefined;
  let evalError: LingoAppError | null = null;

  try {
    if (!activeKeyData?.rawApiKey.trim()) {
      throw createAppError('LL-AUTH-101');
    }

    const req = buildEvaluatorRequest({
      language: baseSession.language,
      track: baseSession.track,
      targetBand: baseSession.targetBand,
      mode: baseSession.mode,
      examType: baseSession.examType,
      turns: baseSession.turns,
      clips,
      injectedMistakes,
      topicTitle: baseSession.topicTitle,
      textOnlyFallback: clips.length === 0,
    });

    const rawEval = await restClient.evaluateJson<unknown>({
      apiKey: activeKeyData.rawApiKey,
      modelId: evaluatorModelId,
      promptText: req.promptText,
      responseSchema: req.responseSchema,
      clips: req.clips,
    });

    const validated = parseWithSchema(EvaluationResultSchema, rawEval, 'LL-EVAL-502');
    const scored = applyExamScoring(
      validated,
      baseSession.examType,
      examScorerRegistry,
      isPartialExam,
    );
    evaluation = scored.evaluation;
    maxRawScore = scored.maxRawScore;
    evaluationMode = clips.length > 0 ? 'multimodal_audio' : 'text_fallback';
  } catch (err) {
    evalError = toSessionAppError(err, 'LL-EVAL-506');
    evaluationMode = 'text_fallback';
    evaluation = buildTextFallbackEvaluation({
      language: baseSession.language,
      track: baseSession.track,
      targetBand: baseSession.targetBand,
      examType: baseSession.examType,
      turns: baseSession.turns,
      activeSpeakingSec: baseSession.activeSpeakingSec,
      totalWordCount: baseSession.totalWordCount,
      examScorerRegistry,
      isPartialPart: isPartialExam,
    });
  }

  const updatedAt = nowFn();
  const finalSession: SessionRecord = {
    ...baseSession,
    updatedAt,
    ...(maxRawScore !== undefined ? { maxRawScore } : {}),
    fillerCount: evaluation.contextualFillerCount ?? 0,
    evaluation,
    evaluationMode,
  };

  const mergedMistakes =
    evalError === null
      ? mergeEvaluationMistakes(
          useAppStore.getState().mistakes,
          evaluation,
          baseSession.language,
          updatedAt,
        )
      : useAppStore.getState().mistakes;

  try {
    await adapters.localDb.saveSessionWithAudio(finalSession, wavBlobsToPersist);
    if (evalError === null && mergedMistakes.length > 0) {
      await adapters.localDb.upsertMistakes(mergedMistakes);
    }
    useAppStore.getState().recordCompletedSession(finalSession, mergedMistakes);
  } catch (err) {
    evalError = evalError ?? toSessionAppError(err, 'LL-EVAL-506');
  }

  transitionSessionState(
    set,
    get,
    nowFn,
    'Debrief',
    {
      activeSessionRecord: finalSession,
      error: evalError,
    },
    evalError
      ? {
          errorCode: evalError.code,
          ...(evalError.httpStatus !== undefined ? { httpStatus: evalError.httpStatus } : {}),
        }
      : undefined,
  );
}

/**
 * Zustand store implementing the complete `DOC-03` §3 session state machine,
 * Gemini Live WebSocket orchestration, TOEIC Exam Sim runner, and Debrief persistence.
 */
export const useSessionStore = create<SessionStoreState>()((set, get) => ({
  ...buildInitialSessionState(),

  enterWarmup() {
    transitionSessionState(set, get, () => Date.now(), 'Warmup', { error: null });
  },

  async startSession(params = {}) {
    teardownRuntime(runtime);
    activeRuntimeSeq += 1;
    const seq = activeRuntimeSeq;
    const nowFn = params.nowFn ?? (() => Date.now());
    const appState = useAppStore.getState();

    if (!appState.isSecureContext) {
      const err = createAppError('LL-AUD-301');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const adapters = appState.adapters;
    if (!adapters) {
      const err = createAppError('LL-DB-607');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const hasKey = Boolean(appState.activeKeyId) || appState.apiKeys.some((k) => k.isActive);
    if (!hasKey) {
      const err = createAppError('LL-AUTH-101');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    // Must run synchronously in user-gesture turn before any await (iOS Safari autoplay rule)
    const initAudioPromise = adapters.audio.initOnUserGesture();

    const language = params.language ?? appState.settings.preferredLanguage;
    const track = params.track ?? appState.settings.preferredTrack;
    const targetBand = params.targetBand ?? appState.settings.preferredBand;
    const mode = params.mode ?? (appState.selectedMode as TrainingMode);
    const examPartFilter = params.examPartFilter ?? appState.examPartFilter ?? 'all';
    const activeScenario = resolveScenarioFromApp(appState, language, track, params.scenario);
    const rawExamPack = resolveExamFromApp(appState, mode, params.examPack);

    let examPack: ExamPack | null = rawExamPack;
    let examState: ExamRuntimeState | null = null;
    if (mode === 'exam_sim') {
      if (!rawExamPack || rawExamPack.questions.length === 0) {
        const err = createAppError('LL-CNT-702');
        transitionSessionState(
          set,
          get,
          nowFn,
          'ErrorFallback',
          { error: err },
          { errorCode: err.code },
        );
        return;
      }
      const filtered =
        examPartFilter !== 'all'
          ? rawExamPack.questions.filter((q) => q.partId === examPartFilter)
          : rawExamPack.questions;
      const questions = filtered.length > 0 ? filtered : rawExamPack.questions;
      examPack = { ...rawExamPack, questions };
      examState = {
        examId: rawExamPack.id,
        titleVi: rawExamPack.titleVi,
        questions,
        questionIndex: 0,
        phase: 'reading',
        remainingSec: 0,
        scratchpadByQNum: {},
        announcementText: '',
        activeImagePath: questions[0]?.imageAssetPath,
      };
    }

    try {
      await initAudioPromise;
    } catch (err) {
      if (seq !== activeRuntimeSeq) {
        return;
      }
      const appErr = toSessionAppError(err, 'LL-AUD-304');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: appErr },
        { errorCode: appErr.code },
      );
      return;
    }

    if (seq !== activeRuntimeSeq) {
      return;
    }

    const activeKeyResult = await adapters.keyStorage.getActiveKey();
    if (seq !== activeRuntimeSeq) {
      return;
    }
    if (!activeKeyResult || !activeKeyResult.rawApiKey.trim()) {
      const err = createAppError('LL-AUTH-101');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const strategy = createModeStrategy(mode);
    const profile = appState.languageRegistry.getProfile(language);
    const modePatch = strategy.buildSetupPatch({ targetBcp47: profile?.bcp47 });
    const liveModelId =
      (mode === 'interpret'
        ? appState.settings.translateModelId || appState.settings.liveModelId
        : appState.settings.liveModelId) ||
      activeKeyResult.profile.discoveredLiveModels[0] ||
      '';

    if (!liveModelId.trim()) {
      const err = createAppError('LL-NET-207');
      transitionSessionState(
        set,
        get,
        nowFn,
        'ErrorFallback',
        { error: err },
        { errorCode: err.code },
      );
      return;
    }

    const injectedMistakes = selectTopInjectedMistakes(appState.mistakes, language, 2);
    const systemInstruction = compileLiveSystemInstruction({
      language,
      track,
      targetBand,
      mode,
      ...(activeScenario ? { scenario: activeScenario } : {}),
      ...(examPack ? { examPack } : {}),
      injectedMistakes,
      ...(params.customPersona ? { customPersona: params.customPersona } : {}),
    });

    const micMode = appState.settings.micMode;
    const disableAutoVad =
      mode === 'exam_sim' || micMode === 'push_to_talk' || Boolean(modePatch.disableAutoVad);
    const voiceName = appState.settings.voiceByLanguage[language] || profile?.defaultVoiceName;
    const tpmLimit = modePatch.tpmLimit ?? strategy.tpmLimit;

    const setupOpts: LiveSetupOptions = {
      apiKey: activeKeyResult.rawApiKey,
      modelId: liveModelId,
      systemInstruction,
      ...(voiceName ? { voiceName } : {}),
      ...(profile?.bcp47 ? { inputLanguageCodes: [profile.bcp47] } : {}),
      disableAutoVad,
      vadSilenceMs: appState.settings.vadSilenceMs,
      tpmLimit,
      allowClientContent: strategy.allowClientContent,
    };

    const wsFactory = params.wsFactory ?? defaultWebSocketFactory;
    const restClient = params.restClient ?? appState.restClient;
    const wsClient = new LiveWsClient(wsFactory);
    const startedAtMs = nowFn();

    const nextRuntime: SessionRuntime = {
      seq,
      sessionId: generateSessionId(startedAtMs),
      startedAtMs,
      nowFn,
      adapters,
      wsFactory,
      restClient,
      wsClient,
      strategy,
      setupOpts,
      liveModelId,
      examPack,
      examPartFilter,
      injectedMistakes,
      turnRecorder: new TurnWavRecorder(),
      activeSpeakingCalc: new ActiveSpeakingCalculator(),
      aiCache: new AiTurnAudioCache(),
      examScorerRegistry: new ExamScorerRegistry(),
      turnSeq: 0,
      activeUserTurn: null,
      activeAiStartedAtMs: null,
      aiTurnActive: false,
      aiAudioLock: false,
      ignoreInterruptedTurn: false,
      pendingTurnComplete: false,
      replayingAi: false,
      captureActive: false,
      intentionalDisconnect: false,
      intentionalReconnectClose: false,
      reconnectAttempts: 0,
      isEnding: false,
      lastStartParams: params,
      silenceNudgeTimer: null,
      vadSilenceTimer: null,
      drainTimer: null,
      examTimer: null,
      unsubscribers: [],
    };
    runtime = nextRuntime;

    adapters.audio.setPlaybackRate(appState.settings.slowModeRate);
    adapters.audio.setMicGate(false);

    if (language === 'zh') {
      void appState.languageRegistry.getPhonetics('zh', '你好').catch(() => undefined);
    }

    transitionSessionState(set, get, nowFn, 'Connecting', {
      readySubState: mode === 'exam_sim' ? 'ReadingPrompt' : 'Listening',
      turns: [],
      interimUserText: '',
      aiDraftText: '',
      rmsEnergy: 0,
      activeSpeakingSec: 0,
      tpmTokens: 0,
      tpmLimit,
      tpmWarning: false,
      isMicPaused: false,
      isPttPressed: false,
      micMode,
      a11yTapToTogglePtt: appState.settings.a11yTapToTogglePtt,
      slowModeRate: appState.settings.slowModeRate,
      transcriptLevel: appState.settings.transcriptLevel,
      resumptionHandle: null,
      activeSessionRecord: null,
      pendingTurnClips: [],
      savedTurnAudioBlobs: [],
      turnAudioBlobsById: {},
      emptySession: false,
      examState,
      activeScenario,
      activeLanguage: language,
      activeTrack: track,
      activeMode: mode,
      activeTargetBand: targetBand,
      error: null,
      canReplayAiTurn: false,
    });

    nextRuntime.unsubscribers.push(
      wsClient.onEvent((ev) => handleLiveWsEvent(set, get, nextRuntime, ev)),
      adapters.audio.onPlaybackDrained(() => {
        if (nextRuntime.seq !== activeRuntimeSeq) {
          return;
        }
        if (nextRuntime.replayingAi) {
          nextRuntime.replayingAi = false;
          syncMicGate(get, nextRuntime);
        }
        if (!nextRuntime.pendingTurnComplete) {
          return;
        }
        nextRuntime.pendingTurnComplete = false;
        scheduleDrainTransition(set, get, nextRuntime);
      }),
      adapters.audio.onInterruption(() => {
        if (nextRuntime.seq !== activeRuntimeSeq) {
          return;
        }
        nextRuntime.adapters.audio.flushPlayback();
        nextRuntime.aiAudioLock = false;
        recordDiagnostic(set, nowFn, {
          fromState: get().sessionState,
          toState: get().sessionState,
          errorCode: 'LL-AUD-306',
        });
      }),
      adapters.audio.onError((audioErr) => {
        if (nextRuntime.seq !== activeRuntimeSeq) {
          return;
        }
        recordDiagnostic(set, nowFn, {
          fromState: get().sessionState,
          toState: get().sessionState,
          errorCode: audioErr.code,
        });
        set(() => ({ error: audioErr }));
      }),
    );

    transitionSessionState(set, get, nowFn, 'SetupPending');
    wsClient.connect(setupOpts);
  },

  async endSession() {
    const rt = runtime;
    if (!rt || rt.isEnding) {
      return;
    }
    const state = get();
    if (
      state.sessionState === 'Idle' ||
      state.sessionState === 'Evaluating' ||
      state.sessionState === 'Debrief'
    ) {
      return;
    }

    rt.isEnding = true;
    clearAllTimers(rt);
    rt.intentionalDisconnect = true;
    rt.adapters.audio.setMicGate(false);
    finalizeActiveUserTurn(set, get, rt);
    commitAiDraftTurn(set, get, rt);

    for (const unsub of rt.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
    rt.unsubscribers = [];
    rt.wsClient.disconnect();
    rt.adapters.audio.flushPlayback();
    if (rt.captureActive) {
      rt.captureActive = false;
      await rt.adapters.audio.stopCapture().catch(() => undefined);
    }

    const latest = get();
    const userTurns = latest.turns.filter((t) => t.speaker === 'user');
    const hasValidTurns = hasValidUserContent(latest.turns, latest.pendingTurnClips.length);
    const now = rt.nowFn();
    const activeSpeakingSec = Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2));
    const userTranscript = userTurns
      .map((t) => t.text)
      .filter(Boolean)
      .join(' ');
    const speed = calculateSpeedMetric(latest.activeLanguage, userTranscript, activeSpeakingSec);

    const baseSession: SessionRecord = {
      id: rt.sessionId,
      createdAt: rt.startedAtMs,
      updatedAt: now,
      deletedAt: null,
      endedAt: now,
      language: latest.activeLanguage,
      track: latest.activeTrack,
      mode: latest.activeMode,
      targetBand: latest.activeTargetBand,
      modelUsed: rt.liveModelId,
      scenarioId: latest.activeScenario?.id ?? rt.examPack?.id ?? 'custom',
      topicTitle: latest.activeScenario?.titleVi ?? rt.examPack?.titleVi ?? 'Luyện nói tự do',
      ...(rt.examPack?.examType ? { examType: rt.examPack.examType } : {}),
      ...(latest.activeMode === 'exam_sim' ? { examPartFilter: rt.examPartFilter } : {}),
      activeSpeakingSec,
      totalWordCount: speed.tokenCount,
      speedMetric: speed.speedMetric,
      speedUnit: speed.speedUnit,
      fillerCount: 0,
      injectedMistakeIds: rt.injectedMistakes.map((m) => m.id),
      turns: latest.turns,
    };

    if (!hasValidTurns) {
      const emptyErr = createAppError('LL-EVAL-505');
      transitionSessionState(
        set,
        get,
        rt.nowFn,
        'Debrief',
        {
          emptySession: true,
          activeSessionRecord: baseSession,
          error: emptyErr,
          isPttPressed: false,
        },
        { errorCode: emptyErr.code },
      );
      return;
    }

    transitionSessionState(set, get, rt.nowFn, 'Evaluating', {
      emptySession: false,
      isPttPressed: false,
    });

    const isPartialExam =
      rt.examPack?.examType === 'toeic_speaking' &&
      (rt.examPartFilter !== 'all' || (rt.examPack?.questions.length ?? 11) < 11);

    await runEvaluatorAndPersist({
      set,
      get,
      adapters: rt.adapters,
      restClient: rt.restClient,
      examScorerRegistry: rt.examScorerRegistry,
      baseSession,
      pendingClips: latest.pendingTurnClips,
      wavBlobsToPersist: latest.savedTurnAudioBlobs,
      injectedMistakes: rt.injectedMistakes,
      nowFn: rt.nowFn,
      isPartialExam,
    });
  },

  async retryAudioEvaluation() {
    const state = get();
    const baseSession = state.activeSessionRecord;
    const appState = useAppStore.getState();
    const adapters = runtime?.adapters ?? appState.adapters;
    if (!baseSession || !adapters || state.pendingTurnClips.length === 0) {
      return;
    }

    const nowFn = runtime?.nowFn ?? (() => Date.now());
    const restClient = runtime?.restClient ?? appState.restClient;
    const examScorerRegistry = runtime?.examScorerRegistry ?? new ExamScorerRegistry();
    const injectedMistakes =
      runtime?.injectedMistakes ??
      appState.mistakes.filter((m) => baseSession.injectedMistakeIds.includes(m.id));
    const isPartialExam =
      baseSession.examType === 'toeic_speaking' &&
      Boolean(baseSession.examPartFilter && baseSession.examPartFilter !== 'all');

    transitionSessionState(set, get, nowFn, 'Evaluating', { error: null });

    await runEvaluatorAndPersist({
      set,
      get,
      adapters,
      restClient,
      examScorerRegistry,
      baseSession,
      pendingClips: state.pendingTurnClips,
      wavBlobsToPersist: [],
      injectedMistakes,
      nowFn,
      isPartialExam,
    });
  },

  async reconnectSession() {
    const rt = runtime;
    const lastParams = rt?.lastStartParams;
    if (rt && get().sessionState === 'Ready') {
      handleAttemptReconnect(set, get, rt, 'closed');
      return;
    }
    await get().startSession(lastParams);
  },

  setPttPressed(pressed) {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || state.micMode !== 'push_to_talk') {
      return;
    }
    if (isExamMicLocked(state)) {
      return;
    }
    if (pressed === state.isPttPressed) {
      return;
    }

    if (pressed) {
      rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
      rt.drainTimer = clearTimer(rt.drainTimer);
      rt.aiAudioLock = false;
      rt.replayingAi = false;
      rt.adapters.audio.flushPlayback();
      ensureActiveUserTurn(get, rt);
      set(() => ({ isPttPressed: true }));
      rt.adapters.audio.setMicGate(true);
      rt.wsClient.sendActivityStart();
      transitionReadySubState(set, get, rt.nowFn, 'UserSpeaking');
    } else {
      set(() => ({ isPttPressed: false }));
      rt.adapters.audio.setMicGate(false);
      rt.wsClient.sendActivityEnd();
      finalizeActiveUserTurn(set, get, rt);
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(set, get, rt);
    }
  },

  toggleA11yPtt() {
    const state = get();
    if (state.micMode !== 'push_to_talk') {
      return;
    }
    get().setPttPressed(!state.isPttPressed);
  },

  toggleHandsFreePause() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || state.micMode !== 'hands_free') {
      return;
    }
    if (isExamMicLocked(state)) {
      return;
    }

    const nextPaused = !state.isMicPaused;
    if (nextPaused) {
      rt.vadSilenceTimer = clearTimer(rt.vadSilenceTimer);
      rt.adapters.audio.setMicGate(false);
      rt.wsClient.sendAudioStreamEnd();
      finalizeActiveUserTurn(set, get, rt);
      set(() => ({ isMicPaused: true }));
      if (state.readySubState === 'UserSpeaking') {
        transitionReadySubState(set, get, rt.nowFn, 'Listening');
      }
    } else {
      set(() => ({ isMicPaused: false }));
      syncMicGate(get, rt);
    }
  },

  sendSilenceNudge() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || !rt.strategy.allowClientContent) {
      return;
    }
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    const sent = rt.wsClient.sendClientContent(
      [
        {
          role: 'user',
          parts: [{ text: 'Please respond naturally to continue our conversation.' }],
        },
      ],
      true,
      isIdle,
    );
    if (sent) {
      transitionReadySubState(set, get, rt.nowFn, 'WaitingAI');
      armSilenceNudgeTimer(set, get, rt);
    }
  },

  replayLastAiTurn() {
    const rt = runtime;
    if (!rt) {
      return;
    }
    const chunks = rt.aiCache.getLastCompletedTurnChunks();
    if (!chunks || chunks.length === 0) {
      return;
    }
    rt.replayingAi = true;
    rt.adapters.audio.setMicGate(false);
    rt.adapters.audio.setPlaybackRate(get().slowModeRate);
    for (const chunk of chunks) {
      rt.adapters.audio.enqueuePlaybackPcm24k(chunk);
    }
  },

  requestSlowRepeat() {
    const rt = runtime;
    const state = get();
    if (!rt || state.sessionState !== 'Ready' || !rt.strategy.allowClientContent) {
      return;
    }
    const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
    rt.wsClient.sendClientContent(
      [
        {
          role: 'user',
          parts: [
            {
              text: 'Please repeat your previous sentence more slowly and clearly.',
            },
          ],
        },
      ],
      true,
      isIdle,
    );
  },

  async toggleSlowModeRate() {
    const nextRate: 0.85 | 1.0 = get().slowModeRate === 1.0 ? 0.85 : 1.0;
    set(() => ({ slowModeRate: nextRate }));
    runtime?.adapters.audio.setPlaybackRate(nextRate);
    await useAppStore
      .getState()
      .updateSettings({ slowModeRate: nextRate })
      .catch(() => undefined);
  },

  async cycleTranscriptLevel() {
    const next = ((get().transcriptLevel + 1) % 4) as 0 | 1 | 2 | 3;
    await get().setTranscriptLevel(next);
  },

  async setTranscriptLevel(level) {
    set(() => ({ transcriptLevel: level }));
    await useAppStore
      .getState()
      .updateSettings({ transcriptLevel: level })
      .catch(() => undefined);
  },

  updateExamScratchpad(qNum, text) {
    const state = get();
    if (!state.examState || state.examState.phase === 'speak') {
      return;
    }
    set((prev) => ({
      examState: prev.examState
        ? {
            ...prev.examState,
            scratchpadByQNum: {
              ...prev.examState.scratchpadByQNum,
              [qNum]: text,
            },
          }
        : null,
    }));
  },

  skipExamPrep() {
    const rt = runtime;
    const state = get();
    if (
      !rt ||
      state.sessionState !== 'Ready' ||
      !state.examState ||
      (state.examState.phase !== 'info' && state.examState.phase !== 'prep')
    ) {
      return;
    }
    const question = state.examState.questions[state.examState.questionIndex];
    if (!question) {
      return;
    }
    clearExamTimer(rt);
    enterExamSpeakPhase(set, get, rt, question);
  },

  async submitExamEarly() {
    await get().endSession();
  },

  async viewPastSession(session) {
    teardownRuntime(runtime);
    runtime = null;
    activeRuntimeSeq += 1;

    const adapters = useAppStore.getState().adapters;
    const blobsByTurnId: Record<string, TurnAudioBlob> = {};
    const savedBlobs: TurnAudioBlob[] = [];

    if (adapters) {
      for (const turn of session.turns) {
        if (!turn.hasAudioClip) {
          continue;
        }
        const blob =
          (await adapters.localDb.getAudioBlob(`${session.id}:${turn.id}`)) ??
          (await adapters.localDb.getAudioBlob(turn.id));
        if (blob) {
          blobsByTurnId[turn.id] = blob;
          savedBlobs.push(blob);
        }
      }
    }

    const hasUserTurns = session.turns.some(
      (t) => t.speaker === 'user' && (t.text.trim().length > 0 || t.hasAudioClip),
    );

    set(() => ({
      ...buildInitialSessionState(),
      sessionState: 'Debrief',
      activeSessionRecord: session,
      turns: session.turns,
      savedTurnAudioBlobs: savedBlobs,
      turnAudioBlobsById: blobsByTurnId,
      emptySession: !hasUserTurns,
      activeLanguage: session.language,
      activeTrack: session.track,
      activeMode: session.mode,
      activeTargetBand: session.targetBand,
      activeSpeakingSec: session.activeSpeakingSec,
    }));
  },

  clearError() {
    set(() => ({ error: null }));
  },

  resetToIdle() {
    teardownRuntime(runtime);
    runtime = null;
    activeRuntimeSeq += 1;
    set((prev) => ({
      ...buildInitialSessionState(),
      diagnosticEvents: prev.diagnosticEvents,
    }));
  },
}));

/** Resets `useSessionStore` and tears down any active runtime/timers for deterministic testing. */
export function resetSessionStoreForTesting(): void {
  teardownRuntime(runtime);
  runtime = null;
  activeRuntimeSeq += 1;
  useSessionStore.setState(buildInitialSessionState());
}
