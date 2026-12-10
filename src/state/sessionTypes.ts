import type { AiTurnAudioCache } from '../core/audio/AiTurnAudioCache';
import type { TurnWavRecorder } from '../core/audio/TurnWavRecorder';
import type { LingoAppError, LingoErrorCode } from '../core/errors/AppError';
import type { LiveSetupOptions, LiveWsClient, WebSocketFactory } from '../core/gemini/LiveWsClient';
import type { ModeStrategy, InterpretDirection } from '../core/gemini/ModeStrategy';
import type { GeminiRestClient, TurnAudioInput } from '../core/gemini/RestClient';
import type { ActiveSpeakingCalculator } from '../core/scoring/ActiveSpeakingCalculator';
import type { ExamScorerRegistry } from '../core/scoring/ExamScorer';
import type {
  PlacementOutcome,
  PlacementRungSpec,
  PlacementTurnInput,
} from '../core/scoring/PlacementEvaluator';
import type { PlatformAdapters } from '../core/storage/ports';
import type {
  AiPaceStyle,
  CorrectionIntensity,
  DebateSessionConfig,
  Drill432RoundMetric,
  ExamPack,
  ExamQuestionItem,
  ExamStrictness,
  LanguageCode,
  MistakeEntry,
  PersonaMood,
  RetellPassage,
  ScenarioPack,
  SessionRecord,
  TrackId,
  TrainingMode,
  TurnAudioBlob,
  TurnRecord,
} from '../core/storage/types';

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
  | 'SilenceNudge'
  | 'ShadowingModel'
  | 'ShadowingUser'
  | 'ShadowingCompare';

export type ReconnectReason = 'network' | 'mic_mode_switch' | 'direction_swap' | 'tpm_rollover';

export type ShadowingPhase = 'ShadowingModel' | 'ShadowingUser' | 'ShadowingCompare';

export interface ShadowingTurnEntry {
  index: number;
  promptText: string;
  phonetics?: string;
  modelCacheTurnId: string | null;
  userTurnId: string | null;
  hasModelAudio: boolean;
  hasUserAudio: boolean;
}

export interface PlacementTurnSubmission {
  transcript: string;
  activeSpeakingSec: number;
  wavBytes?: Uint8Array;
  pcm16k?: Int16Array;
}

export interface PlacementRuntimeState {
  status: 'active' | 'evaluating' | 'completed';
  language: LanguageCode;
  rungs: ReadonlyArray<PlacementRungSpec>;
  currentRungIndex: number;
  turns: PlacementTurnInput[];
  clips: TurnAudioInput[];
  activeSpeakingSec: number;
  isRecordingTurn: boolean;
  recordingElapsedSec: number;
  transcriptDraft?: string;
  outcome: PlacementOutcome | null;
  error: LingoAppError | null;
}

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
  scratchpadByKey?: Record<string, string>;
  announcementText: string;
  activeImagePath?: string;
}

export interface DiaryRuntimeState {
  totalSeconds: number;
  remainingSec: number;
  phase: 'ready' | 'monologue' | 'draining';
}

export interface Drill432RuntimeState {
  roundIndex: 1 | 2 | 3;
  roundSeconds: number;
  remainingSec: number;
  phase: 'ready' | 'speaking' | 'inter_round_tip' | 'ready_next';
  rounds: Drill432RoundMetric[];
  currentTips: string[];
}

export interface ReflexRuntimeState {
  turnTimeLimitSec: 8 | 12 | 20;
  remainingSec: number;
  turnStartedAtMs: number | null;
  totalTurns: number;
  onTimeTurns: number;
  latenciesMs: number[];
  lateWarning: boolean;
}

export type PronunciationPhase = 'model_audio' | 'user_speak' | 'ai_feedback' | 'done';

export interface PronunciationSentenceEntry {
  index: number;
  promptText: string;
  attempts: number;
  passed: boolean;
  feedbackVi?: string;
  lastUserTurnId: string | null;
  decisionPassed?: boolean;
  decisionConfidence?: number;
  decisionScore?: number;
  decisionPending?: boolean;
  avoidedMistakeIds?: string[];
}

export interface PronunciationRuntimeState {
  sentences: PronunciationSentenceEntry[];
  currentIndex: number;
  attemptsByIndex: Record<number, number>;
  completedByIndex: Record<number, boolean>;
  phase: PronunciationPhase;
}

export type RetellPhase = 'listen_story' | 'user_retell' | 'qa';

export interface RetellRuntimeState {
  passage: RetellPassage;
  phase: RetellPhase;
  qaTurnsCompleted: number;
  isSpeakingRetell: boolean;
  fallbackUsed: boolean;
  /** AI turns recorded when the story ended (entering `user_retell`); masks exactly these turns. */
  storyTurnCount?: number;
  /** Seconds spent retelling (`user_retell`); ticked by the runner so remounts never reset it. */
  elapsedSec?: number;
}

export interface StartSessionParams {
  language?: LanguageCode;
  track?: TrackId;
  targetBand?: string;
  mode?: TrainingMode;
  scenario?: ScenarioPack | null;
  examPack?: ExamPack | null;
  examPartFilter?: string;
  shadowingSentences?: string[];
  debateConfig?: DebateSessionConfig | null;
  customPersona?: string;
  targetMistakeIds?: string[];
  targetPhrases?: import('../core/storage/types').PhrasebookEntry[];
  targetSentences?: string[];
  situationId?: string;
  twistApplied?: string;
  retellPassage?: RetellPassage;
  reflexTurnTimeLimitSec?: 8 | 12 | 20;
  /** Exam rigor for this session; defaults to `settings.examStrictnessDefault` (no behavior yet). */
  examStrictness?: ExamStrictness;
  aiPartnerOverrides?: {
    correctionIntensity?: CorrectionIntensity;
    aiPaceStyle?: AiPaceStyle;
    personaMood?: PersonaMood;
  };
  wsFactory?: WebSocketFactory;
  restClient?: GeminiRestClient;
  nowFn?: () => number;
}

export interface SessionStoreState {
  sessionState: SessionState;
  readySubState: ReadySubState;
  shadowingPhase: ShadowingPhase | null;
  isShadowingPlaying: boolean;
  shadowingTurns: ShadowingTurnEntry[];
  selectedSentenceIndex: number;
  placementState: PlacementRuntimeState | null;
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
  /**
   * Display only (`UX-STG-26` lead-in): AI audio finished playing but the server has not sent
   * `turnComplete` yet. Never read by `shouldMicGateBeOpen`.
   */
  aiFinishing: boolean;
  /** Display only: 1-based automatic reconnect attempt (`x/3`); `0` when not retrying. */
  reconnectAttempt: number;
  /** Display only: why the transport is `Reconnecting` (`UX-STG-12`, `UX-STG-23`). */
  reconnectReason: ReconnectReason | null;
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
  activeTargetPhrases: import('../core/storage/types').PhrasebookEntry[];
  activeLanguage: LanguageCode;
  activeTrack: TrackId;
  activeMode: TrainingMode;
  activeTargetBand: string;
  /** Requested exam rigor for the active session (`WP-1.0` contract; behavior arrives in `WP-2.5`). */
  examStrictness: ExamStrictness;
  interpretDirection: InterpretDirection;
  interpretRolloverCount: number;
  interpretDirectionSwaps: number;
  diaryState: DiaryRuntimeState | null;
  drill432State: Drill432RuntimeState | null;
  reflexState: ReflexRuntimeState | null;
  pronunciationState: PronunciationRuntimeState | null;
  retellState: RetellRuntimeState | null;
  activeSituationId: string | null;
  activeTwistApplied: string | null;
  twistRevealedOnStage: boolean;
  targetSentences: string[];
  targetMistakeIds: string[];
  checkedObjectives: boolean[];
  autoCheckedObjectives: Record<number, { confidence: number }>;
  debateConfig: DebateSessionConfig | null;
  error: LingoAppError | null;
  canReplayAiTurn: boolean;
  evaluatingOrigin: 'stage' | 'debrief' | null;
  evaluationNotice: 'multimodal_audio' | 'text_only_success' | 'text_fallback' | null;

  enterWarmup: () => void;
  startSession: (params?: StartSessionParams) => Promise<void>;
  endSession: () => Promise<void>;
  retryAudioEvaluation: () => Promise<void>;
  reconnectSession: () => Promise<void>;
  setPttPressed: (pressed: boolean) => void;
  toggleA11yPtt: () => void;
  toggleHandsFreePause: () => void;
  /**
   * Temporarily forces the capture mic gate closed (e.g. while a sheet/dialog is open). Reference
   * counted; the returned release is idempotent. It can only close the gate, never open it (BR-07).
   */
  suspendMicGate: (reason: string) => () => void;
  /**
   * Restarts microphone capture after `LL-AUD-306` (unplugged headset, device switch). Must be called
   * synchronously from a click so `AudioContext.resume()` keeps the user gesture (`ADR-002`).
   */
  restartMicCapture: () => void;
  sendSilenceNudge: () => void;
  replayLastAiTurn: () => void;
  replayAiTurnById: (turnId: string, rate?: 1 | 0.85) => Promise<void>;
  translateAiTurn: (turnId: string) => Promise<void>;
  flushUserTurnNow: () => void;
  triggerMidSessionTwist: () => void;
  setLiveMicMode: (opts: {
    micMode?: 'hands_free' | 'push_to_talk';
    tapToToggle?: boolean;
  }) => void;
  requestSlowRepeat: () => void;
  toggleSlowModeRate: () => Promise<void>;
  cycleTranscriptLevel: () => Promise<void>;
  setTranscriptLevel: (level: 0 | 1 | 2 | 3) => Promise<void>;
  updateExamScratchpad: (qNum: number, text: string) => void;
  skipExamPrep: () => void;
  completeFlexibleExamTurn: () => void;
  submitExamEarly: () => Promise<void>;
  startShadowingSentence: (sentenceIndex?: number) => void;
  selectShadowingSentence: (sentenceIndex: number) => void;
  playShadowingModel: (turnId?: string, rate?: 0.85 | 1.0) => Promise<void>;
  playShadowingAbComparison: (turnIndex?: number, rate?: 0.85 | 1.0) => Promise<void>;
  stopShadowingPlayback: () => void;
  startPlacement: (language?: LanguageCode) => void;
  setPlacementTranscriptDraft: (draft: string) => void;
  startPlacementTurnRecording: () => Promise<void>;
  stopPlacementTurnRecording: (transcript?: string) => Promise<void>;
  submitPlacementTurn: (input: PlacementTurnSubmission) => void;
  swapInterpretDirection: () => void;
  finishDiaryEarly: () => Promise<void>;
  completeDrill432Round: () => Promise<void>;
  startNextDrill432Round: () => void;
  /** Diary / 4-3-2 `ready` -> speaking. Must be called synchronously from a click (`ADR-002`). */
  startDrillSpeaking: () => void;
  setReflexTimeLimit: (sec: 8 | 12 | 20) => void;
  playPronunciationModel: (sentenceIndex?: number, rate?: 0.85 | 1.0) => void;
  nextPronunciationSentence: () => void;
  retryCurrentPronunciationSentence: () => void;
  selectPronunciationSentence: (sentenceIndex: number) => void;
  togglePronunciationSelfPassed: (sentenceIndex: number) => void;
  startRetellSpeaking: () => void;
  finishRetellSpeaking: () => void;
  replayRetellStory: (rate?: 0.85 | 1.0) => void;
  toggleObjectiveChecked: (index: number) => void;
  skipPlacement: () => Promise<PlacementOutcome>;
  finishPlacement: (opts?: {
    restClient?: Pick<GeminiRestClient, 'evaluateJson'>;
  }) => Promise<PlacementOutcome>;
  resetPlacement: () => void;
  viewPastSession: (session: SessionRecord) => Promise<void>;
  clearError: () => void;
  resetToIdle: () => void;
}

export interface ActiveUserTurnDraft {
  id: string;
  text: string;
  startedAtMs: number;
  examQuestionNum?: number;
  targetPromptText?: string;
  pronunciationSentenceIndex?: number;
}

export interface SessionRuntime {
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
  liveFallbackCandidates: string[];
  liveFallbackIndex: number;
  examPack: ExamPack | null;
  examPartFilter: string;
  injectedMistakes: MistakeEntry[];
  turnRecorder: TurnWavRecorder;
  activeSpeakingCalc: ActiveSpeakingCalculator;
  aiCache: AiTurnAudioCache;
  examScorerRegistry?: ExamScorerRegistry;

  turnSeq: number;
  activeUserTurn: ActiveUserTurnDraft | null;
  pendingTranscriptUserTurnId: string | null;
  activeAiStartedAtMs: number | null;
  activeAiCacheTurnSeq: number | null;
  lastCompletedAiCacheTurnSeq: number | null;
  aiTurnActive: boolean;
  aiAudioLock: boolean;
  /** Reasons of outstanding `suspendMicGate` holds; any entry keeps the capture gate closed. */
  micSuspensions: string[];
  pendingTurnComplete: boolean;
  replayingAi: boolean;
  captureActive: boolean;
  intentionalDisconnect: boolean;
  intentionalReconnectClose: boolean;
  reconnectAttempts: number;
  isEnding: boolean;
  examQuestionToken: number;
  examActivityOpen: boolean;
  activeShadowingIndex: number;
  shadowingPlaybackToken: number;
  awaitingShadowingModelPrompt: boolean;
  lastAudioErrorCode: LingoErrorCode | null;
  lastFatalCloseError: LingoAppError | null;
  lastStartParams?: StartSessionParams;

  interpretDirection: InterpretDirection;
  interpretRolloverInFlight: boolean;
  interpretRolloverCount: number;
  interpretDirectionSwaps: number;
  peakTpmTokens: number;
  pendingInterpretUserEndMs: number | null;
  lastVoiceFrameAtMs: number | null;
  interpretLatenciesMs: number[];
  monologueTimer: ReturnType<typeof setInterval> | null;
  diaryDrainTimer: ReturnType<typeof setTimeout> | null;
  diaryOfflineMode: boolean;
  drill432RoundActive: boolean;

  reflexTimer: ReturnType<typeof setInterval> | null;
  reflexTurnMeasured: boolean;
  reflexTurnExpired: boolean;
  reflexInitialPromptSent: boolean;
  reflexActiveFrameStreak: number;
  awaitingPronunciationModel: boolean;
  awaitingRetellStory: boolean;
  /** True from the Retell story prompt until its `turnComplete`/`interrupted` (`§0.5 #12`). */
  retellStoryTurnOpen: boolean;
  /** Set once the Diary/4-3-2 runner loads; `startDrillSpeaking` calls it inside the click (`UX-MODE-20`). */
  drillSpeakStarter?: (deps: SessionRuntimeDeps, rt: SessionRuntime) => void;
  retellStoryCacheTurnId: string | null;
  objectiveDecisionInFlight?: boolean;
  situationId?: string;
  twistApplied?: string;
  targetMistakeIds: string[];
  targetSentences: string[];

  silenceNudgeTimer: ReturnType<typeof setTimeout> | null;
  vadSilenceTimer: ReturnType<typeof setTimeout> | null;
  drainTimer: ReturnType<typeof setTimeout> | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  readingWatchdogTimer: ReturnType<typeof setTimeout> | null;
  examTimer: ReturnType<typeof setInterval> | null;
  unsubscribers: Array<() => void>;
}

export type StoreSet = (fn: (s: SessionStoreState) => Partial<SessionStoreState>) => void;
export type StoreGet = () => SessionStoreState;

export interface SessionRuntimeDeps {
  set: StoreSet;
  get: StoreGet;
  getActiveSeq: () => number;
  endSession: () => Promise<void>;
  clearRuntime: (rt: SessionRuntime) => void;
}

export const DEFAULT_TPM_LIMIT = 65_000;

/** Returns a clean initial slice of `SessionStoreState` for `Idle` or reset transitions. */
export function buildInitialSessionState() {
  return {
    sessionState: 'Idle' as SessionState,
    readySubState: 'Listening' as ReadySubState,
    shadowingPhase: null as ShadowingPhase | null,
    isShadowingPlaying: false,
    shadowingTurns: [] as ShadowingTurnEntry[],
    selectedSentenceIndex: 0,
    placementState: null as PlacementRuntimeState | null,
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
    micMode: 'push_to_talk' as 'hands_free' | 'push_to_talk',
    a11yTapToTogglePtt: false,
    aiFinishing: false,
    reconnectAttempt: 0,
    reconnectReason: null as ReconnectReason | null,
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
    examStrictness: 'practice' as ExamStrictness,
    interpretDirection: 'to_target' as InterpretDirection,
    interpretRolloverCount: 0,
    interpretDirectionSwaps: 0,
    diaryState: null as DiaryRuntimeState | null,
    drill432State: null as Drill432RuntimeState | null,
    reflexState: null as ReflexRuntimeState | null,
    pronunciationState: null as PronunciationRuntimeState | null,
    retellState: null as RetellRuntimeState | null,
    activeSituationId: null as string | null,
    activeTwistApplied: null as string | null,
    twistRevealedOnStage: false,
    targetSentences: [] as string[],
    targetMistakeIds: [] as string[],
    checkedObjectives: [] as boolean[],
    autoCheckedObjectives: {} as Record<number, { confidence: number }>,
    debateConfig: null as DebateSessionConfig | null,
    error: null as LingoAppError | null,
    canReplayAiTurn: false,
    evaluatingOrigin: null as 'stage' | 'debrief' | null,
    evaluationNotice: null as 'multimodal_audio' | 'text_only_success' | 'text_fallback' | null,
  };
}
