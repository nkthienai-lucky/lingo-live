import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  const now = Date.now();
  return {
    id: 'mot-1',
    createdAt: now - 1000,
    updatedAt: now,
    endedAt: now,
    deletedAt: null,
    language: 'en',
    track: 'workplace',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 'Standup',
    activeSpeakingSec: 720,
    totalWordCount: 100,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      { id: 't1', speaker: 'user', text: 'hi', durationSec: 5, hasAudioClip: true, timestampMs: 1 },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: '6.0',
      cefrEquivalent: 'B1',
      dimensions: [{ key: 'fc', labelVi: 'Trôi chảy', score: 6, maxScore: 9 }],
      audioPronunciationNotesVi: 'Tốt.',
      contextualFillerCount: 1,
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

function show(session: SessionRecord) {
  useAppStore.setState({ sessions: [session] });
  useSessionStore.setState({
    sessionState: 'Debrief',
    emptySession: false,
    activeSessionRecord: session,
    turns: session.turns,
    pendingTurnClips: [],
    evaluationNotice: null,
    error: null,
    evaluatingOrigin: null,
  });
}

describe('WP-3.3 Debrief motivation (UX-DBF-38/39)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => cleanup());

  it('says today is counted for the streak instead of a bare "Streak 0"', () => {
    show(makeSession());
    render(<DebriefScoreCard />);
    expect(screen.getByTestId('debrief-streak-chip')).toHaveTextContent(
      'Hôm nay đã tính ✓ (ngày thứ 1)',
    );
  });

  it('tells how many seconds are missing for today, without loss wording', () => {
    show(makeSession({ activeSpeakingSec: 35 }));
    render(<DebriefScoreCard />);
    const chip = screen.getByTestId('debrief-streak-chip');
    expect(chip).toHaveTextContent('Nói thêm 25 giây để tính cho hôm nay');
    expect(chip.textContent).not.toMatch(/mất|sắp|đừng/i);
  });

  it('hides the streak chip when nothing was ever spoken long enough to start one', () => {
    show(makeSession({ activeSpeakingSec: 0, speedMetric: null }));
    render(<DebriefScoreCard />);
    expect(screen.queryByTestId('debrief-streak-chip')).not.toBeInTheDocument();
  });

  it('celebrates reaching the daily goal with one quiet line', () => {
    show(makeSession());
    render(<DebriefScoreCard />);
    const note = screen.getByTestId('debrief-celebration');
    expect(note).toHaveAttribute('data-kind', 'goalMet');
    expect(note).toHaveTextContent('Bạn đã đạt mục tiêu 10 phút hôm nay');
  });

  it('stays silent for an ordinary session and when celebrations are turned off', () => {
    show(makeSession({ activeSpeakingSec: 120 }));
    const { unmount } = render(<DebriefScoreCard />);
    expect(screen.queryByTestId('debrief-celebration')).not.toBeInTheDocument();
    unmount();

    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, celebrationsEnabled: false },
    });
    show(makeSession());
    render(<DebriefScoreCard />);
    expect(screen.queryByTestId('debrief-celebration')).not.toBeInTheDocument();
  });
});
