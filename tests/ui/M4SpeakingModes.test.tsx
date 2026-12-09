import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiKeyProfile,
  MistakeEntry,
  ScenarioPack,
  SessionRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';
import { MicPttControl } from '../../src/ui/components/MicPttControl';
import { MistakeBankPanel } from '../../src/ui/components/MistakeBankPanel';
import { SetupSheet } from '../../src/ui/components/setup/SetupSheet';
import { ObjectiveChecklistPanel } from '../../src/ui/components/m4/ObjectiveChecklistPanel';
import { PronunciationDrillPanel } from '../../src/ui/components/m4/PronunciationDrillPanel';
import { ReflexStageBar } from '../../src/ui/components/m4/ReflexStageBar';
import { RetellPhaseBar } from '../../src/ui/components/m4/RetellPhaseBar';
import { SpeakingPartnerBar } from '../../src/ui/components/m4/SpeakingPartnerBar';
import { SpeakingProgressChart } from '../../src/ui/components/m4/SpeakingProgressChart';
import { LibraryScreen } from '../../src/ui/screens/LibraryScreen';
import { StageScreen } from '../../src/ui/screens/StageScreen';

function makeKey(): ApiKeyProfile {
  return {
    id: 'key-m4b',
    label: 'M4B Key',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-flash'],
    updatedAt: 1_700_000_000_000,
  };
}

function makeScenario(): ScenarioPack {
  return {
    id: 'sc-m4b',
    language: 'en',
    track: 'beginner',
    minBand: 'A0',
    maxBand: 'B1',
    titleVi: 'Gọi món buổi sáng',
    aiPersona: 'Friendly cafe barista',
    openingPrompt: 'Good morning! What can I get for you?',
    objectiveChecklist: [
      'Chào hỏi lịch sự và gọi 1 đồ uống',
      'Hỏi thêm tùy chọn ít đường hoặc mang đi',
      'Xác nhận giá và cảm ơn',
    ],
    warmupPhrases: [
      {
        phrase: 'I would like an iced latte',
        meaningVi: 'Tôi muốn gọi một ly latte đá',
        example: 'I would like an iced latte, please.',
      },
    ],
    templates: [
      {
        pattern: 'Could I have ____, please?',
        hintVi: 'Cho tôi gọi ____ được không?',
      },
    ],
    staticHints: ['Nói chậm và rõ từng ý.'],
  };
}

function makeOpenMistake(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'mistake-en-1',
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Quên thì quá khứ đơn với yesterday',
    userUtterance: 'Yesterday I go to work late.',
    correctedUtterance: 'Yesterday I went to work late.',
    explanationVi: 'Dùng động từ quá khứ "went" khi có mốc thời gian yesterday.',
    occurrences: 3,
    resolvedCount: 1,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  const now = Date.now();
  return {
    id: `sess-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
    endedAt: now,
    deletedAt: null,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'gemini-4-live',
    scenarioId: 'sc-m4b',
    topicTitle: 'Morning Cafe Order',
    activeSpeakingSec: 120,
    totalWordCount: 180,
    speedMetric: 90,
    speedUnit: 'wpm',
    fillerCount: 2,
    injectedMistakeIds: [],
    turns: [
      {
        id: 't1',
        speaker: 'user',
        text: 'Yesterday I go to work late.',
        durationSec: 4,
        hasAudioClip: false,
        timestampMs: now - 5000,
      },
    ],
    ...overrides,
  };
}

describe('M4-B Speaking Modes UI, Retry Drill, MicPttControl & Progress Chart', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      isSecureContext: true,
      apiKeys: [makeKey()],
      activeKeyId: 'key-m4b',
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('exposes reflex, pronunciation, and retell in the SetupSheet Mode select and updates Partner Controls via SpeakingPartnerBar', async () => {
    const updateSettings = vi.fn(async (patch) => {
      useAppStore.setState((prev) => ({
        settings: { ...prev.settings, ...patch },
      }));
    });
    useAppStore.setState({ updateSettings });

    render(<SetupSheet isOpen onClose={vi.fn()} onChangeLesson={vi.fn()} onOpenAiExam={vi.fn()} />);

    const modeSelect = screen.getByLabelText('Chế độ');
    expect(within(modeSelect).getByRole('option', { name: 'Phản xạ nhanh' })).toHaveValue('reflex');
    expect(within(modeSelect).getByRole('option', { name: 'Phát âm & Nhịp' })).toHaveValue(
      'pronunciation',
    );
    expect(within(modeSelect).getByRole('option', { name: 'Nghe & Kể lại' })).toHaveValue('retell');

    fireEvent.click(screen.getByTestId('toggle-speaking-partner-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('speaking-partner-bar')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('partner-correction-strict'));
    expect(updateSettings).toHaveBeenCalledWith({ correctionIntensity: 'strict' });

    fireEvent.click(screen.getByTestId('partner-pace-fast_challenging'));
    expect(updateSettings).toHaveBeenCalledWith({ aiPaceStyle: 'fast_challenging' });

    fireEvent.click(screen.getByTestId('partner-mood-skeptical'));
    expect(updateSettings).toHaveBeenCalledWith({ personaMood: 'skeptical' });

    fireEvent.change(screen.getByTestId('partner-voice-select'), { target: { value: 'Fenrir' } });
    expect(updateSettings).toHaveBeenCalledWith({
      voiceByLanguage: expect.objectContaining({ en: 'Fenrir' }),
    });
  });

  it('SpeakingPartnerBar supports standalone rendering with all 3 pace/mood/correction groups', () => {
    const updateSettings = vi.fn(async () => undefined);
    useAppStore.setState({ updateSettings });

    render(<SpeakingPartnerBar activeLanguage="ja" defaultVoiceName="Aoede" />);

    expect(screen.getByTestId('partner-correction-gentle')).toBeInTheDocument();
    expect(screen.getByTestId('partner-correction-balanced')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('partner-pace-slow_clear')).toBeInTheDocument();
    expect(screen.getByTestId('partner-mood-busy')).toBeInTheDocument();
    expect(screen.getByTestId('partner-voice-select')).toHaveValue('Aoede');

    fireEvent.change(screen.getByTestId('partner-voice-select'), { target: { value: 'Kore' } });
    expect(updateSettings).toHaveBeenCalledWith({
      voiceByLanguage: expect.objectContaining({ ja: 'Kore' }),
    });
  });

  it('renders ReflexStageBar with 8s/12s/20s selector, latency, onTime ratio, and 0s late warning', () => {
    const setReflexTimeLimit = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'reflex',
      setReflexTimeLimit,
      reflexState: {
        turnTimeLimitSec: 12,
        remainingSec: 0,
        turnStartedAtMs: null,
        totalTurns: 4,
        onTimeTurns: 3,
        latenciesMs: [900, 1100, 1400],
        lateWarning: true,
      },
    });

    render(<ReflexStageBar />);

    expect(screen.getByTestId('reflex-countdown')).toHaveTextContent('0s');
    expect(screen.getByTestId('reflex-avg-latency')).toHaveTextContent('1133 ms');
    expect(screen.getByTestId('reflex-ontime-ratio')).toHaveTextContent('3 / 4');
    expect(screen.getByTestId('reflex-late-notice')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('reflex-limit-8'));
    expect(setReflexTimeLimit).toHaveBeenCalledWith(8);
    fireEvent.click(screen.getByTestId('reflex-limit-20'));
    expect(setReflexTimeLimit).toHaveBeenCalledWith(20);
  });

  it('renders PronunciationDrillPanel with 1.0x/0.85x model replay, Retry, Next, jump pills, and self-pass toggle', () => {
    const playPronunciationModel = vi.fn();
    const retryCurrentPronunciationSentence = vi.fn();
    const nextPronunciationSentence = vi.fn();
    const selectPronunciationSentence = vi.fn();
    const togglePronunciationSelfPassed = vi.fn();

    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'pronunciation',
      activeLanguage: 'en',
      playPronunciationModel,
      retryCurrentPronunciationSentence,
      nextPronunciationSentence,
      selectPronunciationSentence,
      togglePronunciationSelfPassed,
      pronunciationState: {
        currentIndex: 0,
        attemptsByIndex: { 0: 2 },
        completedByIndex: { 0: false },
        phase: 'user_speak',
        sentences: [
          {
            index: 0,
            promptText: 'Could you clarify the delivery timeline?',
            attempts: 2,
            passed: false,
            feedbackVi: 'Cần nhấn rõ âm cuối của clarify.',
            lastUserTurnId: 'u1',
          },
          {
            index: 1,
            promptText: 'We will ship the update on Friday.',
            attempts: 0,
            passed: true,
            lastUserTurnId: null,
          },
        ],
      },
    });

    render(<PronunciationDrillPanel />);

    expect(screen.getByTestId('pronunciation-progress')).toHaveTextContent('Câu 1 / 2');
    expect(screen.getByTestId('pronunciation-attempts')).toHaveTextContent('2 lượt thử');
    expect(screen.getByTestId('pronunciation-target-sentence')).toHaveTextContent(
      'Could you clarify the delivery timeline?',
    );
    expect(screen.getByTestId('pronunciation-feedback')).toHaveTextContent(
      'Cần nhấn rõ âm cuối của clarify.',
    );

    // UX-MODE-25: one play button + a speed toggle instead of two play buttons.
    fireEvent.click(screen.getByTestId('pronunciation-play-btn'));
    expect(playPronunciationModel).toHaveBeenCalledWith(0, 1.0);

    fireEvent.click(screen.getByTestId('pronunciation-speed-toggle'));
    expect(screen.getByTestId('pronunciation-speed-toggle')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByTestId('pronunciation-play-btn'));
    expect(playPronunciationModel).toHaveBeenCalledWith(0, 0.85);

    fireEvent.click(screen.getByTestId('pronunciation-retry-btn'));
    expect(retryCurrentPronunciationSentence).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('pronunciation-next-btn'));
    expect(nextPronunciationSentence).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('pronunciation-self-pass-btn'));
    expect(togglePronunciationSelfPassed).toHaveBeenCalledWith(0);

    fireEvent.click(screen.getByTestId('pronunciation-pill-1'));
    expect(selectPronunciationSentence).toHaveBeenCalledWith(1);
  });

  it('renders RetellPhaseBar across listen_story, user_retell, and qa phases', () => {
    const replayRetellStory = vi.fn();
    const startRetellSpeaking = vi.fn();
    const finishRetellSpeaking = vi.fn();

    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'retell',
      replayRetellStory,
      startRetellSpeaking,
      finishRetellSpeaking,
      retellState: {
        phase: 'listen_story',
        qaTurnsCompleted: 0,
        isSpeakingRetell: false,
        fallbackUsed: false,
        passage: {
          titleVi: 'Lỡ chuyến tàu sáng',
          storyText: 'Minh missed the 8:15 train and took a bus.',
          keyPoints: ['Dậy muộn 10 phút', 'Lỡ tàu 8:15', 'Đi xe buýt thay thế'],
        },
      },
    });

    const { rerender } = render(<RetellPhaseBar />);

    expect(screen.getByTestId('retell-keypoint-count')).toHaveTextContent('3 ý chính');
    fireEvent.click(screen.getByTestId('retell-replay-slow-btn'));
    expect(replayRetellStory).toHaveBeenCalledWith(0.85);

    fireEvent.click(screen.getByTestId('retell-start-speaking-btn'));
    expect(startRetellSpeaking).toHaveBeenCalledTimes(1);

    useSessionStore.setState({
      retellState: {
        ...useSessionStore.getState().retellState!,
        phase: 'user_retell',
        isSpeakingRetell: true,
      },
    });
    rerender(<RetellPhaseBar />);
    fireEvent.click(screen.getByTestId('retell-finish-speaking-btn'));
    expect(finishRetellSpeaking).toHaveBeenCalledTimes(1);

    useSessionStore.setState({
      retellState: {
        ...useSessionStore.getState().retellState!,
        phase: 'qa',
        isSpeakingRetell: false,
        qaTurnsCompleted: 2,
      },
    });
    rerender(<RetellPhaseBar />);
    expect(screen.getByTestId('retell-qa-count')).toHaveTextContent('Đã trả lời: 2 lượt');
  });

  it('renders ObjectiveChecklistPanel and toggles checkedObjectives & mobile drawer', () => {
    const toggleObjectiveChecked = vi.fn((idx: number) => {
      useSessionStore.setState((prev) => ({
        checkedObjectives: prev.checkedObjectives.map((c, i) => (i === idx ? !c : c)),
      }));
    });
    useSessionStore.setState({
      activeScenario: makeScenario(),
      checkedObjectives: [false, false, false],
      toggleObjectiveChecked,
    });

    render(<ObjectiveChecklistPanel />);

    const toggleBtn = screen.getByTestId('objective-checklist-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const firstCheckbox = screen.getByRole('checkbox', {
      name: /Chào hỏi lịch sự và gọi 1 đồ uống/i,
    });
    fireEvent.click(firstCheckbox);
    expect(toggleObjectiveChecked).toHaveBeenCalledWith(0);
    expect(firstCheckbox).toBeChecked();
  });

  it('gates MicPttControl cleanly under hands_free for pronunciation and retell phases', () => {
    const setPttPressed = vi.fn();
    const toggleHandsFreePause = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      micMode: 'hands_free',
      a11yTapToTogglePtt: false,
      isPttPressed: false,
      isMicPaused: false,
      activeMode: 'pronunciation',
      setPttPressed,
      toggleHandsFreePause,
      pronunciationState: {
        currentIndex: 0,
        attemptsByIndex: {},
        completedByIndex: {},
        phase: 'model_audio',
        sentences: [
          { index: 0, promptText: 'Hello', attempts: 0, passed: false, lastUserTurnId: null },
        ],
      },
    });

    const { rerender } = render(<MicPttControl />);
    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).toBeDisabled();

    // user_speak enables PTT even when user setting is hands_free
    useSessionStore.setState({
      pronunciationState: {
        ...useSessionStore.getState().pronunciationState!,
        phase: 'user_speak',
      },
    });
    rerender(<MicPttControl />);
    expect(btn).toBeEnabled();
    fireEvent.pointerDown(btn, { pointerId: 1 });
    expect(setPttPressed).toHaveBeenCalledWith(true);

    // retell listen_story locks mic
    useSessionStore.setState({
      activeMode: 'retell',
      pronunciationState: null,
      retellState: {
        phase: 'listen_story',
        qaTurnsCompleted: 0,
        isSpeakingRetell: false,
        fallbackUsed: false,
        passage: { storyText: 'Story', keyPoints: ['A', 'B'] },
      },
    });
    rerender(<MicPttControl />);
    expect(btn).toBeDisabled();

    // retell user_retell uses pause/resume indicator even if micMode were push_to_talk
    useSessionStore.setState({
      micMode: 'push_to_talk',
      retellState: {
        ...useSessionStore.getState().retellState!,
        phase: 'user_retell',
        isSpeakingRetell: true,
      },
    });
    rerender(<MicPttControl />);
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);

    // retell qa: the real mic gate opens only on isPttPressed (auto-VAD is always disabled
    // for retell, SPEC-API-01), so the button must drive PTT even under hands_free (HF-04).
    toggleHandsFreePause.mockClear();
    setPttPressed.mockClear();
    useSessionStore.setState({
      micMode: 'hands_free',
      retellState: {
        ...useSessionStore.getState().retellState!,
        phase: 'qa',
        isSpeakingRetell: false,
      },
    });
    rerender(<MicPttControl />);
    expect(btn).toBeEnabled();
    fireEvent.pointerDown(btn, { pointerId: 2 });
    expect(setPttPressed).toHaveBeenCalledWith(true);
    expect(toggleHandsFreePause).not.toHaveBeenCalled();
  });

  it('StageScreen mounts lazy M4 mode panels, checklist, suppresses SilenceNudgeBanner & [H], and wires [R] locally', async () => {
    const playPronunciationModel = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'SilenceNudge',
      activeMode: 'pronunciation',
      activeTrack: 'beginner',
      activeLanguage: 'en',
      activeScenario: makeScenario(),
      checkedObjectives: [false, false, false],
      playPronunciationModel,
      pronunciationState: {
        currentIndex: 0,
        attemptsByIndex: {},
        completedByIndex: {},
        phase: 'user_speak',
        sentences: [
          {
            index: 0,
            promptText: 'Could I have an iced latte?',
            attempts: 0,
            passed: false,
            lastUserTurnId: null,
          },
        ],
      },
    });

    render(<StageScreen />);

    await waitFor(() => {
      expect(screen.getByTestId('pronunciation-drill-panel')).toBeInTheDocument();
      expect(screen.getByTestId('objective-checklist-panel')).toBeInTheDocument();
    });

    // SilenceNudgeBanner and GuidedTemplatesBar and [H] hint button are hidden in pronunciation
    expect(screen.queryByRole('button', { name: 'Gợi ý [H]' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Cần gợi ý mở đầu/i)).not.toBeInTheDocument();

    // Local [R] shortcut triggers playPronunciationModel(undefined, 0.85)
    fireEvent.keyDown(window, { key: 'r' });
    expect(playPronunciationModel).toHaveBeenCalledWith(undefined, 0.85);
  });

  it('DebriefScoreCard renders retellKeyPointsCovered, pronunciationSentenceResults, X/3 badge, and Retry Drill CTAs', () => {
    const startSession = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    const openMistake = makeOpenMistake();

    useAppStore.setState({
      mistakes: [openMistake],
      setActiveScreen,
    });
    useSessionStore.setState({
      sessionState: 'Debrief',
      startSession,
      activeSessionRecord: makeSession({
        mode: 'retell',
        situationId: 'en-a1-001',
        reflexMetrics: {
          turnTimeLimitSec: 12,
          totalTurns: 5,
          onTimeTurns: 4,
          avgResponseLatencyMs: 1120,
        },
        evaluation: {
          overallBand: 'B1',
          cefrEquivalent: 'B1',
          dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 }],
          audioPronunciationNotesVi: 'Tốt.',
          contextualFillerCount: 1,
          retellKeyPointsCovered: {
            covered: 2,
            total: 3,
            missedPointsVi: ['Đi xe buýt thay thế'],
          },
          pronunciationSentenceResults: [
            {
              promptText: 'Yesterday I went to work late.',
              attempts: 2,
              passed: true,
              feedbackVi: 'Âm cuối rõ ràng.',
            },
          ],
          upgradeLadder: [
            {
              userSaid: 'Yesterday I go to work late.',
              naturalTargetBand: 'Yesterday I went to work late.',
              plusOneBand: 'I arrived at the office behind schedule yesterday.',
              whyBetterVi: 'Chia động từ quá khứ và dùng cụm tự nhiên hơn.',
            },
          ],
          extractedMistakes: [
            {
              category: 'grammar_tense',
              patternSummary: 'Quên thì quá khứ đơn với yesterday',
              userUtterance: 'Yesterday I go to work late.',
              correctedUtterance: 'Yesterday I went to work late.',
              explanationVi: 'Dùng "went" thay vì "go".',
            },
          ],
          resolvedMistakeIds: [],
        },
      }),
    });

    render(<DebriefScoreCard />);

    expect(screen.getByTestId('debrief-reflex-summary')).toHaveTextContent('4/5');
    expect(screen.getByTestId('debrief-retell-keypoints')).toHaveTextContent('2 / 3 ý chính');
    expect(screen.getByTestId('debrief-retell-keypoints')).toHaveTextContent('Đi xe buýt thay thế');
    expect(screen.getByTestId('debrief-pronunciation-summary')).toHaveTextContent('1/1 câu đạt');
    expect(screen.getByTestId('debrief-mistake-progress-0')).toHaveTextContent('Đã sửa 1/3 lần');

    fireEvent.click(screen.getByTestId('retry-upgrade-0'));
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'en',
        mode: 'pronunciation',
        situationId: 'en-a1-001',
        targetSentences: [
          'Yesterday I went to work late.',
          'I arrived at the office behind schedule yesterday.',
        ],
        targetMistakeIds: ['mistake-en-1'],
      }),
    );
    expect(setActiveScreen).toHaveBeenCalledWith('stage');

    startSession.mockClear();
    setActiveScreen.mockClear();

    fireEvent.click(screen.getByTestId('retry-mistake-0'));
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'en',
        mode: 'pronunciation',
        targetSentences: ['Yesterday I went to work late.'],
        targetMistakeIds: ['mistake-en-1'],
      }),
    );
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('MistakeBankPanel launches Retry Drill only for open mistakes with targetMistakeIds + targetSentences', () => {
    const startSession = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    const openMistake = makeOpenMistake();
    const resolvedMistake = makeOpenMistake({
      id: 'mistake-en-resolved',
      patternSummary: 'Đã sửa xong',
      status: 'resolved',
      resolvedCount: 3,
    });

    useAppStore.setState({
      mistakes: [openMistake, resolvedMistake],
      setActiveScreen,
    });
    useSessionStore.setState({ startSession });

    render(<MistakeBankPanel />);

    expect(screen.getByTestId('mistake-retry-drill-mistake-en-1')).toBeInTheDocument();
    expect(screen.queryByTestId('mistake-retry-drill-mistake-en-resolved')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mistake-retry-drill-mistake-en-1'));
    expect(startSession).toHaveBeenCalledWith({
      language: 'en',
      mode: 'coach',
      track: useAppStore.getState().settings.preferredTrack,
      targetBand: useAppStore.getState().settings.preferredBand,
      targetMistakeIds: ['mistake-en-1'],
      targetSentences: ['Yesterday I went to work late.'],
    });
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('LibraryScreen preserves 5-tab tablist and renders lazy SpeakingProgressChart inside progress tab', async () => {
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        dailySpeakingGoalMinutes: 15,
      },
      sessions: [
        makeSession({
          id: 's1',
          topicTitle: 'Standup Update',
          speedMetric: 105,
          fillerCount: 1,
          evaluation: {
            overallBand: 'B2',
            cefrEquivalent: 'B2',
            dimensions: [],
            audioPronunciationNotesVi: 'Good',
            contextualFillerCount: 1,
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
      ],
    });

    render(<LibraryScreen />);

    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs).toHaveLength(4);

    fireEvent.click(screen.getByRole('tab', { name: /Lộ trình & Radar/i }));

    await waitFor(() => {
      expect(screen.getByTestId('speaking-progress-chart')).toBeInTheDocument();
    });
    expect(screen.getByTestId('speaking-minutes-14d-svg')).toBeInTheDocument();
    expect(screen.getByTestId('speaking-fluency-20s-svg')).toBeInTheDocument();
    expect(screen.getByText('Mục tiêu: 15 phút/ngày')).toBeInTheDocument();
    expect(screen.getByText('Standup Update')).toBeInTheDocument();
    expect(screen.getByText('105 WPM')).toBeInTheDocument();
  });

  it('SpeakingProgressChart renders empty state cleanly when no sessions exist', () => {
    useAppStore.setState({ sessions: [] });
    render(<SpeakingProgressChart />);
    expect(screen.getByTestId('speaking-minutes-14d-svg')).toBeInTheDocument();
    expect(screen.getByTestId('speaking-progress-empty')).toBeInTheDocument();

    // 0-minute bars must rest flush on the baseline (y + height === 116 = PAD_T + plotH)
    const bars = Array.from(
      screen.getByTestId('speaking-minutes-14d-svg').querySelectorAll('rect'),
    );
    expect(bars).toHaveLength(14);
    for (const bar of bars) {
      const y = Number(bar.getAttribute('y'));
      const h = Number(bar.getAttribute('height'));
      expect(y + h).toBe(116);
    }
  });

  it('SpeakingProgressChart renders circle markers for 1-session speed trendline and MicPttControl shows done label', () => {
    useAppStore.setState({
      sessions: [makeSession({ id: 'single-1', speedMetric: 92 })],
    });
    render(<SpeakingProgressChart />);
    const fluencySvg = screen.getByTestId('speaking-fluency-20s-svg');
    const circles = fluencySvg.querySelectorAll('circle');
    expect(circles).toHaveLength(1);
    expect(circles[0]?.getAttribute('r')).toBe('3');

    cleanup();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'pronunciation',
      pronunciationState: {
        sentences: [
          {
            index: 0,
            promptText: 'Hello world.',
            attempts: 1,
            passed: true,
            lastUserTurnId: 'turn-1',
          },
        ],
        currentIndex: 0,
        phase: 'done',
        attemptsByIndex: { 0: 1 },
        completedByIndex: { 0: true },
      },
    });
    render(<MicPttControl />);
    expect(screen.getByTestId('mic-ptt-button')).toHaveAttribute(
      'aria-label',
      'Đã hoàn thành lượt luyện',
    );
  });
});
