import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyProfile, ScenarioPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { useOnboardingStore } from '../../src/state/onboardingStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { WarmupCard } from '../../src/ui/components/WarmupCard';
import { TpmGuardMeter } from '../../src/ui/components/TpmGuardMeter';
import { seriousAxeViolations } from './helpers/axeScan';

const scenario: ScenarioPack = {
  id: 'en-ev-coffee',
  language: 'en',
  track: 'everyday',
  minBand: 'A1',
  maxBand: 'B1',
  titleVi: 'Gọi cà phê',
  aiPersona: 'Barista',
  openingPrompt: 'Hi there!',
  warmupPhrases: [{ phrase: 'A latte, please.', meaningVi: 'Cho tôi một ly latte', example: '' }],
  guidedTemplates: [],
  objectiveChecklist: ['Gọi đồ uống'],
} as unknown as ScenarioPack;

const KEY: ApiKeyProfile = {
  id: 'key-1',
  label: 'Key',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['gemini-4-live'],
  discoveredEvalModels: ['gemini-4-flash'],
  updatedAt: 1,
};

let events: string[];

beforeEach(() => {
  resetAppStoreForTesting();
  resetSessionStoreForTesting();
  events = [];
  useOnboardingStore.setState({ pendingIntent: null });
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    writable: true,
    value: { cancel: vi.fn(() => events.push('tts-cancel')), speak: vi.fn() },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function installAudio() {
  const audio = {
    requestPermission: vi.fn(async () => true),
    initOnUserGesture: vi.fn(async () => undefined),
    startCapture: vi.fn(async () => undefined),
    stopCapture: vi.fn(async () => {
      events.push('stopCapture');
    }),
    setMicGate: vi.fn((open: boolean) => events.push(`gate:${open}`)),
  };
  const startSession = vi.fn(async () => {
    events.push('startSession');
  });
  useSessionStore.setState({ startSession });
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: 'key-1',
    adapters: { audio } as never,
    setActiveScreen: vi.fn(),
  });
  return { audio, startSession };
}

describe('WP-3.1 Warm-up (UX-STG-30/31/32, UX-NAV-37)', () => {
  it('has one primary CTA plus a "Về trang chủ" link; no duplicate "Bỏ qua"', () => {
    installAudio();
    render(<WarmupCard scenario={scenario} language="en" />);
    expect(screen.getByRole('button', { name: /^Vào nói$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Về trang chủ/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bỏ qua/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Vào nói luôn/ })).toBeNull();
  });

  it('"Vào nói" cancels speechSynthesis and the running mic check before startSession', async () => {
    const { audio, startSession } = installAudio();
    render(<WarmupCard scenario={scenario} language="en" />);

    fireEvent.click(screen.getByTestId('warmup-mic-check-btn'));
    await waitFor(() => expect(audio.startCapture).toHaveBeenCalled());
    events.length = 0;

    fireEvent.click(screen.getByRole('button', { name: /^Vào nói$/ }));
    // All synchronous inside the click: no awaiting needed to see them.
    expect(events.indexOf('tts-cancel')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('gate:false')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('stopCapture')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('startSession')).toBeGreaterThan(events.indexOf('gate:false'));
    expect(events.indexOf('startSession')).toBeGreaterThan(events.indexOf('tts-cancel'));
    expect(startSession).toHaveBeenCalledTimes(1);
  });

  it('works without a key: mic check runs, "Vào nói" opens the key vault with a pending intent', async () => {
    const { audio, startSession } = installAudio();
    useAppStore.setState({ apiKeys: [], activeKeyId: null });
    const onOpenKeyVault = vi.fn();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    render(<WarmupCard scenario={scenario} language="en" onOpenKeyVault={onOpenKeyVault} />);

    fireEvent.click(screen.getByTestId('warmup-mic-check-btn'));
    await waitFor(() => expect(audio.startCapture).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /^Vào nói$/ }));
    expect(startSession).not.toHaveBeenCalled();
    expect(onOpenKeyVault).toHaveBeenCalledTimes(1);
    const intent = useOnboardingStore.getState().pendingIntent;
    expect(intent?.label).toBe('Gọi cà phê');

    // The learner's new tap after saving the key runs it.
    useAppStore.setState({ apiKeys: [KEY], activeKeyId: 'key-1' });
    act(() => intent?.run());
    expect(startSession).toHaveBeenCalledTimes(1);
    // BR-09: Warm-up itself made no REST request.
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('has no serious axe violations', async () => {
    installAudio();
    const { container } = render(<WarmupCard scenario={scenario} language="en" />);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('WP-3.1 TPM meter shows speaking minutes (UX-BM-07)', () => {
  it('renders "≈ X phút nói" from speakingCost constants (remaining tokens / 1.500 per minute)', () => {
    useSessionStore.setState({ sessionState: 'Ready', tpmTokens: 15_000, tpmLimit: 30_000 });
    render(<TpmGuardMeter />);
    // (30.000 - 15.000) / (25 tokens/s * 60) = 10 minutes
    expect(screen.getByTestId('tpm-minutes-left')).toHaveTextContent('≈ 10 phút nói');
  });

  it('never goes negative when over the limit', () => {
    useSessionStore.setState({ sessionState: 'Ready', tpmTokens: 40_000, tpmLimit: 30_000 });
    render(<TpmGuardMeter />);
    expect(screen.getByTestId('tpm-minutes-left')).toHaveTextContent('≈ 0 phút nói');
  });
});
