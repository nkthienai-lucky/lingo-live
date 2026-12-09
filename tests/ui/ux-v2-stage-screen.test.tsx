import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { TpmGuardMeter } from '../../src/ui/components/TpmGuardMeter';
import { StageScreen } from '../../src/ui/screens/StageScreen';

function stubAdapters(): PlatformAdapters {
  return {
    target: 'web',
    audio: {
      requestPermission: vi.fn(async () => true),
      initOnUserGesture: vi.fn(async () => undefined),
      startCapture: vi.fn(async () => undefined),
      stopCapture: vi.fn(async () => undefined),
      setMicGate: vi.fn(),
      isMicGateOpen: vi.fn(() => false),
      isPlaying: vi.fn(() => false),
      flushPlayback: vi.fn(),
      setPlaybackRate: vi.fn(),
      getSampleRate: vi.fn(() => 16000),
      onPlaybackDrained: vi.fn(() => () => undefined),
      onInterruption: vi.fn(() => () => undefined),
      onRouteChange: vi.fn(() => () => undefined),
      onError: vi.fn(() => () => undefined),
      dispose: vi.fn(async () => undefined),
    },
    localDb: {
      listMistakes: vi.fn(async () => []),
      listPhrasebook: vi.fn(async () => []),
      getSettings: vi.fn(),
    },
    keyStorage: {},
    cloudSync: {},
  } as unknown as PlatformAdapters;
}

function setSettings(patch: Record<string, unknown>): void {
  useAppStore.setState({ settings: { ...useAppStore.getState().settings, ...patch } });
}

describe('StageScreen v2 (WP-2.1)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      adapters: stubAdapters(),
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
      micMode: 'hands_free',
      tpmTokens: 12000,
      tpmLimit: 65000,
      activeSpeakingSec: 42,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('ending the session (UX-STG-10)', () => {
    it('Esc asks first; Enter on the focused confirm button ends the session', () => {
      const endSession = vi.fn(async () => undefined);
      useSessionStore.setState({ endSession });
      render(<StageScreen />);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(endSession).not.toHaveBeenCalled();
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent('Kết thúc & chấm điểm?');
      expect(document.activeElement).toBe(screen.getByTestId('end-session-confirm-btn'));

      fireEvent.click(screen.getByTestId('end-session-confirm-btn'));
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('a second Esc stays in the session', () => {
      const endSession = vi.fn(async () => undefined);
      useSessionStore.setState({ endSession });
      render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(endSession).not.toHaveBeenCalled();
    });

    it('the header button asks as well, and the footer says Esc closes or ends', () => {
      const endSession = vi.fn(async () => undefined);
      useSessionStore.setState({ endSession });
      render(<StageScreen />);
      fireEvent.click(screen.getByRole('button', { name: /Kết thúc phiên/ }));
      expect(endSession).not.toHaveBeenCalled();
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(screen.getByText(/Esc: Đóng \/ Kết thúc phiên/)).toBeInTheDocument();
    });

    it('confirmEndSession=false ends immediately', () => {
      setSettings({ confirmEndSession: false });
      const endSession = vi.fn(async () => undefined);
      useSessionStore.setState({ endSession });
      render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(endSession).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it.each([true, false])(
      'Esc in the mic-mode switch dialog only closes it and never ends the session (confirmEndSession=%s)',
      (confirmEndSession) => {
        setSettings({ confirmEndSession });
        const endSession = vi.fn(async () => undefined);
        useSessionStore.setState({ endSession });
        render(<StageScreen />);

        fireEvent.click(screen.getByTestId('stage-dock-more-btn'));
        fireEvent.click(screen.getByRole('menuitemradio', { name: /Nhấn giữ/ }));
        expect(screen.getByTestId('mic-mode-switch-confirm-btn')).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByTestId('mic-mode-switch-confirm-btn')).toBeNull();
        expect(endSession).not.toHaveBeenCalled();
        expect(screen.queryByRole('alertdialog')).toBeNull();
      },
    );

    it('closes the mic gate while the confirmation is open (suspendMicGate)', () => {
      const release = vi.fn();
      const suspendMicGate = vi.fn(() => release);
      useSessionStore.setState({ suspendMicGate });
      render(<StageScreen />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(suspendMicGate).toHaveBeenCalledWith('end_session_confirm');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(release).toHaveBeenCalledTimes(1);
    });
  });

  describe('header & dock (UX-STG-13, UX-STG-04)', () => {
    it('labels the clock "Thời gian nói" with no recording wording or pulse dot', () => {
      const { container } = render(<StageScreen />);
      expect(screen.getByTestId('active-clock')).toHaveTextContent('Thời gian nói: 00:42');
      expect(container.textContent).not.toMatch(/Đang ghi: /);
      expect(container.querySelector('header .animate-pulse')).toBeNull();
    });

    it('puts the Turn Pill and the mic button in the dock, pill first', () => {
      render(<StageScreen />);
      const dock = screen.getByTestId('stage-mic-dock');
      const pill = within(dock).getByTestId('turn-pill');
      const mic = within(dock).getByTestId('mic-ptt-button');
      expect(pill.compareDocumentPosition(mic) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('moves the silence rescue chip into the dock instead of the scrolling column', () => {
      vi.useFakeTimers();
      render(<StageScreen />);
      act(() => {
        vi.advanceTimersByTime(8100);
      });
      const chip = screen.getByTestId('stuck-learner-rescue-chip');
      expect(screen.getByTestId('stage-mic-dock')).toContainElement(chip);
    });

    it('hides the waveform orb on mobile widths (the Turn Pill replaces it)', () => {
      render(<StageScreen />);
      const orb = document.querySelector('section[aria-label="Trạng thái lượt nói"]');
      expect(orb?.className).toContain('max-lg:hidden');
    });
  });

  describe('errors on the Stage (UX-STG-11, UX-XC-32)', () => {
    it('LL-AUD-306 is shown once, next to the mic, with a restart action', () => {
      const restartMicCapture = vi.fn();
      useSessionStore.setState({ error: createAppError('LL-AUD-306'), restartMicCapture });
      render(<StageScreen />);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Bật lại micro' }));
      expect(restartMicCapture).toHaveBeenCalledTimes(1);
    });

    it('INFO codes are a self-hiding pill that does not take layout space', () => {
      vi.useFakeTimers();
      const clearError = vi.fn();
      useSessionStore.setState({ error: createAppError('LL-AUD-307'), clearError });
      render(<StageScreen />);
      const pill = screen.getByTestId('stage-info-pill');
      expect(pill.parentElement?.className).toMatch(/absolute|fixed/);
      expect(pill).toHaveAttribute('role', 'status');
      act(() => {
        vi.advanceTimersByTime(4100);
      });
      expect(screen.queryByTestId('stage-info-pill')).toBeNull();
      expect(clearError).toHaveBeenCalled();
    });

    it('non-INFO Ready errors keep the dismissible banner', () => {
      const clearError = vi.fn();
      useSessionStore.setState({ error: createAppError('LL-AUD-304'), clearError });
      render(<StageScreen />);
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-AUD-304/);
      fireEvent.click(screen.getByRole('button', { name: /Đóng thông báo/i }));
      expect(clearError).toHaveBeenCalledTimes(1);
    });
  });

  describe('shortcut labels follow the single-key setting (UX-XC-03)', () => {
    it('shows Alt+ labels when single-key shortcuts are off', () => {
      setSettings({ singleKeyShortcuts: false });
      render(<StageScreen />);
      const footer = screen.getByRole('contentinfo', { hidden: true });
      expect(footer).toHaveTextContent('Alt+H: Mở gợi ý');
      expect(footer).toHaveTextContent('Alt+R: Nói lại chậm hơn');
      expect(footer).toHaveTextContent('Alt+T: Đổi mức hiển thị chữ');
    });
  });
});

describe('TpmGuardMeter v2 (UX-STG-22)', () => {
  beforeEach(() => {
    resetSessionStoreForTesting();
    useSessionStore.setState({
      sessionState: 'Ready',
      tpmTokens: 12000,
      tpmLimit: 65000,
      tpmWarning: false,
    });
  });
  afterEach(cleanup);

  it('is hidden until the session is Ready', () => {
    useSessionStore.setState({ sessionState: 'Connecting', tpmLimit: 8000 });
    const { container } = render(<TpmGuardMeter />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a compact ring for mobile next to the desktop bar', () => {
    render(<TpmGuardMeter />);
    const ring = screen.getByTestId('tpm-ring');
    expect(ring.getAttribute('class')).toContain('sm:hidden');
    expect(ring).toHaveAttribute('role', 'img');
    expect(ring.getAttribute('aria-label')).toMatch(/18%/);
  });

  it('turns the ring amber from 75% and offers "Kết thúc & chấm" / "Tiếp tục"', () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({ tpmTokens: 50000, endSession });
    render(<TpmGuardMeter />);
    expect(screen.getByTestId('tpm-ring').getAttribute('data-level')).toBe('warning');

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).toBeNull();
    // The ring stays amber after the learner chose to continue.
    expect(screen.getByTestId('tpm-ring').getAttribute('data-level')).toBe('warning');
  });

  it('"Kết thúc & chấm" ends the session', () => {
    const endSession = vi.fn(async () => undefined);
    useSessionStore.setState({ tpmTokens: 50000, endSession });
    render(<TpmGuardMeter />);
    const end = screen.getByRole('button', { name: 'Kết thúc & chấm' });
    expect(end.className).toContain('min-h-11');
    fireEvent.click(end);
    expect(endSession).toHaveBeenCalledTimes(1);
  });
});
