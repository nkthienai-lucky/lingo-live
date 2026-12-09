import { describe, expect, it } from 'vitest';
import { selectMicUiState, type MicUiInput } from '../../src/state/selectMicUiState';
import { shouldMicGateBeOpen } from '../../src/state/sessionStateOps';
import type {
  ExamRuntimeState,
  SessionRuntime,
  SessionState,
  SessionStoreState,
} from '../../src/state/sessionTypes';
import { buildInitialSessionState } from '../../src/state/sessionTypes';

function makeExamState(
  phase: ExamRuntimeState['phase'],
  turnControlMode: 'locked_timer' | 'flexible_ptt' = 'locked_timer',
): ExamRuntimeState {
  return {
    examId: 'toeic-01',
    titleVi: 'Đề thi thử',
    questions: [
      {
        qNum: 1,
        partId: 'read_aloud',
        turnControlMode,
        promptSource: 'ai_live',
        prepSeconds: 45,
        speakSeconds: 45,
        hasScratchpad: false,
        promptText: 'Read the text aloud.',
      },
    ],
    questionIndex: 0,
    phase,
    remainingSec: 30,
    scratchpadByQNum: {},
    announcementText: '',
  } as unknown as ExamRuntimeState;
}

function baseInput(overrides: Partial<MicUiInput> = {}): MicUiInput {
  return {
    ...(buildInitialSessionState() as unknown as MicUiInput),
    sessionState: 'Ready',
    readySubState: 'Listening',
    activeMode: 'roleplay',
    micMode: 'hands_free',
    isPttPressed: false,
    isMicPaused: false,
    a11yTapToTogglePtt: false,
    ...overrides,
  };
}

function gateFor(input: MicUiInput, aiAudioBusy: boolean): boolean {
  const rt = {
    aiAudioLock: aiAudioBusy,
    replayingAi: false,
    adapters: { audio: { isPlaying: () => false } },
  } as unknown as SessionRuntime;
  return shouldMicGateBeOpen(input as unknown as SessionStoreState, rt);
}

type ModeCase = { name: string; patch: Partial<MicUiInput> };

const MODE_CASES: ModeCase[] = [
  { name: 'roleplay', patch: { activeMode: 'roleplay' } },
  { name: 'coach', patch: { activeMode: 'coach' } },
  { name: 'exam reading', patch: { activeMode: 'exam_sim', examState: makeExamState('reading') } },
  { name: 'exam prep', patch: { activeMode: 'exam_sim', examState: makeExamState('prep') } },
  { name: 'exam speak auto', patch: { activeMode: 'exam_sim', examState: makeExamState('speak') } },
  {
    name: 'exam speak flexible',
    patch: { activeMode: 'exam_sim', examState: makeExamState('speak', 'flexible_ptt') },
  },
  {
    name: 'shadowing model',
    patch: { activeMode: 'shadowing', shadowingPhase: 'ShadowingModel' },
  },
  { name: 'shadowing user', patch: { activeMode: 'shadowing', shadowingPhase: 'ShadowingUser' } },
  {
    name: 'pronunciation user_speak',
    patch: {
      activeMode: 'pronunciation',
      pronunciationState: { phase: 'user_speak' } as MicUiInput['pronunciationState'],
    },
  },
  {
    name: 'pronunciation model',
    patch: {
      activeMode: 'pronunciation',
      pronunciationState: { phase: 'model_audio' } as MicUiInput['pronunciationState'],
    },
  },
  {
    name: 'retell listen',
    patch: {
      activeMode: 'retell',
      retellState: { phase: 'listen_story', isSpeakingRetell: false } as MicUiInput['retellState'],
    },
  },
  {
    name: 'retell speak',
    patch: {
      activeMode: 'retell',
      retellState: { phase: 'user_retell', isSpeakingRetell: true } as MicUiInput['retellState'],
    },
  },
  {
    name: 'retell qa',
    patch: {
      activeMode: 'retell',
      retellState: { phase: 'qa', isSpeakingRetell: false } as MicUiInput['retellState'],
    },
  },
  {
    name: 'diary monologue',
    patch: {
      activeMode: 'diary',
      diaryState: { phase: 'monologue' } as MicUiInput['diaryState'],
    },
  },
  {
    name: 'drill speaking',
    patch: {
      activeMode: 'drill_432',
      drill432State: { phase: 'speaking' } as MicUiInput['drill432State'],
    },
  },
];

const SESSION_STATES: SessionState[] = [
  'Connecting',
  'SetupPending',
  'Reconnecting',
  'Ready',
  'Evaluating',
  'ErrorFallback',
];

describe('selectMicUiState (UX-STG-01..03 single source of truth)', () => {
  it('micGateOpen always matches shouldMicGateBeOpen across state × mode × micMode × AI audio', () => {
    let checked = 0;
    for (const sessionState of SESSION_STATES) {
      for (const mode of MODE_CASES) {
        for (const micMode of ['hands_free', 'push_to_talk'] as const) {
          for (const isPttPressed of [false, true]) {
            for (const isMicPaused of [false, true]) {
              for (const aiAudioBusy of [false, true]) {
                const input = baseInput({
                  sessionState,
                  micMode,
                  isPttPressed,
                  isMicPaused,
                  ...mode.patch,
                });
                const ui = selectMicUiState(input, { aiAudioBusy });
                expect(
                  ui.micGateOpen,
                  `${sessionState}/${mode.name}/${micMode}/ptt=${isPttPressed}/paused=${isMicPaused}/ai=${aiAudioBusy}`,
                ).toBe(gateFor(input, aiAudioBusy));
                checked += 1;
              }
            }
          }
        }
      }
    }
    expect(checked).toBe(SESSION_STATES.length * MODE_CASES.length * 16);
  });

  it('derives aiAudioBusy from readySubState AiSpeaking when not given explicitly', () => {
    const ui = selectMicUiState(baseInput({ readySubState: 'AiSpeaking' }));
    expect(ui.micGateOpen).toBe(false);
    expect(ui.kind).toBe('ai_speaking');
  });

  it.each([
    {
      name: 'hands-free listening',
      input: baseInput(),
      kind: 'listening',
      labelKey: 'components.micPttControl.pauseMic',
      control: 'hands_free',
    },
    {
      name: 'hands-free while AI speaks shows neutral closed state (not "đang bật")',
      input: baseInput({ readySubState: 'AiSpeaking' }),
      kind: 'ai_speaking',
      labelKey: 'uxMic.aiSpeakingBargeIn',
      control: 'hands_free',
    },
    {
      name: 'hands-free paused while AI speaks keeps paused state',
      input: baseInput({ readySubState: 'AiSpeaking', isMicPaused: true }),
      kind: 'paused',
      labelKey: 'components.micPttControl.resumeMic',
      control: 'hands_free',
    },
    {
      name: 'hands-free user speaking',
      input: baseInput({ readySubState: 'UserSpeaking' }),
      kind: 'user_speaking',
      labelKey: 'components.micPttControl.pauseMic',
      control: 'hands_free',
    },
    {
      name: 'PTT idle',
      input: baseInput({ micMode: 'push_to_talk' }),
      kind: 'ptt_idle',
      labelKey: 'components.micPttControl.holdToTalk',
      control: 'hold',
    },
    {
      name: 'PTT pressed',
      input: baseInput({ micMode: 'push_to_talk', isPttPressed: true }),
      kind: 'user_speaking',
      labelKey: 'components.micPttControl.pttActive',
      control: 'hold',
    },
    {
      name: 'tap-to-toggle PTT idle',
      input: baseInput({ micMode: 'push_to_talk', a11yTapToTogglePtt: true }),
      kind: 'ptt_idle',
      labelKey: 'components.micPttControl.tapToToggle',
      control: 'toggle',
    },
    {
      name: 'connecting',
      input: baseInput({ sessionState: 'Connecting' }),
      kind: 'connecting',
      labelKey: 'components.micPttControl.waitingSetup',
      control: 'none',
    },
    {
      name: 'error fallback',
      input: baseInput({ sessionState: 'ErrorFallback' }),
      kind: 'error',
      labelKey: 'components.micPttControl.lockedErrorState',
      control: 'none',
    },
    {
      name: 'exam reading prompt',
      input: baseInput({
        activeMode: 'exam_sim',
        readySubState: 'ReadingPrompt',
        examState: makeExamState('reading'),
      }),
      kind: 'exam_locked',
      labelKey: 'components.micPttControl.lockedExamPhase',
      control: 'none',
    },
    {
      name: 'exam speak auto is recording (not grey lock)',
      input: baseInput({
        activeMode: 'exam_sim',
        readySubState: 'UserSpeaking',
        examState: makeExamState('speak'),
      }),
      kind: 'exam_recording',
      labelKey: 'stageMic.examRecording',
      control: 'none',
    },
    {
      name: 'exam speak flexible PTT',
      input: baseInput({
        activeMode: 'exam_sim',
        micMode: 'hands_free',
        examState: makeExamState('speak', 'flexible_ptt'),
      }),
      kind: 'ptt_idle',
      labelKey: 'components.micPttControl.holdToTalk',
      control: 'hold',
    },
    {
      name: 'shadowing model playback',
      input: baseInput({ activeMode: 'shadowing', shadowingPhase: 'ShadowingModel' }),
      kind: 'locked',
      labelKey: 'components.micPttControl.lockedShadowingModel',
      control: 'none',
    },
    {
      name: 'retell qa + hands-free uses PTT so tapping opens a turn',
      input: baseInput({
        activeMode: 'retell',
        micMode: 'hands_free',
        retellState: { phase: 'qa', isSpeakingRetell: false } as MicUiInput['retellState'],
      }),
      kind: 'ptt_idle',
      labelKey: 'components.micPttControl.holdToTalk',
      control: 'hold',
    },
    {
      name: 'retell user_retell + PTT stays hands-free style',
      input: baseInput({
        activeMode: 'retell',
        micMode: 'push_to_talk',
        retellState: { phase: 'user_retell', isSpeakingRetell: true } as MicUiInput['retellState'],
      }),
      kind: 'user_speaking',
      labelKey: 'stageMic.retellSpeaking',
      control: 'hands_free',
    },
    {
      name: 'diary monologue ignores PTT setting like the gate does',
      input: baseInput({
        activeMode: 'diary',
        micMode: 'push_to_talk',
        diaryState: { phase: 'monologue' } as MicUiInput['diaryState'],
      }),
      kind: 'listening',
      labelKey: 'components.micPttControl.pauseMic',
      control: 'hands_free',
    },
    {
      name: 'drill between rounds is locked',
      input: baseInput({
        activeMode: 'drill_432',
        drill432State: { phase: 'inter_round_tip' } as MicUiInput['drill432State'],
      }),
      kind: 'locked',
      labelKey: 'stageMic.betweenRounds',
      control: 'none',
    },
    {
      name: 'retell listen locked',
      input: baseInput({
        activeMode: 'retell',
        retellState: {
          phase: 'listen_story',
          isSpeakingRetell: false,
        } as MicUiInput['retellState'],
      }),
      kind: 'locked',
      labelKey: 'stageMic.retellListening',
      control: 'none',
    },
  ])('$name', ({ input, kind, labelKey, control }) => {
    const ui = selectMicUiState(input);
    expect(ui.kind).toBe(kind);
    expect(ui.labelKey).toBe(labelKey);
    expect(ui.control).toBe(control);
  });

  it('retell qa + hands-free: hold-to-speak is possible and holding opens the real gate', () => {
    const input = baseInput({
      activeMode: 'retell',
      micMode: 'hands_free',
      retellState: { phase: 'qa', isSpeakingRetell: false } as MicUiInput['retellState'],
    });
    const ui = selectMicUiState(input);
    expect(ui.interactive).toBe(true);
    expect(ui.canHoldToSpeak).toBe(true);
    const pressed = selectMicUiState({ ...input, isPttPressed: true });
    expect(pressed.micGateOpen).toBe(true);
  });

  it('exam auto speak is a non-interactive recording state, not a disabled lock', () => {
    const ui = selectMicUiState(
      baseInput({ activeMode: 'exam_sim', examState: makeExamState('speak') }),
    );
    expect(ui.interactive).toBe(false);
    expect(ui.isRecording).toBe(true);
    expect(ui.showLock).toBe(false);
    expect(ui.subLabelKey).toBe('stageMic.examRecordingSub');
  });

  it('AI speaking hands-free is not shown as recording and has no "đang bật" sub label', () => {
    const ui = selectMicUiState(baseInput({ readySubState: 'AiSpeaking' }));
    expect(ui.isRecording).toBe(false);
    expect(ui.subLabelKey).not.toBe('components.micPttControl.handsFreeActive');
    expect(ui.canTapToSpeak).toBe(false);
  });
});

describe('turn owner, icon and display-only states (WP-2.1, UX-BM-01, UX-STG-01)', () => {
  it('WaitingAI is a display-only waiting_ai state owned by the AI that never changes the gate', () => {
    const waiting = selectMicUiState(baseInput({ readySubState: 'WaitingAI' }));
    const listening = selectMicUiState(baseInput());
    expect(waiting.kind).toBe('waiting_ai');
    expect(waiting.turnOwner).toBe('ai');
    expect(waiting.micGateOpen).toBe(listening.micGateOpen);
    expect(waiting.interactive).toBe(listening.interactive);
    expect(waiting.canTapToSpeak).toBe(listening.canTapToSpeak);
    expect(waiting.pillKey).toBe('uxMic.pill.waitingAi');
  });

  it('SilenceNudge is shown as waiting_ai too', () => {
    expect(selectMicUiState(baseInput({ readySubState: 'SilenceNudge' })).kind).toBe('waiting_ai');
  });

  it('AiSpeaking whose audio already drained but whose turn is not complete is ai_finishing', () => {
    const ui = selectMicUiState(baseInput({ readySubState: 'AiSpeaking', aiFinishing: true }));
    expect(ui.kind).toBe('ai_finishing');
    expect(ui.turnOwner).toBe('ai');
    expect(ui.micGateOpen).toBe(false);
    expect(ui.pillKey).toBe('uxMic.pill.aiFinishing');
  });

  it('a stale aiFinishing flag is ignored outside AiSpeaking', () => {
    const ui = selectMicUiState(baseInput({ readySubState: 'Listening', aiFinishing: true }));
    expect(ui.kind).toBe('listening');
  });

  it('hands-free AiSpeaking can be barged in on; PTT, exam and paused states cannot', () => {
    expect(selectMicUiState(baseInput({ readySubState: 'AiSpeaking' })).canBargeIn).toBe(true);
    expect(
      selectMicUiState(baseInput({ readySubState: 'AiSpeaking', aiFinishing: true })).canBargeIn,
    ).toBe(true);
    expect(selectMicUiState(baseInput({ micMode: 'push_to_talk' })).canBargeIn).toBe(false);
    expect(
      selectMicUiState(baseInput({ readySubState: 'AiSpeaking', isMicPaused: true })).canBargeIn,
    ).toBe(false);
    expect(selectMicUiState(baseInput()).canBargeIn).toBe(false);
  });

  it.each([
    ['listening', baseInput(), 'user', 'mic'],
    ['user speaking', baseInput({ readySubState: 'UserSpeaking' }), 'user', 'mic'],
    ['AI speaking', baseInput({ readySubState: 'AiSpeaking' }), 'ai', 'mic_off'],
    ['paused', baseInput({ isMicPaused: true }), 'system', 'mic_off'],
    ['PTT idle', baseInput({ micMode: 'push_to_talk' }), 'user', 'mic'],
    ['connecting', baseInput({ sessionState: 'Connecting' }), 'system', 'link'],
    ['reconnecting', baseInput({ sessionState: 'Reconnecting' }), 'system', 'link'],
    ['error', baseInput({ sessionState: 'ErrorFallback' }), 'system', 'lock'],
  ] as const)(
    '%s exposes turnOwner and a shape icon (not colour only)',
    (_n, input, owner, icon) => {
      const ui = selectMicUiState(input);
      expect(ui.turnOwner).toBe(owner);
      expect(ui.icon).toBe(icon);
      expect(ui.pillKey).toMatch(/^uxMic\.pill\./);
    },
  );

  it('every pill key resolves to real Vietnamese copy', async () => {
    const { t } = await import('../../src/locales');
    const kinds = [
      baseInput(),
      baseInput({ readySubState: 'UserSpeaking' }),
      baseInput({ readySubState: 'AiSpeaking' }),
      baseInput({ readySubState: 'WaitingAI' }),
      baseInput({ isMicPaused: true }),
      baseInput({ micMode: 'push_to_talk' }),
      baseInput({ sessionState: 'Connecting' }),
      baseInput({ sessionState: 'ErrorFallback' }),
      baseInput({ sessionState: 'Idle' }),
      baseInput({ activeMode: 'exam_sim', examState: makeExamState('prep') }),
      baseInput({ activeMode: 'exam_sim', examState: makeExamState('speak') }),
      baseInput({ activeMode: 'shadowing', shadowingPhase: 'ShadowingModel' }),
    ];
    for (const input of kinds) {
      const ui = selectMicUiState(input);
      expect(t(ui.pillKey), ui.pillKey).not.toBe(ui.pillKey);
    }
  });
});
