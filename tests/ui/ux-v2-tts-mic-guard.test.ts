import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { speakSampleWithBrowserTts } from '../../src/ui/utils/languageHelpers';

class FakeUtterance {
  lang = '';
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

describe('UX-STG-08 / UX-MODE-19: sample TTS never reaches the mic (BR-07)', () => {
  let spoken: FakeUtterance[];
  let release: Mock<() => void>;
  let suspend: Mock<(reason: string) => () => void>;
  let originalSuspend: ReturnType<typeof useSessionStore.getState>['suspendMicGate'];

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    spoken = [];
    release = vi.fn<() => void>();
    suspend = vi.fn(() => release);
    originalSuspend = useSessionStore.getState().suspendMicGate;
    useSessionStore.setState({ suspendMicGate: suspend });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { cancel: vi.fn(), speak: (u: FakeUtterance) => spoken.push(u) },
    });
  });

  afterEach(() => {
    useSessionStore.setState({ suspendMicGate: originalSuspend });
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('closes the gate while speaking in a Ready session and releases on end', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    speakSampleWithBrowserTts('Hello', 'en-US');
    expect(suspend).toHaveBeenCalledTimes(1);
    expect(suspend).toHaveBeenCalledWith('sample_tts');
    expect(release).not.toHaveBeenCalled();

    spoken[0]?.onstart?.();
    expect(release).not.toHaveBeenCalled();
    spoken[0]?.onend?.();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('applies a custom rate and still guards the mic (slow sample playback)', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    speakSampleWithBrowserTts('Hello', 'en-US', { rate: 0.85 });
    expect(spoken[0]?.rate).toBe(0.85);
    expect(suspend).toHaveBeenCalledTimes(1);
    spoken[0]?.onend?.();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('reports no_voice, speaks nothing and gives the gate back at once (UX-BM-02)', () => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: (u: FakeUtterance) => spoken.push(u),
        getVoices: () => [{ lang: 'fr-FR' }],
      },
    });
    useSessionStore.setState({ sessionState: 'Ready' });
    expect(speakSampleWithBrowserTts('Hello', 'en-US')).toBe('no_voice');
    expect(spoken).toHaveLength(0);
    expect(suspend).toHaveBeenCalledWith('sample_tts');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases the gate on error as well', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    speakSampleWithBrowserTts('Hello', 'en-US');
    spoken[0]?.onerror?.();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases only once when both onend and onerror fire', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    speakSampleWithBrowserTts('Hello', 'en-US');
    spoken[0]?.onend?.();
    spoken[0]?.onerror?.();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases via a safety timeout if the engine never reports an end', () => {
    vi.useFakeTimers();
    useSessionStore.setState({ sessionState: 'Ready' });
    speakSampleWithBrowserTts('Hello', 'en-US');
    expect(release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases immediately when speak() throws', () => {
    useSessionStore.setState({ sessionState: 'Ready' });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        cancel: vi.fn(),
        speak: () => {
          throw new Error('blocked');
        },
      },
    });
    speakSampleWithBrowserTts('Hello', 'en-US');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('does not touch the mic gate outside a live session', () => {
    useSessionStore.setState({ sessionState: 'Idle' });
    speakSampleWithBrowserTts('Hello', 'en-US');
    expect(spoken).toHaveLength(1);
    expect(suspend).not.toHaveBeenCalled();
    spoken[0]?.onend?.();
    expect(release).not.toHaveBeenCalled();
  });
});
