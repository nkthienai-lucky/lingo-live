import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { ExamRuntimeState, RetellRuntimeState } from '../../src/state/sessionTypes';
import { createAppError } from '../../src/core/errors/AppError';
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

  it('shows a neutral "AI đang nói — chạm để chen lời" state (not green "đang bật") while AI speaks hands-free', () => {
    useSessionStore.setState({ readySubState: 'AiSpeaking' });
    render(<MicPttControl />);

    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).toHaveAttribute('aria-label', 'AI đang nói — chạm để chen lời');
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

function pointer(type: string, init: { pointerId?: number; pointerType?: string } = {}): Event {
  return Object.assign(new Event(type, { bubbles: true }), {
    pointerId: init.pointerId ?? 1,
    pointerType: init.pointerType ?? 'mouse',
  });
}

describe('MicPttControl turn actions (WP-2.1: UX-STG-01/35/25/12, UX-BM-09)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'AiSpeaking',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      isMicPaused: false,
      isPttPressed: false,
      a11yTapToTogglePtt: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('tapping the mic while the AI speaks interrupts it (no separate "Ngắt lời" button)', () => {
    const bargeInAndSpeak = vi.fn();
    const toggleHandsFreePause = vi.fn();
    useSessionStore.setState({ bargeInAndSpeak, toggleHandsFreePause } as never);
    render(<MicPttControl />);

    expect(screen.queryByTestId('mic-barge-in-btn')).toBeNull();
    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(bargeInAndSpeak).toHaveBeenCalledTimes(1);
    expect(toggleHandsFreePause).not.toHaveBeenCalled();
  });

  it('also interrupts while the AI is only finishing its turn', () => {
    const bargeInAndSpeak = vi.fn();
    useSessionStore.setState({ aiFinishing: true, bargeInAndSpeak } as never);
    render(<MicPttControl />);
    expect(screen.getByTestId('mic-ptt-button')).toHaveAttribute('data-mic-state', 'ai_finishing');
    fireEvent.click(screen.getByTestId('mic-ptt-button'));
    expect(bargeInAndSpeak).toHaveBeenCalledTimes(1);
  });

  it('on touch a quick tap does nothing, holding for 300ms interrupts', () => {
    vi.useFakeTimers();
    const bargeInAndSpeak = vi.fn();
    useSessionStore.setState({ bargeInAndSpeak } as never);
    render(<MicPttControl />);
    const btn = screen.getByTestId('mic-ptt-button');

    fireEvent(btn, pointer('pointerdown', { pointerType: 'touch' }));
    act(() => {
      vi.advanceTimersByTime(120);
    });
    fireEvent(btn, pointer('pointerup', { pointerType: 'touch' }));
    fireEvent.click(btn);
    expect(bargeInAndSpeak).not.toHaveBeenCalled();

    fireEvent(btn, pointer('pointerdown', { pointerType: 'touch' }));
    act(() => {
      vi.advanceTimersByTime(320);
    });
    fireEvent(btn, pointer('pointerup', { pointerType: 'touch' }));
    fireEvent.click(btn);
    expect(bargeInAndSpeak).toHaveBeenCalledTimes(1);
  });

  it('does not offer to interrupt in push-to-talk (the gate is PTT-driven, BR-33)', () => {
    const bargeInAndSpeak = vi.fn();
    useSessionStore.setState({ micMode: 'push_to_talk', bargeInAndSpeak } as never);
    render(<MicPttControl />);
    fireEvent.click(screen.getByTestId('mic-ptt-button'));
    expect(bargeInAndSpeak).not.toHaveBeenCalled();
  });

  it('keeps "Gửi AI ngay" at least 44px tall', () => {
    useSessionStore.setState({ readySubState: 'UserSpeaking' });
    render(<MicPttControl />);
    expect(screen.getByTestId('mic-flush-turn-btn').className).toContain('min-h-11');
  });

  it('Enter on the focused button toggles hold-PTT for keyboard and switch-access users', () => {
    const setPttPressed = vi.fn();
    useSessionStore.setState({
      readySubState: 'Listening',
      micMode: 'push_to_talk',
      setPttPressed,
    });
    render(<MicPttControl />);
    const btn = screen.getByTestId('mic-ptt-button');
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(setPttPressed).toHaveBeenCalledWith(true);

    act(() => {
      useSessionStore.setState({ isPttPressed: true });
    });
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(setPttPressed).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(btn, { key: 'Enter', repeat: true });
    expect(setPttPressed).toHaveBeenCalledTimes(2);
  });

  it('does not stack aria-pressed on an action label in hands-free, and describes the state', () => {
    useSessionStore.setState({ readySubState: 'Listening' });
    render(<MicPttControl />);
    const btn = screen.getByTestId('mic-ptt-button');
    expect(btn).not.toHaveAttribute('aria-pressed');
    const describedBy = btn.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent('Micro rảnh tay đang bật');
  });

  describe('changing mic mode mid-session (UX-STG-12)', () => {
    it('asks before a hands-free <-> push-to-talk switch because it reconnects (~1s)', () => {
      const setLiveMicMode = vi.fn();
      useSessionStore.setState({ readySubState: 'Listening', setLiveMicMode });
      render(<MicPttControl />);

      fireEvent.click(screen.getByTestId('mic-mode-ptt-hold'));
      expect(setLiveMicMode).not.toHaveBeenCalled();
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent('nối lại kết nối');

      fireEvent.click(screen.getByTestId('mic-mode-switch-confirm-btn'));
      expect(setLiveMicMode).toHaveBeenCalledWith({ micMode: 'push_to_talk', tapToToggle: false });
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('cancelling leaves the mic mode untouched', () => {
      const setLiveMicMode = vi.fn();
      useSessionStore.setState({ readySubState: 'Listening', setLiveMicMode });
      render(<MicPttControl />);
      fireEvent.click(screen.getByTestId('mic-mode-ptt-hold'));
      fireEvent.click(screen.getByTestId('mic-mode-switch-cancel-btn'));
      expect(setLiveMicMode).not.toHaveBeenCalled();
    });

    it('switching between hold and tap-toggle does not reconnect, so it applies immediately', () => {
      const setLiveMicMode = vi.fn();
      useSessionStore.setState({
        readySubState: 'Listening',
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        setLiveMicMode,
      });
      render(<MicPttControl />);
      fireEvent.click(screen.getByTestId('mic-mode-ptt-toggle'));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(setLiveMicMode).toHaveBeenCalledWith({ micMode: 'push_to_talk', tapToToggle: true });
    });

    it('modeSwitch="menu" hides the inline switch and hands the choices to the dock menu', () => {
      const setLiveMicMode = vi.fn();
      useSessionStore.setState({
        readySubState: 'Listening',
        micMode: 'push_to_talk',
        a11yTapToTogglePtt: false,
        setLiveMicMode,
      });
      const seen: Array<{ testId: string; checked: boolean; label: string }> = [];
      let select: (() => void) | undefined;
      render(
        <MicPttControl
          modeSwitch="menu"
          rightSlot={(items) => {
            seen.splice(0, seen.length, ...items);
            select = items.find((i) => i.testId === 'mic-mode-ptt-toggle')?.onSelect;
            return <span data-testid="slot" />;
          }}
        />,
      );
      expect(screen.queryByTestId('mic-mode-pill-group')).toBeNull();
      expect(seen.map((i) => i.testId)).toEqual([
        'mic-mode-hands-free',
        'mic-mode-ptt-hold',
        'mic-mode-ptt-toggle',
      ]);
      expect(seen.find((i) => i.checked)?.testId).toBe('mic-mode-ptt-hold');
      expect(seen[0]!.label).toBe('Mic: Rảnh tay');
      select?.();
      expect(setLiveMicMode).toHaveBeenCalledWith({ micMode: 'push_to_talk', tapToToggle: true });
    });

    it('has touch targets of at least 44px', () => {
      useSessionStore.setState({ readySubState: 'Listening' });
      render(<MicPttControl />);
      expect(screen.getByTestId('mic-mode-pill-group').className).toContain('min-h-11');
    });
  });

  describe('mic recovery (UX-STG-11, UX-XC-28)', () => {
    it('LL-AUD-306 offers "Bật lại micro" that restarts capture synchronously in the click', () => {
      const restartMicCapture = vi.fn();
      useSessionStore.setState({
        readySubState: 'Listening',
        error: createAppError('LL-AUD-306'),
        restartMicCapture,
      });
      render(<MicPttControl />);
      fireEvent.click(screen.getByRole('button', { name: 'Bật lại micro' }));
      expect(restartMicCapture).toHaveBeenCalledTimes(1);
    });

    async function renderDenied(userAgent: string) {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
      Object.defineProperty(navigator, 'permissions', {
        configurable: true,
        value: {
          query: vi.fn(async () => ({ state: 'denied', onchange: null })),
        },
      });
      useSessionStore.setState({
        readySubState: 'Listening',
        error: createAppError('LL-AUD-302'),
      });
      render(<MicPttControl />);
      await waitFor(() => {
        expect(screen.getByTestId('mic-permission-steps')).toBeInTheDocument();
      });
    }

    it.each([
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
        /Cài đặt › LingoLive › Micro/,
      ],
      [
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
        /Thông tin ứng dụng/,
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
        /Cài đặt cho trang web/,
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
        /biểu tượng ổ khóa/,
      ],
    ])(
      'shows platform-specific steps when the permission is already denied (%#)',
      async (ua, expected) => {
        await renderDenied(ua);
        expect(screen.getByTestId('mic-permission-steps')).toHaveTextContent(expected);
        // The browser will not prompt again, so the CTA must not pretend to.
        expect(screen.queryByRole('button', { name: 'Cấp quyền Micro' })).toBeNull();
        expect(
          screen.getByRole('button', { name: 'Tôi đã cấp quyền, thử lại' }),
        ).toBeInTheDocument();
      },
    );
  });
});
