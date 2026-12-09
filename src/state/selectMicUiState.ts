import type { LocaleKey } from '../locales';
import { shouldMicGateBeOpen } from './sessionStateOps';
import type { SessionRuntime, SessionStoreState } from './sessionTypes';

/** Store fields read by `selectMicUiState` (same fields `shouldMicGateBeOpen` reads). */
export type MicUiInput = Pick<
  SessionStoreState,
  | 'sessionState'
  | 'readySubState'
  | 'activeMode'
  | 'micMode'
  | 'isPttPressed'
  | 'isMicPaused'
  | 'a11yTapToTogglePtt'
  | 'examState'
  | 'shadowingPhase'
  | 'pronunciationState'
  | 'retellState'
  | 'diaryState'
  | 'drill432State'
  | 'aiFinishing'
>;

export type MicUiKind =
  | 'inactive'
  | 'connecting'
  | 'error'
  | 'exam_locked'
  | 'exam_recording'
  | 'locked'
  | 'ai_speaking'
  | 'paused'
  | 'listening'
  | 'user_speaking'
  | 'ptt_idle'
  | 'waiting_ai'
  | 'ai_finishing';

/** Whose turn it is right now, for the Turn Pill and announcements (`UX-BM-01`). */
export type MicTurnOwner = 'user' | 'ai' | 'system';

/** Shape cue shown next to colour so state never depends on colour alone (WCAG 1.4.1). */
export type MicUiIcon = 'mic' | 'mic_off' | 'lock' | 'link';

/** How the learner drives the mic right now: hold, tap-toggle, hands-free pause, or not at all. */
export type MicUiControl = 'hold' | 'toggle' | 'hands_free' | 'none';

export interface MicUiState {
  kind: MicUiKind;
  control: MicUiControl;
  labelKey: LocaleKey;
  subLabelKey: LocaleKey | null;
  /** Mic button accepts input (pointer / Space). */
  interactive: boolean;
  canTapToSpeak: boolean;
  canHoldToSpeak: boolean;
  /** Mirrors `shouldMicGateBeOpen` (derived by calling it, never re-implemented). */
  micGateOpen: boolean;
  /** Learner audio is being captured (red recording visual). */
  isRecording: boolean;
  showLock: boolean;
  turnOwner: MicTurnOwner;
  icon: MicUiIcon;
  /** Short text for the Turn Pill. */
  pillKey: LocaleKey;
  /** Tapping the mic interrupts the AI (`bargeInAndSpeak`); hands-free only (`UX-STG-01`). */
  canBargeIn: boolean;
}

export interface MicUiOptions {
  /**
   * Whether AI audio currently holds the playback lock. The UI has no access to the runtime,
   * so it defaults to `readySubState === 'AiSpeaking'`.
   */
  aiAudioBusy?: boolean;
}

function computeGate(input: MicUiInput, aiAudioBusy: boolean): boolean {
  const rtView = {
    aiAudioLock: aiAudioBusy,
    replayingAi: false,
    adapters: { audio: { isPlaying: () => false } },
  } as unknown as SessionRuntime;
  return shouldMicGateBeOpen(input as SessionStoreState, rtView);
}

/**
 * Single source of truth for mic UI (`UX-STG-01..03`): derives what the mic control shows and
 * accepts from the same inputs the real capture gate uses. Pure; does not touch state.
 */
const KIND_DEFAULTS: Record<
  MicUiKind,
  { turnOwner: MicTurnOwner; icon: MicUiIcon; pillKey: LocaleKey }
> = {
  inactive: { turnOwner: 'system', icon: 'lock', pillKey: 'uxMic.pill.idle' },
  connecting: { turnOwner: 'system', icon: 'link', pillKey: 'uxMic.pill.connecting' },
  error: { turnOwner: 'system', icon: 'lock', pillKey: 'uxMic.pill.error' },
  exam_locked: { turnOwner: 'system', icon: 'lock', pillKey: 'uxMic.pill.examLocked' },
  exam_recording: { turnOwner: 'user', icon: 'mic', pillKey: 'uxMic.pill.examRecording' },
  locked: { turnOwner: 'system', icon: 'lock', pillKey: 'uxMic.pill.locked' },
  ai_speaking: { turnOwner: 'ai', icon: 'mic_off', pillKey: 'uxMic.pill.aiSpeaking' },
  ai_finishing: { turnOwner: 'ai', icon: 'mic_off', pillKey: 'uxMic.pill.aiFinishing' },
  waiting_ai: { turnOwner: 'ai', icon: 'mic', pillKey: 'uxMic.pill.waitingAi' },
  paused: { turnOwner: 'system', icon: 'mic_off', pillKey: 'uxMic.pill.paused' },
  listening: { turnOwner: 'user', icon: 'mic', pillKey: 'uxMic.pill.listening' },
  user_speaking: { turnOwner: 'user', icon: 'mic', pillKey: 'uxMic.pill.userSpeaking' },
  ptt_idle: { turnOwner: 'user', icon: 'mic', pillKey: 'uxMic.pill.pttIdle' },
};

export function selectMicUiState(input: MicUiInput, opts: MicUiOptions = {}): MicUiState {
  const aiAudioBusy = opts.aiAudioBusy ?? input.readySubState === 'AiSpeaking';
  const micGateOpen = computeGate(input, aiAudioBusy);

  const build = (
    kind: MicUiKind,
    control: MicUiControl,
    labelKey: LocaleKey,
    extra: Partial<MicUiState> = {},
  ): MicUiState => {
    const interactive = extra.interactive ?? control !== 'none';
    const defaults = KIND_DEFAULTS[kind];
    return {
      ...defaults,
      canBargeIn: false,
      kind,
      control,
      labelKey,
      subLabelKey: null,
      interactive,
      canHoldToSpeak: interactive && control === 'hold',
      canTapToSpeak:
        interactive && (control === 'toggle' || (control === 'hands_free' && kind === 'paused')),
      micGateOpen,
      isRecording: kind === 'user_speaking' || kind === 'exam_recording',
      showLock: !interactive && kind !== 'exam_recording',
      ...extra,
    };
  };

  const { sessionState, readySubState, activeMode } = input;

  if (sessionState === 'Connecting' || sessionState === 'SetupPending') {
    return build('connecting', 'none', 'components.micPttControl.waitingSetup');
  }
  if (sessionState === 'Reconnecting') {
    return build('connecting', 'none', 'stageMic.reconnecting', {
      pillKey: 'uxMic.pill.reconnecting',
    });
  }
  if (sessionState === 'ErrorFallback') {
    return build('error', 'none', 'components.micPttControl.lockedErrorState');
  }
  if (sessionState !== 'Ready') {
    return build('inactive', 'none', 'stageMic.inactive');
  }

  const exam = activeMode === 'exam_sim' ? input.examState : null;
  if (
    readySubState === 'ReadingPrompt' ||
    readySubState === 'ExamPrep' ||
    (activeMode === 'exam_sim' && exam?.phase !== 'speak')
  ) {
    return build('exam_locked', 'none', 'components.micPttControl.lockedExamPhase');
  }

  const isFlexibleExam =
    activeMode === 'exam_sim' &&
    exam?.questions[exam.questionIndex]?.turnControlMode === 'flexible_ptt';
  if (activeMode === 'exam_sim' && !isFlexibleExam) {
    return build('exam_recording', 'none', 'stageMic.examRecording', {
      subLabelKey: 'stageMic.examRecordingSub',
    });
  }

  if (activeMode === 'shadowing' && input.shadowingPhase !== 'ShadowingUser') {
    return build('locked', 'none', 'components.micPttControl.lockedShadowingModel', {
      turnOwner: 'ai',
      pillKey: 'uxMic.pill.aiModel',
    });
  }
  if (activeMode === 'pronunciation' && input.pronunciationState?.phase !== 'user_speak') {
    return build(
      'locked',
      'none',
      input.pronunciationState?.phase === 'done'
        ? 'stageMic.pronunciationDone'
        : 'stageMic.pronunciationModel',
      input.pronunciationState?.phase === 'done'
        ? {}
        : { turnOwner: 'ai', pillKey: 'uxMic.pill.aiModel' },
    );
  }
  const retellPhase = activeMode === 'retell' ? (input.retellState?.phase ?? null) : undefined;
  if (activeMode === 'retell' && (retellPhase === null || retellPhase === 'listen_story')) {
    return build('locked', 'none', 'stageMic.retellListening', {
      turnOwner: 'ai',
      pillKey: 'uxMic.pill.aiModel',
    });
  }

  if (retellPhase === 'user_retell') {
    return input.isMicPaused
      ? build('paused', 'hands_free', 'stageMic.retellPaused', {
          subLabelKey: 'stageMic.retellSub',
        })
      : build('user_speaking', 'hands_free', 'stageMic.retellSpeaking', {
          subLabelKey: 'stageMic.retellSub',
        });
  }

  // Diary / 4-3-2 drill: the gate ignores `micMode` (hands-free monologue rounds only).
  const isMonologueMode = activeMode === 'diary' || activeMode === 'drill_432';
  if (
    (activeMode === 'diary' && input.diaryState?.phase !== 'monologue') ||
    (activeMode === 'drill_432' && input.drill432State?.phase !== 'speaking')
  ) {
    return build('locked', 'none', 'stageMic.betweenRounds', {
      pillKey: 'uxMic.pill.betweenRounds',
    });
  }

  const isPttControlled =
    (input.micMode === 'push_to_talk' && !isMonologueMode) ||
    isFlexibleExam ||
    activeMode === 'shadowing' ||
    activeMode === 'pronunciation' ||
    retellPhase === 'qa';

  if (isPttControlled) {
    const control: MicUiControl = input.a11yTapToTogglePtt ? 'toggle' : 'hold';
    if (input.isPttPressed) {
      return build(
        'user_speaking',
        control,
        control === 'toggle'
          ? 'components.micPttControl.tapActiveStop'
          : 'components.micPttControl.pttActive',
      );
    }
    return build(
      'ptt_idle',
      control,
      control === 'toggle'
        ? 'components.micPttControl.tapToToggle'
        : 'components.micPttControl.holdToTalk',
    );
  }

  if (input.isMicPaused) {
    return build('paused', 'hands_free', 'components.micPttControl.resumeMic', {
      subLabelKey: 'components.micPttControl.handsFreePaused',
    });
  }
  if (aiAudioBusy) {
    return build(
      readySubState === 'AiSpeaking' && input.aiFinishing ? 'ai_finishing' : 'ai_speaking',
      'hands_free',
      'uxMic.aiSpeakingBargeIn',
      { subLabelKey: 'uxMic.aiSpeakingBargeInSub', canBargeIn: true },
    );
  }
  return build(
    readySubState === 'UserSpeaking'
      ? 'user_speaking'
      : readySubState === 'WaitingAI' || readySubState === 'SilenceNudge'
        ? 'waiting_ai'
        : 'listening',
    'hands_free',
    'components.micPttControl.pauseMic',
    { subLabelKey: 'components.micPttControl.handsFreeActive' },
  );
}
