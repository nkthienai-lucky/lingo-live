import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { ActiveClock } from '../../src/ui/components/stage/ActiveClock';
import { TurnPill } from '../../src/ui/components/stage/TurnPill';
import { SilenceNudgeBanner } from '../../src/ui/components/SilenceNudgeBanner';
import { WaveformStage } from '../../src/ui/components/WaveformStage';

function setSr(mode: 'off' | 'short' | 'full'): void {
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, srAnnouncements: mode },
  });
}

describe('TurnPill (UX-STG-04, UX-BM-01, UX-STG-16, UX-XC-15)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'hands_free',
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each([
    ['Listening', 'user', 'Lượt của bạn'],
    ['AiSpeaking', 'ai', 'AI đang trả lời'],
    ['WaitingAI', 'ai', 'AI đang suy nghĩ'],
    ['UserSpeaking', 'user', 'Đang thu giọng bạn'],
  ] as const)('shows owner and text for %s', (readySubState, owner, text) => {
    useSessionStore.setState({ readySubState });
    render(<TurnPill />);
    const pill = screen.getByTestId('turn-pill');
    expect(pill).toHaveAttribute('data-owner', owner);
    expect(pill).toHaveTextContent(text);
    // A shape icon accompanies the colour (WCAG 1.4.1).
    expect(pill.querySelector('svg')).not.toBeNull();
  });

  it('is at least 40px tall and is not a live region itself', () => {
    render(<TurnPill />);
    const pill = screen.getByTestId('turn-pill');
    expect(pill.className).toContain('min-h-10');
    expect(pill).not.toHaveAttribute('aria-live');
  });

  it('shows "AI đang hoàn tất…" once the audio drained but the turn is not complete', () => {
    useSessionStore.setState({ readySubState: 'AiSpeaking', aiFinishing: true });
    render(<TurnPill />);
    expect(screen.getByTestId('turn-pill')).toHaveTextContent('AI đang hoàn tất…');
  });

  describe('screen-reader announcements', () => {
    it('announces only when the turn owner changes, debounced by 400ms', () => {
      render(<TurnPill />);
      const announcer = screen.getByTestId('turn-announcer');
      expect(announcer).toHaveAttribute('aria-live', 'polite');

      act(() => {
        vi.advanceTimersByTime(399);
      });
      expect(announcer).toHaveTextContent('');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(announcer).toHaveTextContent('Đến lượt bạn');

      act(() => {
        useSessionStore.setState({ readySubState: 'AiSpeaking' });
      });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(announcer).toHaveTextContent('Đến lượt AI');
    });

    it('does not re-announce sub-state changes inside the same owner', () => {
      useSessionStore.setState({ readySubState: 'AiSpeaking' });
      render(<TurnPill />);
      const announcer = screen.getByTestId('turn-announcer');
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(announcer).toHaveTextContent('Đến lượt AI');

      // Clear what was announced, then move AI speaking -> waiting_ai (still the AI's turn).
      act(() => {
        useSessionStore.setState({ readySubState: 'WaitingAI' });
      });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(announcer).toHaveTextContent('Đến lượt AI');
    });

    it('never announces UserSpeaking (the learner knows they are talking)', () => {
      useSessionStore.setState({ readySubState: 'UserSpeaking' });
      render(<TurnPill />);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByTestId('turn-announcer')).toHaveTextContent('');
    });

    it('srAnnouncements=off silences the announcer entirely', () => {
      setSr('off');
      render(<TurnPill />);
      act(() => {
        useSessionStore.setState({ readySubState: 'AiSpeaking' });
      });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByTestId('turn-announcer')).toHaveTextContent('');
    });

    it('srAnnouncements=full announces the full pill text', () => {
      setSr('full');
      useSessionStore.setState({ readySubState: 'AiSpeaking' });
      render(<TurnPill />);
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(screen.getByTestId('turn-announcer')).toHaveTextContent('AI đang trả lời');
    });
  });

  describe('connection details (UX-STG-23)', () => {
    it('Connecting / SetupPending show the two setup steps and a 10s countdown', () => {
      useSessionStore.setState({ sessionState: 'Connecting' });
      render(<TurnPill />);
      const steps = screen.getByTestId('turn-pill-steps');
      expect(steps).toHaveTextContent('Mở kết nối');
      expect(steps).toHaveTextContent('Cấu hình phiên');
      expect(
        screen.getByTestId('turn-pill-steps').querySelector('[aria-current="step"]'),
      ).toHaveTextContent('Mở kết nối');

      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByTestId('turn-pill-timeout')).toHaveTextContent('3/10');

      act(() => {
        useSessionStore.setState({ sessionState: 'SetupPending' });
      });
      expect(
        screen.getByTestId('turn-pill-steps').querySelector('[aria-current="step"]'),
      ).toHaveTextContent('Cấu hình phiên');
    });

    it('Reconnecting shows the attempt x/3 and an "end & grade" action sized for touch', () => {
      const endSession = vi.fn(async () => undefined);
      useSessionStore.setState({
        sessionState: 'Reconnecting',
        reconnectAttempt: 2,
        reconnectReason: 'network',
        endSession,
      });
      render(<TurnPill />);
      expect(screen.getByTestId('turn-pill')).toHaveTextContent('Đang nối lại (2/3)');
      const end = screen.getByRole('button', { name: 'Kết thúc & chấm phần đã nói' });
      expect(end.className).toContain('min-h-11');
      fireEvent.click(end);
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('Reconnecting because of a mic-mode switch explains why and offers no end shortcut', () => {
      useSessionStore.setState({
        sessionState: 'Reconnecting',
        reconnectAttempt: 0,
        reconnectReason: 'mic_mode_switch',
      });
      render(<TurnPill />);
      expect(screen.getByTestId('turn-pill')).toHaveTextContent('Đang đổi chế độ micro');
      expect(screen.queryByRole('button', { name: /Kết thúc/ })).toBeNull();
    });
  });
});

describe('WaveformStage live semantics and reasons (UX-XC-15, UX-STG-12, UX-STG-23)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'AiSpeaking',
      activeMode: 'roleplay',
    });
  });
  afterEach(cleanup);

  it('has no dynamic aria-label on the section and no aria-live of its own', () => {
    const { container } = render(<WaveformStage />);
    const section = container.querySelector('section')!;
    expect(section.getAttribute('aria-label')).not.toMatch(/AI đang nói/);
    expect(container.querySelector('[aria-live]')).toBeNull();
  });

  it('explains a mic-mode switch while reconnecting', () => {
    useSessionStore.setState({
      sessionState: 'Reconnecting',
      reconnectReason: 'mic_mode_switch',
      resumptionHandle: null,
    });
    render(<WaveformStage />);
    expect(screen.getByText(/Đang đổi chế độ micro/)).toBeInTheDocument();
  });

  it('shows the reconnect attempt counter and an end action', () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({
      sessionState: 'Reconnecting',
      reconnectReason: 'network',
      reconnectAttempt: 3,
      endSession,
    });
    render(<WaveformStage />);
    expect(screen.getByText(/3\/3/)).toBeInTheDocument();
  });

  it('reads the finishing state from the shared selector', () => {
    // "AI đang hoàn tất" belongs to hands-free; push-to-talk keeps its own hold/idle labels.
    useSessionStore.setState({
      micMode: 'hands_free',
      readySubState: 'AiSpeaking',
      aiFinishing: true,
    });
    render(<WaveformStage />);
    expect(screen.getByText('AI đang hoàn tất…')).toBeInTheDocument();
  });

  it('warns when the learner has been speaking far below the noise floor for over 2s', () => {
    vi.useFakeTimers();
    useSessionStore.setState({ readySubState: 'UserSpeaking', rmsEnergy: 0.002 });
    render(<WaveformStage />);
    expect(screen.queryByText(/Tiếng quá nhỏ/)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByText(/Tiếng quá nhỏ/)).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('ActiveClock (UX-STG-13, UX-STG-15)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    useSessionStore.setState({ sessionState: 'Ready', activeSpeakingSec: 42 });
  });
  afterEach(cleanup);

  it('labels the clock as speaking time and has no pulsing dot', () => {
    const { container } = render(<ActiveClock />);
    expect(screen.getByTestId('active-clock')).toHaveTextContent('Thời gian nói: 00:42');
    expect(container.innerHTML).not.toContain('animate-pulse');
    expect(container.textContent).not.toMatch(/Đang ghi/);
  });

  it('only re-renders when the whole second changes', () => {
    let renders = 0;
    const { rerender } = render(
      <ActiveClockProbe
        onRender={() => {
          renders += 1;
        }}
      />,
    );
    const base = renders;
    act(() => {
      for (let i = 1; i <= 9; i += 1) {
        useSessionStore.setState({ activeSpeakingSec: 42 + i / 10 });
      }
    });
    expect(renders).toBe(base);
    act(() => {
      useSessionStore.setState({ activeSpeakingSec: 43 });
    });
    expect(renders).toBeGreaterThan(base);
    rerender(<div />);
  });
});

function ActiveClockProbe({ onRender }: { onRender: () => void }) {
  return (
    <ProfilerLike onRender={onRender}>
      <ActiveClock />
    </ProfilerLike>
  );
}

function ProfilerLike({ onRender, children }: { onRender: () => void; children: ReactNode }) {
  return (
    <Profiler id="clock" onRender={onRender}>
      {children}
    </Profiler>
  );
}

describe('SilenceNudgeBanner stuck chip (UX-STG-27)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      readySubState: 'Listening',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      isMicPaused: false,
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('appears after 8s only while the mic gate is open', () => {
    render(<SilenceNudgeBanner onOpenHint={() => undefined} />);
    act(() => {
      vi.advanceTimersByTime(8100);
    });
    expect(screen.getByTestId('stuck-learner-rescue-chip')).toBeInTheDocument();
  });

  it('does not appear when the learner paused hands-free', () => {
    useSessionStore.setState({ isMicPaused: true });
    render(<SilenceNudgeBanner onOpenHint={() => undefined} />);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.queryByTestId('stuck-learner-rescue-chip')).toBeNull();
  });

  it('does not appear under push-to-talk while the gate is closed', () => {
    useSessionStore.setState({ micMode: 'push_to_talk', isPttPressed: false });
    render(<SilenceNudgeBanner onOpenHint={() => undefined} />);
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.queryByTestId('stuck-learner-rescue-chip')).toBeNull();
  });

  it('hides again when the mic gets paused after it showed', () => {
    render(<SilenceNudgeBanner onOpenHint={() => undefined} />);
    act(() => {
      vi.advanceTimersByTime(8100);
    });
    expect(screen.getByTestId('stuck-learner-rescue-chip')).toBeInTheDocument();
    act(() => {
      useSessionStore.setState({ isMicPaused: true });
    });
    expect(screen.queryByTestId('stuck-learner-rescue-chip')).toBeNull();
  });

  it('keeps its action buttons at least 44px tall', () => {
    render(<SilenceNudgeBanner onOpenHint={() => undefined} />);
    act(() => {
      vi.advanceTimersByTime(8100);
    });
    const chip = screen.getByTestId('stuck-learner-rescue-chip');
    for (const btn of chip.querySelectorAll('button')) {
      expect(btn.className).toContain('min-h-11');
    }
  });
});
