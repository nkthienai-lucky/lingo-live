import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { ReflexRuntimeState } from '../../src/state/sessionTypes';
import DiaryTimerBar from '../../src/ui/components/m3/DiaryTimerBar';
import Drill432Panel from '../../src/ui/components/m3/Drill432Panel';
import DebateStagePanel from '../../src/ui/components/m4/DebateStagePanel';
import PronunciationDrillPanel from '../../src/ui/components/m4/PronunciationDrillPanel';
import ReflexStageBar from '../../src/ui/components/m4/ReflexStageBar';
import RetellPhaseBar from '../../src/ui/components/m4/RetellPhaseBar';
import InterpretControls from '../../src/ui/components/m3/InterpretControls';
import DebateSetupBar from '../../src/ui/components/m3/DebateSetupBar';
import { isAdvancedDebateBand } from '../../src/ui/components/m4/debateBands';
import { seriousAxeViolations } from './helpers/axeScan';

beforeEach(() => {
  resetAppStoreForTesting();
  resetSessionStoreForTesting();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function primaryButtons(container: HTMLElement) {
  return container.querySelectorAll('button.ll-btn--primary');
}

describe('Diary on PhaseBar (UX-MODE-20/21/27)', () => {
  it('ready: one primary "Bắt đầu nói", frozen clock, click starts the drill', async () => {
    const startDrillSpeaking = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'diary',
      startDrillSpeaking,
      diaryState: { totalSeconds: 120, remainingSec: 120, phase: 'ready' },
    });
    const { container } = render(<DiaryTimerBar />);

    expect(screen.getByRole('timer')).toHaveTextContent('02:00');
    expect(screen.getByTestId('diary-remaining-clock')).toHaveTextContent('02:00');
    expect(container.querySelector('[data-status="ready"]')).toHaveTextContent('Sẵn sàng');
    expect(primaryButtons(container)).toHaveLength(1);
    expect(screen.getByTestId('diary-start-btn')).toHaveTextContent('Bắt đầu nói');
    expect(screen.queryByTestId('diary-finish-early-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('diary-start-btn'));
    expect(startDrillSpeaking).toHaveBeenCalledTimes(1);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it('monologue: finish is the one primary; paused shows the badge and "Tiếp tục"', () => {
    const toggleHandsFreePause = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'diary',
      isMicPaused: true,
      toggleHandsFreePause,
      diaryState: { totalSeconds: 120, remainingSec: 95, phase: 'monologue' },
    });
    const { container } = render(<DiaryTimerBar />);

    expect(primaryButtons(container)).toHaveLength(1);
    expect(screen.getByTestId('diary-finish-early-btn')).toBeEnabled();
    expect(screen.getByText('Tạm dừng')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('diary-resume-btn'));
    expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);
  });

  it('announces the 30s milestone once, not every tick (UX-XC-08)', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'diary',
      diaryState: { totalSeconds: 120, remainingSec: 32, phase: 'monologue' },
    });
    render(<DiaryTimerBar />);
    const announcer = screen.getByTestId('phase-announcer');
    expect(announcer).toHaveTextContent('');
    act(() => {
      useSessionStore.setState({
        diaryState: { totalSeconds: 120, remainingSec: 31, phase: 'monologue' },
      });
    });
    expect(announcer).toHaveTextContent('');
    act(() => {
      useSessionStore.setState({
        diaryState: { totalSeconds: 120, remainingSec: 30, phase: 'monologue' },
      });
    });
    expect(announcer.textContent).toMatch(/30/);
  });
});

describe('4-3-2 on PhaseBar (UX-MODE-20/22)', () => {
  const base = {
    roundIndex: 1 as const,
    roundSeconds: 180,
    remainingSec: 180,
    rounds: [],
    currentTips: [],
  };

  it.each([
    ['ready', 'drill432-start-btn'],
    ['speaking', 'drill432-complete-round-btn'],
    ['ready_next', 'drill432-next-round-btn'],
  ] as const)('%s has exactly one primary action (%s)', (phase, testId) => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'drill_432',
      drill432State: { ...base, phase },
    });
    const { container } = render(<Drill432Panel />);
    expect(primaryButtons(container)).toHaveLength(1);
    expect(within(container).getByTestId(testId)).toBeInTheDocument();
    expect(screen.getByTestId('drill432-round-badge')).toHaveTextContent('Vòng 1 · 180 giây');
  });
});

describe('Reflex (UX-MODE-26)', () => {
  const state = (over: Partial<ReflexRuntimeState> = {}): ReflexRuntimeState => ({
    turnTimeLimitSec: 12,
    remainingSec: 12,
    turnStartedAtMs: null,
    totalTurns: 0,
    onTimeTurns: 0,
    latenciesMs: [],
    lateWarning: false,
    ...over,
  });

  it('shows "—" before the first latency and a waiting_question state', () => {
    useSessionStore.setState({ sessionState: 'Ready', activeMode: 'reflex', reflexState: state() });
    render(<ReflexStageBar />);
    expect(screen.getByTestId('reflex-avg-latency')).toHaveTextContent('Phản hồi trung bình: —');
    expect(screen.getByTestId('reflex-avg-latency')).not.toHaveTextContent('0 ms');
    expect(screen.getByTestId('reflex-status-note')).toHaveTextContent('Chờ câu hỏi');
    expect(screen.getByTestId('reflex-limit-8')).toBeEnabled();
  });

  it('locks the limit while the clock runs and unlocks it between turns', () => {
    const setReflexTimeLimit = vi.fn();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'reflex',
      setReflexTimeLimit,
      reflexState: state({ turnStartedAtMs: 1000, remainingSec: 9 }),
    });
    render(<ReflexStageBar />);
    expect(screen.getByTestId('reflex-limit-8')).toBeDisabled();
    fireEvent.click(screen.getByTestId('reflex-limit-8'));
    expect(setReflexTimeLimit).not.toHaveBeenCalled();

    act(() => {
      useSessionStore.setState({ reflexState: state({ latenciesMs: [900] }) });
    });
    expect(screen.getByTestId('reflex-limit-8')).toBeEnabled();
    expect(screen.getByTestId('reflex-avg-latency')).toHaveTextContent('900 ms');
  });
});

describe('Retell (UX-MODE-22/23)', () => {
  const retell = (over: Record<string, unknown>) => ({
    phase: 'user_retell' as const,
    qaTurnsCompleted: 0,
    isSpeakingRetell: true,
    fallbackUsed: false,
    passage: { titleVi: 'Truyện', storyText: 'A story.', keyPoints: ['a', 'b', 'c'] },
    ...over,
  });

  it('reads elapsed time from the store: amber note at 60s, red note at 90s, no reset on remount', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'retell',
      retellState: retell({ elapsedSec: 45 }),
    });
    const first = render(<RetellPhaseBar />);
    expect(screen.getByRole('timer')).toHaveTextContent('00:45');
    expect(screen.queryByTestId('retell-elapsed-note')).toBeNull();

    act(() => {
      useSessionStore.setState({ retellState: retell({ elapsedSec: 62 }) });
    });
    expect(screen.getByTestId('retell-elapsed-note')).toHaveTextContent('Đủ tối thiểu');

    act(() => {
      useSessionStore.setState({ retellState: retell({ elapsedSec: 91 }) });
    });
    expect(screen.getByTestId('retell-elapsed-note')).toHaveTextContent('Nên kết thúc');
    expect(screen.getByRole('timer')).toHaveAttribute('data-over', 'true');

    first.unmount();
    render(<RetellPhaseBar />);
    expect(screen.getByRole('timer')).toHaveTextContent('01:31');
  });

  it('qa: question counter, and the primary "Kết thúc & xem Debrief" only after 2 answers', () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'retell',
      endSession,
      retellState: retell({ phase: 'qa', isSpeakingRetell: false, qaTurnsCompleted: 1 }),
    });
    const { container } = render(<RetellPhaseBar />);
    expect(screen.getByTestId('retell-qa-question')).toHaveTextContent('Câu hỏi 2/2');
    expect(primaryButtons(container)).toHaveLength(0);
    expect(screen.getByTestId('retell-finish-session-early-btn')).toBeInTheDocument();

    act(() => {
      useSessionStore.setState({
        retellState: retell({ phase: 'qa', isSpeakingRetell: false, qaTurnsCompleted: 2 }),
      });
    });
    expect(primaryButtons(container)).toHaveLength(1);
    fireEvent.click(screen.getByTestId('retell-finish-session-btn'));
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('retell-finish-session-btn')).toHaveTextContent(
      'Kết thúc & xem Debrief',
    );
  });
});

describe('Pronunciation (UX-MODE-22/25)', () => {
  const sentence = (over: Record<string, unknown> = {}) => ({
    index: 0,
    promptText: 'Could you clarify?',
    attempts: 1,
    passed: false,
    lastUserTurnId: null,
    ...over,
  });
  const pron = (phase: 'user_speak' | 'done', sentences = [sentence()]) => ({
    currentIndex: 0,
    attemptsByIndex: { 0: 1 },
    completedByIndex: { 0: false },
    phase,
    sentences,
  });

  it('labels the Mic step by Tap-to-Toggle', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'pronunciation',
      a11yTapToTogglePtt: false,
      pronunciationState: pron('user_speak'),
    });
    render(<PronunciationDrillPanel />);
    expect(screen.getAllByText(/Nhấn giữ nút Micro/).length).toBeGreaterThan(0);
    act(() => {
      useSessionStore.setState({ a11yTapToTogglePtt: true });
    });
    expect(screen.getAllByText(/Chạm nút Micro để bắt đầu/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nhấn giữ nút Micro/)).toBeNull();
  });

  it('shows "Chấm phát âm: Đạt 3/4", a success-coloured feedback and no English label', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'pronunciation',
      pronunciationState: pron('user_speak', [
        sentence({
          decisionPassed: true,
          decisionScore: 3,
          decisionConfidence: 0.8,
          feedbackVi: 'Tốt.',
        }),
      ]),
    });
    render(<PronunciationDrillPanel />);
    expect(screen.getByTestId('pronunciation-decision-badge')).toHaveTextContent(
      'Chấm phát âm: Đạt 3/4',
    );
    expect(screen.getByTestId('pronunciation-decision-badge')).not.toHaveTextContent('AI Decision');
    expect(screen.getByTestId('pronunciation-feedback')).toHaveAttribute('data-result', 'pass');
  });

  it('done: the primary becomes "Kết thúc & xem Debrief" and ends the session', async () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'pronunciation',
      endSession,
      pronunciationState: pron('done'),
    });
    const { container } = render(<PronunciationDrillPanel />);
    expect(screen.queryByTestId('pronunciation-next-btn')).toBeNull();
    expect(primaryButtons(container)).toHaveLength(1);
    fireEvent.click(screen.getByTestId('pronunciation-finish-btn'));
    expect(endSession).toHaveBeenCalledTimes(1);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('Debate (UX-MODE-19)', () => {
  it('tapping a connector chip shows its meaning and never calls browser TTS', () => {
    const speak = vi.fn();
    vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() });
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'debate',
      activeLanguage: 'en',
      activeTargetBand: 'B1',
      turns: [],
    });
    render(<DebateStagePanel />);
    fireEvent.click(screen.getByTestId('debate-connector-chip-0'));
    expect(speak).not.toHaveBeenCalled();
    expect(screen.getByText(/Mở bài: Theo quan điểm của tôi/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shows "Lượt n/6" and lets the learner move the stage by hand (UX-MODE-28)', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'debate',
      activeLanguage: 'en',
      activeTargetBand: 'B1',
      turns: [],
    });
    render(<DebateStagePanel />);
    expect(screen.getByTestId('debate-turn-progress')).toHaveTextContent('Lượt 1/6');
    const active = () =>
      screen.getByTestId('debate-round-indicator').querySelector('[aria-current]');
    expect(active()).toHaveTextContent('Mở bài');
    expect(screen.queryByTestId('debate-prev-stage-btn')).toBeNull();

    fireEvent.click(screen.getByTestId('debate-next-stage-btn'));
    expect(active()).toHaveTextContent('Phản biện');
    fireEvent.click(screen.getByTestId('debate-next-stage-btn'));
    expect(active()).toHaveTextContent('Kết luận');
    expect(screen.queryByTestId('debate-next-stage-btn')).toBeNull();
    fireEvent.click(screen.getByTestId('debate-prev-stage-btn'));
    expect(active()).toHaveTextContent('Phản biện');
  });

  it('shares one advanced-band rule between setup and stage (UX-MODE-34)', () => {
    expect(isAdvancedDebateBand('IELTS 7.0')).toBe(true);
    expect(isAdvancedDebateBand('B1')).toBe(false);
    // A score scale beyond 9 (TOEIC) is not "7.0+".
    expect(isAdvancedDebateBand('160')).toBe(false);
    useAppStore.setState({ settings: { ...useAppStore.getState().settings, preferredBand: 'B1' } });
    render(<DebateSetupBar />);
    expect(screen.getByTestId('debate-band-advisory')).toBeInTheDocument();
  });
});

describe('Interpret rule (UX-MODE-30)', () => {
  it('states the rule as "VI ➜ EN" and has no Rollover counter', () => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'interpret',
      activeLanguage: 'en',
      interpretDirection: 'to_target',
      interpretRolloverCount: 3,
    });
    render(<InterpretControls />);
    expect(screen.getByTestId('interpret-direction-label')).toHaveTextContent('VI ➜ EN');
    expect(screen.getByTestId('interpret-rule')).toHaveTextContent(
      'Bạn nói tiếng Việt, AI chỉ dịch sang EN',
    );
    expect(screen.queryByText(/Rollover/)).toBeNull();
  });
});
