import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import { LanguageRegistry } from '../../src/core/languages/LanguageRegistry';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ExamPack,
  MistakeEntry,
  ScenarioPack,
  TurnRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import {
  resetSessionStoreForTesting,
  useSessionStore,
  type ExamRuntimeState,
} from '../../src/state/sessionStore';
import { ConfirmEndExamModal } from '../../src/ui/components/ConfirmEndExamModal';
import { ExamControlHeader } from '../../src/ui/components/ExamControlHeader';
import { HintRescueSheet } from '../../src/ui/components/HintRescueSheet';
import { MicPttControl } from '../../src/ui/components/MicPttControl';
import { Scratchpad } from '../../src/ui/components/Scratchpad';
import { SilenceNudgeBanner } from '../../src/ui/components/SilenceNudgeBanner';
import { TpmGuardMeter } from '../../src/ui/components/TpmGuardMeter';
import { TranscriptPane } from '../../src/ui/components/TranscriptPane';
import { WaveformStage } from '../../src/ui/components/WaveformStage';
import { WordLookupModal } from '../../src/ui/components/WordLookupModal';
import { StageScreen } from '../../src/ui/screens/StageScreen';
import { App } from '../../src/App';

function makeEnScenario(): ScenarioPack {
  return {
    id: 'en-ev-coffee',
    language: 'en',
    track: 'everyday',
    minBand: 'A2',
    maxBand: 'B2',
    titleVi: 'Gọi đồ uống tại quán cà phê',
    aiPersona: 'Friendly barista',
    openingPrompt: 'Good morning! What can I get for you?',
    objectiveChecklist: ['Order a drink'],
    warmupPhrases: [
      {
        phrase: 'oat milk',
        phonetics: '/oʊt mɪlk/',
        meaningVi: 'sữa yến mạch',
        example: 'Could I have oat milk in my latte?',
      },
      {
        phrase: 'iced',
        phonetics: '/aɪst/',
        meaningVi: 'có đá',
        example: 'Yes please iced latte.',
      },
    ],
    templates: [{ pattern: 'Could I get a ...', hintVi: 'Gọi đồ uống lịch sự' }],
    staticHints: ['Mention hot or iced', 'Ask for less sugar'],
  };
}

function makeToeicExamPack(): ExamPack {
  return {
    id: 'toeic-speaking-01',
    examType: 'toeic_speaking',
    language: 'en',
    titleVi: 'Đề thi thử TOEIC Speaking 01',
    questions: [
      {
        qNum: 3,
        partId: 'picture',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        prepSeconds: 45,
        speakSeconds: 30,
        hasScratchpad: true,
        imageAssetPath: '/packs/images/toeic-q3.webp',
        promptText: 'Describe the picture on your screen.',
      },
      {
        qNum: 8,
        partId: 'info',
        turnControlMode: 'locked_timer',
        promptSource: 'ai_live',
        infoReadingSeconds: 45,
        prepSeconds: 3,
        speakSeconds: 15,
        hasScratchpad: true,
        promptText: 'Where is the summit being held?',
        infoCard: {
          title: 'Northside Product Design Summit',
          subtitle: 'October 14 • Harborview Convention Center',
          rows: [
            {
              time: '08:30 AM – 09:15 AM',
              label: 'Badge Pickup & Coffee',
              note: 'Main Lobby Desk',
            },
            {
              time: '09:15 AM – 10:15 AM',
              label: 'Opening Keynote',
              note: 'Hall B',
            },
          ],
        },
      },
    ],
  };
}

function makeTurns(): TurnRecord[] {
  return [
    {
      id: 'turn-ai-1',
      speaker: 'ai',
      text: 'Would you like oat milk today?',
      durationSec: 2.1,
      hasAudioClip: false,
      timestampMs: 1_000,
    },
    {
      id: 'turn-user-1',
      speaker: 'user',
      text: 'Yes please iced latte',
      durationSec: 1.8,
      hasAudioClip: true,
      timestampMs: 2_000,
    },
  ];
}

function makeStubAdapters(overrides: Partial<PlatformAdapters> = {}): PlatformAdapters {
  return {
    target: 'web',
    audio: {
      requestPermission: vi.fn(async () => true),
      initOnUserGesture: vi.fn(async () => undefined),
      startCapture: vi.fn(async () => undefined),
      stopCapture: vi.fn(async () => undefined),
      setMicGate: vi.fn(),
      isMicGateOpen: vi.fn(() => false),
      enqueuePlaybackPcm24k: vi.fn(),
      playStaticAudioUrl: vi.fn(async () => undefined),
      playWavBytes: vi.fn(async () => undefined),
      playPcm24kChunks: vi.fn(async () => undefined),
      flushPlayback: vi.fn(),
      setPlaybackRate: vi.fn(),
      isPlaying: vi.fn(() => false),
      getSampleRate: vi.fn(() => 16000),
      onPlaybackDrained: vi.fn(() => () => undefined),
      onInterruption: vi.fn(() => () => undefined),
      onRouteChange: vi.fn(() => () => undefined),
      onError: vi.fn(() => () => undefined),
      dispose: vi.fn(async () => undefined),
    },
    localDb: {
      open: vi.fn(async () => ({ mode: 'normal' as const })),
      getSettings: vi.fn(),
      saveSettings: vi.fn(async () => undefined),
      saveSessionWithAudio: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
      listSessions: vi.fn(async () => []),
      getAudioBlob: vi.fn(async () => null),
      enforceAudioFifo: vi.fn(async () => ({ evictedCount: 0, freedBytes: 0 })),
      listMistakes: vi.fn(async () => []),
      upsertMistakes: vi.fn(async () => undefined),
      listPhrasebook: vi.fn(async () => []),
      savePhrase: vi.fn(async () => undefined),
      listCustomScenarios: vi.fn(async () => []),
      saveCustomScenario: vi.fn(async () => undefined),
      importBackupSnapshot: vi.fn(async () => undefined),
      getChangesSince: vi.fn(async () => []),
      applySyncBatch: vi.fn(async () => ({ appliedCount: 0, lwwConflicts: 0 })),
    },
    keyStorage: {
      saveKey: vi.fn(async () => undefined),
      getActiveKey: vi.fn(async () => ({
        profile: {
          id: 'key-1',
          label: 'Test Key',
          apiKey: '',
          isActive: true,
          discoveredLiveModels: ['gemini-2.5-flash-native-audio-preview-09-2025'],
          discoveredEvalModels: ['gemini-2.5-flash'],
          updatedAt: 1,
        },
        rawApiKey: 'AIzaSyTEST_MOCK_KEY_STAGE',
      })),
      listKeys: vi.fn(async () => []),
      setActiveKey: vi.fn(async () => undefined),
      deleteKey: vi.fn(async () => undefined),
      exportRawKeys: vi.fn(async () => []),
      importRawKeys: vi.fn(async () => undefined),
      saveLocalSecret: vi.fn(async () => undefined),
      getLocalSecret: vi.fn(async () => null),
      deleteLocalSecret: vi.fn(async () => undefined),
    },
    cloudSync: {
      syncDelta: vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 })),
      testConnection: vi.fn(async () => ({ ok: true })),
      getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
    },
    ...overrides,
  };
}

describe('Task 5 UI: StageScreen & Speaking / Exam Sim Components', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      adapters: makeStubAdapters(),
      isSecureContext: true,
      activeScreen: 'stage',
    });
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeLanguage: 'en',
      activeTrack: 'everyday',
      activeMode: 'roleplay',
      activeTargetBand: 'B1',
      activeScenario: makeEnScenario(),
      turns: makeTurns(),
      transcriptLevel: 2,
      tpmTokens: 12000,
      tpmLimit: 65000,
      tpmWarning: false,
      activeSpeakingSec: 42,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('useStageShortcuts & StageScreen keyboard handling (SPEC-UX-01 §5, TC-27)', () => {
    it('fires H, R, T, Space (PTT hold/release), and Esc when focus is not in editable input', () => {
      const setPttPressed = vi.fn();
      const requestSlowRepeat = vi.fn();
      const cycleTranscriptLevel = vi.fn(async () => undefined);
      const endSession = vi.fn(async () => undefined);

      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        setPttPressed,
        requestSlowRepeat,
        cycleTranscriptLevel,
        endSession,
      });

      render(<StageScreen />);

      // Space press + repeat + release
      const downEvt = new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(downEvt);
      expect(downEvt.defaultPrevented).toBe(true);
      expect(setPttPressed).toHaveBeenCalledWith(true);

      window.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true, bubbles: true }),
      );
      expect(setPttPressed).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ', bubbles: true }));
      expect(setPttPressed).toHaveBeenCalledWith(false);

      // H toggles HintRescueSheet
      fireEvent.keyDown(window, { key: 'h' });
      expect(screen.getByText(/Mention hot or iced/i)).toBeInTheDocument();

      // Esc closes open HintRescueSheet first instead of ending session
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByText(/Mention hot or iced/i)).not.toBeInTheDocument();
      expect(endSession).not.toHaveBeenCalled();

      // R triggers Slow Repeat outside exam_sim
      fireEvent.keyDown(window, { key: 'r' });
      expect(requestSlowRepeat).toHaveBeenCalledTimes(1);

      // T cycles transcript level
      fireEvent.keyDown(window, { key: 't' });
      expect(cycleTranscriptLevel).toHaveBeenCalledTimes(1);

      // Esc with no open modal asks first (UX-STG-10); confirming ends the roleplay session
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(endSession).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('end-session-confirm-btn'));
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('supports Space A11y Tap-to-Toggle PTT and Hands-Free pause/resume', () => {
      const toggleA11yPtt = vi.fn();
      const toggleHandsFreePause = vi.fn();

      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: true,
        toggleA11yPtt,
        toggleHandsFreePause,
      });

      render(<StageScreen />);

      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(toggleA11yPtt).toHaveBeenCalledTimes(1);

      act(() => {
        useSessionStore.setState({ micMode: 'hands_free', a11yTapToTogglePtt: false });
      });

      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);
    });

    it('strictly ignores Space, H, R, T, and non-modal Esc when Scratchpad/TEXTAREA is focused, but allows Esc to close an open modal', async () => {
      const setPttPressed = vi.fn();
      const requestSlowRepeat = vi.fn();
      const cycleTranscriptLevel = vi.fn(async () => undefined);
      const endSession = vi.fn(async () => undefined);
      const exam = makeToeicExamPack();

      useSessionStore.setState({
        activeMode: 'exam_sim',
        micMode: 'push_to_talk',
        readySubState: 'ExamPrep',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 25,
          scratchpadByQNum: { 3: '' },
          announcementText: '',
        },
        setPttPressed,
        requestSlowRepeat,
        cycleTranscriptLevel,
        endSession,
      });

      render(<StageScreen />);

      const textarea = await screen.findByPlaceholderText(/Ghi nhanh 3–4 từ khóa/i);
      textarea.focus();
      expect(document.activeElement).toBe(textarea);

      fireEvent.keyDown(textarea, { code: 'Space', key: ' ' });
      fireEvent.keyDown(textarea, { key: 'h' });
      fireEvent.keyDown(textarea, { key: 'r' });
      fireEvent.keyDown(textarea, { key: 't' });
      fireEvent.keyDown(textarea, { key: 'Escape' });

      expect(setPttPressed).not.toHaveBeenCalled();
      expect(requestSlowRepeat).not.toHaveBeenCalled();
      expect(cycleTranscriptLevel).not.toHaveBeenCalled();
      expect(endSession).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Open HintRescueSheet via button, re-focus textarea, and press Esc -> closes sheet
      fireEvent.click(screen.getByRole('button', { name: /Mở gợi ý \(H\)/i }));
      expect(screen.getByText(/Mention hot or iced/i)).toBeInTheDocument();
      textarea.focus();
      fireEvent.keyDown(textarea, { key: 'Escape' });
      expect(screen.queryByText(/Mention hot or iced/i)).not.toBeInTheDocument();
    });

    it('suppresses shortcuts in INPUT & [contenteditable], closes WordLookupModal on Esc, and navigates to debrief when sessionState === Debrief', async () => {
      const setPttPressed = vi.fn();
      const setActiveScreen = vi.fn();
      useAppStore.setState({ setActiveScreen });
      useSessionStore.setState({
        micMode: 'push_to_talk',
        transcriptLevel: 3,
        setPttPressed,
      });

      const { rerender } = render(
        <div>
          <input aria-label="extra-input" />
          <div contentEditable="true" data-testid="editable-div" tabIndex={0} />
          <StageScreen />
        </div>,
      );

      const input = screen.getByLabelText('extra-input');
      input.focus();
      fireEvent.keyDown(input, { code: 'Space', key: ' ' });
      expect(setPttPressed).not.toHaveBeenCalled();

      const editableDiv = screen.getByTestId('editable-div');
      editableDiv.focus();
      fireEvent.keyDown(editableDiv, { code: 'Space', key: ' ' });
      expect(setPttPressed).not.toHaveBeenCalled();

      // Click word token in TranscriptPane -> opens WordLookupModal -> Esc closes it
      const tokBtn = screen.getAllByRole('button', { name: 'iced' })[0];
      tokBtn.focus();
      fireEvent.click(tokBtn);
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toHaveTextContent(/có đá/i);
      });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Transition to Debrief updates appStore activeScreen
      act(() => {
        useSessionStore.setState({ sessionState: 'Debrief' });
      });
      rerender(
        <div>
          <input aria-label="extra-input" />
          <div contentEditable="true" data-testid="editable-div" tabIndex={0} />
          <StageScreen />
        </div>,
      );
      expect(setActiveScreen).toHaveBeenCalledWith('debrief');
    });

    it('opens ConfirmEndExamModal on Esc when exam_sim is incomplete and guards R in exam_sim', () => {
      const requestSlowRepeat = vi.fn();
      const endSession = vi.fn(async () => undefined);
      const exam = makeToeicExamPack();

      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'ExamPrep',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 20,
          scratchpadByQNum: {},
          announcementText: '',
        },
        requestSlowRepeat,
        endSession,
      });

      render(<StageScreen />);

      fireEvent.keyDown(window, { key: 'r' });
      expect(requestSlowRepeat).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'Escape' });
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent(/Xác nhận nộp bài thi sớm/i);
      expect(endSession).not.toHaveBeenCalled();

      fireEvent.click(within(dialog).getByRole('button', { name: /Xác nhận chấm phần đã làm/i }));
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('suppresses Space/H/R/T without preventDefault on Space when WordLookupModal or ConfirmEndExamModal is open, and closes dialog on Esc', async () => {
      const setPttPressed = vi.fn();
      const requestSlowRepeat = vi.fn();
      const cycleTranscriptLevel = vi.fn(async () => undefined);
      const endSession = vi.fn(async () => undefined);

      useSessionStore.setState({
        micMode: 'push_to_talk',
        transcriptLevel: 3,
        setPttPressed,
        requestSlowRepeat,
        cycleTranscriptLevel,
        endSession,
      });

      render(<StageScreen />);

      // Open WordLookupModal by clicking a word token
      const wordBtn = screen.getAllByRole('button', { name: 'oat' })[0];
      wordBtn.focus();
      fireEvent.click(wordBtn);
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
      });

      const spaceDuringLookup = new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(spaceDuringLookup);
      expect(spaceDuringLookup.defaultPrevented).toBe(false);

      fireEvent.keyDown(window, { key: 'h' });
      fireEvent.keyDown(window, { key: 'r' });
      fireEvent.keyDown(window, { key: 't' });

      expect(setPttPressed).not.toHaveBeenCalled();
      expect(requestSlowRepeat).not.toHaveBeenCalled();
      expect(cycleTranscriptLevel).not.toHaveBeenCalled();
      expect(screen.queryByText(/Mention hot or iced/i)).not.toBeInTheDocument();

      // Esc closes WordLookupModal first
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(endSession).not.toHaveBeenCalled();

      // Switch to incomplete exam_sim and open ConfirmEndExamModal
      const exam = makeToeicExamPack();
      act(() => {
        useSessionStore.setState({
          activeMode: 'exam_sim',
          readySubState: 'ExamPrep',
          examState: {
            examId: exam.id,
            titleVi: exam.titleVi,
            questions: exam.questions,
            questionIndex: 0,
            phase: 'prep',
            remainingSec: 15,
            scratchpadByQNum: {},
            announcementText: '',
          },
        });
      });

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByRole('alertdialog')).toHaveTextContent(/Xác nhận nộp bài thi sớm/i);

      const spaceDuringConfirm = new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(spaceDuringConfirm);
      expect(spaceDuringConfirm.defaultPrevented).toBe(false);
      fireEvent.keyDown(window, { key: 'h' });
      fireEvent.keyDown(window, { key: 'r' });
      fireEvent.keyDown(window, { key: 't' });

      expect(setPttPressed).not.toHaveBeenCalled();
      expect(requestSlowRepeat).not.toHaveBeenCalled();
      expect(cycleTranscriptLevel).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(endSession).not.toHaveBeenCalled();
    });

    it('releases PTT on window blur, document visibilitychange hidden, and Space keyup even if focus shifted mid-hold', () => {
      const setPttPressed = vi.fn((pressed: boolean) => {
        useSessionStore.setState({ isPttPressed: pressed });
      });
      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        isPttPressed: false,
        setPttPressed,
      });

      render(
        <div>
          <input aria-label="mid-hold-input" />
          <StageScreen />
        </div>,
      );

      // Hold Space -> focus shifts into input -> Space keyup still releases PTT
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(useSessionStore.getState().isPttPressed).toBe(true);
      const midHoldInput = screen.getByLabelText('mid-hold-input');
      midHoldInput.focus();
      fireEvent.keyUp(window, { code: 'Space', key: ' ' });
      expect(setPttPressed).toHaveBeenLastCalledWith(false);
      expect(useSessionStore.getState().isPttPressed).toBe(false);
      midHoldInput.blur();

      // Window blur releases PTT
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(useSessionStore.getState().isPttPressed).toBe(true);
      fireEvent.blur(window);
      expect(setPttPressed).toHaveBeenLastCalledWith(false);
      expect(useSessionStore.getState().isPttPressed).toBe(false);

      // Document visibilitychange to hidden releases PTT
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(useSessionStore.getState().isPttPressed).toBe(true);
      const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(setPttPressed).toHaveBeenLastCalledWith(false);
      expect(useSessionStore.getState().isPttPressed).toBe(false);
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
      }
    });

    it('disables manual Space PTT/toggle during exam_sim speak phase', () => {
      const setPttPressed = vi.fn();
      const toggleA11yPtt = vi.fn();
      const toggleHandsFreePause = vi.fn();
      const exam = makeToeicExamPack();

      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'UserSpeaking',
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'speak',
          remainingSec: 25,
          scratchpadByQNum: {},
          announcementText: '',
        },
        setPttPressed,
        toggleA11yPtt,
        toggleHandsFreePause,
      });

      render(<StageScreen />);
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(setPttPressed).not.toHaveBeenCalled();

      act(() => {
        useSessionStore.setState({ a11yTapToTogglePtt: true });
      });
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(toggleA11yPtt).not.toHaveBeenCalled();

      act(() => {
        useSessionStore.setState({ micMode: 'hands_free', a11yTapToTogglePtt: false });
      });
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      expect(toggleHandsFreePause).not.toHaveBeenCalled();
    });

    it('does not open ConfirmEndExamModal during Evaluating or ErrorFallback in exam_sim and Escape in ErrorFallback returns home', () => {
      const endSession = vi.fn(async () => undefined);
      const resetToIdle = vi.fn();
      const setActiveScreen = vi.fn();
      const exam = makeToeicExamPack();

      useAppStore.setState({ setActiveScreen });
      useSessionStore.setState({
        sessionState: 'Evaluating',
        activeMode: 'exam_sim',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 20,
          scratchpadByQNum: {},
          announcementText: '',
        },
        endSession,
        resetToIdle,
      });

      const { rerender } = render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(endSession).toHaveBeenCalledTimes(1);

      act(() => {
        useSessionStore.setState({ sessionState: 'ErrorFallback' });
      });
      rerender(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(resetToIdle).toHaveBeenCalledTimes(1);
      expect(setActiveScreen).toHaveBeenCalledWith('home');
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('exempts interactive non-mic buttons from Space interception and renders mobile thumb-zone layout + inline Ready errors', () => {
      const setPttPressed = vi.fn();
      const clearError = vi.fn();
      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        setPttPressed,
        clearError,
        error: createAppError('LL-AUD-304'),
      });

      const { container } = render(<StageScreen />);

      // Main sr-only h1, in-flow mic dock (no fixed bottom overlay), TranscriptPane first on phones, last on lg
      expect(
        screen.getByRole('heading', { level: 1, name: /Hội thoại trực tiếp/i }),
      ).toBeInTheDocument();
      const mainEl = container.querySelector('main');
      expect(mainEl?.className).not.toContain('pb-52');
      expect(container.querySelector('.max-lg\\:order-2.lg\\:order-last')).not.toBeNull();
      expect(container.querySelector('.fixed.inset-x-0.bottom-0')).toBeNull();
      const micDock = screen.getByTestId('stage-mic-dock');
      expect(within(micDock).getByTestId('mic-ptt-button')).toBeInTheDocument();

      // Inline Ready non-fatal error LL-AUD-304 & dismiss
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/LL-AUD-304/);
      fireEvent.click(screen.getByRole('button', { name: /Đóng thông báo/i }));
      expect(clearError).toHaveBeenCalledTimes(1);

      // Space on non-mic button (Hint button) must NOT trigger PTT or preventDefault
      const hintBtn = screen.getAllByRole('button', { name: /Mở gợi ý/i })[0]!;
      hintBtn.focus();
      const spaceOnHint = new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(spaceOnHint);
      expect(spaceOnHint.defaultPrevented).toBe(false);
      expect(setPttPressed).not.toHaveBeenCalled();

      // Space on MicPttControl button DOES trigger PTT
      const micBtn = screen.getByTestId('mic-ptt-button');
      micBtn.focus();
      const spaceOnMic = new KeyboardEvent('keydown', {
        code: 'Space',
        key: ' ',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(spaceOnMic);
      expect(spaceOnMic.defaultPrevented).toBe(true);
      expect(setPttPressed).toHaveBeenCalledWith(true);
    });
  });

  describe('MicPttControl (TC-09, TC-10, TC-27)', () => {
    it('enforces >= 64x64px touch target and handles PTT pointer hold + navigator.vibrate(15)', () => {
      const setPttPressed = vi.fn();
      const vibrateMock = vi.fn(() => true);
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        writable: true,
        value: vibrateMock,
      });

      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        setPttPressed,
      });

      render(<MicPttControl />);
      const btn = screen.getByTestId('mic-ptt-button');
      expect(btn.className).toMatch(/min-w-16/);
      expect(btn.className).toMatch(/min-h-16/);

      fireEvent.pointerDown(btn);
      expect(vibrateMock).toHaveBeenCalledWith(15);
      expect(setPttPressed).toHaveBeenCalledWith(true);

      fireEvent.pointerUp(btn);
      expect(setPttPressed).toHaveBeenCalledWith(false);
    });

    it('supports A11y Tap-to-Toggle PTT (TC-09) and Hands-Free pause/resume (TC-10)', () => {
      const toggleA11yPtt = vi.fn();
      const toggleHandsFreePause = vi.fn();

      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: true,
        toggleA11yPtt,
        toggleHandsFreePause,
      });

      const { rerender } = render(<MicPttControl />);
      fireEvent.click(screen.getByTestId('mic-ptt-button'));
      expect(toggleA11yPtt).toHaveBeenCalledTimes(1);

      act(() => {
        useSessionStore.setState({
          micMode: 'hands_free',
          a11yTapToTogglePtt: false,
          isMicPaused: false,
        });
      });
      rerender(<MicPttControl />);
      fireEvent.click(screen.getByTestId('mic-ptt-button'));
      expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);
    });

    it('is hard-disabled during ExamPrep/ReadingPrompt/Connecting/ErrorFallback and shows LL-AUD-302 / LL-AUD-303 guidance', () => {
      const exam = makeToeicExamPack();
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'ExamPrep',
        activeMode: 'exam_sim',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 30,
          scratchpadByQNum: {},
          announcementText: '',
        },
        error: createAppError('LL-AUD-302'),
      });

      const { rerender } = render(<MicPttControl />);
      expect(screen.getByTestId('mic-ptt-button')).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-AUD-302/);
      expect(screen.getByRole('alert')).toHaveTextContent(/cấp quyền/i);

      act(() => {
        useSessionStore.setState({
          sessionState: 'Connecting',
          error: createAppError('LL-AUD-303'),
        });
      });
      rerender(<MicPttControl />);
      expect(screen.getByTestId('mic-ptt-button')).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-AUD-303/);
      expect(screen.getByRole('alert')).toHaveTextContent(/Không tìm thấy/i);
    });

    it('captures pointer on Hold-PTT pointerDown and releases on lostpointercapture, pointercancel, and window blur', () => {
      const setPttPressed = vi.fn();
      useSessionStore.setState({
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        isPttPressed: false,
        setPttPressed,
      });

      render(<MicPttControl />);
      const btn = screen.getByTestId('mic-ptt-button');
      const setPointerCapture = vi.fn();
      Object.defineProperty(btn, 'setPointerCapture', {
        configurable: true,
        value: setPointerCapture,
      });

      // pointerDown captures pointerId -> lostpointercapture releases PTT
      fireEvent(btn, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerId: 7 }));
      expect(setPointerCapture).toHaveBeenCalledWith(7);
      expect(setPttPressed).toHaveBeenCalledWith(true);

      fireEvent(
        btn,
        Object.assign(new Event('lostpointercapture', { bubbles: true }), { pointerId: 7 }),
      );
      expect(setPttPressed).toHaveBeenCalledWith(false);

      // pointerDown -> window blur releases PTT
      setPttPressed.mockClear();
      fireEvent(btn, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerId: 8 }));
      expect(setPttPressed).toHaveBeenCalledWith(true);
      fireEvent.blur(window);
      expect(setPttPressed).toHaveBeenCalledWith(false);

      // pointerDown -> pointerCancel releases PTT
      setPttPressed.mockClear();
      fireEvent(btn, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerId: 9 }));
      expect(setPttPressed).toHaveBeenCalledWith(true);
      fireEvent(
        btn,
        Object.assign(new Event('pointercancel', { bubbles: true }), { pointerId: 9 }),
      );
      expect(setPttPressed).toHaveBeenCalledWith(false);
    });

    it('shows distinct auto-exam locked label during exam_sim speak phase instead of hold/pause labels', () => {
      const exam = makeToeicExamPack();
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'ReadingPrompt',
        activeMode: 'exam_sim',
        micMode: 'push_to_talk',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'reading',
          remainingSec: 0,
          scratchpadByQNum: {},
          announcementText: '',
        },
      });

      const { rerender } = render(<MicPttControl />);
      expect(screen.getByTestId('mic-ptt-button')).toBeDisabled();
      expect(screen.getByText(/Micro tạm khóa trong pha đọc đề/i)).toBeInTheDocument();

      act(() => {
        useSessionStore.setState({
          readySubState: 'UserSpeaking',
          examState: {
            ...useSessionStore.getState().examState!,
            phase: 'speak',
            remainingSec: 25,
          },
        });
      });
      rerender(<MicPttControl />);
      const btn = screen.getByTestId('mic-ptt-button');
      expect(btn).toBeDisabled();
      expect(btn).toHaveAttribute('aria-label', expect.stringMatching(/Đang ghi bài thi/i));
      expect(screen.getByText(/Đang ghi bài thi/i)).toBeInTheDocument();
      expect(screen.queryByText(/Giữ SPACE/i)).not.toBeInTheDocument();
    });
  });

  describe('Stage mobile layout: mic dock & exam-first order (HF-05, HF-06)', () => {
    it('lays the phone Stage out as one flat page: mic dock in the flow right after the transcript (UX-1.8)', () => {
      render(<StageScreen />);
      const main = document.querySelector('main')!;
      // No fixed-height viewport or inner scroll box on phones: the page scrolls as a whole.
      expect(main.className).not.toContain('max-lg:h-[calc(100dvh-4rem)]');
      expect(main.className).not.toContain('max-lg:overflow-hidden');
      expect(main.className).toContain('safe-area-inset-bottom');

      const scroll = screen.getByTestId('stage-scroll-region');
      expect(scroll.className).toContain('max-lg:contents');
      expect(scroll.className).not.toContain('max-lg:overflow-y-auto');

      const transcript = screen.getByTestId('stage-transcript-region');
      const dock = screen.getByTestId('stage-mic-dock');
      expect(scroll.contains(dock)).toBe(false);
      expect(
        transcript.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(dock.className).toContain('max-lg:order-3');
      // Goals and hints come after the mic on phones, so scrolling never hides the mic behind them.
      expect(screen.getByTestId('stage-support-panels').className).toContain('max-lg:order-5');
      expect(transcript.className).toContain('max-lg:order-2');
      // Flat: no pinned bar look on phones (border, surface and shadow only from lg).
      expect(dock.className).not.toMatch(/(^|\s)(fixed|sticky|border-t-2|-mx-4)(\s|$)/);
      expect(within(dock).getByTestId('mic-ptt-button')).toBeInTheDocument();
    });

    it('restores Chậm (R) and Phụ đề (T) one-tap buttons in the mobile dock', () => {
      const requestSlowRepeat = vi.fn();
      const cycleTranscriptLevel = vi.fn(async () => undefined);
      useSessionStore.setState({ requestSlowRepeat, cycleTranscriptLevel });
      render(<StageScreen />);
      const dock = screen.getByTestId('stage-mic-dock');

      fireEvent.click(within(dock).getByRole('button', { name: /R: Nói lại chậm hơn/i }));
      expect(requestSlowRepeat).toHaveBeenCalledTimes(1);
      expect(within(dock).getByText('Chậm')).toBeInTheDocument();

      const subtitles = within(dock).getByRole('button', { name: /T: Đổi mức hiển thị chữ/i });
      expect(subtitles.className).toContain('lg:hidden');
      fireEvent.click(subtitles);
      expect(cycleTranscriptLevel).toHaveBeenCalledTimes(1);
    });

    it('exam_sim on mobile puts ExamControlHeader before a shorter transcript (no order-first)', async () => {
      const exam = makeToeicExamPack();
      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'ExamPrep',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 30,
          scratchpadByQNum: {},
          announcementText: '',
        } as ExamRuntimeState,
      });
      render(<StageScreen />);
      const transcript = screen.getByTestId('stage-transcript-region');
      expect(transcript.className).not.toContain('order-first');
      // Exam panel first, then the transcript, then the mic (flat phone page, UX-1.8).
      expect(transcript.className).toContain('max-lg:order-3');
      expect(screen.getByTestId('stage-mic-dock').className).toContain('max-lg:order-4');
      expect(screen.getByTestId('stage-mode-panels').className).toContain('max-lg:order-2');
      expect(transcript.className).not.toContain('max-lg:h-[clamp(10rem,32dvh,22rem)]');
      expect(transcript.className).toContain('max-lg:h-[clamp(8rem,24dvh,14rem)]');

      const header = await screen.findByTestId('exam-countdown-timer');
      expect(
        header.compareDocumentPosition(transcript) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      // Exam mode: Chậm (R) is not offered, Phụ đề (T) still is
      const dock = screen.getByTestId('stage-mic-dock');
      expect(within(dock).queryByText('Chậm')).toBeNull();
      expect(within(dock).getByText('Phụ đề')).toBeInTheDocument();
    });

    it('non-exam modes keep the transcript first on mobile', () => {
      render(<StageScreen />);
      const transcript = screen.getByTestId('stage-transcript-region');
      expect(transcript.className).toContain('max-lg:order-2');
      // A definite height: `max-height` collapsed the pane to 0px on phones and hid the transcript.
      expect(transcript.className).toContain('max-lg:h-[clamp(10rem,32dvh,22rem)]');
      expect(transcript.className).not.toContain('max-h-');
    });
  });

  describe('WaveformStage', () => {
    it('renders Connecting, UserSpeaking rms bars, AiSpeaking, Reconnecting, and ErrorFallback actions', () => {
      const reconnectSession = vi.fn(async () => undefined);
      const resetToIdle = vi.fn();
      const setActiveScreen = vi.fn();
      useAppStore.setState({ setActiveScreen });
      useSessionStore.setState({
        sessionState: 'Connecting',
        reconnectSession,
        resetToIdle,
      });

      const { rerender } = render(<WaveformStage />);
      expect(screen.getByText(/Đang kết nối Gemini Live/i)).toBeInTheDocument();

      act(() => {
        useSessionStore.setState({
          sessionState: 'Ready',
          readySubState: 'UserSpeaking',
          rmsEnergy: 0.4,
        });
      });
      rerender(<WaveformStage />);
      expect(screen.getByText(/Bạn đang nói/i)).toBeInTheDocument();
      expect(screen.getAllByTestId('waveform-bar').length).toBeGreaterThanOrEqual(5);

      act(() => {
        useSessionStore.setState({
          sessionState: 'Reconnecting',
          resumptionHandle: 'handle-xyz',
        });
      });
      rerender(<WaveformStage />);
      expect(screen.getByText(/làm mới kết nối/i)).toBeInTheDocument();

      act(() => {
        useSessionStore.setState({
          sessionState: 'ErrorFallback',
          error: createAppError('LL-NET-202'),
        });
      });
      rerender(<WaveformStage />);
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-NET-202/);
      fireEvent.click(screen.getByRole('button', { name: /Nối lại/i }));
      expect(reconnectSession).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ/i }));
      expect(resetToIdle).toHaveBeenCalledTimes(1);
      expect(setActiveScreen).toHaveBeenCalledWith('home');
    });

    it('branches WaveformStage ErrorFallback on SWITCH_KEY / SELECT_MODEL / REQUEST_MIC and reflects isMicPaused', () => {
      const onOpenKeyVault = vi.fn();
      const reconnectSession = vi.fn(async () => undefined);
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'Listening',
        micMode: 'hands_free',
        isMicPaused: true,
        reconnectSession,
      });

      const { rerender } = render(<WaveformStage onOpenKeyVault={onOpenKeyVault} />);
      expect(screen.getByText(/Micro đang tạm dừng/i)).toBeInTheDocument();

      // SWITCH_KEY -> opens Key Vault instead of "Mất kết nối WebSocket"
      act(() => {
        useSessionStore.setState({
          sessionState: 'ErrorFallback',
          error: createAppError('LL-AUTH-102'),
        });
      });
      rerender(<WaveformStage onOpenKeyVault={onOpenKeyVault} />);
      expect(screen.queryByText(/Mất kết nối WebSocket/i)).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-AUTH-102/);
      fireEvent.click(screen.getByRole('button', { name: /Đổi API Key/i }));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      // SELECT_MODEL -> opens Key Vault
      act(() => {
        useSessionStore.setState({
          sessionState: 'ErrorFallback',
          error: createAppError('LL-NET-207'),
        });
      });
      rerender(<WaveformStage onOpenKeyVault={onOpenKeyVault} />);
      expect(screen.queryByText(/Mất kết nối WebSocket/i)).not.toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-NET-207/);
      fireEvent.click(screen.getByRole('button', { name: /Đổi API Key/i }));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(2);

      // REQUEST_MIC -> Thử lại
      act(() => {
        useSessionStore.setState({
          sessionState: 'ErrorFallback',
          error: createAppError('LL-AUD-302'),
        });
      });
      rerender(<WaveformStage onOpenKeyVault={onOpenKeyVault} />);
      expect(screen.queryByText(/Mất kết nối WebSocket/i)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
      expect(reconnectSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('TranscriptPane & WordLookupModal (TC-15, TC-23, TC-31)', () => {
    it('supports 4 transcript levels, Replay AI turn (0 tokens), and local-first WordLookupModal + Phrasebook pin', async () => {
      const setTranscriptLevel = vi.fn(async (lvl: 0 | 1 | 2 | 3) => {
        useSessionStore.setState({ transcriptLevel: lvl });
      });
      const replayLastAiTurn = vi.fn();
      const pinPhrase = vi.fn(async (input) => ({
        id: 'p-new',
        language: input.language,
        phrase: input.phrase,
        phonetics: input.phonetics,
        meaningVi: input.meaningVi,
        targetBand: 'B1',
        createdAt: 1,
        updatedAt: 1,
      }));
      useAppStore.setState({ pinPhrase });
      useSessionStore.setState({
        transcriptLevel: 0,
        canReplayAiTurn: true,
        interimUserText: 'Actually...',
        aiDraftText: 'Sure thing',
        setTranscriptLevel,
        replayLastAiTurn,
      });

      const onWordClick = vi.fn();
      const { rerender } = render(<TranscriptPane onWordClick={onWordClick} />);

      // Level 0 hides turn texts
      expect(screen.queryByText(/Would you like oat milk today/i)).not.toBeInTheDocument();

      // Switch to level 3
      fireEvent.click(screen.getByRole('button', { name: /3: Chạm tra từ/i }));
      expect(setTranscriptLevel).toHaveBeenCalledWith(3);
      rerender(<TranscriptPane onWordClick={onWordClick} />);

      expect(screen.getByText(/Actually\.\.\./i)).toBeInTheDocument();
      expect(screen.getByText(/Sure thing/i)).toBeInTheDocument();

      // Replay AI turn
      fireEvent.click(screen.getByRole('button', { name: /Nghe lại câu AI/i }));
      expect(replayLastAiTurn).toHaveBeenCalledTimes(1);

      // Click word token
      const wordButtons = screen.getAllByRole('button', { name: 'oat' });
      fireEvent.click(wordButtons[0]);
      expect(onWordClick).toHaveBeenCalledWith('oat', 'Would you like oat milk today?');

      // Render WordLookupModal for warmup phrase (local 0-REST match)
      render(
        <WordLookupModal
          isOpen={true}
          phrase="oat milk"
          contextSentence="Would you like oat milk today?"
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText(/sữa yến mạch/i)).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /Ghim Phrasebook/i }));
      await waitFor(() => {
        expect(pinPhrase).toHaveBeenCalledWith(
          expect.objectContaining({
            language: 'en',
            phrase: 'oat milk',
            meaningVi: 'sữa yến mạch',
          }),
        );
      });
    });

    it('falls back to REST lookup in WordLookupModal via keyStorage + restClient and renders inline error cleanly on failure', async () => {
      const evaluateJson = vi.fn(async () => ({
        phrase: 'latte',
        phonetics: '/ˈlɑːteɪ/',
        meaningVi: 'cà phê sữa Ý',
        example: 'An iced latte, please.',
      }));
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          translateModelId: 'gemini-2.5-flash',
        },
        restClient: { evaluateJson } as unknown as GeminiRestClient,
      });

      const { rerender } = render(
        <WordLookupModal
          isOpen={true}
          phrase="latte"
          contextSentence="Yes please iced latte"
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText(/cà phê sữa Ý/i)).toBeInTheDocument();
      });
      expect(evaluateJson).toHaveBeenCalledWith(
        expect.objectContaining({
          apiKey: 'AIzaSyTEST_MOCK_KEY_STAGE',
          modelId: 'gemini-2.5-flash',
        }),
      );

      // Failure path renders inline error without crashing
      evaluateJson.mockRejectedValueOnce(createAppError('LL-NET-201'));
      rerender(
        <WordLookupModal
          isOpen={true}
          phrase="espresso"
          contextSentence="espresso shot"
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-NET-201/);
      });
    });

    it('does not re-trigger lookupWordPhrase when pinning a REST result and ignores stale async pin completion after close', async () => {
      const evaluateJson = vi.fn(async () => ({
        phrase: 'macchiato',
        phonetics: '/ˌmɑːkiˈɑːtoʊ/',
        meaningVi: 'cà phê macchiato',
        example: 'One caramel macchiato.',
      }));

      let resolvePin!: () => void;
      const pinPhrase = vi.fn(
        () =>
          new Promise<{
            id: string;
            language: 'en';
            phrase: string;
            meaningVi: string;
            targetBand: string;
            createdAt: number;
            updatedAt: number;
          }>((resolve) => {
            resolvePin = () => {
              const created = {
                id: 'p-macchiato',
                language: 'en' as const,
                phrase: 'macchiato',
                meaningVi: 'cà phê macchiato',
                targetBand: 'B1',
                createdAt: 1,
                updatedAt: 1,
              };
              useAppStore.setState((prev) => ({
                phrasebook: [...prev.phrasebook, created],
              }));
              resolve(created);
            };
          }),
      );

      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          translateModelId: 'gemini-2.5-flash',
        },
        restClient: { evaluateJson } as unknown as GeminiRestClient,
        pinPhrase,
      });

      const { rerender } = render(
        <WordLookupModal
          isOpen={true}
          phrase="macchiato"
          contextSentence="One caramel macchiato."
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText(/cà phê macchiato/i)).toBeInTheDocument();
      });
      expect(evaluateJson).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Ghim Phrasebook/i }));
      await act(async () => {
        resolvePin();
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Đã ghim vào Phrasebook/i })).toBeDisabled();
      });
      // Pinning must NOT re-trigger REST lookup or wipe the result
      expect(evaluateJson).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/cà phê macchiato/i)).toBeInTheDocument();

      // Now test stale async pin rejection after modal closes
      let rejectPendingPin!: (err: unknown) => void;
      const slowRejectPin = vi.fn(
        () =>
          new Promise<never>((_resolve, reject) => {
            rejectPendingPin = reject;
          }),
      );
      useAppStore.setState({ pinPhrase: slowRejectPin });
      evaluateJson.mockResolvedValueOnce({
        phrase: 'cappuccino',
        phonetics: '/ˌkæpʊˈtʃiːnoʊ/',
        meaningVi: 'cà phê cappuccino',
        example: 'A hot cappuccino.',
      });

      rerender(
        <WordLookupModal
          isOpen={true}
          phrase="cappuccino"
          contextSentence="A hot cappuccino."
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText(/cà phê cappuccino/i)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Ghim Phrasebook/i }));
      rerender(
        <WordLookupModal
          isOpen={false}
          phrase={null}
          contextSentence={undefined}
          onClose={vi.fn()}
        />,
      );

      await act(async () => {
        rejectPendingPin(createAppError('LL-DB-601'));
      });

      // Re-opening for a fresh phrase must not show stale error from the closed modal's pin
      rerender(
        <WordLookupModal
          isOpen={true}
          phrase="oat milk"
          contextSentence="Would you like oat milk today?"
          onClose={vi.fn()}
        />,
      );
      await waitFor(() => {
        expect(screen.getByText(/sữa yến mạch/i)).toBeInTheDocument();
      });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('lazy-loads ZH Pinyin via LanguageRegistry only when activeLanguage === zh and transcriptLevel >= 2 (TC-23)', async () => {
      const getPhonetics = vi.fn(async (_code: string, text: string) => `pinyin:${text}`);
      const customRegistry = new LanguageRegistry({
        zhProvider: {
          mode: 'pinyin_lazy',
          getPhonetics: async (text) => getPhonetics('zh', text),
          segmentWords: (text) => text.split(''),
        },
      });
      useAppStore.setState({ languageRegistry: customRegistry });

      // EN session: never triggers ZH phonetics
      useSessionStore.setState({ activeLanguage: 'en', transcriptLevel: 2 });
      const { rerender } = render(<TranscriptPane onWordClick={vi.fn()} />);
      expect(getPhonetics).not.toHaveBeenCalled();

      // Switch to ZH with turn lacking pre-populated phonetics
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'zh',
          transcriptLevel: 2,
          turns: [
            {
              id: 'turn-zh-1',
              speaker: 'ai',
              text: '你好',
              durationSec: 1,
              hasAudioClip: false,
              timestampMs: 1000,
            },
          ],
        });
      });
      rerender(<TranscriptPane onWordClick={vi.fn()} />);

      await waitFor(() => {
        expect(getPhonetics).toHaveBeenCalledWith('zh', '你好');
        expect(screen.getByText('pinyin:你好')).toBeInTheDocument();
      });
      expect(screen.getByText('你好')).toHaveAttribute('lang', 'zh');

      // Switching away from zh (or clearing turns) resets cached zhPhoneticsByKey
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'en',
          turns: [
            {
              id: 'turn-en-1',
              speaker: 'ai',
              text: 'Hello',
              durationSec: 1,
              hasAudioClip: false,
              timestampMs: 2000,
            },
          ],
        });
      });
      rerender(<TranscriptPane onWordClick={vi.fn()} />);

      getPhonetics.mockClear();
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'zh',
          turns: [
            {
              id: 'turn-zh-1',
              speaker: 'ai',
              text: '你好',
              durationSec: 1,
              hasAudioClip: false,
              timestampMs: 3000,
            },
          ],
        });
      });
      rerender(<TranscriptPane onWordClick={vi.fn()} />);

      await waitFor(() => {
        expect(getPhonetics).toHaveBeenCalledWith('zh', '你好');
      });
    });
  });

  describe('ExamControlHeader & Scratchpad (TC-26..28, SPEC-UX-01 §5)', () => {
    it('renders Q3 picture, aria-live="off" timer, aria-live="assertive" milestones, and Scratchpad editable in prep -> readOnly in speak', () => {
      const exam = makeToeicExamPack();
      const skipExamPrep = vi.fn();
      const onRequestEndExam = vi.fn();
      const updateExamScratchpad = vi.fn((qNum: number, text: string) => {
        useSessionStore.setState((prev) => ({
          examState: prev.examState
            ? {
                ...prev.examState,
                scratchpadByQNum: { ...prev.examState.scratchpadByQNum, [qNum]: text },
              }
            : null,
        }));
      });

      const initialExamState: ExamRuntimeState = {
        examId: exam.id,
        titleVi: exam.titleVi,
        questions: exam.questions,
        questionIndex: 0,
        phase: 'prep',
        remainingSec: 30,
        scratchpadByQNum: {},
        announcementText: 'Còn 30 giây',
        activeImagePath: '/packs/images/toeic-q3.webp',
      };

      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'ExamPrep',
        examState: initialExamState,
        skipExamPrep,
        updateExamScratchpad,
      });

      const { rerender } = render(
        <>
          <ExamControlHeader onRequestEndExam={onRequestEndExam} />
          <Scratchpad />
        </>,
      );

      // Q3 picture
      const img = screen.getByRole('img', { name: /Hình ảnh câu hỏi 3/i });
      expect(img).toHaveAttribute('src', '/packs/images/toeic-q3.webp');

      // Timer aria-live="off" vs milestone announcer aria-live="assertive"
      const timerEl = screen.getByTestId('exam-countdown-timer');
      expect(timerEl).toHaveAttribute('aria-live', 'off');
      expect(timerEl).toHaveTextContent('00:30');

      const announcer = screen.getByTestId('exam-milestone-announcer');
      expect(announcer).toHaveAttribute('aria-live', 'assertive');
      expect(announcer).toHaveTextContent('Còn 30 giây');

      // Skip prep button
      fireEvent.click(screen.getByRole('button', { name: /Bỏ qua chuẩn bị/i }));
      expect(skipExamPrep).toHaveBeenCalledTimes(1);

      // Scratchpad editable in prep
      const scratch = screen.getByPlaceholderText(/Ghi nhanh 3–4 từ khóa/i) as HTMLTextAreaElement;
      expect(scratch).not.toHaveAttribute('readonly');
      fireEvent.change(scratch, { target: { value: 'coffee shop window' } });
      expect(updateExamScratchpad).toHaveBeenCalledWith(3, 'coffee shop window');

      // Switch to speak phase -> Scratchpad readOnly
      act(() => {
        useSessionStore.setState({
          readySubState: 'UserSpeaking',
          examState: {
            ...useSessionStore.getState().examState!,
            phase: 'speak',
            remainingSec: 29,
            announcementText: '',
          },
        });
      });
      rerender(
        <>
          <ExamControlHeader onRequestEndExam={onRequestEndExam} />
          <Scratchpad />
        </>,
      );
      expect(screen.getByPlaceholderText(/Ghi nhanh 3–4 từ khóa/i)).toHaveAttribute('readonly');
      expect(screen.getByText(/Đã khóa/i)).toBeInTheDocument();
    });

    it('renders Q8 HTML Info Card table', () => {
      const exam = makeToeicExamPack();
      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'ExamPrep',
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 1,
          phase: 'info',
          remainingSec: 45,
          scratchpadByQNum: {},
          announcementText: '',
        },
      });

      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);

      expect(screen.getByText('Northside Product Design Summit')).toBeInTheDocument();
      const table = screen.getByRole('table');
      expect(within(table).getByText('08:30 AM – 09:15 AM')).toBeInTheDocument();
      expect(within(table).getByText('Opening Keynote')).toBeInTheDocument();
      expect(within(table).getByText('Hall B')).toBeInTheDocument();
    });

    it('persists Q8->Q9 sharedPrepGroupId scratchpad and keeps Q9 Scratchpad visible in readOnly mode when Q9 hasScratchpad is false', () => {
      const q8 = {
        ...makeToeicExamPack().questions[1]!,
        qNum: 8,
        sharedPrepGroupId: 'q8-q10',
        hasScratchpad: true,
      };
      const q9 = {
        ...q8,
        qNum: 9,
        sharedPrepGroupId: 'q8-q10',
        hasScratchpad: false,
        promptText: 'Is lunch included?',
      };

      useSessionStore.setState({
        activeMode: 'exam_sim',
        readySubState: 'ExamPrep',
        examState: {
          examId: 'toeic-speaking-01',
          titleVi: 'TOEIC Speaking',
          questions: [q8, q9],
          questionIndex: 0,
          phase: 'info',
          remainingSec: 40,
          scratchpadByQNum: {},
          scratchpadByKey: {},
          announcementText: '',
        },
      });

      const { rerender } = render(<Scratchpad />);
      const q8Area = screen.getByPlaceholderText(/Ghi nhanh 3–4 từ khóa/i);
      expect(q8Area).not.toHaveAttribute('readonly');
      fireEvent.change(q8Area, { target: { value: 'Hall B 9:15' } });
      expect(useSessionStore.getState().examState?.scratchpadByKey?.['q8-q10']).toBe('Hall B 9:15');

      // Advance to Q9 (hasScratchpad: false, same sharedPrepGroupId) -> visible in readOnly with Q8 notes
      act(() => {
        useSessionStore.setState((prev) => ({
          examState: prev.examState ? { ...prev.examState, questionIndex: 1, phase: 'prep' } : null,
        }));
      });
      rerender(<Scratchpad />);
      const q9Area = screen.getByPlaceholderText(/Ghi nhanh 3–4 từ khóa/i);
      expect(q9Area).toHaveAttribute('readonly');
      expect(q9Area).toHaveValue('Hall B 9:15');
    });
  });

  describe('TpmGuardMeter, SilenceNudgeBanner, HintRescueSheet, ConfirmEndExamModal (TC-06, TC-08, TC-15..16)', () => {
    it('shows TpmGuardMeter amber warning at >= 75% (TC-06)', () => {
      useSessionStore.setState({
        tpmTokens: 50000,
        tpmLimit: 65000,
        tpmWarning: true,
      });

      render(<TpmGuardMeter />);
      expect(screen.getByText('50.000 / 65.000')).toBeInTheDocument();
      expect(screen.getByText(/75%/)).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50000');
    });

    it('uses exact tpmTokens / safeLimit >= 0.75 boundary for TpmGuardMeter warning (48425 not warning, 48750 warning)', () => {
      useSessionStore.setState({
        tpmTokens: 48425,
        tpmLimit: 65000,
        tpmWarning: false,
      });

      const { rerender } = render(<TpmGuardMeter />);
      expect(screen.queryByText(/75%/)).not.toBeInTheDocument();

      act(() => {
        useSessionStore.setState({
          tpmTokens: 48750,
          tpmLimit: 65000,
          tpmWarning: false,
        });
      });
      rerender(<TpmGuardMeter />);
      expect(screen.getByText(/75%/)).toBeInTheDocument();
    });

    it('renders SilenceNudgeBanner ONLY in Ready:SilenceNudge and triggers sendSilenceNudge (TC-08)', () => {
      const sendSilenceNudge = vi.fn();
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'Listening',
        sendSilenceNudge,
      });

      const { rerender } = render(<SilenceNudgeBanner />);
      expect(screen.queryByRole('button', { name: /Nhắc AI trả lời/i })).not.toBeInTheDocument();

      act(() => {
        useSessionStore.setState({ readySubState: 'SilenceNudge' });
      });
      rerender(<SilenceNudgeBanner />);
      fireEvent.click(screen.getByRole('button', { name: /Nhắc AI trả lời/i }));
      expect(sendSilenceNudge).toHaveBeenCalledTimes(1);
    });

    it('resets SilenceNudgeBanner errorMessage when leaving SilenceNudge', () => {
      const sendSilenceNudge = vi.fn(() => {
        throw createAppError('LL-NET-202');
      });
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'SilenceNudge',
        sendSilenceNudge,
      });

      const { rerender } = render(<SilenceNudgeBanner />);
      fireEvent.click(screen.getByRole('button', { name: /Nhắc AI trả lời/i }));
      expect(screen.getByText(/LL-NET-202/)).toBeInTheDocument();

      act(() => {
        useSessionStore.setState({ readySubState: 'Listening' });
      });
      rerender(<SilenceNudgeBanner />);
      expect(screen.queryByText(/LL-NET-202/)).not.toBeInTheDocument();

      act(() => {
        useSessionStore.setState({ readySubState: 'SilenceNudge' });
      });
      rerender(<SilenceNudgeBanner />);
      expect(screen.queryByText(/LL-NET-202/)).not.toBeInTheDocument();
    });

    it('renders instant HintRescueSheet hints, templates, top mistakes, Slow Mode 0.85x, and Slow Repeat (TC-15..16)', () => {
      const toggleSlowModeRate = vi.fn(async () => undefined);
      const requestSlowRepeat = vi.fn();
      const mistake: MistakeEntry = {
        id: 'm1',
        language: 'en',
        category: 'ending_sound',
        patternSummary: 'Quên âm /t/ cuối từ',
        userUtterance: 'I wan coffee',
        correctedUtterance: 'I want coffee',
        explanationVi: 'Bật rõ âm /t/',
        occurrences: 2,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 100,
        updatedAt: 100,
      };
      useAppStore.setState({ mistakes: [mistake] });
      useSessionStore.setState({
        slowModeRate: 1.0,
        toggleSlowModeRate,
        requestSlowRepeat,
      });

      render(<HintRescueSheet isOpen={true} onToggle={vi.fn()} />);

      expect(screen.getByText('Mention hot or iced')).toBeInTheDocument();
      expect(screen.getByText('Could I get a ...')).toBeInTheDocument();
      expect(screen.getByText(/Quên âm \/t\/ cuối từ/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /0\.85x/i }));
      expect(toggleSlowModeRate).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Nói lại chậm hơn/i }));
      expect(requestSlowRepeat).toHaveBeenCalledTimes(1);
    });

    it('renders ConfirmEndExamModal cancel & confirm buttons', () => {
      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      render(
        <ConfirmEndExamModal
          isOpen={true}
          completedCount={3}
          totalCount={11}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />,
      );

      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent('3/11');
      fireEvent.click(within(dialog).getByRole('button', { name: /Tiếp tục làm bài/i }));
      expect(onCancel).toHaveBeenCalledTimes(1);
      fireEvent.click(within(dialog).getByRole('button', { name: /Xác nhận chấm phần đã làm/i }));
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('manages initial focus, Tab/Shift+Tab trapping, and focus restoration in WordLookupModal and ConfirmEndExamModal', async () => {
      const onCloseLookup = vi.fn();
      const onCancelConfirm = vi.fn();

      const { rerender } = render(
        <div>
          <button type="button">Trigger Lookup</button>
          <WordLookupModal
            isOpen={false}
            phrase={null}
            contextSentence="Would you like oat milk today?"
            onClose={onCloseLookup}
          />
          <button type="button">Trigger Confirm</button>
          <ConfirmEndExamModal
            isOpen={false}
            completedCount={2}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
        </div>,
      );

      // WordLookupModal focus move, trap, restore
      const triggerLookup = screen.getByRole('button', { name: 'Trigger Lookup' });
      triggerLookup.focus();
      expect(document.activeElement).toBe(triggerLookup);

      rerender(
        <div>
          <button type="button">Trigger Lookup</button>
          <WordLookupModal
            isOpen={true}
            phrase="oat milk"
            contextSentence="Would you like oat milk today?"
            onClose={onCloseLookup}
          />
          <button type="button">Trigger Confirm</button>
          <ConfirmEndExamModal
            isOpen={false}
            completedCount={2}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
        </div>,
      );

      const lookupDialog = screen.getByRole('dialog');
      await waitFor(() => {
        expect(screen.getByText(/sữa yến mạch/i)).toBeInTheDocument();
      });
      expect(lookupDialog.contains(document.activeElement)).toBe(true);

      const closeBtn = within(lookupDialog).getByRole('button', { name: /Đóng/i });
      const pinBtn = within(lookupDialog).getByRole('button', { name: /Ghim Phrasebook/i });
      pinBtn.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(closeBtn);
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(pinBtn);

      rerender(
        <div>
          <button type="button">Trigger Lookup</button>
          <WordLookupModal
            isOpen={false}
            phrase={null}
            contextSentence="Would you like oat milk today?"
            onClose={onCloseLookup}
          />
          <button type="button">Trigger Confirm</button>
          <ConfirmEndExamModal
            isOpen={false}
            completedCount={2}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
        </div>,
      );
      expect(document.activeElement).toBe(triggerLookup);

      // ConfirmEndExamModal focus move, trap, restore
      const triggerConfirm = screen.getByRole('button', { name: 'Trigger Confirm' });
      triggerConfirm.focus();
      expect(document.activeElement).toBe(triggerConfirm);

      rerender(
        <div>
          <button type="button">Trigger Lookup</button>
          <WordLookupModal
            isOpen={false}
            phrase={null}
            contextSentence="Would you like oat milk today?"
            onClose={onCloseLookup}
          />
          <button type="button">Trigger Confirm</button>
          <ConfirmEndExamModal
            isOpen={true}
            completedCount={2}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
        </div>,
      );

      const confirmDialog = screen.getByRole('alertdialog');
      expect(confirmDialog.contains(document.activeElement)).toBe(true);

      const cancelBtn = within(confirmDialog).getByRole('button', { name: /Tiếp tục làm bài/i });
      const confirmBtn = within(confirmDialog).getByRole('button', {
        name: /Xác nhận chấm phần đã làm/i,
      });
      confirmBtn.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      expect(document.activeElement).toBe(cancelBtn);
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(confirmBtn);

      rerender(
        <div>
          <button type="button">Trigger Lookup</button>
          <WordLookupModal
            isOpen={false}
            phrase={null}
            contextSentence="Would you like oat milk today?"
            onClose={onCloseLookup}
          />
          <button type="button">Trigger Confirm</button>
          <ConfirmEndExamModal
            isOpen={false}
            completedCount={2}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
        </div>,
      );
      expect(document.activeElement).toBe(triggerConfirm);
    });

    it('never passes bidiGenerateContent-only translateModelId (e.g. gemini-4-live-translate) to REST WordLookupModal', async () => {
      const evaluateJson = vi.fn(async () => ({
        phrase: 'cappuccino',
        phonetics: '/ˌkæpəˈtʃiːnoʊ/',
        meaningVi: 'cà phê cappuccino',
        example: 'One cappuccino, please.',
      }));
      const baseAdapters = makeStubAdapters();
      vi.mocked(baseAdapters.keyStorage.getActiveKey).mockResolvedValue({
        profile: {
          id: 'key-1',
          label: 'Live Key',
          apiKey: '',
          isActive: true,
          discoveredLiveModels: ['gemini-3.8-live', 'gemini-4-live-translate'],
          discoveredEvalModels: ['gemini-3.6-flash'],
          updatedAt: 1,
        },
        rawApiKey: 'AIzaSyTEST_MOCK_KEY_STAGE',
      });
      useAppStore.setState({
        adapters: baseAdapters,
        settings: {
          ...useAppStore.getState().settings,
          translateModelId: 'gemini-4-live-translate',
          evaluatorModelId: '',
        },
        restClient: { evaluateJson } as unknown as GeminiRestClient,
      });

      render(
        <WordLookupModal
          isOpen={true}
          phrase="cappuccino"
          contextSentence="Would you like a cappuccino?"
          onClose={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText('cà phê cappuccino')).toBeInTheDocument();
      });
      expect(evaluateJson).toHaveBeenCalledWith(
        expect.objectContaining({
          modelId: 'gemini-3.6-flash',
        }),
      );
    });

    it('blocks Stage shortcuts and traps focus inside KeyVaultModal when opened from Stage header without triggering ConfirmEndExamModal on Esc', async () => {
      const setPttPressed = vi.fn();
      const requestSlowRepeat = vi.fn();
      const cycleTranscriptLevel = vi.fn(async () => undefined);
      const endSession = vi.fn(async () => undefined);
      const exam = makeToeicExamPack();

      useAppStore.setState({
        bootstrapped: true,
        activeScreen: 'stage',
      });
      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'ExamPrep',
        activeMode: 'exam_sim',
        micMode: 'push_to_talk',
        error: createAppError('LL-AUTH-102'),
        examState: {
          examId: exam.id,
          titleVi: exam.titleVi,
          questions: exam.questions,
          questionIndex: 0,
          phase: 'prep',
          remainingSec: 20,
          scratchpadByQNum: {},
          announcementText: '',
        },
        setPttPressed,
        requestSlowRepeat,
        cycleTranscriptLevel,
        endSession,
      });

      render(<App />);

      const vaultTrigger = await screen.findByRole('button', { name: /Đổi API Key/i });
      vaultTrigger.focus();
      fireEvent.click(vaultTrigger);

      const vaultDialog = await screen.findByRole('dialog');
      expect(vaultDialog).toBeInTheDocument();
      expect(vaultDialog.contains(document.activeElement)).toBe(true);

      // Focus trap inside KeyVaultModal
      const focusableClose = within(vaultDialog).getByRole('button', { name: /Đóng/i });
      focusableClose.focus();
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      expect(vaultDialog.contains(document.activeElement)).toBe(true);

      // Stage shortcuts must be suppressed while KeyVaultModal is open
      fireEvent.keyDown(window, { code: 'Space', key: ' ' });
      fireEvent.keyDown(window, { key: 'h' });
      fireEvent.keyDown(window, { key: 'r' });
      fireEvent.keyDown(window, { key: 't' });
      expect(setPttPressed).not.toHaveBeenCalled();
      expect(requestSlowRepeat).not.toHaveBeenCalled();
      expect(cycleTranscriptLevel).not.toHaveBeenCalled();
      expect(screen.queryByText(/Mention hot or iced/i)).not.toBeInTheDocument();

      // Escape closes KeyVaultModal only, must NOT open ConfirmEndExamModal or endSession
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(endSession).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(vaultTrigger);
    });

    it('resets Warmup sessionState back to Idle when navigating via top nav so PwaUpdateBanner is not suppressed (BR-31)', async () => {
      useAppStore.setState({
        bootstrapped: true,
        activeScreen: 'warmup',
        pwaUpdateAvailable: true,
      });
      useSessionStore.setState({
        sessionState: 'Warmup',
      });

      render(<App />);
      expect(screen.queryByText(/Đã có bản cập nhật mới/i)).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Nói' }));
      expect(useSessionStore.getState().sessionState).toBe('Idle');
      await waitFor(() => {
        expect(screen.getByText(/Đã có bản cập nhật mới/i)).toBeInTheDocument();
      });
    });

    it('wraps Tab/Shift+Tab when activeElement is dialogEl, closes ConfirmEndExamModal & WordLookupModal on Escape via useDialogFocus, and renders HintRescueSheet as a dialog Sheet on mobile (inline panel from 640px)', () => {
      const onCancelConfirm = vi.fn();
      const { unmount } = render(
        <div>
          <ConfirmEndExamModal
            isOpen={true}
            completedCount={1}
            totalCount={11}
            onCancel={onCancelConfirm}
            onConfirm={vi.fn()}
          />
          <HintRescueSheet isOpen={true} onToggle={vi.fn()} />
        </div>,
      );

      const dialog = screen.getByRole('alertdialog');
      dialog.focus();
      expect(document.activeElement).toBe(dialog);

      // Shift+Tab on dialogEl wraps to last focusable; Tab on dialogEl wraps to first focusable
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
      const confirmBtn = within(dialog).getByRole('button', { name: /Xác nhận chấm phần đã làm/i });
      expect(document.activeElement).toBe(confirmBtn);

      dialog.focus();
      fireEvent.keyDown(document, { key: 'Tab' });
      const cancelBtn = within(dialog).getByRole('button', { name: /Tiếp tục làm bài/i });
      expect(document.activeElement).toBe(cancelBtn);

      // Escape triggers onCancel directly through useDialogFocus
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCancelConfirm).toHaveBeenCalledTimes(1);

      // From 640px the hint stays an inline panel (no role=dialog).
      expect(screen.queryAllByRole('dialog', { hidden: true })).toHaveLength(0);
      expect(screen.getByTestId('hint-vi-rescue-form')).toBeInTheDocument();
      unmount();

      // Below 640px (UX-STG-06/07) the hint is a real Sheet: role=dialog, Esc closes,
      // focus returns to the trigger, and the close button is a >= 44px target.
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: (query: string) => ({
          matches: query.includes('max-width'),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          addListener: vi.fn(),
          removeListener: vi.fn(),
          onchange: null,
          dispatchEvent: () => false,
        }),
      });
      try {
        const onToggle = vi.fn();
        const { rerender } = render(<HintRescueSheet isOpen={false} onToggle={onToggle} />);
        const trigger = screen.getByRole('button', { name: /gợi ý/i, expanded: false });
        trigger.focus();

        rerender(<HintRescueSheet isOpen={true} onToggle={onToggle} />);
        const hintDialog = screen.getByRole('dialog', { name: 'Gợi ý hội thoại' });
        const closeBtn = within(hintDialog).getByRole('button', { name: 'Đóng gợi ý' });
        expect(closeBtn.className).toContain('min-h-11');
        expect(closeBtn.className).toContain('min-w-11');

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onToggle).toHaveBeenCalledTimes(1);

        rerender(<HintRescueSheet isOpen={false} onToggle={onToggle} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(trigger).toHaveFocus();
      } finally {
        Reflect.deleteProperty(window, 'matchMedia');
      }
    });

    it('renders localized track label in Stage header, places clean Mở rộng/Thu gọn button inside TranscriptPane, and omits duplicate LL-AUD-303 alert from MicPttControl during ErrorFallback', () => {
      useSessionStore.setState({
        sessionState: 'ErrorFallback',
        activeLanguage: 'en',
        activeTrack: 'everyday',
        activeTargetBand: 'B1',
        activeMode: 'roleplay',
        error: createAppError('LL-AUD-303'),
      });

      render(<StageScreen />);

      expect(screen.getByText(/Giao tiếp · B1 · Roleplay/i)).toBeInTheDocument();
      expect(screen.queryByText(/everyday · B1 · Roleplay/i)).not.toBeInTheDocument();

      const transcriptSection = screen.getByRole('region', { name: /HỘI THOẠI/i });
      const expandBtn = within(transcriptSection).getByTestId('mobile-transcript-expand-btn');
      expect(expandBtn).toHaveTextContent('Mở rộng');
      expect(expandBtn).not.toHaveTextContent(/58vh|34vh/i);
      fireEvent.click(expandBtn);
      expect(expandBtn).toHaveTextContent('Thu gọn');
      expect(expandBtn).not.toHaveTextContent(/58vh|34vh/i);

      // WaveformStage renders the single ErrorFallback alert; MicPttControl must not duplicate LL-AUD-303
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.queryByRole('button', { name: /Cấp quyền Micro/i })).not.toBeInTheDocument();
    });

    it('shows lookup-specific LL-EVAL-502 error message & neutral disabled pin styling in WordLookupModal, renders 1.0x replay label in TranscriptPane, and provides mobile close button in HintRescueSheet', async () => {
      const existingAdapters = useAppStore.getState().adapters;
      useAppStore.setState({
        adapters: {
          ...existingAdapters,
          keyStorage: {
            getActiveKey: vi.fn(async () => ({
              rawApiKey: 'AIzaSyTestKey123',
              profile: {
                id: 'k1',
                label: 'Test',
                isActive: true,
                createdAt: 1,
                updatedAt: 1,
                discoveredEvalModels: ['gemini-2.5-flash'],
              },
            })),
          },
        } as unknown as PlatformAdapters,
        restClient: {
          evaluateJson: vi.fn().mockRejectedValue(createAppError('LL-EVAL-502')),
        } as unknown as GeminiRestClient,
      });

      const onToggleHint = vi.fn();
      useSessionStore.setState({
        sessionState: 'Ready',
        activeLanguage: 'en',
        transcriptLevel: 2,
        canReplayAiTurn: false,
        turns: [
          {
            id: 't-older',
            speaker: 'ai',
            text: 'First AI line',
            timestampMs: 1000,
            durationSec: 2,
            hasAudioClip: true,
            audioCacheTurnId: 1,
          },
          {
            id: 't-latest',
            speaker: 'ai',
            text: 'Latest AI line',
            timestampMs: 2000,
            durationSec: 2,
            hasAudioClip: false,
          },
        ],
      });

      render(
        <div>
          <TranscriptPane />
          <HintRescueSheet isOpen={true} onToggle={onToggleHint} />
          <WordLookupModal isOpen={true} phrase="espresso" onClose={vi.fn()} />
        </div>,
      );

      // TranscriptPane 1.0x button on older AI turn (instead of duplicate triangle)
      expect(screen.getByTestId('ai-replay-1x-t-older')).toHaveTextContent('1.0x');

      // HintRescueSheet mobile close button invokes onToggle
      const closeHintBtn = screen.getByRole('button', { name: 'Đóng gợi ý' });
      fireEvent.click(closeHintBtn);
      expect(onToggleHint).toHaveBeenCalledTimes(1);

      // WordLookupModal LL-EVAL-502 contextual error + non-green disabled pin button
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          /Không thể đọc kết quả tra từ từ AI\. Hãy bấm Thử lại\./i,
        );
      });
      const pinBtn = screen.getByRole('button', { name: /Ghim Phrasebook/i });
      expect(pinBtn).toBeDisabled();
      expect(pinBtn.className).toContain('bg-[var(--bg-elevated)]');
      expect(pinBtn.className).not.toContain('bg-[var(--tint-success-bg)]');
    });

    it('resolves rich bilingual + L2 definitions via /api/dictionary (0 Gemini calls), reuses persistent cache at 0ms, and supports explicit AI context analysis', async () => {
      const evaluateJson = vi.fn(async () => ({
        phrase: 'reschedule',
        phonetics: '/ˌriːˈskɛdʒuːl/',
        partOfSpeech: 'Động từ',
        meaningVi: 'dời lịch hẹn',
        meaningDetailVi: 'Trong câu này mang nghĩa đổi giờ họp sang ngày hôm sau.',
        definitionL2: 'To arrange for an event to take place at a later time.',
        example: 'Can we reschedule our meeting for Friday?',
        exampleVi: 'Chúng ta có thể dời cuộc họp sang thứ Sáu không?',
      }));
      useAppStore.setState({
        restClient: { evaluateJson } as unknown as GeminiRestClient,
      });

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            phrase: 'reschedule',
            phonetics: '/ˌriːˈskɛdʒuːl/',
            partOfSpeech: 'Động từ',
            jlptOrLevel: 'CEFR B2',
            meaningVi: 'lên lịch lại',
            meaningDetailVi: 'Thay đổi thời gian của một sự kiện đã lên kế hoạch.',
            definitionL2: 'Change the time of a planned event.',
            senses: [
              {
                partOfSpeech: 'Động từ',
                meaningVi: 'sắp xếp lại lịch',
                definitionL2: 'Assign a new time slot.',
              },
            ],
            synonyms: ['postpone', 'rearrange'],
            example: 'The concert has been rescheduled.',
            exampleVi: 'Buổi hòa nhạc đã được lên lịch lại.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      try {
        const { unmount } = render(
          <WordLookupModal
            isOpen={true}
            phrase="reschedule"
            contextSentence="Can we reschedule our meeting?"
            onClose={vi.fn()}
          />,
        );

        await waitFor(() => {
          expect(screen.getByText('lên lịch lại')).toBeInTheDocument();
        });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(evaluateJson).not.toHaveBeenCalled();
        expect(screen.getByText('Từ điển')).toBeInTheDocument();
        expect(screen.getByText('CEFR B2')).toBeInTheDocument();
        expect(screen.getByText('Change the time of a planned event.')).toBeInTheDocument();
        expect(screen.getByText(/Thay đổi thời gian của một sự kiện/i)).toBeInTheDocument();
        expect(screen.getByText(/Buổi hòa nhạc đã được lên lịch lại/i)).toBeInTheDocument();
        expect(screen.getByText('postpone')).toBeInTheDocument();

        unmount();

        // Second open must hit persistent cache (0 fetch calls, 0 Gemini calls)
        render(
          <WordLookupModal
            isOpen={true}
            phrase="reschedule"
            contextSentence="Can we reschedule our meeting?"
            onClose={vi.fn()}
          />,
        );

        await waitFor(() => {
          expect(screen.getByText('Đã lưu (0ms)')).toBeInTheDocument();
        });
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(evaluateJson).not.toHaveBeenCalled();

        // Explicit deep context analysis triggers Gemini AI without breaking additive card
        fireEvent.click(screen.getByTestId('word-lookup-ai-context-btn'));
        await waitFor(() => {
          expect(screen.getByText('dời lịch hẹn')).toBeInTheDocument();
        });
        expect(evaluateJson).toHaveBeenCalledTimes(1);
        expect(screen.getByText('Gemini AI')).toBeInTheDocument();
        expect(screen.getByText(/đổi giờ họp sang ngày hôm sau/i)).toBeInTheDocument();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('allows clicking synonym pills inside WordLookupModal and navigating back via history breadcrumb', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('q=postpone')) {
          return new Response(
            JSON.stringify({
              phrase: 'postpone',
              phonetics: '/poʊstˈpoʊn/',
              meaningVi: 'trì hoãn',
              definitionL2: 'To delay an event until a later time.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            phrase: 'reschedule',
            phonetics: '/ɹiːˈʃɛdjuːl/',
            meaningVi: 'lên lịch lại',
            definitionL2: 'Change the time of a planned event.',
            synonyms: ['postpone'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      });

      try {
        render(
          <WordLookupModal
            isOpen={true}
            phrase="reschedule"
            contextSentence="Can we reschedule our meeting?"
            onClose={vi.fn()}
          />,
        );

        await waitFor(() => {
          expect(screen.getByText('lên lịch lại')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'postpone' }));

        await waitFor(() => {
          expect(screen.getByText('trì hoãn')).toBeInTheDocument();
          expect(screen.getByTestId('word-lookup-back-btn')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId('word-lookup-back-btn'));
        await waitFor(() => {
          expect(screen.getByText('lên lịch lại')).toBeInTheDocument();
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});
