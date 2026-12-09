import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { RetellPhase } from '../../src/state/sessionTypes';
import { TranscriptPane } from '../../src/ui/components/TranscriptPane';

const STORY = 'Minh missed the 8:15 train and took a bus.';
const USER_RETELL = 'Minh woke up late and took the bus.';
const QA_QUESTION = 'Why did Minh take the bus?';

function makeTurns(includeUserAndQa: boolean) {
  const story = {
    id: 'turn-story',
    speaker: 'ai' as const,
    text: STORY,
    durationSec: 5,
    hasAudioClip: false,
    timestampMs: 1000,
  };
  if (!includeUserAndQa) return [story];
  return [
    story,
    {
      id: 'turn-user-retell',
      speaker: 'user' as const,
      text: USER_RETELL,
      durationSec: 30,
      hasAudioClip: true,
      timestampMs: 2000,
    },
    {
      id: 'turn-qa-1',
      speaker: 'ai' as const,
      text: QA_QUESTION,
      durationSec: 2,
      hasAudioClip: false,
      timestampMs: 3000,
    },
  ];
}

/** Story text may be split into word/recast spans, so match on collapsed textContent. */
function textVisible(text: string): boolean {
  return (document.body.textContent ?? '').replace(/\s+/g, ' ').includes(text);
}

function storyVisible(): boolean {
  return textVisible(STORY);
}

function setRetell(
  phase: RetellPhase,
  opts: { withUser?: boolean; turns?: ReturnType<typeof makeTurns>; storyTurnCount?: number } = {},
) {
  act(() => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'retell',
      activeLanguage: 'en',
      transcriptLevel: 2,
      turns: opts.turns ?? makeTurns(Boolean(opts.withUser)),
      retellState: {
        ...(opts.storyTurnCount === undefined ? {} : { storyTurnCount: opts.storyTurnCount }),
        phase,
        qaTurnsCompleted: 0,
        isSpeakingRetell: phase === 'user_retell',
        fallbackUsed: false,
        passage: {
          titleVi: 'Lỡ chuyến tàu sáng',
          storyText: STORY,
          keyPoints: ['Dậy muộn', 'Lỡ tàu 8:15', 'Đi xe buýt'],
        },
      },
    });
  });
}

describe('HF-07 Retell story mask (UX-MODE-17)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('masks the story turn during listen_story', () => {
    setRetell('listen_story');
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByTestId('retell-masked-story-turn-story')).toBeInTheDocument();
    expect(storyVisible()).toBe(false);
  });

  it('keeps the story masked while the learner is retelling (user_retell)', () => {
    setRetell('user_retell');
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByTestId('retell-masked-story-turn-story')).toBeInTheDocument();
    expect(storyVisible()).toBe(false);
  });

  it('keeps the story masked in qa but shows the learner retell and AI questions', () => {
    setRetell('qa', { withUser: true });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByTestId('retell-masked-story-turn-story')).toBeInTheDocument();
    expect(storyVisible()).toBe(false);
    expect(screen.queryByTestId('retell-masked-story-turn-qa-1')).not.toBeInTheDocument();
    expect(textVisible(QA_QUESTION)).toBe(true);
    expect(textVisible(USER_RETELL)).toBe(true);
  });

  it('reveals the full story once the session reaches Debrief (done)', () => {
    setRetell('qa', { withUser: true });
    act(() => {
      useSessionStore.setState({ sessionState: 'Debrief' });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.queryByTestId('retell-masked-story-turn-story')).not.toBeInTheDocument();
    expect(storyVisible()).toBe(true);
  });

  it('reveals via explicit "Hiện chữ" with a warning label, then re-masks on phase change', () => {
    setRetell('user_retell');
    const { rerender } = render(<TranscriptPane onWordClick={vi.fn()} />);

    const mask = screen.getByTestId('retell-masked-story-turn-story');
    expect(mask).toHaveTextContent('ảnh hưởng');
    fireEvent.click(screen.getByTestId('retell-reveal-story-btn'));
    expect(storyVisible()).toBe(true);

    setRetell('qa', { withUser: true });
    rerender(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByTestId('retell-masked-story-turn-story')).toBeInTheDocument();
    expect(storyVisible()).toBe(false);
  });
  it('does not mask Q&A questions when no learner turn was recorded (storyTurnCount boundary)', () => {
    const [story] = makeTurns(false);
    const qa = makeTurns(true)[2]!;
    setRetell('qa', { turns: [story!, qa], storyTurnCount: 1 });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByTestId('retell-masked-story-turn-story')).toBeInTheDocument();
    expect(storyVisible()).toBe(false);
    expect(screen.queryByTestId('retell-masked-story-turn-qa-1')).not.toBeInTheDocument();
    expect(textVisible(QA_QUESTION)).toBe(true);
  });

  it('falls back to the first-user-turn boundary when storyTurnCount is missing (legacy retellState)', () => {
    setRetell('qa', { withUser: true });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(storyVisible()).toBe(false);
    expect(textVisible(QA_QUESTION)).toBe(true);
  });
});
