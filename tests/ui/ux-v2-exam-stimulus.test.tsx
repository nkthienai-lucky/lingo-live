import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExamQuestionItem } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetExamClockHolds } from '../../src/state/examRunner';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { ExamControlHeader } from '../../src/ui/components/ExamControlHeader';
import {
  EXAM_PART_INTERSTITIAL_MS,
  formatExamPartName,
} from '../../src/ui/components/mode/ExamPartInterstitial';

function q(over: Partial<ExamQuestionItem>): ExamQuestionItem {
  return {
    qNum: 1,
    partId: 'part1',
    turnControlMode: 'locked_timer',
    promptSource: 'ai_live',
    prepSeconds: 0,
    speakSeconds: 30,
    hasScratchpad: false,
    promptText: 'Describe the picture.',
    ...over,
  };
}

function setExam(questions: ExamQuestionItem[], questionIndex = 0) {
  useSessionStore.setState({
    sessionState: 'Ready',
    activeMode: 'exam_sim',
    activeTrack: 'exam',
    activeLanguage: 'en',
    examState: {
      examId: 'toeic-speaking-01',
      titleVi: 'Đề thi thử TOEIC',
      questions,
      questionIndex,
      phase: 'reading',
      remainingSec: 0,
      scratchpadByQNum: {},
      announcementText: '',
    },
  });
}

describe('WP-3.6 exam stimulus', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetExamClockHolds();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  describe('Part interstitial (UX-MODE-16)', () => {
    it('shows the next Part for ~1.8s only when the Part changes, without touching the runner', () => {
      vi.useFakeTimers();
      const qs = [
        q({ qNum: 1, partId: 'part1' }),
        q({ qNum: 2, partId: 'part1' }),
        q({ qNum: 3, partId: 'part2', prepSeconds: 30 }),
      ];
      setExam(qs, 0);
      render(<ExamControlHeader onRequestEndExam={() => undefined} />);
      expect(screen.queryByTestId('exam-part-interstitial')).toBeNull();

      act(() => setExam(qs, 1));
      expect(screen.queryByTestId('exam-part-interstitial')).toBeNull();

      act(() => setExam(qs, 2));
      const card = screen.getByTestId('exam-part-interstitial');
      expect(card).toHaveTextContent('Chuyển sang Part 2');
      expect(card).toHaveTextContent('Chưa tính giờ');
      expect(card).toHaveTextContent('Nghe đề → Chuẩn bị → Nói');

      act(() => {
        vi.advanceTimersByTime(EXAM_PART_INTERSTITIAL_MS + 10);
      });
      expect(screen.queryByTestId('exam-part-interstitial')).toBeNull();
    });

    it('names free-form part ids readably', () => {
      expect(formatExamPartName('part3')).toBe('Part 3');
      expect(formatExamPartName('q4_data')).toBe('Q4 data');
    });
  });

  describe('picture lightbox (UX-MODE-11)', () => {
    it('opens the picture in a dialog with the neutral alt and toggles 2x', () => {
      setExam([q({ imageAssetPath: '/packs/img/x.png', imageAltVi: 'Một văn phòng' })]);
      useAppStore.setState({ activeScreen: 'stage' });
      render(<ExamControlHeader onRequestEndExam={() => undefined} />);
      const trigger = screen.getByTestId('exam-image-zoom-trigger');
      expect(within(trigger).getByAltText('Một văn phòng')).toBeInTheDocument();
      fireEvent.click(trigger);
      const dialog = screen.getByTestId('exam-image-lightbox');
      const img = within(dialog).getByTestId('exam-image-lightbox-img');
      expect(img).toHaveAttribute('alt', 'Một văn phòng');
      fireEvent.click(screen.getByTestId('exam-image-zoom-toggle'));
      expect(screen.getByTestId('exam-image-zoom-toggle')).toHaveAttribute('aria-pressed', 'true');
      expect(img).toHaveStyle({ width: '200%' });
    });
  });

  describe('TOPIK data chart (UX-MODE-12)', () => {
    it('renders HTML bars and keeps the table inside a details element', () => {
      setExam([
        q({
          partId: 'q4_data',
          infoCard: {
            title: '설문 결과',
            rows: [
              { label: 'A', time: '60%' },
              { label: 'B', time: '30%' },
            ],
          },
        }),
      ]);
      render(<ExamControlHeader onRequestEndExam={() => undefined} />);
      const chart = screen.getByTestId('exam-visual-bar-chart');
      expect(chart.tagName).toBe('UL');
      expect(within(chart).getAllByRole('listitem')).toHaveLength(2);
      expect(chart.querySelector('svg')).toBeNull();
      const details = screen.getByTestId('exam-visual-data-table');
      expect(details.tagName).toBe('DETAILS');
      expect(details.querySelector('table')).not.toBeNull();
    });
  });
});
