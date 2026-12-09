import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import {
  buildShareSummaryText,
  ShareSummaryPanel,
} from '../../src/ui/components/debrief/ShareSummary';
import { DebriefScreen } from '../../src/ui/screens/DebriefScreen';

function makeSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'share-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    deletedAt: null,
    language: 'en',
    track: 'workplace',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 'Daily standup',
    activeSpeakingSec: 120,
    totalWordCount: 100,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      {
        id: 't1',
        speaker: 'ai',
        text: 'AI SECRET QUESTION',
        durationSec: 3,
        hasAudioClip: false,
        timestampMs: 1,
      },
      {
        id: 't2',
        speaker: 'user',
        text: 'USER SECRET ANSWER',
        durationSec: 5,
        hasAudioClip: true,
        timestampMs: 2,
      },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: '6.5',
      cefrEquivalent: 'B2',
      dimensions: [{ key: 'fc', labelVi: 'Trôi chảy', score: 6, maxScore: 9 }],
      audioPronunciationNotesVi: 'ok',
      upgradeLadder: [],
      extractedMistakes: [0, 1, 2].map((n) => ({
        category: 'grammar_tense' as const,
        patternSummary: `Pattern ${n}`,
        userUtterance: `USER UTTERANCE ${n}`,
        correctedUtterance: `fixed ${n}`,
        explanationVi: 'x',
      })),
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

describe('WP-3.3 share summary (UX-DBF-41, BR-35)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'share');
  });

  it('never includes the transcript or the learner utterances by default', () => {
    const text = buildShareSummaryText(makeSession());
    expect(text).toContain('Band (chấm bằng audio): 6.5');
    expect(text).toContain('Trôi chảy: 6/9');
    expect(text).toContain('Pattern 0');
    expect(text).toContain('Pattern 1');
    expect(text).not.toContain('Pattern 2');
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('USER UTTERANCE');
  });

  it('adds the transcript only when asked', () => {
    const text = buildShareSummaryText(makeSession(), { includeTranscript: true });
    expect(text).toContain('Bạn: USER SECRET ANSWER');
    expect(text).toContain('AI: AI SECRET QUESTION');
  });

  it('does not present a placeholder band as a score and drops criteria', () => {
    const text = buildShareSummaryText(
      makeSession({
        evaluationMode: 'text_fallback',
        evaluation: { ...makeSession().evaluation!, isLocalPlaceholder: true },
      }),
    );
    expect(text).toContain('Chưa có điểm chấm');
    expect(text).not.toContain('Band (chấm bằng audio)');
    expect(text).not.toContain('Trôi chảy');
  });

  it('uses navigator.share when available and makes no network request', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<ShareSummaryPanel session={makeSession()} />);
    fireEvent.click(screen.getByTestId('share-native-btn'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect((share.mock.calls as unknown as Array<[ShareData]>)[0]![0]).toMatchObject({
      text: expect.stringContaining('LingoLive'),
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('falls back to a file download without navigator.share', () => {
    const createUrl = vi.fn(() => 'blob:x');
    Object.defineProperty(URL, 'createObjectURL', { value: createUrl, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<ShareSummaryPanel session={makeSession()} />);
    expect(screen.queryByTestId('share-native-btn')).not.toBeInTheDocument();
    expect((screen.getByTestId('share-include-transcript') as HTMLInputElement).checked).toBe(
      false,
    );
    fireEvent.click(screen.getByTestId('share-download-btn'));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the Debrief header toggles the panel only for a finished, graded session', () => {
    useSessionStore.setState({
      sessionState: 'Debrief',
      activeSessionRecord: makeSession(),
      turns: [],
    });
    render(<DebriefScreen />);
    expect(screen.queryByTestId('share-summary-panel')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('debrief-share-toggle'));
    expect(screen.getByTestId('share-summary-panel')).toBeInTheDocument();
  });
});
