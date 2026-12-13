import '@testing-library/jest-dom/vitest';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { TranscriptPane } from '../../src/ui/components/TranscriptPane';

const segmentSpy = vi.hoisted(() => vi.fn());

vi.mock('../../src/core/gemini/WordLookup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/core/gemini/WordLookup')>();
  return {
    ...actual,
    segmentSentenceWords: (...args: Parameters<typeof actual.segmentSentenceWords>) => {
      segmentSpy(...args);
      return actual.segmentSentenceWords(...args);
    },
  };
});

function makeTurns(count: number, text: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `t-${i}`,
    speaker: (i % 2 === 0 ? 'ai' : 'user') as 'ai' | 'user',
    text: `${text} ${i}`,
    durationSec: 1,
    hasAudioClip: false,
    timestampMs: i,
  }));
}

describe('Transcript v2 performance (UX-STG-14/15, UX-XC-36)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    segmentSpy.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not re-tokenise earlier turns when interim text streams in', () => {
    act(() => {
      useSessionStore.setState({
        sessionState: 'Ready',
        activeLanguage: 'en',
        transcriptLevel: 3,
        turns: makeTurns(12, 'Please tell me about your weekend plans'),
        interimUserText: '',
        aiDraftText: '',
      });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    const afterMount = segmentSpy.mock.calls.length;
    expect(afterMount).toBeGreaterThan(0);

    for (let i = 1; i <= 20; i += 1) {
      act(() => {
        useSessionStore.setState({ interimUserText: 'I will go to the beach'.slice(0, i) });
      });
    }
    act(() => {
      useSessionStore.setState({ aiDraftText: 'That sounds fun' });
    });
    expect(segmentSpy.mock.calls.length).toBe(afterMount);
  });

  it('re-tokenises only the new turn when a turn is appended', () => {
    const base = makeTurns(6, 'Please tell me about your weekend plans');
    act(() => {
      useSessionStore.setState({
        sessionState: 'Ready',
        activeLanguage: 'en',
        transcriptLevel: 3,
        turns: base,
      });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    const afterMount = segmentSpy.mock.calls.length;
    act(() => {
      useSessionStore.setState({
        turns: [...base, ...makeTurns(1, 'Brand new').map((x) => ({ ...x, id: 't-new' }))],
      });
    });
    expect(segmentSpy.mock.calls.length - afterMount).toBe(1);
  });

  it('creates Intl.Segmenter once per language across turns, renders and level changes', () => {
    const Original = Intl.Segmenter;
    const ctor = vi.fn(function (...args: ConstructorParameters<typeof Intl.Segmenter>) {
      return new Original(...args);
    });
    Object.defineProperty(Intl, 'Segmenter', { value: ctor, configurable: true, writable: true });
    try {
      act(() => {
        useSessionStore.setState({
          sessionState: 'Ready',
          activeLanguage: 'zh',
          transcriptLevel: 2,
          turns: makeTurns(8, '我今天想去公园散步'),
        });
      });
      render(<TranscriptPane onWordClick={vi.fn()} />);
      expect(ctor.mock.calls.filter((c) => c[0] === 'zh').length).toBeLessThanOrEqual(1);
      const before = ctor.mock.calls.length;
      act(() => {
        useSessionStore.setState({ transcriptLevel: 3 });
      });
      act(() => {
        useSessionStore.setState({ interimUserText: '我想' });
      });
      expect(ctor.mock.calls.length).toBe(before);
    } finally {
      Object.defineProperty(Intl, 'Segmenter', {
        value: Original,
        configurable: true,
        writable: true,
      });
    }
  });
});
