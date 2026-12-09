import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExamQuestionItem } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetExamClockHolds } from '../../src/state/examRunner';
import {
  resetSessionStoreForTesting,
  useSessionStore,
  type ExamRuntimeState,
} from '../../src/state/sessionStore';
import { ConfirmEndExamModal } from '../../src/ui/components/ConfirmEndExamModal';
import { ExamControlHeader } from '../../src/ui/components/ExamControlHeader';
import { StageScreen } from '../../src/ui/screens/StageScreen';
import { seriousAxeViolations } from './helpers/axeScan';

function q(over: Partial<ExamQuestionItem>): ExamQuestionItem {
  return {
    qNum: 1,
    partId: 'p1',
    turnControlMode: 'locked_timer',
    promptSource: 'ai_live',
    prepSeconds: 45,
    speakSeconds: 30,
    hasScratchpad: false,
    promptText: 'Describe the picture on your screen.',
    ...over,
  };
}

function setExam(
  questions: ExamQuestionItem[],
  patch: Partial<ExamRuntimeState> = {},
  session: Record<string, unknown> = {},
) {
  useSessionStore.setState({
    sessionState: 'Ready',
    readySubState: 'ExamPrep',
    activeMode: 'exam_sim',
    activeTrack: 'exam',
    activeLanguage: 'en',
    examState: {
      examId: 'toeic-speaking-01',
      titleVi: 'Đề thi thử TOEIC',
      questions,
      questionIndex: 0,
      phase: 'prep',
      remainingSec: 45,
      scratchpadByQNum: {},
      announcementText: '',
      ...patch,
    },
    ...session,
  });
}

describe('WP-2.5 exam focus layout', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetExamClockHolds();
    useAppStore.setState({ activeScreen: 'stage', isSecureContext: true });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('strict vs practice (UX-MODE-06)', () => {
    it('practice keeps the learner aids and labels itself', async () => {
      setExam([q({ qNum: 1 })], {}, { examStrictness: 'practice' });
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      expect(screen.getByTestId('stage-transcript-region')).toBeInTheDocument();
      expect(screen.getByTestId('stage-dock-hint-btn')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bỏ qua chuẩn bị/ })).toBeInTheDocument();
      expect(screen.getByText('Chế độ luyện')).toBeInTheDocument();
      expect(screen.getByRole('main')).toHaveAttribute('data-exam-strictness', 'practice');
    });

    it('strict hides hint, transcript, speaking clock, TPM below 75% and the skip/reveal aids', async () => {
      setExam(
        [q({ qNum: 1, partId: 'repeat' })],
        {},
        { examStrictness: 'strict', tpmTokens: 1000, tpmLimit: 65000 },
      );
      const { container } = render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      expect(screen.getByRole('main')).toHaveAttribute('data-exam-strictness', 'strict');
      expect(screen.queryByTestId('stage-transcript-region')).toBeNull();
      expect(screen.queryByTestId('stage-dock-hint-btn')).toBeNull();
      expect(screen.queryByTestId('tpm-ring')).toBeNull();
      expect(screen.queryByText(/Thời gian nói/)).toBeNull();
      expect(screen.queryByRole('button', { name: /Bỏ qua chuẩn bị/ })).toBeNull();
      expect(screen.queryByText('Chế độ luyện')).toBeNull();
      expect(container.querySelector('[aria-label="Gợi ý hội thoại"]')).toBeNull();
    });

    it('strict shows the TPM guard once usage reaches 75%', () => {
      setExam([q({})], {}, { examStrictness: 'strict', tpmTokens: 60000, tpmLimit: 65000 });
      render(<StageScreen />);
      expect(screen.getByTestId('tpm-ring')).toBeInTheDocument();
    });

    it('practice opens the hint with H, strict ignores it', async () => {
      setExam([q({})], {}, { examStrictness: 'practice' });
      const practice = render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'h' });
      expect(screen.getByRole('button', { name: 'Đóng gợi ý' })).toBeInTheDocument();
      practice.unmount();

      setExam([q({})], {}, { examStrictness: 'strict' });
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      fireEvent.keyDown(window, { key: 'h' });
      expect(screen.queryByRole('button', { name: 'Đóng gợi ý' })).toBeNull();
    });

    it('the Beginner track is always practice, whatever the session says', async () => {
      setExam([q({})], {}, { examStrictness: 'strict', activeTrack: 'beginner' });
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      expect(screen.getByRole('main')).toHaveAttribute('data-exam-strictness', 'practice');
    });

    it('does not show the invented 4-panel storyboard in strict', async () => {
      const topik = q({ partId: 'picture_sequence', promptText: 'Describe the pictures.' });
      setExam([topik], {}, { examStrictness: 'practice', activeLanguage: 'ko' });
      const { unmount } = render(<StageScreen />);
      expect(await screen.findByTestId('exam-visual-storyboard')).toBeInTheDocument();
      expect(screen.getByTestId('exam-storyboard-fallback-note')).toHaveTextContent(
        'không phải đề',
      );
      unmount();
      setExam([topik], {}, { examStrictness: 'strict', activeLanguage: 'ko' });
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      expect(screen.queryByTestId('exam-visual-storyboard')).toBeNull();
    });
  });

  describe('phase bar (UX-MODE-01/03/04/05/09/10/14/15)', () => {
    it('shows a single ghost "Nộp bài" and no red header end button', async () => {
      setExam([q({})]);
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      expect(screen.getAllByRole('button', { name: /Nộp bài/ })).toHaveLength(1);
      expect(screen.queryByRole('button', { name: /Kết thúc/ })).toBeNull();
    });

    it('opens the early-submit dialog from the bar and from Esc', async () => {
      setExam([q({})]);
      render(<StageScreen />);
      await screen.findByTestId('exam-phase-bar');
      fireEvent.click(screen.getByRole('button', { name: /Nộp bài/ }));
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục làm bài' }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('keeps the bar sticky and ahead of the stimulus', () => {
      setExam([q({ imageAssetPath: '/packs/images/x.webp' })]);
      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      const bar = screen.getByTestId('mode-shell-bar');
      expect(bar.className).toContain('sticky');
      expect(
        bar.compareDocumentPosition(screen.getByRole('img')) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('reading shows "Đang đọc đề..." with an indeterminate bar, never 00:00', () => {
      setExam([q({})], { phase: 'reading', remainingSec: 0 });
      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByTestId('exam-reading-indicator')).toHaveTextContent('Đang đọc đề...');
      expect(screen.getByTestId('exam-indeterminate-bar')).toBeInTheDocument();
      expect(screen.queryByTestId('exam-countdown-timer')).toBeNull();
      expect(screen.queryByText('00:00')).toBeNull();
    });

    it('sizes the clock >= 28px and >= 40px while speaking', () => {
      setExam([q({})], { phase: 'prep', remainingSec: 12 });
      const { rerender } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByTestId('exam-countdown-timer').className).toContain('text-3xl');
      act(() => {
        useSessionStore.setState((s) => ({
          examState: s.examState ? { ...s.examState, phase: 'speak', remainingSec: 30 } : null,
        }));
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByTestId('exam-countdown-timer').className).toContain('text-[2.5rem]');
    });

    it('announces each phase change with the question number and duration', () => {
      setExam([q({}), q({ qNum: 2 })], { phase: 'prep', remainingSec: 45 });
      const { rerender } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      const announcer = screen.getByTestId('exam-phase-announcer');
      expect(announcer).toHaveAttribute('aria-live', 'assertive');
      expect(announcer).toHaveTextContent('Câu 1/2 · Chuẩn bị 45 giây');
      act(() => {
        useSessionStore.setState((s) => ({
          examState: s.examState ? { ...s.examState, phase: 'speak', remainingSec: 30 } : null,
        }));
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(announcer).toHaveTextContent('Bắt đầu nói — 30 giây');
    });

    it('builds the stepper from the real configuration and never steps back (TOEIC Q8)', () => {
      setExam([q({ qNum: 8, infoReadingSeconds: 45, prepSeconds: 30 })], {
        phase: 'info',
        remainingSec: 40,
      });
      const { rerender } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      const items = () => within(screen.getByRole('list')).getAllByRole('listitem');
      expect(items().map((li) => li.textContent)).toEqual([
        '1. Đọc bảng',
        '2. Nghe đề',
        '3. Chuẩn bị',
        '4. Nói',
      ]);
      expect(items()[0]).toHaveAttribute('aria-current', 'step');
      act(() => {
        useSessionStore.setState((s) => ({
          examState: s.examState ? { ...s.examState, phase: 'reading', remainingSec: 0 } : null,
        }));
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(items()[1]).toHaveAttribute('aria-current', 'step');
      expect(screen.getByText(/Bước 2\/4 · Nghe đề/)).toBeInTheDocument();
    });

    it('skips the prep step when prepSeconds is 0', () => {
      setExam([q({ prepSeconds: 0 })], { phase: 'reading', remainingSec: 0 });
      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(2);
    });

    it('IELTS flexible_ptt has one speaking control: only "Xong câu trả lời" in the header', () => {
      setExam([q({ turnControlMode: 'flexible_ptt' })], { phase: 'speak', remainingSec: 30 });
      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByRole('button', { name: 'Xong câu trả lời' })).toBeInTheDocument();
      expect(screen.queryByTestId('exam-flexible-start-btn')).toBeNull();
      expect(screen.queryByRole('button', { name: /Bắt đầu trả lời/ })).toBeNull();
      expect(screen.getByText(/Bấm micro để trả lời/)).toBeInTheDocument();
    });

    it('does not show VAD/PTT/.m4a jargon', () => {
      setExam([q({ promptSource: 'static_audio' })], { phase: 'reading', remainingSec: 0 });
      const { container } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(container.textContent).not.toMatch(/VAD|PTT|\.m4a/);
      expect(screen.getByText('Micro tự bật khi đến lượt nói')).toBeInTheDocument();
    });

    it('flashes "start speaking" for 600ms on a timed answer', () => {
      vi.useFakeTimers();
      try {
        setExam([q({})], { phase: 'speak', remainingSec: 30 });
        render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
        expect(screen.getByTestId('exam-speak-flash')).toBeInTheDocument();
        act(() => {
          vi.advanceTimersByTime(650);
        });
        expect(screen.queryByTestId('exam-speak-flash')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('has no serious axe violations', async () => {
      setExam([q({ cueCardBullets: ['What it is', 'Why'] })]);
      const { container } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(await seriousAxeViolations(container)).toEqual([]);
    });
  });

  describe('reconnect (UX-MODE-07)', () => {
    it('shows the paused banner, then announces the resume with the remaining time', () => {
      setExam([q({}), q({ qNum: 2 }), q({ qNum: 3 }), q({ qNum: 4 })], {
        questionIndex: 3,
        phase: 'speak',
        remainingSec: 23,
      });
      render(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      act(() => {
        useSessionStore.setState({ sessionState: 'Reconnecting' });
      });
      expect(screen.getByTestId('exam-reconnecting-banner')).toHaveTextContent(
        'Đang nối lại — đồng hồ tạm dừng',
      );
      act(() => {
        useSessionStore.setState({ sessionState: 'Ready' });
      });
      expect(screen.queryByTestId('exam-reconnecting-banner')).toBeNull();
      expect(screen.getByTestId('exam-phase-announcer')).toHaveTextContent(
        'Tiếp tục câu 4 · còn 00:23',
      );
    });
  });

  describe('early-submit dialog (UX-MODE-08)', () => {
    function renderModal(strict: boolean) {
      const suspend = vi.fn(() => vi.fn());
      useSessionStore.setState({ suspendMicGate: suspend });
      setExam(
        [q({}), q({ qNum: 2 })],
        { phase: 'speak', remainingSec: 23 },
        {
          examStrictness: strict ? 'strict' : 'practice',
        },
      );
      render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      return suspend;
    }

    it('strict: says the clock keeps running with the time left, and leaves the mic alone', () => {
      const suspend = renderModal(true);
      expect(screen.getByRole('alertdialog')).toHaveTextContent('Đồng hồ vẫn chạy — còn 00:23');
      expect(suspend).not.toHaveBeenCalledWith('exam_submit_confirm');
    });

    it('practice: stops the clock and closes the mic gate while the dialog is open', () => {
      const suspend = renderModal(false);
      expect(screen.getByRole('alertdialog')).toHaveTextContent('tạm dừng');
      expect(suspend).toHaveBeenCalledWith('exam_submit_confirm');
    });

    it('counts the question in progress separately from the finished ones', () => {
      render(
        <ConfirmEndExamModal
          isOpen
          completedCount={2}
          totalCount={11}
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
        />,
      );
      expect(screen.getByRole('alertdialog')).toHaveTextContent(
        'Đã xong 2/11. Câu 3 đang làm dở sẽ được chấm phần đã ghi.',
      );
    });
  });

  describe('Stage dock and context rail (UX-STG-05/29)', () => {
    it('opens the hint sheet from the dock and exposes a "⋯" menu with end-session', () => {
      useSessionStore.setState({
        sessionState: 'Ready',
        activeMode: 'roleplay',
        activeLanguage: 'en',
        activeScenario: {
          id: 's',
          language: 'en',
          track: 'everyday',
          minBand: 'A2',
          maxBand: 'B2',
          titleVi: 'Cà phê',
          aiPersona: 'Barista',
          openingPrompt: 'Hi',
          objectiveChecklist: ['Order a drink'],
          warmupPhrases: [],
          templates: [],
          staticHints: ['Mention hot or iced'],
        },
      });
      render(<StageScreen />);
      const dock = screen.getByTestId('stage-mic-dock');
      fireEvent.click(within(dock).getByTestId('stage-dock-hint-btn'));
      expect(screen.getByRole('button', { name: 'Đóng gợi ý' })).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });

      const more = within(dock).getByTestId('stage-dock-more-btn');
      expect(more).toHaveAttribute('aria-haspopup', 'menu');
      fireEvent.click(more);
      expect(within(dock).getByRole('menuitem', { name: 'Kết thúc phiên' })).toBeInTheDocument();
      fireEvent.keyDown(within(dock).getByRole('menu'), { key: 'Escape' });
      expect(within(dock).queryByRole('menu')).toBeNull();
    });

    it('mounts the StageContextRail once (objectives + hints tabs) instead of stacked cards', async () => {
      useSessionStore.setState({
        sessionState: 'Ready',
        activeMode: 'roleplay',
        activeLanguage: 'en',
        activeScenario: {
          id: 's',
          language: 'en',
          track: 'everyday',
          minBand: 'A2',
          maxBand: 'B2',
          titleVi: 'Cà phê',
          aiPersona: 'Barista',
          openingPrompt: 'Hi',
          objectiveChecklist: ['Order a drink'],
          warmupPhrases: [],
          templates: [],
          staticHints: ['Mention hot or iced'],
        },
      });
      render(<StageScreen />);
      expect(await screen.findAllByRole('tab')).toHaveLength(2);
      expect(screen.getAllByTestId('objective-checklist-panel')).toHaveLength(1);
    });

    it('renders the Coach recast spotlight at most once', async () => {
      useSessionStore.setState({
        sessionState: 'Ready',
        activeMode: 'coach',
        activeLanguage: 'en',
        turns: [
          {
            id: 'a',
            speaker: 'ai',
            text: 'Good. [RECAST: I would like a coffee.]',
            durationSec: 1,
            hasAudioClip: false,
            timestampMs: 1,
          },
        ],
      });
      const { container } = render(<StageScreen />);
      await screen.findAllByText(/I would like a coffee/);
      expect(
        container.querySelectorAll('[data-testid="coach-recast-spotlight"]').length,
      ).toBeLessThanOrEqual(1);
    });
  });
});
