import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { WeaknessRadarSvg, resolveRetryTarget } from '../../src/ui/components/m3/WeaknessRadarSvg';
import { SpeakingProgressChart } from '../../src/ui/components/m4/SpeakingProgressChart';
import { seriousAxeViolations } from './helpers/axeScan';

const DAY = 86_400_000;

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  const now = Date.now();
  return {
    id: `s-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now - DAY,
    updatedAt: now - DAY,
    endedAt: now - DAY,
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
    fillerCount: 2,
    injectedMistakeIds: [],
    turns: [],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: '6.0',
      cefrEquivalent: 'B1',
      dimensions: [],
      audioPronunciationNotesVi: 'ok',
      contextualFillerCount: 1,
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

const fallback = (overrides: Partial<SessionRecord> = {}) =>
  makeSession({
    evaluationMode: 'text_fallback',
    evaluation: {
      overallBand: '6.5',
      cefrEquivalent: 'B1',
      dimensions: [],
      audioPronunciationNotesVi: 'x',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
      isLocalPlaceholder: true,
    },
    ...overrides,
  });

describe('WP-3.3 progress chart (UX-DBF-31/32/34/35/36, UX-XC-07, UX-BM-14)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, preferredLanguage: 'en' },
    });
  });
  afterEach(() => cleanup());

  it('exposes the 14-day chart as a group with focusable columns and a ✓ on goal days', () => {
    useAppStore.setState({ sessions: [makeSession()] });
    render(<SpeakingProgressChart />);
    const svg = screen.getByTestId('speaking-minutes-14d-svg');
    expect(svg).toHaveAttribute('role', 'group');
    const columns = within(svg).getAllByRole('button');
    expect(columns).toHaveLength(14);
    for (const column of columns) {
      expect(column).toHaveAttribute('tabindex', '0');
    }
    // Yesterday: 12 minutes against the default 10-minute goal.
    const met = columns.filter((c) => /đạt mục tiêu/.test(c.getAttribute('aria-label') ?? ''));
    expect(met).toHaveLength(1);
    expect(within(met[0]!).getByText('✓')).toBeInTheDocument();
  });

  it('opens a tooltip on focus and click and closes it with Escape', () => {
    useAppStore.setState({ sessions: [makeSession()] });
    render(<SpeakingProgressChart />);
    const svg = screen.getByTestId('speaking-minutes-14d-svg');
    const column = within(svg).getAllByRole('button')[12]!;
    fireEvent.focus(column);
    const tooltip = screen.getByTestId('speaking-daily-tooltip');
    expect(tooltip).toHaveTextContent('đạt mục tiêu ✓');
    fireEvent.keyDown(column, { key: 'Escape' });
    expect(tooltip).toHaveTextContent('');
    fireEvent.click(column);
    expect(tooltip).not.toHaveTextContent('');
  });

  it('offers the 14 days as a table with a non-colour goal column', () => {
    useAppStore.setState({ sessions: [makeSession()] });
    render(<SpeakingProgressChart />);
    const table = screen.getByTestId('speaking-minutes-table');
    expect(within(table).getAllByRole('row')).toHaveLength(15);
    expect(within(table).getByText('Đạt ✓')).toBeInTheDocument();
    expect(screen.getByText('Xem dạng bảng')).toBeInTheDocument();
  });

  it('plots audio-graded sessions as band points and fallback ones as hollow points', () => {
    useAppStore.setState({
      sessions: [
        makeSession({ id: 'a', createdAt: Date.now() - 3 * DAY }),
        fallback({ id: 'b', createdAt: Date.now() - 2 * DAY }),
      ],
    });
    render(<SpeakingProgressChart />);
    const svg = screen.getByTestId('speaking-band-trend-svg');
    const points = Array.from(svg.querySelectorAll('circle'));
    expect(points.map((p) => p.getAttribute('data-audio'))).toEqual(['true', 'false']);
    expect(points[1]).toHaveAttribute('aria-label', expect.stringContaining('không có điểm'));
    expect(screen.getByText(/Phiên không có điểm audio/)).toBeInTheDocument();
  });

  it('shows no band line when only fallback sessions exist and "—" for their filler count', () => {
    useAppStore.setState({ sessions: [fallback({ fillerCount: 0 })] });
    render(<SpeakingProgressChart />);
    expect(screen.getByTestId('speaking-band-empty')).toBeInTheDocument();
    const row = within(screen.getByTestId('speaking-fluency-table')).getAllByRole('row')[1]!;
    expect(within(row).getAllByRole('cell')[2]).toHaveTextContent('—');
  });

  it('compares KPIs with the previous 14 days and shows a forgiving weekly goal', () => {
    const now = Date.now();
    useAppStore.setState({
      sessions: [
        makeSession({ createdAt: now - DAY, endedAt: now - DAY }),
        makeSession({ createdAt: now - 20 * DAY, endedAt: now - 20 * DAY, activeSpeakingSec: 300 }),
      ],
    });
    render(<SpeakingProgressChart />);
    expect(within(screen.getByTestId('kpi-minutes')).getByTestId('kpi-delta')).toHaveTextContent(
      /Tăng 7 so với 14 ngày trước/,
    );
    const weekly = screen.getByTestId('weekly-goal');
    expect(within(weekly).getByRole('progressbar')).toHaveAttribute('aria-valuenow');
    expect(weekly).toHaveTextContent(/phút nói tuần này/);
    expect(weekly).toHaveTextContent(/Nghỉ vài ngày vẫn đạt được|đủ phút/);
  });

  it('follows the shared language filter and hides its own control', () => {
    useAppStore.setState({
      sessions: [
        makeSession({ id: 'en1' }),
        makeSession({ id: 'ja1', language: 'ja', speedUnit: 'spm', topicTitle: 'Nihongo' }),
      ],
    });
    render(<SpeakingProgressChart languageFilter="ja" />);
    expect(screen.queryByTestId('speaking-progress-lang-filter')).not.toBeInTheDocument();
    const table = screen.getByTestId('speaking-fluency-table');
    expect(within(table).getByText('Nihongo')).toBeInTheDocument();
    expect(within(table).queryByText('Standup')).not.toBeInTheDocument();
  });

  it('has no serious axe violations', async () => {
    useAppStore.setState({
      sessions: [makeSession({ id: 'a' }), fallback({ id: 'b', createdAt: Date.now() - 2 * DAY })],
    });
    const { container } = render(<SpeakingProgressChart />);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});

describe('WP-3.3 weakness radar (UX-DBF-25/33/37)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('resolveRetryTarget prefers the latest session of that language, then matching settings', () => {
    const sessions = [
      makeSession({ id: 'old', createdAt: 1, track: 'everyday', targetBand: 'A2' }),
      makeSession({ id: 'new', createdAt: 2, track: 'workplace', targetBand: '7.0' }),
      makeSession({ id: 'ja', language: 'ja', createdAt: 3, track: 'everyday', targetBand: 'N4' }),
    ];
    const settings = {
      preferredLanguage: 'ko' as const,
      preferredTrack: 'everyday' as const,
      preferredBand: 'TOPIK 2',
    };
    expect(resolveRetryTarget(sessions, 'en', settings)).toEqual({
      track: 'workplace',
      targetBand: '7.0',
    });
    expect(resolveRetryTarget([], 'ko', settings)).toEqual({
      track: 'everyday',
      targetBand: 'TOPIK 2',
    });
    expect(resolveRetryTarget([], 'zh', settings)).toEqual({});
  });

  it('starts the weakest-skill drill with track and band and names the mode and duration', () => {
    const startSession = vi.fn(async () => undefined);
    useSessionStore.setState({ startSession });
    const weakEval = (band: string) => ({
      ...makeSession().evaluation!,
      overallBand: band,
      dimensions: [
        { key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 9 },
        { key: 'lexical', labelVi: 'Từ vựng', score: 3, maxScore: 9 },
        { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 9 },
        { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 9 },
      ],
    });
    useAppStore.setState({
      apiKeys: [
        {
          id: 'k',
          label: 'k',
          apiKey: '',
          isActive: true,
          discoveredLiveModels: [],
          discoveredEvalModels: [],
          updatedAt: 1,
        },
      ],
      activeKeyId: 'k',
      sessions: [1, 2, 3, 4].map((i) =>
        makeSession({
          id: `r${i}`,
          createdAt: Date.now() - i * DAY,
          track: 'workplace',
          targetBand: '7.0',
          turns: [
            {
              id: `t${i}`,
              speaker: 'user' as const,
              text: 'x',
              durationSec: 3,
              hasAudioClip: false,
              timestampMs: 1,
            },
          ],
          evaluation: weakEval('6.0'),
        }),
      ),
    });
    render(<WeaknessRadarSvg language="en" />);
    const button = screen.getByTestId('weakness-practice-weakest-btn');
    expect(button).toHaveTextContent(/Luyện .+ · .+ \(~5 phút\)/);
    fireEvent.click(button);
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'en', track: 'workplace', targetBand: '7.0' }),
    );
  });
});
