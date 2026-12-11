import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionRecord } from '../../src/core/storage/types';
import * as debriefActions from '../../src/state/debriefActions';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { LibraryHistoryPanel } from '../../src/ui/components/library/LibraryHistoryPanel';
import { seriousAxeViolations } from './helpers/axeScan';

const DAY = 86_400_000;
const NOW = Date.now();

function make(i: number, overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: `h-${i}`,
    createdAt: NOW - i * 3_600_000,
    updatedAt: NOW - i * 3_600_000,
    deletedAt: null,
    language: 'en',
    track: 'workplace',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: `Topic ${i}`,
    activeSpeakingSec: 90,
    totalWordCount: 50,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: '6.0',
      cefrEquivalent: 'B1',
      dimensions: [],
      audioPronunciationNotesVi: 'ok',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

describe('WP-3.3 history (UX-NAV-38, UX-DBF-40)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('groups sessions into Hôm nay / Tuần này / Cũ hơn', () => {
    render(
      <LibraryHistoryPanel
        visibleSessions={[
          make(0),
          make(1, { createdAt: NOW - 3 * DAY }),
          make(2, { createdAt: NOW - 30 * DAY }),
        ]}
      />,
    );
    const today = screen.getByTestId('history-group-today');
    expect(within(today).getByRole('heading', { level: 3 })).toHaveTextContent('Hôm nay');
    expect(screen.getByTestId('history-group-week')).toBeInTheDocument();
    expect(screen.getByTestId('history-group-older')).toBeInTheDocument();
  });

  it('shows 20 sessions at a time and loads 20 more on demand', () => {
    const sessions = Array.from({ length: 45 }, (_, i) =>
      make(i, { createdAt: NOW - 40 * DAY - i * 1000 }),
    );
    render(<LibraryHistoryPanel visibleSessions={sessions} />);
    expect(screen.getAllByTestId('history-replay-btn')).toHaveLength(20);
    expect(screen.getByRole('status')).toHaveTextContent('20 / 45');
    fireEvent.click(screen.getByTestId('history-load-more'));
    expect(screen.getAllByTestId('history-replay-btn')).toHaveLength(40);
    fireEvent.click(screen.getByTestId('history-load-more'));
    expect(screen.getAllByTestId('history-replay-btn')).toHaveLength(45);
    expect(screen.queryByTestId('history-load-more')).not.toBeInTheDocument();
  });

  it('filters by mode and offers a reset when nothing matches', () => {
    render(
      <LibraryHistoryPanel
        visibleSessions={[make(0), make(1, { mode: 'diary', topicTitle: 'Diary one' })]}
      />,
    );
    const filter = screen.getByTestId('history-mode-filter');
    const buttons = within(filter).getAllByRole('button');
    expect(buttons.length).toBe(3);
    fireEvent.click(buttons[2]!);
    expect(screen.getAllByTestId('history-replay-btn')).toHaveLength(1);
    expect(screen.getByText('Diary one')).toBeInTheDocument();
  });

  it('shows a band delta chip only for audio-graded sessions with an audio predecessor', () => {
    const first = make(5, { createdAt: NOW - 5 * DAY });
    const second = make(1, {
      createdAt: NOW - 1 * 3_600_000,
      evaluation: { ...make(1).evaluation!, overallBand: '7.0' },
    });
    const fb = make(0, {
      evaluationMode: 'text_fallback',
      evaluation: { ...make(0).evaluation!, overallBand: '6.5', isLocalPlaceholder: true },
    });
    render(<LibraryHistoryPanel visibleSessions={[fb, second, first]} />);
    const chips = screen.getAllByTestId('history-band-delta');
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveTextContent('+1');
    expect(chips[0]).toHaveAttribute('aria-label', expect.stringContaining('tăng 1'));
  });

  it('"Nói lại" restarts the same setup through the shared replay action', () => {
    const replay = vi.spyOn(debriefActions, 'replayWithNewTwist').mockResolvedValue('started');
    const session = make(0);
    render(<LibraryHistoryPanel visibleSessions={[session]} />);
    fireEvent.click(screen.getByRole('button', { name: /Nói lại bài Topic 0/ }));
    expect(replay).toHaveBeenCalledWith(session, { keepTwist: true });
  });

  it('compares two sessions with a delta per measure (UX-DBF-45)', () => {
    const earlier = make(5, {
      createdAt: NOW - 5 * DAY,
      speedMetric: 90,
      fillerCount: 4,
      evaluation: {
        ...make(5).evaluation!,
        overallBand: '5.5',
        dimensions: [{ key: 'fc', labelVi: 'Trôi chảy', score: 5, maxScore: 9 }],
      },
    });
    const later = make(1, {
      speedMetric: 110,
      fillerCount: 1,
      evaluation: {
        ...make(1).evaluation!,
        overallBand: '6.5',
        dimensions: [{ key: 'fc', labelVi: 'Trôi chảy', score: 7, maxScore: 9 }],
      },
    });
    render(<LibraryHistoryPanel visibleSessions={[later, earlier]} />);
    fireEvent.click(screen.getByTestId('history-compare-check-h-1'));
    expect(screen.queryByTestId('history-compare-open')).toBeNull();
    fireEvent.click(screen.getByTestId('history-compare-check-h-5'));
    fireEvent.click(screen.getByTestId('history-compare-open'));

    const compare = screen.getByTestId('history-compare');
    expect(within(compare).getByTestId('history-compare-band')).toHaveTextContent('▲ +1');
    expect(within(compare).getByTestId('history-compare-speed')).toHaveTextContent('▲ +20');
    // Fewer fillers is better: the arrow shows the change, the label says which way is good.
    expect(within(compare).getByTestId('history-compare-filler')).toHaveTextContent('▼ −3');
    expect(within(compare).getByTestId('history-compare-filler')).toHaveAttribute(
      'aria-label',
      'Tốt hơn',
    );
    expect(within(compare).getByTestId('history-compare-dim-fc')).toHaveTextContent('▲');
  });

  it('only keeps two sessions selected for comparison', () => {
    render(<LibraryHistoryPanel visibleSessions={[make(0), make(1), make(2)]} />);
    for (const id of ['h-0', 'h-1', 'h-2']) {
      fireEvent.click(screen.getByTestId(`history-compare-check-${id}`));
    }
    expect(screen.getByTestId('history-compare-check-h-0')).not.toBeChecked();
    expect(screen.getByTestId('history-compare-check-h-1')).toBeChecked();
    expect(screen.getByTestId('history-compare-check-h-2')).toBeChecked();
  });

  it('shows "Audio đã dọn" only when a recorded clip is gone from local storage (BR-25)', async () => {
    const turns = [
      {
        id: 'u1',
        speaker: 'user' as const,
        text: 'hi',
        durationSec: 2,
        hasAudioClip: true,
        timestampMs: 1,
      },
    ];
    const getAudioBlob = vi.fn(async (id: string) =>
      id === 'h-0:u1' ? { blob: new Blob(['x']) } : null,
    );
    useAppStore.setState({
      adapters: { localDb: { getAudioBlob } } as unknown as PlatformAdapters,
    });
    render(
      <LibraryHistoryPanel
        visibleSessions={[make(0, { turns }), make(1, { turns }), make(2, { turns: [] })]}
      />,
    );
    expect(await screen.findAllByTestId('history-audio-purged')).toHaveLength(1);
    expect(screen.getByTestId('history-audio-purged')).toHaveTextContent('Audio đã dọn');
  });

  it('has no serious axe violations', async () => {
    const { container } = render(
      <LibraryHistoryPanel visibleSessions={[make(0), make(1, { mode: 'diary' })]} />,
    );
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
