import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ApiKeyProfile,
  EvaluationResult,
  MistakeEntry,
  SessionRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import {
  beginEvaluation,
  resetEvaluationProgressForTesting,
  setEvaluationPhase,
} from '../../src/state/evaluationProgressStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { useToastStore } from '../../src/state/toastStore';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';
import { DebriefScreen } from '../../src/ui/screens/DebriefScreen';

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

function bank(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'b1',
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Pattern 0',
    userUtterance: 'said 0',
    correctedUtterance: 'fixed 0',
    explanationVi: 'x',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1,
    updatedAt: 1,
    deletedAt: null,
    ...overrides,
  };
}

function audioEvaluation(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    overallBand: '6.0',
    cefrEquivalent: 'B1',
    dimensions: [
      { key: 'fc', labelVi: 'Trôi chảy', score: 6, maxScore: 9 },
      { key: 'lr', labelVi: 'Từ vựng', score: 6, maxScore: 9 },
      { key: 'gra', labelVi: 'Ngữ pháp', score: 5, maxScore: 9 },
      { key: 'pr', labelVi: 'Phát âm', score: 6, maxScore: 9 },
    ],
    audioPronunciationNotesVi: 'Bạn nói trôi chảy. Âm cuối cần rõ hơn.',
    contextualFillerCount: 1,
    upgradeLadder: [
      {
        userSaid: 'I go yesterday',
        naturalTargetBand: 'I went yesterday',
        plusOneBand: 'I headed out yesterday',
        whyBetterVi: 'Thì quá khứ.',
      },
    ],
    extractedMistakes: [0, 1, 2].map((n) => ({
      category: 'grammar_tense' as const,
      patternSummary: `Pattern ${n}`,
      userUtterance: `said ${n}`,
      correctedUtterance: `fixed ${n}`,
      explanationVi: `why ${n}`,
    })),
    resolvedMistakeIds: [],
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-h1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    deletedAt: null,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'gemini-2.5-flash',
    scenarioId: 'sc-1',
    topicTitle: 'Order food',
    activeSpeakingSec: 90,
    totalWordCount: 120,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'turn-user-1',
        speaker: 'user',
        text: 'I go yesterday',
        durationSec: 4,
        hasAudioClip: true,
        timestampMs: 1_700_000_010_000,
      },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: audioEvaluation(),
    ...overrides,
  };
}

function placeholderSession(): SessionRecord {
  return makeSession({
    evaluationMode: 'text_fallback',
    evaluation: audioEvaluation({
      isLocalPlaceholder: true,
      extractedMistakes: [],
      upgradeLadder: [],
      dimensions: [],
    }),
  });
}

function show(session: SessionRecord, extra: Record<string, unknown> = {}) {
  useSessionStore.setState({
    sessionState: 'Debrief',
    emptySession: false,
    activeSessionRecord: session,
    turns: session.turns,
    pendingTurnClips: [],
    evaluationNotice: null,
    error: null,
    evaluatingOrigin: null,
    ...extra,
  });
}

const CLIP = { turnId: 'turn-user-1', pcm16k: new Int16Array(1600) };

function firstStartArg(fn: { mock: { calls: unknown[][] } }): { targetSentences: string[] } {
  return fn.mock.calls[0]![0] as { targetSentences: string[] };
}

describe('Debrief v2 hierarchy: score -> main mistakes -> next action (UX-DBF-10, 11, 12)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
    useToastStore.getState().clear();
    useAppStore.setState({
      adapters: {
        audio: { initOnUserGesture: vi.fn(async () => undefined) },
      } as unknown as PlatformAdapters,
      apiKeys: [KEY],
      activeKeyId: KEY.id,
      isSecureContext: true,
      mistakes: [
        bank({ id: 'b0', patternSummary: 'Pattern 0', occurrences: 1 }),
        bank({ id: 'b1', patternSummary: 'Pattern 1', occurrences: 6, resolvedCount: 2 }),
        bank({ id: 'b2', patternSummary: 'Pattern 2', occurrences: 3 }),
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('orders the score, the main mistakes and the next best action before any detail', () => {
    show(makeSession());
    render(<DebriefScoreCard />);

    const score = screen.getByTestId('debrief-hero-score');
    const mistakes = screen.getByTestId('debrief-top-mistakes');
    const nba = screen.getByTestId('debrief-nba');
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(score, mistakes)).toBe(true);
    expect(follows(mistakes, nba)).toBe(true);
    for (const id of ['debrief-criteria-accordion', 'debrief-playback-accordion']) {
      expect(follows(nba, screen.getByTestId(id))).toBe(true);
    }
  });

  it('shows at most 2 main mistakes ranked by occurrences, the rest behind "Xem thêm"', () => {
    show(makeSession());
    render(<DebriefScoreCard />);

    const top = screen.getByTestId('debrief-top-mistakes');
    const items = within(top).getAllByTestId(/^debrief-mistake-item-/);
    expect(items.map((el) => el.getAttribute('data-testid'))).toEqual([
      'debrief-mistake-item-1',
      'debrief-mistake-item-2',
    ]);
    const more = screen.getByTestId('debrief-more-mistakes');
    expect(more.tagName).toBe('DETAILS');
    expect(within(more).getByTestId('debrief-mistake-item-0')).toBeInTheDocument();
    expect(screen.getByText('Xem thêm 1 lỗi')).toBeInTheDocument();
    expect(screen.getByTestId('debrief-mistake-progress-1')).toHaveTextContent('Đã sửa 2/3 lần');
  });

  it('keeps exactly one primary button on the Debrief card (mobile: one CTA)', () => {
    show(makeSession());
    const { container } = render(<DebriefScoreCard />);
    expect(container.querySelectorAll('button.ll-btn--primary')).toHaveLength(1);
    expect(screen.getByTestId('debrief-nba-primary')).toHaveClass('ll-btn--primary');
  });

  it('draws the score ring only for a real audio score, never for an estimate', () => {
    show(makeSession());
    const { unmount } = render(<DebriefScoreCard />);
    expect(screen.getByTestId('debrief-score-ring')).toBeInTheDocument();
    expect(screen.getByText(/Độ tin cậy: Cao/)).toBeInTheDocument();
    expect(screen.getByText('Mục tiêu 6.5 · còn 0.5')).toBeInTheDocument();
    unmount();

    show(placeholderSession());
    render(<DebriefScoreCard />);
    expect(screen.queryByTestId('debrief-score-ring')).not.toBeInTheDocument();
    expect(screen.getByTestId('debrief-hero-score')).toHaveTextContent('—');
  });

  it('opens "Cách tính" with the IELTS arithmetic and an AI-estimate disclaimer (UX-DBF-05, UX-AV-05)', () => {
    show(makeSession({ examType: 'ielts_speaking' }));
    render(<DebriefScoreCard />);

    const details = screen.getByTestId('debrief-score-explanation');
    expect(details.tagName).toBe('DETAILS');
    expect(within(details).getByText('Cách tính')).toBeInTheDocument();
    expect(details).toHaveTextContent('(6 + 6 + 5 + 6) / 4 = 5.75');
    expect(details).toHaveTextContent('Ước lượng bởi AI, không phải điểm chính thức.');
    expect(details).toHaveTextContent('Tiêu chí cần chú ý nhất: Ngữ pháp (5/9).');
    fireEvent.click(within(details).getByText('Cách tính'));
    expect(details).toHaveAttribute('open');
  });

  it('quotes the learner sentences behind the weakest criterion, with A/B only for a known turn (UX-DBF-05/08)', () => {
    const evaluation = audioEvaluation({
      extractedMistakes: [
        {
          turnIndex: 1,
          category: 'grammar_tense',
          patternSummary: 'Past tense',
          userUtterance: 'I go yesterday',
          correctedUtterance: 'I went yesterday',
          explanationVi: 'Dùng thì quá khứ.',
        },
        {
          category: 'word_choice',
          patternSummary: 'Not about grammar',
          userUtterance: 'unrelated sentence',
          correctedUtterance: 'x',
          explanationVi: 'x',
        },
        {
          category: 'grammar_tense',
          patternSummary: 'Unknown turn',
          userUtterance: 'completely different words here',
          correctedUtterance: 'y',
          explanationVi: 'y',
        },
      ],
    });
    show(makeSession({ examType: 'ielts_speaking', evaluation }));
    render(<DebriefScoreCard />);

    const evidence = screen.getByTestId('score-evidence');
    expect(evidence).toHaveTextContent('Câu của bạn liên quan đến “Ngữ pháp”');
    expect(evidence).toHaveTextContent('I go yesterday');
    expect(evidence).toHaveTextContent('completely different words here');
    expect(evidence).not.toHaveTextContent('unrelated sentence');
    // Only the quote whose turn is known gets the listen button.
    expect(within(evidence).getByTestId('ab-evidence-0')).toBeInTheDocument();
    expect(within(evidence).queryByTestId('ab-evidence-1')).toBeNull();
  });

  it('shows at most one warning chip in the hero (partial sample > divergence > penalty)', () => {
    show(
      makeSession({
        examType: 'topik_speaking',
        evaluation: audioEvaluation({
          overallBand: '3',
          scaledNumericScore: 120,
          partialSampleWarning: true,
          honorificPenaltyApplied: true,
          decisionCalibration: {
            modelUsed: 'gemini-decision-1',
            calibratedCefr: 'B1',
            cefrConfidence: 0.8,
            cefrProbabilities: {},
            rubricScores: [],
            resolvedMistakeIdsConfirmed: [],
            calibrationDivergenceVi: 'Lệch với AI Decision.',
          },
        }),
      }),
    );
    render(<DebriefScoreCard />);
    const chips = screen.getAllByTestId('debrief-warning-chip');
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveTextContent('Ước lượng theo Part — mẫu nhỏ');
    // The demoted chips still live in "Cách tính".
    expect(screen.getByTestId('debrief-score-explanation')).toHaveTextContent(
      'Lệch với AI Decision.',
    );
  });

  it('moves the Decision calibration into a collapsed technical <details> (UX-DBF-07)', () => {
    show(
      makeSession({
        evaluation: audioEvaluation({
          decisionCalibration: {
            modelUsed: 'gemini-decision-1',
            calibratedCefr: 'B2',
            cefrConfidence: 0.82,
            cefrProbabilities: { B2: 0.82 },
            rubricScores: [],
            resolvedMistakeIdsConfirmed: [],
          },
        }),
      }),
    );
    render(<DebriefScoreCard />);
    const calib = screen.getByTestId('debrief-decision-calibration');
    expect(calib.tagName).toBe('DETAILS');
    expect(calib).not.toHaveAttribute('open');
    expect(calib).toHaveTextContent('CEFR B2');
    expect(calib).toHaveTextContent('Chi tiết kỹ thuật');
    expect(screen.getByText(/Độ tin cậy: Cao \(chấm bằng audio\) · 82%/)).toBeInTheDocument();
  });

  it('labels criteria with words, not colour only (UX-AV-05) and demotes KPIs under "Chỉ số nói"', () => {
    show(makeSession());
    render(<DebriefScoreCard />);
    const criteria = screen.getByTestId('debrief-criteria-accordion');
    expect(within(criteria).getAllByText('Khá').length).toBeGreaterThan(0);
    expect(within(criteria).getByText('Cần luyện')).toBeInTheDocument();
    expect(screen.getByText('Chỉ số nói')).toBeInTheDocument();
  });

  it('explains the missing filler count instead of a bare dash (UX-DBF-15)', () => {
    show(placeholderSession());
    render(<DebriefScoreCard />);
    expect(screen.getByTestId('debrief-filler-count')).toHaveTextContent('—');
    expect(
      screen.getByText('Cần chấm bằng audio để đếm từ đệm theo ngữ cảnh.'),
    ).toBeInTheDocument();
  });

  it('shows honest mistake progress "tiến thêm 1 bước (x/3)" instead of "Đã xử lý" (UX-DBF-09)', () => {
    useAppStore.setState({
      mistakes: [bank({ id: 'b0', resolvedCount: 1, patternSummary: 'Pattern 0' })],
    });
    show(
      makeSession({
        evaluation: audioEvaluation({ resolvedMistakeIds: ['b0'], extractedMistakes: [] }),
      }),
    );
    render(<DebriefScoreCard />);
    expect(screen.getByText('1 lỗi tiến thêm 1 bước (1/3)')).toBeInTheDocument();
    expect(screen.queryByText(/Đã xử lý/)).not.toBeInTheDocument();
  });

  it('renders the upgrade ladder as a diff behind an accordion (UX-DBF-30)', () => {
    show(makeSession());
    render(<DebriefScoreCard />);
    const ladder = screen.getByTestId('debrief-ladder-accordion');
    expect(ladder.tagName).toBe('DETAILS');
    expect(within(ladder).getByText('Nâng cấp câu (+1 band) (1)')).toBeInTheDocument();
    expect(within(ladder).getByText('I headed out yesterday')).toBeInTheDocument();
    expect(within(ladder).getByText('Bản tự nhiên (6.5)')).toBeInTheDocument();
  });
});

describe('Debrief v2 NBA, errors and empty session (UX-DBF-13, 14, 17, UX-XC-31)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
    useToastStore.getState().clear();
    useAppStore.setState({
      adapters: {
        audio: { initOnUserGesture: vi.fn(async () => undefined) },
      } as unknown as PlatformAdapters,
      apiKeys: [KEY],
      activeKeyId: KEY.id,
      isSecureContext: true,
      mistakes: [],
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers "Chấm lại bằng Audio" as the single primary CTA for a 503/timeout fallback', () => {
    const retry = vi.fn().mockResolvedValue(undefined);
    show(placeholderSession(), {
      evaluationNotice: 'text_fallback',
      pendingTurnClips: [CLIP],
      error: createAppError('LL-EVAL-506'),
      retryAudioEvaluation: retry,
    });
    render(<DebriefScoreCard />);

    expect(screen.getAllByRole('button', { name: /Chấm lại bằng Audio/i })).toHaveLength(1);
    expect(screen.getByTestId('debrief-nba-primary')).toHaveTextContent('Chấm lại bằng Audio');
    expect(
      screen.getByText(/Máy chấm âm thanh đang bận nên mình chấm nhanh bằng chữ/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/429\/503/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('debrief-nba-primary'));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('for 429 (LL-EVAL-503) the primary CTA is "Đổi API key" and retry waits for a backoff', () => {
    vi.useFakeTimers();
    const retry = vi.fn().mockResolvedValue(undefined);
    const openVault = vi.fn();
    show(placeholderSession(), {
      evaluationNotice: 'text_fallback',
      pendingTurnClips: [CLIP],
      error: createAppError('LL-EVAL-503', { httpStatus: 429 }),
      retryAudioEvaluation: retry,
    });
    render(<DebriefScoreCard onOpenKeyVault={openVault} />);

    const primary = screen.getByTestId('debrief-nba-primary');
    expect(primary).toHaveTextContent('Đổi API key');
    fireEvent.click(primary);
    expect(openVault).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();

    const later = screen.getByTestId('debrief-retry-later');
    expect(later).toHaveTextContent('Thử lại sau 60s');
    expect(later).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('debrief-retry-later')).toBeEnabled();
    expect(screen.getByTestId('debrief-retry-later')).toHaveTextContent('Chấm lại bằng Audio');
  });

  it('keeps a disabled re-grade button and the purge explanation when the WAV is gone', () => {
    show(placeholderSession(), { evaluationNotice: null, pendingTurnClips: [] });
    render(<DebriefScoreCard />);
    expect(screen.getByRole('button', { name: /Chấm lại bằng Audio/i })).toBeDisabled();
    expect(screen.getByTestId('debrief-no-wav-notice')).toBeInTheDocument();
  });

  it('empty session: friendly copy + retry CTA, error code only inside details (UX-DBF-14)', () => {
    show(makeSession({ turns: [], activeSpeakingSec: 0, evaluation: undefined }), {
      emptySession: true,
      error: createAppError('LL-EVAL-505'),
    });
    render(<DebriefScoreCard />);

    expect(screen.getByText('Chưa ghi nhận lượt nói nào')).toBeInTheDocument();
    expect(
      screen.getByText(/Mình chưa nghe thấy lượt nói nào — kiểm tra micro/),
    ).toBeInTheDocument();
    expect(screen.getByTestId('debrief-nba-primary')).toHaveTextContent('Thử lại tình huống này');
    const details = screen.getByTestId('debrief-empty-details');
    expect(details.tagName).toBe('DETAILS');
    expect(details).toHaveTextContent('LL-EVAL-505');
    // The code is not part of the learner-facing sentence.
    expect(screen.getByText(/Mình chưa nghe thấy lượt nói nào/).textContent).not.toMatch(/LL-EVAL/);
  });

  it('proposes a Retry Drill capped at 5 sentences and starts it with the audio unlock first', () => {
    const initOnUserGesture = vi.fn(async () => undefined);
    const startSession = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    useAppStore.setState({
      adapters: { audio: { initOnUserGesture } } as unknown as PlatformAdapters,
      setActiveScreen,
    });
    useSessionStore.setState({ startSession });
    const many = audioEvaluation({
      extractedMistakes: Array.from({ length: 8 }, (_, n) => ({
        category: 'grammar_tense' as const,
        patternSummary: `Pattern ${n}`,
        userUtterance: `said ${n}`,
        correctedUtterance: `fixed ${n}`,
        explanationVi: `why ${n}`,
      })),
    });
    show(makeSession({ evaluation: many }));
    render(<DebriefScoreCard />);

    const primary = screen.getByTestId('debrief-nba-primary');
    expect(primary).toHaveTextContent('Bắt đầu luyện ngay');
    expect(screen.getByTestId('debrief-nba')).toHaveTextContent('Luyện lại 5 câu cần sửa');
    fireEvent.click(primary);
    expect(initOnUserGesture).toHaveBeenCalledTimes(1);
    expect(firstStartArg(startSession).targetSentences).toHaveLength(5);
    expect(firstStartArg(startSession)).toMatchObject({
      mode: 'pronunciation',
      track: 'everyday',
      targetBand: '6.5',
    });
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('opens the key vault instead of starting a drill when there is no API key', () => {
    const openVault = vi.fn();
    const startSession = vi.fn(async () => undefined);
    useAppStore.setState({ apiKeys: [], activeKeyId: null });
    useSessionStore.setState({ startSession });
    show(makeSession());
    render(<DebriefScoreCard onOpenKeyVault={openVault} />);
    fireEvent.click(screen.getByTestId('debrief-nba-primary'));
    expect(startSession).not.toHaveBeenCalled();
    expect(openVault).toHaveBeenCalledTimes(1);
  });

  it('says "enough for today" when nothing else is due and the goal is met', () => {
    show(
      makeSession({
        activeSpeakingSec: 20 * 60,
        createdAt: Date.now(),
        evaluation: audioEvaluation({ extractedMistakes: [], upgradeLadder: [] }),
      }),
    );
    render(<DebriefScoreCard />);
    expect(screen.getByTestId('debrief-nba')).toHaveTextContent('Hôm nay đủ rồi');
    expect(screen.queryByTestId('debrief-nba-primary')).not.toBeInTheDocument();
  });
});

describe('Debrief v2 waiting experience (UX-DBF-16, 18)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
    useToastStore.getState().clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows real steps, a running clock and no audio step for a text-only run', () => {
    useSessionStore.setState({
      sessionState: 'Evaluating',
      evaluatingOrigin: 'stage',
      activeSessionRecord: null,
    });
    beginEvaluation(Date.now());
    setEvaluationPhase('sending', { clipCount: 0, clipBytes: 0 });
    render(<DebriefScoreCard />);

    const panel = screen.getByTestId('debrief-evaluating-checklist');
    expect(within(panel).getByText('Tổng hợp nội dung buổi nói')).toBeInTheDocument();
    expect(within(panel).queryByText(/đoạn ghi âm/)).not.toBeInTheDocument();
    expect(within(panel).getByText('Gửi tới máy chấm')).toBeInTheDocument();
    expect(within(panel).getByText('Đã chờ 0:00')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(within(panel).getByText('Đã chờ 0:05')).toBeInTheDocument();
    expect(screen.queryByTestId('debrief-quick-view-btn')).not.toBeInTheDocument();
  });

  it('lists the real clip count and size once audio is being prepared', () => {
    useSessionStore.setState({ sessionState: 'Evaluating', evaluatingOrigin: 'stage' });
    beginEvaluation(Date.now());
    setEvaluationPhase('sending', { clipCount: 4, clipBytes: 2_100_000 });
    render(<DebriefScoreCard />);
    expect(screen.getByText('Chuẩn bị 4 đoạn ghi âm (2.0 MB)')).toBeInTheDocument();
  });

  it('after 20s offers "Xem bản nhanh từ chữ", which aborts the request while it is in flight', async () => {
    useSessionStore.setState({ sessionState: 'Evaluating', evaluatingOrigin: 'stage' });
    const run = beginEvaluation(Date.now());
    setEvaluationPhase('sending', { clipCount: 2, clipBytes: 1000 });
    render(<DebriefScoreCard />);

    act(() => {
      vi.advanceTimersByTime(19_000);
    });
    expect(screen.queryByTestId('debrief-quick-view-btn')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    const button = screen.getByTestId('debrief-quick-view-btn');
    expect(button).toHaveTextContent('Xem bản nhanh từ chữ');
    expect(screen.getByText(/Ghi âm vẫn được giữ để chấm lại bằng audio sau/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(run.signal.aborted).toBe(true);
    expect(screen.getByTestId('debrief-quick-view-btn')).toBeDisabled();
    expect(screen.getByTestId('debrief-quick-view-btn')).toHaveTextContent('Đang tạo bản nhanh…');
  });

  it('lets the learner leave while grading continues in the background', () => {
    const setActiveScreen = vi.fn();
    const resetToIdle = vi.fn();
    useAppStore.setState({ setActiveScreen });
    useSessionStore.setState({
      sessionState: 'Evaluating',
      evaluatingOrigin: 'stage',
      resetToIdle,
    });
    beginEvaluation(Date.now());
    render(<DebriefScoreCard />);
    fireEvent.click(screen.getByTestId('debrief-evaluating-home-btn'));
    expect(setActiveScreen).toHaveBeenCalledWith('home');
    expect(resetToIdle).not.toHaveBeenCalled(); // resetting would drop the in-flight evaluation
  });

  it('keeps the previous Debrief visible but marked as updating while re-grading (UX-DBF-18)', () => {
    show(placeholderSession(), {
      sessionState: 'Evaluating',
      evaluatingOrigin: 'debrief',
      evaluationNotice: 'text_fallback',
      pendingTurnClips: [CLIP],
    });
    beginEvaluation(Date.now());
    render(<DebriefScoreCard />);
    expect(screen.queryByTestId('debrief-evaluating-checklist')).not.toBeNull();
    expect(screen.getByTestId('debrief-hero')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Đang cập nhật điểm và lỗi…')).toBeInTheDocument();
    expect(screen.getByTestId('debrief-hero-score')).toBeInTheDocument();
  });

  it('announces a successful re-grade with a polite toast', async () => {
    vi.useRealTimers();
    const session = placeholderSession();
    const regraded = makeSession();
    const retry = vi.fn(async () => {
      useSessionStore.setState({
        activeSessionRecord: regraded,
        evaluationNotice: 'multimodal_audio',
      });
    });
    show(session, {
      evaluationNotice: 'text_fallback',
      pendingTurnClips: [CLIP],
      retryAudioEvaluation: retry,
    });
    render(<DebriefScoreCard />);
    fireEvent.click(screen.getByTestId('debrief-nba-primary'));
    await vi.waitFor(() => {
      expect(useToastStore.getState().toasts.map((x) => x.message)).toContain(
        'Đã chấm lại bằng audio — điểm và lỗi đã cập nhật.',
      );
    });
  });
});

describe('Debrief v2 header (UX-DBF-12)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('has a single secondary "Về trang chủ" button and no competing primary in the header', () => {
    show(makeSession());
    const { container } = render(<DebriefScreen />);
    const header = container.querySelector('header')!;
    const buttons = within(header).getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName('Về trang chủ');
    expect(buttons[0]).not.toHaveClass('ll-btn--primary');
    expect(screen.queryByRole('button', { name: /Luyện buổi mới/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mở Sổ lỗi sai/ })).not.toBeInTheDocument();
  });

  it('home stays enabled while grading in the background and does not reset the session', () => {
    const resetToIdle = vi.fn();
    const setActiveScreen = vi.fn();
    useAppStore.setState({ setActiveScreen });
    show(makeSession(), { sessionState: 'Evaluating', evaluatingOrigin: 'debrief', resetToIdle });
    render(<DebriefScreen />);
    const home = screen.getByRole('button', { name: 'Về trang chủ' });
    expect(home).toBeEnabled();
    fireEvent.click(home);
    expect(resetToIdle).not.toHaveBeenCalled();
    expect(setActiveScreen).toHaveBeenCalledWith('home');
  });

  it('hero Phrasebook/Progress links are inert while re-grading and keep the session (keyboard included)', () => {
    const resetToIdle = vi.fn();
    const setActiveScreen = vi.fn();
    useAppStore.setState({ setActiveScreen });
    show(makeSession(), { sessionState: 'Evaluating', evaluatingOrigin: 'debrief', resetToIdle });
    render(<DebriefScreen />);
    for (const testId of ['debrief-open-phrasebook-pill', 'debrief-open-progress-pill']) {
      const link = screen.getByTestId(testId);
      expect(link).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(link);
    }
    expect(resetToIdle).not.toHaveBeenCalled();
    expect(setActiveScreen).not.toHaveBeenCalled();
  });

  it('hero Phrasebook/Progress links work again once grading is over', () => {
    const resetToIdle = vi.fn();
    const setActiveScreen = vi.fn();
    useAppStore.setState({ setActiveScreen });
    show(makeSession(), { resetToIdle });
    render(<DebriefScreen />);
    const link = screen.getByTestId('debrief-open-phrasebook-pill');
    expect(link).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(link);
    expect(resetToIdle).toHaveBeenCalledTimes(1);
    expect(setActiveScreen).toHaveBeenCalledWith('library');
  });

  it('home after grading resets the finished session as before', () => {
    const resetToIdle = vi.fn();
    const setActiveScreen = vi.fn();
    useAppStore.setState({ setActiveScreen });
    show(makeSession(), { resetToIdle });
    render(<DebriefScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Về trang chủ' }));
    expect(resetToIdle).toHaveBeenCalledTimes(1);
    expect(setActiveScreen).toHaveBeenCalledWith('home');
  });
});

describe('Debrief v2 phone first screen (WP-2.3: score + one main mistake + one CTA before detail)', () => {
  function stubPhoneViewport(): void {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes('max-width: 639px'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }),
    });
  }

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetEvaluationProgressForTesting();
    useToastStore.getState().clear();
    useAppStore.setState({
      adapters: {
        audio: { initOnUserGesture: vi.fn(async () => undefined) },
      } as unknown as PlatformAdapters,
      apiKeys: [KEY],
      activeKeyId: KEY.id,
      isSecureContext: true,
      mistakes: [
        bank({ id: 'b0', patternSummary: 'Pattern 0', occurrences: 1 }),
        bank({ id: 'b1', patternSummary: 'Pattern 1', occurrences: 6 }),
        bank({ id: 'b2', patternSummary: 'Pattern 2', occurrences: 3 }),
      ],
    });
    stubPhoneViewport();
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, 'matchMedia');
    vi.restoreAllMocks();
  });

  const follows = (a: Node, b: Node) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('puts the score, one main mistake and the next action before every detail block', () => {
    show(makeSession());
    render(<DebriefScoreCard />);

    const sequence = [
      'debrief-hero-score',
      'debrief-top-mistakes',
      'debrief-nba',
      'debrief-score-explanation',
      'debrief-impact-banner',
      'debrief-ladder-accordion',
      'debrief-criteria-accordion',
      'debrief-playback-accordion',
    ].map((id) => screen.getByTestId(id));
    for (let i = 1; i < sequence.length; i += 1) {
      expect(follows(sequence[i - 1]!, sequence[i]!), `block ${i} follows block ${i - 1}`).toBe(
        true,
      );
    }
    // The hero keeps the score and trust level only; the demoted detail lives outside it.
    const hero = screen.getByTestId('debrief-hero');
    expect(hero).toContainElement(screen.getByTestId('debrief-confidence'));
    expect(hero).not.toContainElement(screen.getByTestId('debrief-impact-banner'));
    expect(hero).not.toContainElement(screen.getByTestId('debrief-score-explanation'));
    // The one-line summary is detail on a phone: still rendered, but after the next action.
    const summary = screen.getByTestId('debrief-summary-line');
    expect(hero).not.toContainElement(summary);
    expect(follows(screen.getByTestId('debrief-nba'), summary)).toBe(true);
  });

  it('shows only the single most frequent mistake first and moves the rest behind "Xem thêm"', () => {
    show(makeSession());
    render(<DebriefScoreCard />);

    const top = screen.getByTestId('debrief-top-mistakes');
    expect(
      within(top)
        .getAllByTestId(/^debrief-mistake-item-/)
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['debrief-mistake-item-1']);
    const more = screen.getByTestId('debrief-more-mistakes');
    expect(within(more).getByTestId('debrief-mistake-item-2')).toBeInTheDocument();
    expect(within(more).getByTestId('debrief-mistake-item-0')).toBeInTheDocument();
    expect(screen.getByText('Xem thêm 2 lỗi')).toBeInTheDocument();
  });

  it('keeps the main mistake compact: replay and retry up front, the rest behind a toggle', () => {
    show(makeSession());
    render(<DebriefScoreCard />);

    const item = within(screen.getByTestId('debrief-mistake-item-1'));
    expect(item.getByText('said 1')).toBeInTheDocument();
    expect(item.getByText('fixed 1')).toBeInTheDocument();
    expect(item.getByRole('button', { name: 'Nghe mẫu' })).toBeInTheDocument();
    expect(item.getByTestId('retry-mistake-1')).toBeInTheDocument();
    expect(item.queryByText('why 1')).not.toBeInTheDocument();
    expect(item.queryByRole('button', { name: 'Ghim' })).not.toBeInTheDocument();

    const toggle = item.getByRole('button', { name: /Chi tiết/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(item.getByText('why 1')).toBeInTheDocument();
    expect(item.getByRole('button', { name: 'Ghim' })).toBeInTheDocument();
    expect(screen.getByTestId('debrief-mistake-progress-1')).toHaveTextContent('Đã sửa 0/3 lần');
  });

  it('keeps exactly one primary button and the NBA CTA reachable without opening anything', () => {
    show(makeSession());
    const { container } = render(<DebriefScoreCard />);
    expect(container.querySelectorAll('button.ll-btn--primary')).toHaveLength(1);
    expect(screen.getByTestId('debrief-nba-primary')).toBeEnabled();
  });

  it('shows an estimated (not audio-graded) result with its trust level on the same first screen', () => {
    show(
      makeSession({
        evaluationMode: 'text_fallback',
        evaluation: audioEvaluation(),
      }),
    );
    render(<DebriefScoreCard />);
    const score = screen.getByTestId('debrief-hero-score');
    expect(score).toHaveAttribute('data-trust', 'estimated');
    expect(follows(score, screen.getByTestId('debrief-nba'))).toBe(true);
    expect(screen.getByTestId('debrief-confidence')).toBeInTheDocument();
  });
});
