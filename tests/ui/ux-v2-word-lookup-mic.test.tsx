import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { WordLookupModal } from '../../src/ui/components/WordLookupModal';

describe('WordLookupModal mic guard (UX-STG-07, UX-STG-08)', () => {
  let release: Mock<() => void>;
  let suspend: Mock<(reason: string) => () => void>;
  let originalSuspend: ReturnType<typeof useSessionStore.getState>['suspendMicGate'];
  const spoken: Array<{ rate: number; onend: (() => void) | null }> = [];

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    spoken.length = 0;
    release = vi.fn<() => void>();
    suspend = vi.fn(() => release);
    originalSuspend = useSessionStore.getState().suspendMicGate;
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'roleplay',
      activeLanguage: 'en',
      suspendMicGate: suspend,
    });
    class Utterance {
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { cancel: vi.fn(), speak: (u: Utterance) => spoken.push(u) },
    });
  });
  afterEach(() => {
    cleanup();
    useSessionStore.setState({ suspendMicGate: originalSuspend });
    vi.unstubAllGlobals();
  });

  it('holds the mic closed while the dialog is open', () => {
    const { rerender } = render(
      <WordLookupModal
        isOpen
        phrase="espresso"
        contextSentence="One espresso."
        onClose={vi.fn()}
      />,
    );
    expect(suspend).toHaveBeenCalledWith('word_lookup');
    rerender(
      <WordLookupModal
        isOpen={false}
        phrase="espresso"
        contextSentence="One espresso."
        onClose={vi.fn()}
      />,
    );
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('routes slow playback through the guarded sample TTS', () => {
    render(
      <WordLookupModal
        isOpen
        phrase="espresso"
        contextSentence="One espresso."
        onClose={vi.fn()}
      />,
    );
    suspend.mockClear();
    const slow = screen.queryByRole('button', { name: /chậm|0\.85/i });
    if (!slow) {
      throw new Error('slow playback button not found');
    }
    fireEvent.click(slow);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]?.rate).toBe(0.85);
    expect(suspend).toHaveBeenCalledWith('sample_tts');
  });
});
