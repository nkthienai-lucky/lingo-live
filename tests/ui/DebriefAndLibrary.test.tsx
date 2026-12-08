import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { createAppError } from '../../src/core/errors/AppError';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ApiKeyProfile,
  AppSettings,
  MistakeEntry,
  PackManifest,
  PhrasebookEntry,
  SessionRecord,
  TurnAudioBlob,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { AppErrorBoundary } from '../../src/ui/components/AppErrorBoundary';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';
import { MistakeBankPanel } from '../../src/ui/components/MistakeBankPanel';
import { PhrasebookPanel } from '../../src/ui/components/PhrasebookPanel';
import { DebriefScreen } from '../../src/ui/screens/DebriefScreen';
import { LibraryScreen } from '../../src/ui/screens/LibraryScreen';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';

function makeDefaultSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'default',
    liveModelId: 'gemini-2.5-flash-native-audio-preview-09-2025',
    evaluatorModelId: 'gemini-2.5-flash',
    translateModelId: 'gemini-2.5-flash',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    voiceByLanguage: {},
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    syncCursor: null,
    lastSyncedAt: null,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeManifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-everyday',
        language: 'en',
        track: 'everyday',
        path: '/packs/scenarios/en-everyday.json',
        count: 1,
      },
    ],
    exams: [
      {
        id: 'toeic-speaking-01',
        examType: 'toeic_speaking',
        language: 'en',
        titleVi: 'TOEIC Speaking 01',
        path: '/packs/exams/toeic-speaking-01.json',
      },
    ],
  };
}

function makeIeltsSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-ielts-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_120_000,
    deletedAt: null,
    language: 'en',
    track: 'workplace',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'gemini-2.5-flash',
    scenarioId: 'en-wp-standup',
    topicTitle: 'Daily Standup Update',
    activeSpeakingSec: 75,
    totalWordCount: 148,
    speedMetric: 118,
    speedUnit: 'wpm',
    fillerCount: 3,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'turn-ai-1',
        speaker: 'ai',
        text: 'Could you share your progress today?',
        durationSec: 4,
        hasAudioClip: false,
        timestampMs: 1_700_000_001_000,
      },
      {
        id: 'turn-user-1',
        speaker: 'user',
        text: 'Yesterday I finish the API module.',
        durationSec: 8,
        hasAudioClip: true,
        timestampMs: 1_700_000_010_000,
      },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: '6.5',
      cefrEquivalent: 'B2',
      dimensions: [
        { key: 'fluency', labelVi: 'Trôi chảy & Mạch lạc', score: 6.5, maxScore: 9 },
        { key: 'lexical', labelVi: 'Vốn từ vựng', score: 6.5, maxScore: 9 },
        { key: 'grammar', labelVi: 'Ngữ pháp', score: 6.0, maxScore: 9 },
        { key: 'pronunciation', labelVi: 'Phát âm', score: 6.5, maxScore: 9 },
      ],
      audioPronunciationNotesVi: 'Nhấn âm cuối /t/ ở "finished" rõ hơn.',
      contextualFillerCount: 3,
      upgradeLadder: [
        {
          userSaid: 'Yesterday I finish the API module.',
          naturalTargetBand: 'Yesterday I finished the API module.',
          plusOneBand: 'Yesterday I wrapped up the API integration ahead of schedule.',
          whyBetterVi:
            'Dùng đúng thì quá khứ đơn và cụm động từ tự nhiên trong môi trường kỹ thuật.',
        },
      ],
      extractedMistakes: [
        {
          category: 'grammar_tense',
          patternSummary: 'Quên chia quá khứ đơn với mốc thời gian yesterday',
          userUtterance: 'Yesterday I finish',
          correctedUtterance: 'Yesterday I finished',
          explanationVi: 'Khi có "yesterday", động từ chính phải chia ở quá khứ đơn.',
        },
      ],
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

function makeToeicSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return makeIeltsSession({
    id: 'sess-toeic-1',
    track: 'exam',
    mode: 'exam_sim',
    examType: 'toeic_speaking',
    topicTitle: 'TOEIC Speaking Test 01',
    activeSpeakingSec: 4,
    speedMetric: null,
    speedUnit: 'wpm',
    evaluation: {
      overallBand: '140/200',
      cefrEquivalent: 'B2',
      scaledNumericScore: 140,
      dimensions: [
        { key: 'q1_q2', labelVi: 'Q1–Q2 Đọc thành tiếng', score: 5, maxScore: 6 },
        { key: 'q3_q4', labelVi: 'Q3–Q4 Miêu tả tranh', score: 4, maxScore: 6 },
        { key: 'q5_q7', labelVi: 'Q5–Q7 Trả lời câu hỏi', score: 7, maxScore: 9 },
        { key: 'q8_q10', labelVi: 'Q8–Q10 Theo thông tin', score: 6, maxScore: 9 },
        { key: 'q11', labelVi: 'Q11 Trình bày quan điểm', score: 4, maxScore: 5 },
      ],
      audioPronunciationNotesVi: 'Ngữ điệu đọc câu hỏi tự nhiên.',
      contextualFillerCount: 1,
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
    ...overrides,
  });
}

function makeMistake(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'mistake-1',
    language: 'en',
    category: 'ending_sound',
    patternSummary: 'Thiếu âm cuối /t/ ở thì quá khứ',
    userUtterance: 'I work yesterday',
    correctedUtterance: 'I worked yesterday',
    explanationVi: 'Cần bật nhẹ âm /t/ cuối từ worked.',
    occurrences: 4,
    resolvedCount: 1,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    ...overrides,
  };
}

function makePhrase(overrides: Partial<PhrasebookEntry> = {}): PhrasebookEntry {
  return {
    id: 'phrase-1',
    language: 'en',
    phrase: 'wrapped up ahead of schedule',
    phonetics: '/ræpt ʌp əˈhed əv ˈskedʒuːl/',
    meaningVi: 'hoàn thành sớm hơn kế hoạch',
    targetBand: '7.5',
    contextNote: 'Dùng khi báo cáo tiến độ trong buổi họp.',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeWavBlobRecord(turnId = 'turn-user-1', sessionId = 'sess-ielts-1'): TurnAudioBlob {
  return {
    id: `${sessionId}:${turnId}`,
    sessionId,
    turnId,
    mimeType: 'audio/wav',
    sampleRate: 16000,
    sizeBytes: 64,
    durationSec: 8,
    blob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }),
    createdAt: 1_700_000_010_000,
  };
}

function createMockAdapters(
  overrides: {
    keys?: ApiKeyProfile[];
    mistakes?: MistakeEntry[];
    phrasebook?: PhrasebookEntry[];
    sessions?: SessionRecord[];
    audioBlobs?: Record<string, TurnAudioBlob>;
  } = {},
): PlatformAdapters {
  let settings = makeDefaultSettings();
  const audioBlobs = overrides.audioBlobs ?? {};
  const keys = overrides.keys ?? [];

  return {
    target: 'web',
    audio: {
      requestPermission: vi.fn().mockResolvedValue(true),
      initOnUserGesture: vi.fn().mockResolvedValue(undefined),
      startCapture: vi.fn().mockResolvedValue(undefined),
      stopCapture: vi.fn().mockResolvedValue(undefined),
      setMicGate: vi.fn(),
      isMicGateOpen: vi.fn().mockReturnValue(false),
      getSampleRate: vi.fn().mockReturnValue(48000),
      setPlaybackRate: vi.fn(),
      enqueuePlaybackPcm24k: vi.fn(),
      playStaticAudioUrl: vi.fn().mockResolvedValue(undefined),
      playWavBytes: vi.fn().mockResolvedValue(undefined),
      playPcm24kChunks: vi.fn().mockResolvedValue(undefined),
      flushPlayback: vi.fn(),
      isPlaying: vi.fn().mockReturnValue(false),
      onPlaybackDrained: vi.fn().mockReturnValue(() => undefined),
      onInterruption: vi.fn().mockReturnValue(() => undefined),
      onRouteChange: vi.fn().mockReturnValue(() => undefined),
      onError: vi.fn().mockReturnValue(() => undefined),
      dispose: vi.fn().mockResolvedValue(undefined),
    },
    localDb: {
      open: vi.fn().mockResolvedValue({ mode: 'normal' }),
      getSettings: vi.fn().mockImplementation(async () => settings),
      saveSettings: vi.fn().mockImplementation(async (next: AppSettings) => {
        settings = next;
      }),
      saveSessionWithAudio: vi.fn().mockResolvedValue({ evictedCount: 0, freedBytes: 0 }),
      listSessions: vi.fn().mockResolvedValue(overrides.sessions ?? []),
      getAudioBlob: vi.fn().mockImplementation(async (id: string) => audioBlobs[id] ?? null),
      enforceAudioFifo: vi.fn().mockResolvedValue({ evictedCount: 0, freedBytes: 0 }),
      listMistakes: vi.fn().mockResolvedValue(overrides.mistakes ?? []),
      upsertMistakes: vi.fn().mockResolvedValue(undefined),
      listPhrasebook: vi.fn().mockResolvedValue(overrides.phrasebook ?? []),
      savePhrase: vi.fn().mockResolvedValue(undefined),
      listCustomScenarios: vi.fn().mockResolvedValue([]),
      saveCustomScenario: vi.fn().mockResolvedValue(undefined),
      importBackupSnapshot: vi.fn().mockResolvedValue(undefined),
      getChangesSince: vi.fn().mockResolvedValue([]),
      applySyncBatch: vi.fn().mockResolvedValue({ appliedCount: 0, lwwConflicts: 0 }),
    },
    keyStorage: {
      saveKey: vi.fn().mockResolvedValue(undefined),
      getActiveKey: vi.fn().mockResolvedValue(null),
      listKeys: vi.fn().mockResolvedValue(keys),
      setActiveKey: vi.fn().mockResolvedValue(undefined),
      deleteKey: vi.fn().mockResolvedValue(undefined),
      exportRawKeys: vi.fn().mockResolvedValue([]),
      importRawKeys: vi.fn().mockResolvedValue(undefined),
      saveLocalSecret: vi.fn().mockResolvedValue(undefined),
      getLocalSecret: vi.fn().mockResolvedValue(null),
      deleteLocalSecret: vi.fn().mockResolvedValue(undefined),
    },
    cloudSync: {
      syncDelta: vi.fn().mockResolvedValue({ pushed: 0, pulled: 0, lwwConflicts: 0 }),
      testConnection: vi.fn().mockResolvedValue({ ok: true, serverTime: 1_700_000_000_000 }),
      getLastStatus: vi.fn().mockReturnValue({ lastSyncedAt: null }),
    },
  };
}

describe('Task 6 UI: Debrief, MistakeBank, Phrasebook, Library & App Shell', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalAppState = useAppStore.getState();
  const originalSessionState = useSessionStore.getState();

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      setActiveScreen: originalAppState.setActiveScreen,
      setTheme: originalAppState.setTheme,
      updateSettings: originalAppState.updateSettings,
      deleteMistake: originalAppState.deleteMistake,
      deletePhrase: originalAppState.deletePhrase,
      exportBackup: originalAppState.exportBackup,
      importBackup: originalAppState.importBackup,
      exportDiagnostics: originalAppState.exportDiagnostics,
    });
    useSessionStore.setState({
      retryAudioEvaluation: originalSessionState.retryAudioEvaluation,
      viewPastSession: originalSessionState.viewPastSession,
      resetToIdle: originalSessionState.resetToIdle,
    });
    delete globalThis.__LINGO_TEST_ADAPTERS__;
    delete document.documentElement.dataset.theme;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    delete globalThis.__LINGO_TEST_ADAPTERS__;
  });

  describe('DebriefScoreCard & DebriefScreen', () => {
    it('renders clean empty-session card without crash on 0 user turns (TC-20)', () => {
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: true,
        activeSessionRecord: makeIeltsSession({ turns: [], activeSpeakingSec: 0 }),
        error: createAppError('LL-EVAL-505'),
      });

      render(<DebriefScoreCard />);

      expect(screen.getByText(/Chưa ghi nhận lượt nói nào/i)).toBeInTheDocument();
      expect(screen.queryByText(/Nấc thang nâng cấp câu/i)).not.toBeInTheDocument();
    });

    it('renders IELTS debrief with band, CEFR, tabular Active Speaking, 4 dimensions, upgrade ladder, pronunciation notes & mistakes', () => {
      const session = makeIeltsSession();
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: session,
        turns: session.turns,
      });

      render(<DebriefScoreCard />);

      expect(screen.getByText('6.5')).toBeInTheDocument();
      expect(screen.getByText(/Quy đổi CEFR: B2/i)).toBeInTheDocument();
      const activeClock = screen.getByTestId('debrief-active-speaking');
      expect(activeClock).toHaveClass('tabular-nums');
      expect(activeClock).toHaveTextContent('01:15');
      expect(screen.getByText(/118 wpm/i)).toBeInTheDocument();
      expect(screen.getByText('Trôi chảy & Mạch lạc')).toBeInTheDocument();
      expect(screen.getByText('Ngữ pháp')).toBeInTheDocument();
      expect(screen.getByText(/Yesterday I wrapped up the API integration/i)).toBeInTheDocument();
      expect(screen.getByText(/Nhấn âm cuối \/t\/ ở "finished"/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Quên chia quá khứ đơn với mốc thời gian yesterday/i),
      ).toBeInTheDocument();
      expect(screen.getByText('Ngữ pháp / Thì')).toBeInTheDocument();
      expect(screen.queryByText(/Chấm nhanh từ transcript/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/TOEIC Speaking:/i)).not.toBeInTheDocument();
    });

    it('gates TOEIC Speaking label on examType === toeic_speaking, shows partialSampleWarning badge, and hides 429 banner on text_only_success', () => {
      const ieltsWithNumericScore = makeIeltsSession({
        examType: 'ielts_speaking',
        evaluationMode: 'text_fallback',
        evaluation: {
          ...makeIeltsSession().evaluation!,
          scaledNumericScore: 7,
          partialSampleWarning: true,
        },
      });
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: ieltsWithNumericScore,
        turns: ieltsWithNumericScore.turns,
        evaluationNotice: 'text_only_success',
      });

      render(<DebriefScoreCard />);
      expect(screen.queryByText(/TOEIC Speaking:/i)).not.toBeInTheDocument();
      expect(screen.getByText('Ước lượng theo Part — mẫu nhỏ')).toBeInTheDocument();
      expect(screen.queryByText(/Chấm nhanh từ transcript/i)).not.toBeInTheDocument();
    });

    it('renders TOEIC 0-200 score, 5 tasks, and dash speed metric when < 6s (TC-18)', () => {
      const toeic = makeToeicSession();
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: toeic,
        turns: toeic.turns,
      });

      render(<DebriefScoreCard />);

      expect(screen.getByText('140/200')).toBeInTheDocument();
      expect(screen.getByText('TOEIC Speaking: 140/200')).toBeInTheDocument();
      expect(screen.getByText('Q1–Q2 Đọc thành tiếng')).toBeInTheDocument();
      expect(screen.getByText('Q11 Trình bày quan điểm')).toBeInTheDocument();
      expect(screen.getByTestId('debrief-speed-metric')).toHaveTextContent('—');
    });

    it('creates ObjectURL for WAV turn self-playback and strictly revokes it on unmount', () => {
      const createSpy = vi.fn().mockReturnValue('blob:mock-turn-1');
      const revokeSpy = vi.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;

      const session = makeIeltsSession();
      const wavRecord = makeWavBlobRecord('turn-user-1', session.id);

      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: session,
        turns: session.turns,
        turnAudioBlobsById: { 'turn-user-1': wavRecord },
      });

      const { unmount } = render(<DebriefScoreCard />);

      expect(createSpy).toHaveBeenCalledWith(wavRecord.blob);
      const audioEl = screen.getByLabelText(/Nghe lại lượt nói #1/i) as HTMLAudioElement;
      expect(audioEl).toHaveAttribute('src', 'blob:mock-turn-1');

      unmount();
      expect(revokeSpy).toHaveBeenCalledWith('blob:mock-turn-1');
    });

    it('lazily loads WAV blob via adapters.localDb.getAudioBlob fallback for past sessions and revokes on unmount', async () => {
      const createSpy = vi.fn().mockReturnValue('blob:mock-lazy-1');
      const revokeSpy = vi.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;

      const session = makeIeltsSession();
      const wavRecord = makeWavBlobRecord('turn-user-1', session.id);
      const adapters = createMockAdapters({
        audioBlobs: { [`${session.id}:turn-user-1`]: wavRecord },
      });

      useAppStore.setState({ adapters });
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: session,
        turns: session.turns,
        turnAudioBlobsById: {},
      });

      const { unmount } = render(<DebriefScoreCard />);

      await waitFor(() => {
        expect(adapters.localDb.getAudioBlob).toHaveBeenCalledWith(`${session.id}:turn-user-1`);
      });
      await waitFor(() => {
        expect(createSpy).toHaveBeenCalledWith(wavRecord.blob);
      });

      unmount();
      expect(revokeSpy).toHaveBeenCalledWith('blob:mock-lazy-1');
    });

    it('shows 429 text_fallback banner and invokes retryAudioEvaluation(), disabling button when no WAV clips exist (TC-19)', async () => {
      const retrySpy = vi.fn().mockResolvedValue(undefined);
      const fallbackSession = makeIeltsSession({ evaluationMode: 'text_fallback' });

      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: fallbackSession,
        turns: fallbackSession.turns,
        pendingTurnClips: [
          {
            turnId: 'turn-user-1',
            pcm16k: new Int16Array(1600),
          },
        ],
        error: createAppError('LL-NET-204', { httpStatus: 429 }),
        retryAudioEvaluation: retrySpy,
      });

      const { rerender } = render(<DebriefScoreCard />);

      expect(screen.getByText(/Chấm nhanh từ transcript/i)).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /Chấm lại bằng Audio/i });
      expect(retryBtn).toBeEnabled();
      fireEvent.click(retryBtn);

      await waitFor(() => {
        expect(retrySpy).toHaveBeenCalledTimes(1);
      });

      // When no WAV clips remain, retry button is disabled
      useSessionStore.setState({ pendingTurnClips: [] });
      rerender(<DebriefScoreCard />);
      expect(screen.getByRole('button', { name: /Chấm lại bằng Audio/i })).toBeDisabled();
    });

    it('isolates lazyBlob across sessions sharing identical turn.id and handles getAudioBlob rejection cleanly', async () => {
      const createSpy = vi.fn().mockReturnValue('blob:mock-session-a');
      const revokeSpy = vi.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;

      const sessionA = makeIeltsSession({ id: 'sess-a' });
      const sessionB = makeIeltsSession({
        id: 'sess-b',
        turns: [
          {
            id: 'turn-user-1',
            speaker: 'user',
            text: 'Session B turn without wav',
            durationSec: 5,
            hasAudioClip: true,
            timestampMs: 1_700_000_020_000,
          },
        ],
      });
      const wavA = makeWavBlobRecord('turn-user-1', 'sess-a');
      const getAudioBlobMock = vi.fn().mockImplementation(async (id: string) => {
        if (id === 'sess-a:turn-user-1') {
          return wavA;
        }
        throw createAppError('LL-DB-607');
      });

      const adapters = createMockAdapters();
      adapters.localDb.getAudioBlob = getAudioBlobMock;
      useAppStore.setState({ adapters });
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: sessionA,
        turns: sessionA.turns,
        turnAudioBlobsById: {},
      });

      const { rerender } = render(<DebriefScoreCard />);

      await waitFor(() => {
        expect(screen.getByLabelText(/Nghe lại lượt nói #1/i)).toHaveAttribute(
          'src',
          'blob:mock-session-a',
        );
      });

      act(() => {
        useSessionStore.setState({
          activeSessionRecord: sessionB,
          turns: sessionB.turns,
          turnAudioBlobsById: {},
        });
      });
      rerender(<DebriefScoreCard />);

      await waitFor(() => {
        expect(revokeSpy).toHaveBeenCalledWith('blob:mock-session-a');
        expect(screen.queryByLabelText(/Nghe lại lượt nói #1/i)).not.toBeInTheDocument();
        expect(screen.getByText(/Chưa có file WAV khả dụng cho lượt này/i)).toBeInTheDocument();
      });
    });

    it('displays inline retry error when retryAudioEvaluation fails (TC-19)', async () => {
      const retryFailSpy = vi
        .fn()
        .mockRejectedValue(createAppError('LL-NET-204', { httpStatus: 429 }));
      const fallbackSession = makeIeltsSession({ evaluationMode: 'text_fallback' });

      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: fallbackSession,
        turns: fallbackSession.turns,
        pendingTurnClips: [
          {
            turnId: 'turn-user-1',
            pcm16k: new Int16Array(1600),
          },
        ],
        error: null,
        retryAudioEvaluation: retryFailSpy,
      });

      render(<DebriefScoreCard />);
      fireEvent.click(screen.getByRole('button', { name: /Chấm lại bằng Audio/i }));

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-NET-204/);
      });
    });

    it('DebriefScreen navigation buttons call resetToIdle() and navigate cleanly, and disable during Evaluating', () => {
      const resetSpy = vi.fn();
      const setScreenSpy = vi.fn();
      useAppStore.setState({ setActiveScreen: setScreenSpy });
      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: true,
        resetToIdle: resetSpy,
      });

      const { rerender } = render(<DebriefScreen />);

      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ/i }));
      expect(resetSpy).toHaveBeenCalledTimes(1);
      expect(setScreenSpy).toHaveBeenCalledWith('home');

      fireEvent.click(screen.getByRole('button', { name: /Luyện buổi mới/i }));
      expect(resetSpy).toHaveBeenCalledTimes(2);
      expect(setScreenSpy).toHaveBeenCalledWith('home');

      fireEvent.click(screen.getByRole('button', { name: /Mở Sổ lỗi sai/i }));
      expect(resetSpy).toHaveBeenCalledTimes(3);
      expect(setScreenSpy).toHaveBeenCalledWith('library');

      act(() => {
        useSessionStore.setState({ sessionState: 'Evaluating', evaluatingOrigin: 'debrief' });
      });
      rerender(<DebriefScreen />);
      expect(screen.getByRole('button', { name: /Về trang chủ/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Luyện buổi mới/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Mở Sổ lỗi sai/i })).toBeDisabled();
    });
  });

  describe('MistakeBankPanel & PhrasebookPanel', () => {
    it('filters mistakes by language & status and requires 2-step confirmation before deleting', async () => {
      const deleteMistakeSpy = vi.fn().mockResolvedValue(undefined);
      useAppStore.setState({
        mistakes: [
          makeMistake({ id: 'm1', language: 'en', status: 'open', patternSummary: 'Lỗi EN open' }),
          makeMistake({
            id: 'm2',
            language: 'zh',
            category: 'tone',
            status: 'resolved',
            resolvedCount: 3,
            patternSummary: 'Lỗi ZH resolved',
          }),
        ],
        deleteMistake: deleteMistakeSpy,
      });

      render(<MistakeBankPanel />);

      expect(screen.getByText('Lỗi EN open')).toBeInTheDocument();
      expect(screen.getByText('Lỗi ZH resolved')).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Ngôn ngữ/i), { target: { value: 'zh' } });
      expect(screen.queryByText('Lỗi EN open')).not.toBeInTheDocument();
      expect(screen.getByText('Lỗi ZH resolved')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Đang mở' }));
      expect(screen.queryByText('Lỗi ZH resolved')).not.toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Ngôn ngữ/i), { target: { value: 'all' } });
      expect(screen.getByText('Lỗi EN open')).toBeInTheDocument();

      // 2-step delete confirmation
      fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
      expect(deleteMistakeSpy).not.toHaveBeenCalled();
      expect(screen.getByText(/Xóa vĩnh viễn lỗi này/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Hủy' })).toHaveFocus();

      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
      await waitFor(() => {
        expect(deleteMistakeSpy).toHaveBeenCalledWith('m1');
      });
    });

    it('filters phrasebook by language, renders lang="zh" styling, and confirms delete in 2 steps', async () => {
      const deletePhraseSpy = vi.fn().mockResolvedValue(undefined);
      useAppStore.setState({
        phrasebook: [
          makePhrase({ id: 'p1', language: 'en', phrase: 'wrapped up' }),
          makePhrase({
            id: 'p2',
            language: 'zh',
            phrase: '招牌菜',
            phonetics: 'zhāopáicài',
            meaningVi: 'món đặc sản',
          }),
        ],
        deletePhrase: deletePhraseSpy,
      });

      render(<PhrasebookPanel />);

      const zhPhrase = screen.getByText('招牌菜');
      expect(zhPhrase).toHaveAttribute('lang', 'zh');

      fireEvent.change(screen.getByLabelText(/Ngôn ngữ/i), { target: { value: 'zh' } });
      expect(screen.queryByText('wrapped up')).not.toBeInTheDocument();
      expect(screen.getByText('招牌菜')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
      expect(deletePhraseSpy).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Hủy' })).toHaveFocus();
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
      await waitFor(() => {
        expect(deletePhraseSpy).toHaveBeenCalledWith('p2');
      });
    });

    it('handles failed MistakeBankPanel delete with disabled pending state and role="alert", and renders empty-state CTA', async () => {
      let rejectDelete!: (reason?: unknown) => void;
      const deleteMistakeSpy = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectDelete = reject;
          }),
      );
      const setScreenSpy = vi.fn();
      useAppStore.setState({
        mistakes: [makeMistake({ id: 'm-err' })],
        deleteMistake: deleteMistakeSpy,
        setActiveScreen: setScreenSpy,
      });

      const { rerender } = render(<MistakeBankPanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
      const confirmBtn = screen.getByRole('button', { name: 'Xác nhận xóa' });
      fireEvent.click(confirmBtn);

      expect(confirmBtn).toBeDisabled();

      await act(async () => {
        rejectDelete(createAppError('LL-DB-603'));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-603/);
      });
      expect(screen.getByRole('button', { name: 'Xác nhận xóa' })).toBeEnabled();

      // Empty state CTA navigates back to home
      useAppStore.setState({ mistakes: [] });
      rerender(<MistakeBankPanel />);
      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ để luyện/i }));
      expect(setScreenSpy).toHaveBeenCalledWith('home');
    });

    it('handles failed PhrasebookPanel delete with disabled pending state and role="alert", and renders empty-state CTA', async () => {
      let rejectDelete!: (reason?: unknown) => void;
      const deletePhraseSpy = vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            rejectDelete = reject;
          }),
      );
      const setScreenSpy = vi.fn();
      useAppStore.setState({
        phrasebook: [makePhrase({ id: 'p-err' })],
        deletePhrase: deletePhraseSpy,
        setActiveScreen: setScreenSpy,
      });

      const { rerender } = render(<PhrasebookPanel />);

      fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
      const confirmBtn = screen.getByRole('button', { name: 'Xác nhận xóa' });
      fireEvent.click(confirmBtn);

      expect(confirmBtn).toBeDisabled();

      await act(async () => {
        rejectDelete(createAppError('LL-DB-603'));
      });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-603/);
      });
      expect(screen.getByRole('button', { name: 'Xác nhận xóa' })).toBeEnabled();

      // Empty state CTA navigates back to home
      useAppStore.setState({ phrasebook: [] });
      rerender(<PhrasebookPanel />);
      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ để luyện/i }));
      expect(setScreenSpy).toHaveBeenCalledWith('home');
    });
  });

  describe('LibraryScreen', () => {
    it('switches across all 4 accessible tabs and opens past Debrief from history', async () => {
      const session = makeIeltsSession();
      const viewPastSpy = vi.fn().mockResolvedValue(undefined);
      const setScreenSpy = vi.fn();

      useAppStore.setState({
        sessions: [session],
        mistakes: [makeMistake()],
        phrasebook: [makePhrase()],
        setActiveScreen: setScreenSpy,
      });
      useSessionStore.setState({
        viewPastSession: viewPastSpy,
      });

      render(<LibraryScreen />);

      const tablist = screen.getByRole('tablist');
      const tabs = within(tablist).getAllByRole('tab');
      expect(tabs).toHaveLength(4);
      expect(tabs[0]).toHaveAttribute('tabindex', '0');
      expect(tabs[1]).toHaveAttribute('tabindex', '-1');

      // WAI-ARIA ArrowRight / ArrowLeft / End / Home roving tabIndex
      tabs[0]!.focus();
      fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(tabs[1]);
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
      fireEvent.keyDown(tabs[1]!, { key: 'End' });
      expect(document.activeElement).toBe(tabs[3]);
      fireEvent.keyDown(tabs[3]!, { key: 'Home' });
      expect(document.activeElement).toBe(tabs[0]);
      fireEvent.keyDown(tabs[0]!, { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(tabs[3]);

      fireEvent.click(screen.getByRole('tab', { name: /Sổ tay cụm câu/i }));
      expect(screen.getByText('wrapped up ahead of schedule')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('tab', { name: /Lịch sử buổi học/i }));
      expect(screen.getByText('Daily Standup Update')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Xem lại Debrief/i }));
      await waitFor(() => {
        expect(viewPastSpy).toHaveBeenCalledWith(session);
        expect(setScreenSpy).toHaveBeenCalledWith('debrief');
      });
    });

    it('persists preferences, opens KeyVault, exports/imports Backup JSON (TC-34), and exports Diagnostics JSON (TC-40)', async () => {
      const createSpy = vi.fn().mockReturnValue('blob:mock-download');
      const revokeSpy = vi.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;
      const anchorClickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);

      const updateSettingsSpy = vi.fn().mockResolvedValue(undefined);
      const setThemeSpy = vi.fn();
      const exportBackupSpy = vi.fn().mockResolvedValue({
        json: '{"schemaVersion":1}',
        filename: 'lingo-live-backup-2026-12-04.json',
        payload: { schemaVersion: 1 },
      });
      const importBackupSpy = vi.fn().mockResolvedValue(undefined);
      const exportDiagnosticsSpy = vi.fn().mockReturnValue({
        json: '{"appVersion":"0.1.0","events":[]}',
        filename: 'lingo-live-diag-2026-12-04.json',
      });

      useAppStore.setState({
        settings: makeDefaultSettings(),
        updateSettings: updateSettingsSpy,
        setTheme: setThemeSpy,
        exportBackup: exportBackupSpy,
        importBackup: importBackupSpy,
        exportDiagnostics: exportDiagnosticsSpy,
      });
      useSessionStore.setState({
        diagnosticEvents: [{ timestamp: 1000, fromState: 'Idle', toState: 'Connecting' }],
      });

      render(<SettingsScreen />);

      // Preferences
      fireEvent.change(screen.getByLabelText(/Chế độ Micro/i), {
        target: { value: 'push_to_talk' },
      });
      expect(updateSettingsSpy).toHaveBeenCalledWith({ micMode: 'push_to_talk' });

      fireEvent.change(screen.getByLabelText(/Ngưỡng im lặng VAD/i), { target: { value: '2500' } });
      expect(updateSettingsSpy).toHaveBeenCalledWith({ vadSilenceMs: 2500 });

      fireEvent.click(screen.getByLabelText(/Tap-to-Toggle PTT/i));
      expect(updateSettingsSpy).toHaveBeenCalledWith({ a11yTapToTogglePtt: true });

      fireEvent.change(screen.getByLabelText(/Giao diện \(Theme\)/i), {
        target: { value: 'light' },
      });
      expect(setThemeSpy).toHaveBeenCalledWith('light');

      // KeyVault trigger
      fireEvent.click(screen.getByRole('button', { name: /Mở Key Vault/i }));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

      // Export Backup without API keys (default unchecked)
      fireEvent.click(screen.getByRole('button', { name: /Xuất Backup JSON/i }));
      await waitFor(() => {
        expect(exportBackupSpy).toHaveBeenCalledWith({ includeApiKeys: false });
      });
      expect(anchorClickSpy).toHaveBeenCalled();
      expect(revokeSpy).toHaveBeenCalledWith('blob:mock-download');

      // Export Backup with API keys requires passphrase
      fireEvent.click(screen.getByLabelText(/Bao gồm API Keys/i));
      fireEvent.click(screen.getByRole('button', { name: /Xuất Backup JSON/i }));
      expect(exportBackupSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Vui lòng nhập mật khẩu/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/Mật khẩu mã hóa API Keys/i), {
        target: { value: 'secret-pass' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Xuất Backup JSON/i }));
      await waitFor(() => {
        expect(exportBackupSpy).toHaveBeenCalledWith({
          includeApiKeys: true,
          passphrase: 'secret-pass',
        });
      });

      // Import Backup JSON
      const fileInput = screen.getByLabelText(/Khôi phục từ file Backup JSON/i);
      const rawJson = JSON.stringify({ schemaVersion: 1, includeApiKeys: false });
      const file = new File([rawJson], 'backup.json', { type: 'application/json' });
      Object.defineProperty(file, 'text', { value: async () => rawJson });
      fireEvent.change(fileInput, { target: { files: [file] } });
      await waitFor(() => {
        expect(importBackupSpy).toHaveBeenCalledWith(rawJson, undefined);
      });

      // Import encrypted Backup JSON prompts for passphrase if empty, then confirms
      const encryptedJson = JSON.stringify({
        schemaVersion: 1,
        includeApiKeys: true,
        encryptedApiKeys: { version: 1, ciphertextBase64: 'abc' },
      });
      const encFile = new File([encryptedJson], 'enc-backup.json', { type: 'application/json' });
      Object.defineProperty(encFile, 'text', { value: async () => encryptedJson });
      fireEvent.change(fileInput, { target: { files: [encFile] } });

      await waitFor(() => {
        expect(
          screen.getByText(/File sao lưu này có chứa API Keys được mã hóa/i),
        ).toBeInTheDocument();
      });

      fireEvent.change(screen.getByLabelText(/Mật khẩu giải mã API Keys/i), {
        target: { value: 'decrypt-pass' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Xác nhận khôi phục/i }));
      await waitFor(() => {
        expect(importBackupSpy).toHaveBeenCalledWith(encryptedJson, 'decrypt-pass');
      });

      // Diagnostics JSON export
      fireEvent.click(screen.getByRole('button', { name: /Xuất gói chẩn đoán/i }));
      expect(exportDiagnosticsSpy).toHaveBeenCalledWith([
        { timestamp: 1000, fromState: 'Idle', toState: 'Connecting' },
      ]);
      expect(screen.getByText(/v0\.3\.0 \(/)).toBeInTheDocument();
    });

    it('surfaces role="alert" when viewPastSession or updateSettings fails and clears stale pendingImportJson on new file selection', async () => {
      const session = makeIeltsSession();
      const viewPastSpy = vi.fn().mockRejectedValue(createAppError('LL-DB-607'));
      const updateSettingsSpy = vi.fn().mockRejectedValue(createAppError('LL-DB-603'));
      const importBackupSpy = vi.fn().mockRejectedValue(createAppError('LL-DB-605'));
      const setScreenSpy = vi.fn();

      useAppStore.setState({
        sessions: [session],
        settings: makeDefaultSettings(),
        setActiveScreen: setScreenSpy,
        updateSettings: updateSettingsSpy,
        importBackup: importBackupSpy,
      });
      useSessionStore.setState({ viewPastSession: viewPastSpy });

      render(<LibraryScreen />);

      // History viewPastSession failure shows alert without navigating
      fireEvent.click(screen.getByRole('tab', { name: /Lịch sử buổi học/i }));
      fireEvent.click(screen.getByRole('button', { name: /Xem lại Debrief/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-607/);
      });
      expect(setScreenSpy).not.toHaveBeenCalledWith('debrief');

      cleanup();
      render(<SettingsScreen />);

      // Settings preference failure shows alert cleanly
      fireEvent.change(screen.getByLabelText(/Chế độ Micro/i), {
        target: { value: 'push_to_talk' },
      });
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-603/);
      });

      // Preserves pre-typed importPassphrase when picking encrypted file, clears stale pendingImportJson on new file, and clears importPassphrase on cancel/success
      const fileInput = screen.getByLabelText(/Khôi phục từ file Backup JSON/i);
      const passInput = screen.getByLabelText(/Mật khẩu giải mã API Keys/i) as HTMLInputElement;
      fireEvent.change(passInput, { target: { value: 'pretyped-pass' } });
      expect(passInput.value).toBe('pretyped-pass');

      const encryptedJson = JSON.stringify({
        schemaVersion: 1,
        includeApiKeys: true,
        encryptedApiKeys: { version: 1, ciphertextBase64: 'abc' },
      });
      const encFile = new File([encryptedJson], 'enc.json', { type: 'application/json' });
      Object.defineProperty(encFile, 'text', { value: async () => encryptedJson });
      fireEvent.change(fileInput, { target: { files: [encFile] } });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Xác nhận khôi phục/i })).toBeInTheDocument();
      });
      expect(passInput.value).toBe('pretyped-pass');

      // Explicit cancel clears pendingImportJson & importPassphrase
      fireEvent.click(screen.getByRole('button', { name: /Hủy/i }));
      expect(screen.queryByRole('button', { name: /Xác nhận khôi phục/i })).not.toBeInTheDocument();
      expect(passInput.value).toBe('');

      // Selecting another file clears stale pendingImportJson while keeping any typed passphrase if import fails
      fireEvent.change(fileInput, { target: { files: [encFile] } });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Xác nhận khôi phục/i })).toBeInTheDocument();
      });
      fireEvent.change(passInput, { target: { value: 'kept-until-success' } });

      const badFile = new File(['bad'], 'bad.json', { type: 'application/json' });
      Object.defineProperty(badFile, 'text', { value: async () => 'bad' });
      fireEvent.change(fileInput, { target: { files: [badFile] } });

      await waitFor(() => {
        expect(importBackupSpy).toHaveBeenCalledWith('bad', undefined);
      });
      expect(screen.queryByRole('button', { name: /Xác nhận khôi phục/i })).not.toBeInTheDocument();
      expect(passInput.value).toBe('kept-until-success');
    });
  });

  describe('App.tsx Root Shell', () => {
    it('bootstraps from __LINGO_TEST_ADAPTERS__, syncs theme, renders lazy Library & Debrief, KeyVault, and BR-31 PwaUpdateBanner', async () => {
      const adapters = createMockAdapters({
        sessions: [makeIeltsSession()],
        mistakes: [makeMistake()],
      });
      globalThis.__LINGO_TEST_ADAPTERS__ = adapters;

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (input: string | URL) => {
          const url = String(input);
          if (url.includes('manifest.json')) {
            return { ok: true, json: async () => makeManifest() };
          }
          return {
            ok: true,
            json: async () => [
              {
                id: 'en-ev-coffee',
                language: 'en',
                track: 'everyday',
                minBand: 'A2',
                maxBand: 'B2',
                titleVi: 'Gọi cà phê',
                aiPersona: 'Barista',
                openingPrompt: 'Hello!',
                objectiveChecklist: ['Order drink'],
                warmupPhrases: [],
                templates: [],
                staticHints: [],
              },
            ],
          };
        }),
      );

      render(<App />);

      await waitFor(() => {
        expect(adapters.localDb.open).toHaveBeenCalledTimes(1);
      });
      // System theme omits data-theme attribute so prefers-color-scheme media query applies
      expect(document.documentElement.dataset.theme).toBeUndefined();

      act(() => {
        useAppStore.getState().setTheme('dark');
      });
      expect(document.documentElement.dataset.theme).toBe('dark');

      // Trigger BR-31 PWA update ready in Idle -> banner visible
      act(() => {
        useAppStore.getState().setPwaUpdateReady(async () => undefined);
      });
      expect(screen.getByText(/Đã có bản cập nhật mới/i)).toBeInTheDocument();

      // Open global KeyVaultModal from top nav
      fireEvent.click(screen.getByRole('button', { name: /Key Vault/i }));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));

      // Navigate to lazy LibraryScreen (4 study tabs, separated from Settings)
      fireEvent.click(screen.getByRole('button', { name: 'Thư viện' }));
      await waitFor(() => {
        expect(screen.getByRole('tablist')).toBeInTheDocument();
      });
      expect(within(screen.getByRole('tablist')).getAllByRole('tab')).toHaveLength(4);

      // Navigate to dedicated lazy SettingsScreen and verify Google Sync card
      fireEvent.click(screen.getByRole('button', { name: 'Cài đặt' }));
      await waitFor(() => {
        expect(screen.getByTestId('google-signin-btn')).toBeInTheDocument();
      });

      // Return to LibraryScreen and switch to Debrief via past session -> lazy DebriefScreen loads
      fireEvent.click(screen.getByRole('button', { name: 'Thư viện' }));
      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /Lịch sử buổi học/i })).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('tab', { name: /Lịch sử buổi học/i }));
      fireEvent.click(screen.getByRole('button', { name: /Xem lại Debrief/i }));
      await waitFor(() => {
        expect(screen.getByText('6.5')).toBeInTheDocument();
      });

      // Global dismissible lastAppError + theme sync + BR-31 banner hiding during Ready
      act(() => {
        useAppStore.getState().setTheme('light');
        useAppStore.setState({ lastAppError: createAppError('LL-SYNC-802') });
      });
      expect(document.documentElement.dataset.theme).toBe('light');
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-802/);
      fireEvent.click(screen.getByRole('button', { name: /Đóng thông báo lỗi/i }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      // From Debrief, Evaluating with evaluatingOrigin === 'debrief' MUST stay on 'debrief'
      act(() => {
        useAppStore.getState().setActiveScreen('debrief');
        useSessionStore.setState({
          sessionState: 'Evaluating',
          evaluatingOrigin: 'debrief',
        });
      });
      expect(useAppStore.getState().activeScreen).toBe('debrief');

      act(() => {
        useSessionStore.setState({ sessionState: 'Ready', evaluatingOrigin: null });
      });
      await waitFor(() => {
        expect(useAppStore.getState().activeScreen).toBe('stage');
      });
      expect(screen.queryByText(/Đã có bản cập nhật mới/i)).not.toBeInTheDocument();
    });

    it('resets ErrorFallback sessionState to Idle via top-nav Home/Library so PwaUpdateBanner returns and next session transitions to stage', async () => {
      const adapters = createMockAdapters();
      globalThis.__LINGO_TEST_ADAPTERS__ = adapters;

      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (input: string | URL) => {
          const url = String(input);
          if (url.includes('manifest.json')) {
            return { ok: true, json: async () => makeManifest() };
          }
          return { ok: true, json: async () => [] };
        }),
      );

      render(<App />);
      await waitFor(() => {
        expect(adapters.localDb.open).toHaveBeenCalledTimes(1);
      });

      act(() => {
        useAppStore.getState().setPwaUpdateReady(async () => undefined);
        useSessionStore.setState({
          sessionState: 'ErrorFallback',
          error: createAppError('LL-NET-202'),
        });
      });

      await waitFor(() => {
        expect(useAppStore.getState().activeScreen).toBe('stage');
      });
      expect(screen.queryByText(/Đã có bản cập nhật mới/i)).not.toBeInTheDocument();

      // Retry directly from ErrorFallback keeps activeScreen on stage
      act(() => {
        useSessionStore.setState({ sessionState: 'Connecting' });
      });
      await waitFor(() => {
        expect(useAppStore.getState().activeScreen).toBe('stage');
      });

      // Back to ErrorFallback, then click top-nav Home -> resets to Idle and shows PwaUpdateBanner
      act(() => {
        useSessionStore.setState({ sessionState: 'ErrorFallback' });
      });
      const nav = screen.getByRole('navigation');
      fireEvent.click(within(nav).getByRole('button', { name: /Trang chủ/i }));

      expect(useSessionStore.getState().sessionState).toBe('Idle');
      expect(useAppStore.getState().activeScreen).toBe('home');
      expect(screen.getByText(/Đã có bản cập nhật mới/i)).toBeInTheDocument();

      // Next session start (Idle -> Connecting) transitions to stage cleanly
      act(() => {
        useSessionStore.setState({ sessionState: 'Connecting' });
      });
      await waitFor(() => {
        expect(useAppStore.getState().activeScreen).toBe('stage');
      });

      // From ErrorFallback, top-nav Library also resets to Idle
      act(() => {
        useSessionStore.setState({ sessionState: 'ErrorFallback' });
      });
      fireEvent.click(screen.getByRole('button', { name: 'Thư viện' }));
      await waitFor(() => {
        expect(screen.getByRole('tablist')).toBeInTheDocument();
      });
      expect(useSessionStore.getState().sessionState).toBe('Idle');
      expect(screen.getByText(/Đã có bản cập nhật mới/i)).toBeInTheDocument();
    });

    it('renders AppErrorBoundary reload CTA when a child screen throws', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onReload = vi.fn();
      function Boom(): never {
        throw new Error('Lazy chunk failed');
      }

      render(
        <AppErrorBoundary onReload={onReload}>
          <Boom />
        </AppErrorBoundary>,
      );

      expect(screen.getByRole('alert')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Tải lại ứng dụng/i }));
      expect(onReload).toHaveBeenCalledTimes(1);
      consoleErrorSpy.mockRestore();
    });
  });

  describe('Library M3 Progress Tab (StudyPath, WeaknessRadar) & Anki CSV (TC-49)', () => {
    it('renders WeaknessRadar SVG + numeric table (>= 3 sessions) and launches StudyPath lesson from LibraryScreen', async () => {
      const selectAxisSpy = vi.fn().mockResolvedValue(undefined);
      const setScreenSpy = vi.fn();
      const loadStudyPathMock = vi.fn().mockResolvedValue({
        id: 'study-path-en',
        language: 'en',
        titleVi: 'Lộ trình Tiếng Anh 15 bài',
        descriptionVi: 'Mô tả lộ trình',
        lessons: Array.from({ length: 15 }, (_, idx) => ({
          id: `en-sp-${String(idx + 1).padStart(2, '0')}`,
          order: idx + 1,
          titleVi: `Bài học số ${idx + 1}`,
          goalVi: 'Mục tiêu mẫu',
          track: idx < 3 ? ('beginner' as const) : ('everyday' as const),
          mode: 'roleplay' as const,
          targetBand: 'B1',
          scenarioId: 'en-everyday-coffee-order',
          estimatedMinutes: 5,
        })),
      });

      const manifestWithPath: PackManifest = {
        version: 1,
        scenarios: [],
        exams: [],
        studyPaths: [
          {
            id: 'study-path-en',
            language: 'en',
            titleVi: 'Lộ trình Tiếng Anh 15 bài',
            path: '/packs/study-paths/en.json',
            lessonCount: 15,
          },
        ],
      };

      const ratedSessions = ['s1', 's2', 's3'].map((id) =>
        makeIeltsSession({ id, language: 'en' }),
      );
      useAppStore.setState({
        settings: makeDefaultSettings({ preferredLanguage: 'en' }),
        sessions: ratedSessions,
        manifest: manifestWithPath,
        selectSetupAxis: selectAxisSpy,
        setActiveScreen: setScreenSpy,
        packLoader: {
          ...useAppStore.getState().packLoader,
          loadManifest: vi.fn().mockResolvedValue(manifestWithPath),
          loadStudyPathPack: loadStudyPathMock,
        },
      });

      render(<LibraryScreen />);
      fireEvent.click(screen.getByRole('tab', { name: /Lộ trình & Radar/i }));

      await waitFor(() => {
        expect(screen.getByTestId('weakness-radar-panel')).toBeInTheDocument();
        expect(
          screen.getByRole('img', { name: /Biểu đồ Radar 4 kỹ năng cho EN/i }),
        ).toBeInTheDocument();
        expect(screen.getByRole('table', { name: /Bảng điểm Radar kỹ năng/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Lộ trình 15 bài/i }));
      await waitFor(() => {
        expect(screen.getByTestId('study-path-panel')).toBeInTheDocument();
        expect(screen.getByTestId('study-lesson-en-sp-15')).toBeInTheDocument();
      });

      const firstLessonCard = screen.getByTestId('study-lesson-en-sp-01');
      fireEvent.click(within(firstLessonCard).getByRole('button', { name: /Luyện bài này/i }));

      await waitFor(() => {
        expect(useAppStore.getState().activeStudyPathLessonId).toBe('en-sp-01');
        expect(selectAxisSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            language: 'en',
            track: 'beginner',
            band: 'B1',
            mode: 'roleplay',
            scenarioId: 'en-everyday-coffee-order',
          }),
        );
        expect(setScreenSpy).toHaveBeenCalledWith('warmup');
      });
    });

    it('exports OWASP-safe Anki CSV for Mistakes & Phrasebook via exportDownloadFile hook', async () => {
      const captured: Array<{ content: string; filename: string; mimeType: string }> = [];
      (window as unknown as Record<string, unknown>).__LINGO_EXPORT_FILE__ = async (
        content: string,
        filename: string,
        mimeType: string,
      ) => {
        captured.push({ content, filename, mimeType });
      };

      try {
        useAppStore.setState({
          mistakes: [
            {
              id: 'm-csv',
              language: 'en',
              category: 'word_choice',
              patternSummary: 'Formula test',
              userUtterance: '=CMD()',
              correctedUtterance: '+1+1 polite',
              explanationVi: 'Use polite phrasing',
              occurrences: 2,
              resolvedCount: 0,
              status: 'open',
              lastSeenAt: 1000,
              updatedAt: 1000,
            },
          ],
          phrasebook: [
            {
              id: 'p-csv',
              language: 'ja',
              phrase: '{変更|へんこう}',
              meaningVi: 'Thay đổi',
              targetBand: 'N3',
              createdAt: 1000,
              updatedAt: 1000,
            },
          ],
        });

        render(<MistakeBankPanel />);
        fireEvent.click(screen.getByTestId('export-anki-mistakes-btn'));

        await waitFor(() => {
          expect(captured).toHaveLength(1);
        });
        expect(captured[0]!.filename).toMatch(/^lingo-live-mistakes-all-.*\.csv$/);
        expect(captured[0]!.content.startsWith('\uFEFF#separator:comma\n#html:false\n')).toBe(true);
        expect(captured[0]!.content).toContain('"\'=CMD()');
        expect(captured[0]!.content).toContain('"\'+1+1 polite');

        cleanup();
        render(<PhrasebookPanel />);
        fireEvent.click(screen.getByTestId('export-anki-phrasebook-btn'));

        await waitFor(() => {
          expect(captured).toHaveLength(2);
        });
        expect(captured[1]!.filename).toMatch(/^lingo-live-phrasebook-all-.*\.csv$/);
        expect(captured[1]!.content).toContain('変更[へんこう]');
      } finally {
        delete (window as unknown as Record<string, unknown>).__LINGO_EXPORT_FILE__;
      }
    });

    it('renders signed-in Google profile on SettingsScreen and triggers Google sync / sign-out', async () => {
      const runCloudSyncSpy = vi.fn(async () => ({ pushed: 2, pulled: 1, lwwConflicts: 0 }));
      const signOutSpy = vi.fn(async () => undefined);
      useAppStore.setState({
        googleAuthStatus: 'signed_in',
        googleDbReady: true,
        googleUser: {
          id: 'google:123',
          email: 'learner@example.com',
          name: 'Lan Pham',
        },
        runCloudSync: runCloudSyncSpy,
        signOutGoogle: signOutSpy,
      });

      render(<SettingsScreen />);
      expect(screen.getByText('Lan Pham')).toBeInTheDocument();
      expect(screen.getByText('learner@example.com')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('google-sync-now-btn'));
      await waitFor(() => {
        expect(runCloudSyncSpy).toHaveBeenCalledWith(undefined);
      });

      fireEvent.click(screen.getByTestId('google-signout-btn'));
      expect(signOutSpy).toHaveBeenCalledTimes(1);
    });
  });
});
