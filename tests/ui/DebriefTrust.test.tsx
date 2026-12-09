import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExamScorerRegistry } from '../../src/core/scoring/ExamScorer';
import type { EvaluationResult, SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { buildTextFallbackEvaluation } from '../../src/state/evaluationHelpers';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';
import { LibraryHistoryPanel } from '../../src/ui/components/library/LibraryHistoryPanel';
import { SpeakingProgressChart } from '../../src/ui/components/m4/SpeakingProgressChart';

const ESTIMATED_TITLE = 'Ước lượng từ văn bản — chưa chấm bằng audio';
const NO_MISTAKES_DATA = /Chưa đủ dữ liệu để phát hiện lỗi \(chấm bằng văn bản\)/;
const AUDIO_PURGED = /Bản ghi âm của phiên này đã được dọn để tiết kiệm bộ nhớ/;
const FALLBACK_BANNER = /Chấm nhanh từ transcript \(dự phòng 429\/503\)/;
const NO_AUDIO_RECORDED = /Phiên này không có bản ghi âm/;

function placeholderEval(): EvaluationResult {
  return buildTextFallbackEvaluation({
    language: 'en',
    track: 'workplace',
    targetBand: '6.5',
    turns: [],
    activeSpeakingSec: 75,
    totalWordCount: 148,
    examScorerRegistry: new ExamScorerRegistry(),
  });
}

function realEval(overallBand: string): EvaluationResult {
  return {
    overallBand,
    cefrEquivalent: 'B1',
    dimensions: [{ key: 'fluency', labelVi: 'Độ trôi chảy thật', score: 6, maxScore: 9 }],
    audioPronunciationNotesVi: 'Ghi chú thật từ Evaluator.',
    contextualFillerCount: 1,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
  };
}

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-trust-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_120_000,
    deletedAt: null,
    language: 'en',
    track: 'workplace',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'gemini-2.5-flash',
    scenarioId: 'en-wp-standup',
    topicTitle: 'Daily Standup Update',
    activeSpeakingSec: 75,
    totalWordCount: 148,
    speedMetric: 118,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'turn-user-1',
        speaker: 'user',
        text: 'Yesterday I finish the API module.',
        durationSec: 8,
        hasAudioClip: true,
        timestampMs: 1_700_000_010_000,
      },
    ],
    evaluationMode: 'text_fallback',
    evaluation: placeholderEval(),
    ...overrides,
  };
}

function showDebrief(session: SessionRecord, extra: Record<string, unknown> = {}) {
  useSessionStore.setState({
    sessionState: 'Debrief',
    emptySession: false,
    activeSessionRecord: session,
    turns: session.turns,
    pendingTurnClips: [],
    evaluationNotice: null,
    ...extra,
  });
  render(<DebriefScoreCard />);
}

describe('HF-01 Debrief trust: no fake scores on text fallback / unscored sessions', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  afterEach(() => {
    cleanup();
  });

  it('replaces the green score ring with a neutral "estimated from text" block for the local fallback', () => {
    showDebrief(makeSession());

    const score = screen.getByTestId('debrief-hero-score');
    expect(score).toHaveAttribute('data-trust', 'placeholder');
    expect(score).toHaveTextContent('—');
    expect(score).not.toHaveTextContent('6.5');
    expect(screen.getByText(ESTIMATED_TITLE)).toBeInTheDocument();
    expect(screen.queryByText('Điểm tổng ước lượng')).not.toBeInTheDocument();
    // Hardcoded-ratio rubric bars must not render as real criteria scores
    expect(screen.queryByText('Trôi chảy & Mạch lạc')).not.toBeInTheDocument();
  });

  it('labels a text-only/calibrated estimate as "Ước lượng" with the evaluator band', () => {
    showDebrief(makeSession({ evaluation: realEval('5.5') }));

    const score = screen.getByTestId('debrief-hero-score');
    expect(score).toHaveAttribute('data-trust', 'estimated');
    expect(score).toHaveTextContent('5.5');
    expect(within(score).getByText('Ước lượng')).toBeInTheDocument();
    expect(screen.getByText(ESTIMATED_TITLE)).toBeInTheDocument();
  });

  it('keeps the real score label for audio evaluations', () => {
    showDebrief(makeSession({ evaluationMode: 'multimodal_audio', evaluation: realEval('7.0') }));

    const score = screen.getByTestId('debrief-hero-score');
    expect(score).toHaveAttribute('data-trust', 'audio');
    expect(score).toHaveTextContent('7.0');
    expect(screen.getByText('Điểm tổng ước lượng')).toBeInTheDocument();
    expect(screen.queryByText(ESTIMATED_TITLE)).not.toBeInTheDocument();
  });

  it('shows a neutral "not enough data" mistakes message on fallback instead of the green "no new mistakes"', () => {
    showDebrief(makeSession());
    expect(screen.getByText(NO_MISTAKES_DATA)).toBeInTheDocument();
    expect(screen.queryByText(/Không ghi nhận lỗi mới/)).not.toBeInTheDocument();
  });

  it('keeps the positive "no new mistakes" message only for a real audio evaluation', () => {
    showDebrief(makeSession({ evaluationMode: 'multimodal_audio', evaluation: realEval('7.0') }));
    expect(screen.getByText(/Không ghi nhận lỗi mới/)).toBeInTheDocument();
    expect(screen.queryByText(NO_MISTAKES_DATA)).not.toBeInTheDocument();
  });

  it('explains purged WAV (BR-25) on reopened fallback sessions and keeps retry disabled', () => {
    showDebrief(makeSession());
    expect(screen.getByText(AUDIO_PURGED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Chấm lại bằng Audio/i })).toBeDisabled();
  });

  it('shows the fallback banner even when no turn ever had an audio clip', () => {
    const session = makeSession({
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'Hello there.',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 1_700_000_010_000,
        },
      ],
    });
    showDebrief(session);
    expect(screen.getByText(NO_AUDIO_RECORDED)).toBeInTheDocument();
  });

  it('does not show the 429/503 fallback banner when a reopened text_fallback session was graded text-only successfully', () => {
    const session = makeSession({
      evaluation: realEval('5.5'),
      turns: [
        {
          id: 'turn-user-1',
          speaker: 'user',
          text: 'Hello there.',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 1_700_000_010_000,
        },
      ],
    });
    showDebrief(session);
    expect(screen.queryByText(FALLBACK_BANNER)).not.toBeInTheDocument();
    expect(screen.getByTestId('debrief-hero-score')).toHaveAttribute('data-trust', 'estimated');
  });

  it('shows the fallback banner for a placeholder text_fallback session', () => {
    showDebrief(makeSession());
    expect(screen.getByText(FALLBACK_BANNER)).toBeInTheDocument();
  });
});

describe('HF-01 History & progress: target band is never shown as an achieved score', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  afterEach(() => {
    cleanup();
  });

  const sessions = [
    makeSession({ id: 's-placeholder', topicTitle: 'Placeholder topic' }),
    makeSession({
      id: 's-unscored',
      topicTitle: 'Unscored topic',
      evaluation: undefined,
      evaluationMode: undefined,
    }),
    makeSession({
      id: 's-audio',
      topicTitle: 'Audio topic',
      evaluationMode: 'multimodal_audio',
      evaluation: realEval('7.0'),
    }),
    makeSession({ id: 's-estimated', topicTitle: 'Estimated topic', evaluation: realEval('5.5') }),
  ];

  it('LibraryHistoryPanel shows "Chưa chấm" / "≈ (ước lượng)" instead of targetBand', () => {
    render(<LibraryHistoryPanel visibleSessions={sessions} />);
    expect(screen.queryByText('Band: 6.5')).not.toBeInTheDocument();
    expect(screen.getAllByText('Chưa chấm')).toHaveLength(2);
    expect(screen.getByText('Band: 7.0')).toBeInTheDocument();
    expect(screen.getByText('Band ≈ 5.5 (ước lượng)')).toBeInTheDocument();
  });

  it('SpeakingProgressChart table does not render targetBand for unscored/fallback sessions', () => {
    useAppStore.setState({ sessions });
    render(<SpeakingProgressChart />);
    const table = screen.getByTestId('speaking-fluency-table');
    expect(within(table).queryByText('6.5')).not.toBeInTheDocument();
    expect(within(table).getAllByText('Chưa chấm')).toHaveLength(2);
    expect(within(table).getByText('7.0')).toBeInTheDocument();
    expect(within(table).getByText('≈ 5.5')).toBeInTheDocument();
  });
});
