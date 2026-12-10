import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectTopInjectedMistakes } from '../../src/core/scoring/MistakeBankManager';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ApiKeyProfile,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { MistakeBankPanel } from '../../src/ui/components/MistakeBankPanel';
import { PhrasebookPanel } from '../../src/ui/components/PhrasebookPanel';

const DAY = 86_400_000;

const KEY: ApiKeyProfile = {
  id: 'k1',
  label: 'Primary',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: [],
  discoveredEvalModels: [],
  discoveredTranslateModels: [],
  updatedAt: 1,
};

function mistake(id: string, over: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id,
    language: 'en',
    category: 'grammar_tense',
    patternSummary: `Mẫu lỗi ${id}`,
    userUtterance: `I go ${id}`,
    correctedUtterance: `I went ${id}`,
    explanationVi: 'Dùng quá khứ.',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: Date.now() - 2 * DAY,
    updatedAt: Date.now() - 2 * DAY,
    deletedAt: null,
    ...over,
  };
}

function session(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'src-session',
    createdAt: Date.now() - DAY,
    updatedAt: Date.now() - DAY,
    language: 'en',
    track: 'exam',
    mode: 'exam_sim',
    targetBand: 'IELTS 6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 't',
    activeSpeakingSec: 60,
    totalWordCount: 80,
    speedMetric: 90,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
    ...over,
  };
}

const calls: string[] = [];
const upsertMistakes = vi.fn(async (...args: MistakeEntry[][]) => {
  void args;
  calls.push('upsert');
});
const savePhrase = vi.fn(async (...args: PhrasebookEntry[]) => void args);
const startSession = vi.fn(async (...args: unknown[]) => {
  void args;
  calls.push('startSession');
});

function seed(mistakes: MistakeEntry[], sessions: SessionRecord[] = []) {
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: 'k1',
    adapters: {
      localDb: { upsertMistakes, savePhrase },
      audio: {
        initOnUserGesture: vi.fn(async () => {
          calls.push('unlockAudio');
        }),
      },
    } as unknown as PlatformAdapters,
    mistakes,
    sessions,
  });
  useSessionStore.setState({ startSession: startSession as never });
}

function cardOrder(): string[] {
  return screen
    .getAllByTestId(/^mistake-card-/)
    .map((el) => el.getAttribute('data-testid')!.slice(13));
}

describe('Mistake Bank v2 (WP-3.2)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    calls.length = 0;
    upsertMistakes.mockClear();
    savePhrase.mockClear();
    startSession.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('orders due first, then open by occurrences, then resolved (UX-DBF-24)', () => {
    seed([
      mistake('resolved', {
        status: 'resolved',
        resolvedCount: 3,
        dueAt: Date.now() + 7 * DAY,
        occurrences: 9,
      }),
      mistake('open-few', { occurrences: 1, dueAt: Date.now() + 3 * DAY }),
      mistake('open-many', { occurrences: 6, dueAt: Date.now() + 3 * DAY }),
      mistake('due', { occurrences: 2, dueAt: Date.now() - 1000 }),
    ]);
    render(<MistakeBankPanel />);
    expect(cardOrder()).toEqual(['due', 'open-many', 'open-few', 'resolved']);
  });

  it('shows "N lỗi đến hạn hôm nay — Ôn ngay (~X phút)" and starts the planner drill', async () => {
    seed([
      mistake('d1', { dueAt: Date.now() - 1000, occurrences: 3 }),
      mistake('d2', { dueAt: Date.now() - 1000, occurrences: 2 }),
      mistake('later', { dueAt: Date.now() + 5 * DAY }),
    ]);
    render(<MistakeBankPanel />);
    const bar = screen.getByTestId('mistake-due-bar');
    expect(bar).toHaveTextContent('2 lỗi đến hạn hôm nay');
    const start = within(bar).getByRole('button', { name: 'Ôn ngay (~3 phút)' });
    fireEvent.click(start);
    await waitFor(() => expect(startSession).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(['unlockAudio', 'startSession']);
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'en', targetMistakeIds: ['d1', 'd2'] }),
    );
  });

  it('hides the due bar when nothing is due', () => {
    seed([mistake('later', { dueAt: Date.now() + 5 * DAY })]);
    render(<MistakeBankPanel />);
    expect(screen.queryByTestId('mistake-due-bar')).not.toBeInTheDocument();
  });

  it('Retry Drill carries the level of the source session and unlocks audio first (UX-DBF-25, ADR-002)', () => {
    seed([mistake('m1', { dueAt: Date.now() + DAY })], [session({ injectedMistakeIds: ['m1'] })]);
    render(<MistakeBankPanel />);
    fireEvent.click(screen.getByTestId('mistake-retry-drill-m1'));
    expect(calls).toEqual(['unlockAudio', 'startSession']);
    expect(startSession).toHaveBeenCalledWith({
      language: 'en',
      mode: 'coach',
      track: 'exam',
      targetBand: 'IELTS 6.5',
      targetMistakeIds: ['m1'],
      targetSentences: ['I went m1'],
    });
  });

  it('shows a missing key next to the pressed card, not at the top of the panel (UX-DBF-28)', () => {
    seed([mistake('m1'), mistake('m2')]);
    useAppStore.setState({ apiKeys: [], activeKeyId: null });
    const openVault = vi.fn();
    render(<MistakeBankPanel onOpenKeyVault={openVault} />);
    fireEvent.click(screen.getByTestId('mistake-retry-drill-m2'));
    expect(startSession).not.toHaveBeenCalled();
    expect(openVault).toHaveBeenCalledTimes(1);
    const card = screen.getByTestId('mistake-card-m2');
    expect(within(card).getByRole('alert')).toHaveTextContent(/Gemini API key/);
    expect(within(screen.getByTestId('mistake-card-m1')).queryByRole('alert')).toBeNull();
  });

  it('"Không phải lỗi" hides the entry, drops it from BR-18 injection and can be undone for 5 s (UX-DBF-29)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    seed([mistake('bad', { occurrences: 9 }), mistake('ok')]);
    render(<MistakeBankPanel />);

    await act(async () => {
      fireEvent.click(screen.getByTestId('mistake-dismiss-bad'));
    });
    expect(upsertMistakes).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'bad', dismissedAt: expect.any(Number) }),
    ]);
    expect(screen.queryByTestId('mistake-card-bad')).not.toBeInTheDocument();
    expect(
      selectTopInjectedMistakes(useAppStore.getState().mistakes, 'en', 2).map((m) => m.id),
    ).toEqual(['ok']);

    await act(async () => {
      fireEvent.click(screen.getByTestId('mistake-undo-btn'));
    });
    expect(screen.getByTestId('mistake-card-bad')).toBeInTheDocument();
    expect(upsertMistakes).toHaveBeenLastCalledWith([
      expect.not.objectContaining({ dismissedAt: expect.anything() }),
    ]);
    expect(screen.queryByTestId('mistake-undo-toast')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId('mistake-dismiss-ok'));
    });
    expect(screen.getByTestId('mistake-undo-toast')).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(screen.queryByTestId('mistake-undo-toast')).not.toBeInTheDocument();
  });

  it('keeps dismissed entries reachable under a "Đã báo sai" filter', async () => {
    seed([mistake('bad', { dismissedAt: Date.now() }), mistake('ok')]);
    render(<MistakeBankPanel />);
    expect(screen.queryByTestId('mistake-card-bad')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đã báo sai (1)' }));
    expect(screen.getByTestId('mistake-card-bad')).toBeInTheDocument();
    expect(screen.queryByTestId('mistake-retry-drill-bad')).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Khôi phục vào Sổ lỗi' }));
    });
    expect(
      useAppStore.getState().mistakes.find((m) => m.id === 'bad')?.dismissedAt,
    ).toBeUndefined();
  });

  it('explains the 3-session rule and the 1→3→7→21 schedule, with icon + label category chips (UX-DBF-26)', () => {
    seed([mistake('a'), mistake('b', { category: 'ending_sound' })]);
    render(<MistakeBankPanel />);
    expect(screen.getByTestId('srs-legend')).toHaveTextContent(
      'Sửa đúng 3 buổi khác nhau để hoàn thành · lịch ôn 1→3→7→21 ngày',
    );
    const chips = screen.getAllByTestId('mistake-category-chip');
    expect(chips.length).toBe(2);
    for (const chip of chips) {
      expect(chip.querySelector('svg')).not.toBeNull();
      expect(chip.textContent).toMatch(/\S/);
    }
  });

  it('has a neutral, reassuring empty state (UX-DBF-27)', () => {
    seed([]);
    render(<MistakeBankPanel />);
    expect(screen.getByText('Sổ lỗi sẽ tự điền sau buổi nói đầu tiên')).toBeInTheDocument();
    expect(screen.getByText(/không cần ghi chép gì/)).toBeInTheDocument();
  });
});

describe('Phrasebook status (UX-BM-13, UX-AV-06)', () => {
  const phrase: PhrasebookEntry = {
    id: 'p1',
    language: 'en',
    phrase: 'get the ball rolling',
    meaningVi: 'bắt đầu',
    targetBand: 'B1',
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
  };
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    savePhrase.mockClear();
    seed([]);
    useAppStore.setState({ phrasebook: [phrase] });
  });
  afterEach(() => cleanup());

  it('starts as "Mới" and browsing, revealing or listening never marks it as known', () => {
    render(<PhrasebookPanel />);
    const group = screen.getByTestId('phrase-mastery-p1');
    expect(within(group).getByRole('button', { name: 'Mới' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByTestId('phrasebook-recall-toggle-btn'));
    fireEvent.click(screen.getByRole('button', { name: 'Chạm để hiện L2' }));
    expect(savePhrase).not.toHaveBeenCalled();
    expect(within(group).getByRole('button', { name: 'Mới' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('changes status only on an explicit tap and persists it', async () => {
    render(<PhrasebookPanel />);
    const group = screen.getByTestId('phrase-mastery-p1');
    await act(async () => {
      fireEvent.click(within(group).getByRole('button', { name: 'Dùng được' }));
    });
    expect(savePhrase).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1', mastery: 'usable' }),
    );
    expect(within(group).getByRole('button', { name: 'Dùng được' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('filters the list by status without changing any entry', () => {
    useAppStore.setState({
      phrasebook: [
        phrase,
        { ...phrase, id: 'p2', phrase: 'break the ice', mastery: 'usable' },
        { ...phrase, id: 'p3', phrase: 'call it a day', practiceCount: 3 },
      ],
    });
    render(<PhrasebookPanel />);
    expect(screen.getAllByTestId(/^phrase-mastery-/)).toHaveLength(3);

    const filter = screen.getByTestId('phrasebook-mastery-filter');
    fireEvent.click(within(filter).getByRole('radio', { name: 'Dùng được' }));
    expect(screen.getAllByTestId(/^phrase-mastery-/)).toHaveLength(1);
    expect(screen.getByTestId('phrase-mastery-p2')).toBeInTheDocument();

    fireEvent.click(within(filter).getByRole('radio', { name: 'Đang luyện' }));
    expect(screen.getByTestId('phrase-mastery-p3')).toBeInTheDocument();
    fireEvent.click(within(filter).getByRole('radio', { name: 'Mới' }));
    expect(screen.getByTestId('phrase-mastery-p1')).toBeInTheDocument();
    expect(savePhrase).not.toHaveBeenCalled();
  });

  it('shows "Đang luyện" for a phrase that was practiced but never chosen explicitly', () => {
    useAppStore.setState({ phrasebook: [{ ...phrase, practiceCount: 2 }] });
    render(<PhrasebookPanel />);
    expect(
      within(screen.getByTestId('phrase-mastery-p1')).getByRole('button', { name: 'Đang luyện' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});
