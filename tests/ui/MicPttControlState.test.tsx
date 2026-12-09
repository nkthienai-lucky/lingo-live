import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { ExamRuntimeState, RetellRuntimeState } from '../../src/state/sessionTypes';
import { MicPttControl } from '../../src/ui/components/MicPttControl';

function examState(phase: ExamRuntimeState['phase']): ExamRuntimeState {
  return {
    examId: 'toeic-01',
    titleVi: 'Đề thi thử',
    questions: [
      {
        qNum: 1,
        partId: 'read_aloud',
        turnControlMode: 'locked_timer',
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

describe('MicPttControl honest mic states (HF-04 / UX-STG-01..03)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      isMicPaused: false,
      isPttPressed: false,
      a11yTapToTogglePtt: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows a neutral "AI đang nói — micro tạm đóng" state (not green "đang bật") while AI speaks hands-free', () => {
    useSessionStore.setState({ readySubState: 'AiSpeaking' });
    render(<MicPttControl />);

    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).toHaveAttribute('aria-label', 'AI đang nói — micro tạm đóng');
    expect(btn).toHaveAttribute('data-mic-state', 'ai_speaking');
    expect(btn.className).not.toContain('state-success');
    expect(screen.queryByText('Micro rảnh tay đang bật')).not.toBeInTheDocument();
  });

  it('shows "Đang ghi bài thi" as a recording state (no grey lock) during exam auto speak', () => {
    useSessionStore.setState({
      activeMode: 'exam_sim',
      readySubState: 'UserSpeaking',
      examState: examState('speak'),
    });
    render(<MicPttControl />);

    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).toHaveAttribute('aria-label', 'Đang ghi bài thi');
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('data-mic-state', 'exam_recording');
    expect(btn.className).not.toContain('opacity-60');
    expect(btn.querySelector('.lucide-lock')).toBeNull();
    expect(screen.getByText('Đang ghi bài thi')).toBeInTheDocument();
  });

  it('opens a speaking turn when the mic is held in Retell Q&A with Hands-Free mic mode', () => {
    const setPttPressed = vi.fn();
    const toggleHandsFreePause = vi.fn();
    useSessionStore.setState({
      activeMode: 'retell',
      micMode: 'hands_free',
      retellState: {
        phase: 'qa',
        isSpeakingRetell: false,
        qaTurnsCompleted: 0,
        fallbackUsed: false,
      } as unknown as RetellRuntimeState,
      setPttPressed,
      toggleHandsFreePause,
    });
    render(<MicPttControl />);

    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).not.toBeDisabled();
    fireEvent(btn, Object.assign(new Event('pointerdown', { bubbles: true }), { pointerId: 3 }));
    expect(setPttPressed).toHaveBeenCalledWith(true);
    expect(toggleHandsFreePause).not.toHaveBeenCalled();
  });
});
