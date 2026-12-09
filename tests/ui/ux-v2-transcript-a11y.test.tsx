import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { TranscriptPane } from '../../src/ui/components/TranscriptPane';
import { getPhoneticsLangAttr } from '../../src/ui/utils/languageHelpers';
import { seriousAxeViolations } from './helpers/axeScan';

type Turn = ReturnType<typeof useSessionStore.getState>['turns'][number];

function turn(id: string, speaker: 'ai' | 'user', text: string, extra: Partial<Turn> = {}): Turn {
  return { id, speaker, text, durationSec: 2, hasAudioClip: false, timestampMs: 1, ...extra };
}

const TURNS: Turn[] = [
  turn('t-ai-1', 'ai', 'Would you like oat milk today?', { audioCacheTurnId: 1 }),
  turn('t-user-1', 'user', 'Yes please, with sugar.'),
  turn('t-ai-2', 'ai', 'Sure thing, anything else?'),
];

function seed(patch: Partial<ReturnType<typeof useSessionStore.getState>> = {}) {
  act(() => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'roleplay',
      activeLanguage: 'en',
      activeTargetBand: 'B1',
      transcriptLevel: 2,
      canReplayAiTurn: true,
      turns: TURNS,
      interimUserText: '',
      aiDraftText: '',
      replayLastAiTurn: vi.fn(),
      replayAiTurnById: vi.fn(async () => undefined),
      ...patch,
    });
  });
}

describe('Transcript v2 accessibility (UX-XC-01/02/05/11, UX-STG-16/17/18/19/21, UX-DS-14)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('exposes a focusable polite log for committed turns', () => {
    seed();
    render(<TranscriptPane onWordClick={vi.fn()} />);
    const log = screen.getByRole('log');
    expect(log).toHaveAttribute('aria-live', 'polite');
    expect(log).toHaveAttribute('aria-relevant', 'additions');
    expect(log).toHaveAttribute('tabindex', '0');
    expect(log).toHaveAccessibleName('Nội dung hội thoại');
  });

  it('keeps interim and draft text out of the accessibility tree', () => {
    seed({ interimUserText: 'I would like a', aiDraftText: 'Of course, one mo' });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    for (const text of [/I would like a/, /Of course, one mo/]) {
      expect(screen.getByText(text).closest('[aria-hidden="true"]')).not.toBeNull();
    }
    for (const article of screen.getAllByRole('article')) {
      expect(article.closest('[aria-hidden="true"]')).toBeNull();
    }
  });

  it('silences the log when screen-reader announcements are off', () => {
    seed();
    act(() => {
      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, srAnnouncements: 'off' },
      });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'off');
  });

  it('stays silent while the AI audio is still playing, polite otherwise (A-16)', () => {
    seed();
    act(() => {
      useSessionStore.setState({ readySubState: 'AiSpeaking' });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'off');
    act(() => {
      useSessionStore.setState({ readySubState: 'Listening' });
    });
    expect(screen.getByRole('log')).toHaveAttribute('aria-live', 'polite');
  });

  it('gives every turn one tab stop and keeps word buttons out of the tab order', () => {
    seed();
    const { container } = render(<TranscriptPane onWordClick={vi.fn()} />);
    const articles = screen.getAllByRole('article');
    expect(articles).toHaveLength(3);
    for (const article of articles) {
      expect(article).toHaveAttribute('tabindex', '0');
    }
    const words = container.querySelectorAll('[data-transcript-word]');
    expect(words.length).toBeGreaterThan(10);
    for (const word of words) {
      expect(word).toHaveAttribute('tabindex', '-1');
    }
  });

  it('moves between words with arrow keys and looks the word up with Enter/click', () => {
    seed();
    const onWordClick = vi.fn();
    render(<TranscriptPane onWordClick={onWordClick} />);
    const article = screen.getByRole('article', { name: 'Lượt AI 1' });
    article.focus();

    fireEvent.keyDown(article, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: 'Would' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: 'you' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Would' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowLeft' });
    expect(article).toHaveFocus();

    fireEvent.keyDown(article, { key: 'End' });
    expect(screen.getByRole('button', { name: 'today' })).toHaveFocus();
    fireEvent.click(document.activeElement as HTMLElement);
    expect(onWordClick).toHaveBeenCalledWith('today', 'Would you like oat milk today?');
  });

  it('hides the phonetics level for languages without phonetics and keeps it for zh', () => {
    seed();
    const { unmount } = render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /2: Phiên âm/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1: Gốc/ })).toHaveAttribute('aria-pressed', 'true');
    unmount();

    seed({ activeLanguage: 'zh' });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: /2: Phiên âm/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('tags latin phonetics with a Latin language subtag (UX-DS-14)', () => {
    const registry = useAppStore.getState().languageRegistry;
    expect(getPhoneticsLangAttr(registry, 'zh')).toBe('zh-Latn-pinyin');
    expect(getPhoneticsLangAttr(registry, 'ko')).toBe('ko-Latn');
    seed({
      activeLanguage: 'zh',
      turns: [turn('t-zh', 'ai', '你好吗', { phonetics: 'nǐ hǎo ma' })],
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByText('nǐ hǎo ma')).toHaveAttribute('lang', 'zh-Latn-pinyin');
  });

  it('labels replay buttons with the turn number and keeps visible text in the name (2.5.3)', () => {
    seed();
    render(<TranscriptPane onWordClick={vi.fn()} />);
    const latest = screen.getByRole('button', { name: /Nghe lại câu AI vừa nói \(lượt 2\)/ });
    expect(latest).toHaveTextContent('Nghe lại');
    const older = screen.getByTestId('ai-replay-1x-t-ai-1');
    expect(older).toHaveAccessibleName('Phát lại lượt AI 1 (1.0x)');
    expect(older).toHaveTextContent('1.0x');
  });

  it('folds slow replay and translate into a per-turn overflow menu', () => {
    seed();
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.queryByTestId('ai-replay-slow-t-ai-1')).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'Thêm hành động cho lượt AI 1' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const translate = screen.getByTestId('ai-translate-vi-t-ai-1');
    expect(translate).toHaveTextContent('Dịch VI');
    expect(translate).toHaveAccessibleName('Dịch VI lượt AI 1');
    expect(screen.getByTestId('ai-replay-slow-t-ai-1')).toHaveAccessibleName(
      'Phát chậm lượt AI 1 (0.85x)',
    );
    fireEvent.keyDown(more, { key: 'Escape' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveFocus();
  });

  it('does not dim old turns with nested opacity (UX-XC-05)', () => {
    seed();
    render(<TranscriptPane onWordClick={vi.fn()} />);
    const log = screen.getByRole('log');
    const offenders = Array.from(log.querySelectorAll('*')).filter((el) =>
      Array.from(el.classList).some((cls) => /^opacity-/.test(cls)),
    );
    expect(offenders).toHaveLength(0);
  });

  it('shows an inline error with retry when translation fails (UX-STG-19)', async () => {
    const translateAiTurn = vi
      .fn()
      .mockRejectedValueOnce(createAppError('LL-EVAL-502'))
      .mockImplementation(async (turnId: string) => {
        useSessionStore.setState((prev) => ({
          turns: prev.turns.map((item) =>
            item.id === turnId ? { ...item, translationVi: 'Bạn muốn sữa yến mạch không?' } : item,
          ),
        }));
      });
    seed({ translateAiTurn });
    render(<TranscriptPane onWordClick={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Thêm hành động cho lượt AI 1' }));
    await act(async () => {
      fireEvent.click(screen.getByTestId('ai-translate-vi-t-ai-1'));
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không dịch được lượt này (LL-EVAL-502).');

    await act(async () => {
      fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    });
    expect(translateAiTurn).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Bạn muốn sữa yến mạch không?')).toBeInTheDocument();
  });

  it('treats a silent no-op translation as a failure too', async () => {
    const translateAiTurn = vi.fn().mockResolvedValue(undefined);
    seed({ translateAiTurn });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm hành động cho lượt AI 1' }));
    await act(async () => {
      fireEvent.click(screen.getByTestId('ai-translate-vi-t-ai-1'));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Không dịch được lượt này.');
  });

  it('scales transcript text from settings.transcriptFontScale (UX-STG-21)', () => {
    seed();
    act(() => {
      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, transcriptFontScale: 'lg' },
      });
    });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByRole('log')).toHaveAttribute('data-font-scale', 'lg');
    const text = screen.getByRole('article', { name: 'Lượt của bạn 1' }).querySelector('p');
    expect(text?.className).toMatch(/text-(lg|xl)/);
  });

  it('hides the Vietnamese translation by default from B1 and shows it at A2 (UX-BM-12)', () => {
    const withVi = [turn('t-ai-1', 'ai', 'Good morning.', { translationVi: 'Chào buổi sáng.' })];
    seed({ turns: withVi, activeTargetBand: 'B1' });
    const { unmount } = render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.queryByText('Chào buổi sáng.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện bản dịch' }));
    expect(screen.getByText('Chào buổi sáng.')).toBeInTheDocument();
    unmount();

    seed({ turns: withVi, activeTargetBand: 'A2' });
    render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(screen.getByText('Chào buổi sáng.')).toBeInTheDocument();
  });

  it('has no serious axe violations', async () => {
    seed();
    const { container } = render(<TranscriptPane onWordClick={vi.fn()} />);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  describe('target phrase marks (UX-BM-13)', () => {
    const phrase = (id: string, text: string, extra: Record<string, unknown> = {}) =>
      ({
        id,
        language: 'en',
        phrase: text,
        meaningVi: 'nghĩa',
        createdAt: 1,
        updatedAt: 1,
        ...extra,
      }) as never;

    it('shows a labelled status chip under a user turn that says a target phrase', () => {
      seed({
        activeTargetPhrases: [
          phrase('p1', 'with sugar'),
          phrase('p2', 'yes please', { practiceCount: 2 }),
          phrase('p3', 'anything else', { mastery: 'usable' }),
        ],
      });
      render(<TranscriptPane onWordClick={vi.fn()} />);
      const marks = screen.getByTestId('transcript-phrase-marks-t-user-1');
      const items = within(marks).getAllByRole('listitem');
      expect(items.map((li) => li.getAttribute('data-mastery'))).toEqual(['new', 'practicing']);
      expect(items[0]).toHaveTextContent('with sugar · Mới');
      expect(items[1]).toHaveTextContent('yes please · Đang luyện');
      // AI turns never carry marks, even when they contain a target phrase.
      expect(screen.queryByTestId('transcript-phrase-marks-t-ai-2')).toBeNull();
    });

    it('renders nothing when no target phrase was said', () => {
      seed({ activeTargetPhrases: [phrase('p9', 'completely different')] });
      render(<TranscriptPane onWordClick={vi.fn()} />);
      expect(screen.queryByTestId('transcript-phrase-marks-t-user-1')).toBeNull();
    });
  });
});
