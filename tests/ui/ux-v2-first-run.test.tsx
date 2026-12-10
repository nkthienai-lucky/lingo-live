import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyProfile, SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { useOnboardingStore } from '../../src/state/onboardingStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { TryWithoutKey } from '../../src/ui/components/onboarding/TryWithoutKey';
import { FirstRunWizard } from '../../src/ui/components/onboarding/FirstRunWizard';
import { OnboardingChecklist } from '../../src/ui/components/onboarding/OnboardingChecklist';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { seriousAxeViolations } from './helpers/axeScan';

const VALID_KEY = `AIza${'a'.repeat(35)}`;

function makeKey(): ApiKeyProfile {
  return {
    id: 'key-1',
    label: 'Key',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-flash'],
    updatedAt: 1,
  };
}

function makeSession(activeSpeakingSec: number, mode: SessionRecord['mode'] = 'roleplay') {
  return {
    id: `s-${activeSpeakingSec}-${mode}`,
    createdAt: 1,
    updatedAt: 1,
    endedAt: 1,
    deletedAt: null,
    language: 'en',
    track: 'beginner',
    mode,
    targetBand: 'A1',
    modelUsed: 'm',
    scenarioId: 'x',
    topicTitle: 'T',
    activeSpeakingSec,
    totalWordCount: 1,
    speedMetric: 1,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
  } as unknown as SessionRecord;
}

let order: string[];

function installStores() {
  order = [];
  const startSession = vi.fn(async () => {
    order.push('startSession');
  });
  useSessionStore.setState({ startSession });
  const initOnUserGesture = vi.fn(async () => {
    order.push('initAudio');
  });
  const addAndTestApiKey = vi.fn(async () => {
    const profile = makeKey();
    useAppStore.setState({ apiKeys: [profile], activeKeyId: profile.id });
    return { profile, discovered: { liveModels: [], evalModels: [], translateModels: [] } };
  });
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [],
    activeKeyId: null,
    adapters: { audio: { initOnUserGesture } } as never,
    selectSetupAxis: vi.fn(async () => undefined),
    addAndTestApiKey: addAndTestApiKey as never,
    setActiveScreen: vi.fn(),
  });
  return { startSession, initOnUserGesture, addAndTestApiKey };
}

beforeEach(() => {
  resetAppStoreForTesting();
  resetSessionStoreForTesting();
  localStorage.clear();
  useOnboardingStore.setState({
    pendingIntent: null,
    firstRunDismissed: false,
    levelConfirmed: false,
    keyVaultRequest: 0,
    placementRequest: 0,
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { readText: vi.fn(async () => VALID_KEY) },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('WP-3.1 first-run wizard (UX-NAV-08/09/12, UX-AV-08)', () => {
  it('reaches Connecting in 5 taps: language, paste, save, level, Nói ngay', async () => {
    const { startSession, initOnUserGesture, addAndTestApiKey } = installStores();
    const onClose = vi.fn();
    let taps = 0;
    const tap = (el: HTMLElement) => {
      taps += 1;
      fireEvent.click(el);
    };
    render(<FirstRunWizard isOpen onClose={onClose} onOpenPlacement={vi.fn()} onTry={vi.fn()} />);

    tap(screen.getByTestId('wizard-language-ja'));
    expect(useAppStore.getState().selectSetupAxis).toHaveBeenCalledWith({ language: 'ja' });

    // Key step: focus lands in the key field; validation runs while typing.
    const keyInput = await screen.findByLabelText('Gemini API Key');
    expect(keyInput).toHaveFocus();
    tap(screen.getByTestId('key-paste-btn'));
    await waitFor(() => expect(keyInput).toHaveValue(VALID_KEY));
    expect(screen.getByTestId('key-format-hint')).toHaveTextContent(/hợp lệ/);

    tap(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/ }));
    await waitFor(() => expect(addAndTestApiKey).toHaveBeenCalledTimes(1));
    // Saving a key must NOT start a session by itself (ADR-002).
    expect(startSession).not.toHaveBeenCalled();

    tap(await screen.findByTestId('wizard-level-A2'));
    expect(useAppStore.getState().selectSetupAxis).toHaveBeenCalledWith({ band: 'A2' });
    expect(useOnboardingStore.getState().levelConfirmed).toBe(true);

    tap(await screen.findByTestId('wizard-start-btn'));
    expect(taps).toBe(5);
    expect(startSession).toHaveBeenCalledTimes(1);
    // AudioContext unlock comes first in the final click, then the session start.
    expect(order).toEqual(['initAudio', 'startSession']);
    expect(initOnUserGesture).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('flags a malformed key while typing and never logs it (BR-03)', async () => {
    installStores();
    const spies = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'info'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'debug'),
    ];
    render(<FirstRunWizard isOpen onClose={vi.fn()} onOpenPlacement={vi.fn()} onTry={vi.fn()} />);
    fireEvent.click(screen.getByTestId('wizard-language-en'));
    const keyInput = await screen.findByLabelText('Gemini API Key');
    fireEvent.change(keyInput, { target: { value: 'AIzaShort' } });
    expect(screen.getByTestId('key-format-hint')).toHaveTextContent(/39 ký tự/);
    expect(keyInput).toHaveAttribute('aria-invalid', 'true');
    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain('AIzaShort');
        expect(JSON.stringify(call)).not.toContain(VALID_KEY);
      }
    }
  });

  it('offers "Bỏ qua" on every step', () => {
    installStores();
    render(<FirstRunWizard isOpen onClose={vi.fn()} onOpenPlacement={vi.fn()} onTry={vi.fn()} />);
    expect(screen.getByTestId('wizard-language-en')).toBeInTheDocument();
    for (const expected of ['wizard-skip-btn', 'wizard-skip-btn', 'wizard-skip-btn']) {
      fireEvent.click(screen.getByTestId(expected));
    }
    // language -> key -> level -> ready, all skipped without a key
    expect(screen.getByTestId('wizard-start-btn')).toBeInTheDocument();
    expect(screen.getByTestId('wizard-skip-btn')).toBeInTheDocument();
  });

  it('sends a keyless learner back to the key step instead of failing at "Nói ngay"', () => {
    const { startSession } = installStores();
    render(<FirstRunWizard isOpen onClose={vi.fn()} onOpenPlacement={vi.fn()} onTry={vi.fn()} />);
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByTestId('wizard-skip-btn'));
    }
    fireEvent.click(screen.getByTestId('wizard-start-btn'));
    expect(startSession).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Gemini API Key')).toBeInTheDocument();
  });

  it('has no serious axe violations', async () => {
    installStores();
    render(<FirstRunWizard isOpen onClose={vi.fn()} onOpenPlacement={vi.fn()} onTry={vi.fn()} />);
    expect(await seriousAxeViolations(document.body)).toEqual([]);
  });
});

describe('WP-3.1 onboarding checklist (UX-NAV-09)', () => {
  it('shows done / current / todo states and every step is a button', () => {
    installStores();
    useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
    render(<OnboardingChecklist />);
    expect(screen.getByTestId('onboarding-step-key')).toHaveAttribute('data-state', 'done');
    expect(screen.getByTestId('onboarding-step-level')).toHaveAttribute('data-state', 'current');
    expect(screen.getByTestId('onboarding-step-speak')).toHaveAttribute('data-state', 'todo');
    expect(screen.getByTestId('onboarding-step-level').tagName).toBe('BUTTON');

    fireEvent.click(screen.getByTestId('onboarding-step-level'));
    expect(useOnboardingStore.getState().placementRequest).toBe(1);
  });

  it('hides once a session with >= 60s of speaking exists, not before', () => {
    installStores();
    useAppStore.setState({ sessions: [makeSession(59)] });
    const { rerender } = render(<OnboardingChecklist />);
    expect(screen.getByTestId('home-first-session')).toBeInTheDocument();
    act(() => useAppStore.setState({ sessions: [makeSession(59), makeSession(60)] }));
    rerender(<OnboardingChecklist />);
    expect(screen.queryByTestId('home-first-session')).toBeNull();
  });
});

describe('WP-3.1 Home first-run card (OD-04, UX-BM-08)', () => {
  it('offers wizard, keyless trial and "Để sau"; no "100% riêng tư" claim anywhere', async () => {
    installStores();
    render(<HomeScreen />);
    expect(await screen.findByTestId('home-first-run')).toBeInTheDocument();
    expect(screen.getByTestId('first-run-wizard-btn')).toBeInTheDocument();
    expect(screen.getByTestId('try-without-key-btn')).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/100%\s*riêng tư/i);

    fireEvent.click(screen.getByTestId('first-run-later-btn'));
    expect(screen.queryByTestId('home-first-run')).toBeNull();
    // The plain key card stays, with the trial still one tap away.
    expect(await screen.findByTestId('empty-key-vault-cta')).toBeInTheDocument();
    expect(screen.getByTestId('try-without-key-btn')).toBeInTheDocument();
  });
});

describe('WP-3.1 "Nói thử không cần key" UI (OD-04, UX-BM-02)', () => {
  it('records locally, plays back the learner clip and makes no network request', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const events: string[] = [];
    let gate = false;
    let onChunk: ((c: unknown) => void) | null = null;
    const audio = {
      initOnUserGesture: vi.fn(async () => {
        events.push('init');
      }),
      requestPermission: vi.fn(async () => true),
      startCapture: vi.fn(async (cb: (c: unknown) => void) => {
        onChunk = cb;
      }),
      stopCapture: vi.fn(async () => undefined),
      setMicGate: vi.fn((open: boolean) => {
        gate = open;
      }),
      isMicGateOpen: () => gate,
      isPlaying: () => false,
      playWavBytes: vi.fn(async () => {
        events.push('play');
      }),
    };
    useAppStore.setState({ adapters: { audio } as never });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: { cancel: vi.fn(), speak: vi.fn() },
    });
    const onOpenKeyVault = vi.fn();
    const onClose = vi.fn();
    render(<TryWithoutKey isOpen onClose={onClose} onOpenKeyVault={onOpenKeyVault} />);

    fireEvent.click(screen.getByTestId('trial-record-btn'));
    // AudioContext unlock happened in the click itself.
    expect(events).toEqual(['init']);
    await screen.findByTestId('trial-stop-btn');
    await waitFor(() => expect(screen.getByTestId('trial-stop-btn')).toBeEnabled());

    act(() => {
      const pcm16k = new Int16Array(16000).fill(900);
      onChunk?.({ pcm16k, pcm16kBase64: '', rmsEnergy: 0.2 });
    });
    fireEvent.click(screen.getByTestId('trial-stop-btn'));
    const playBtn = await screen.findByTestId('trial-playback-btn');
    fireEvent.click(playBtn);
    await waitFor(() => expect(events).toContain('play'));
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('trial-add-key-cta'));
    expect(onClose).toHaveBeenCalled();
    expect(onOpenKeyVault).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('tells the learner when the device has no voice for the sample phrase (UX-BM-02)', () => {
    const speak = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        cancel: vi.fn(),
        speak,
        getVoices: () => [{ lang: 'fr-FR' }],
      },
    });
    class Utterance {
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    });
    render(<TryWithoutKey isOpen onClose={vi.fn()} onOpenKeyVault={vi.fn()} />);
    expect(screen.queryByTestId('trial-no-voice')).toBeNull();
    fireEvent.click(screen.getByTestId('trial-listen-btn'));
    expect(screen.getByTestId('trial-no-voice')).toHaveTextContent('chưa có giọng đọc');
    expect(speak).not.toHaveBeenCalled();
  });
});
