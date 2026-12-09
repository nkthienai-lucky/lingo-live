import { describe, expect, it } from 'vitest';
import type { EvaluationResult, MistakeEntry, SessionRecord } from '../../src/core/storage/types';
import {
  buildDebriefViewModel,
  estimateRingProgressPct,
  summarizeMistakeProgress,
  type DebriefViewModelInput,
} from '../../src/ui/components/debrief/useDebriefViewModel';

function evaluation(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    overallBand: '6.0',
    cefrEquivalent: 'B1',
    dimensions: [],
    audioPronunciationNotesVi: 'Bạn nói trôi chảy. Âm cuối cần rõ hơn.',
    contextualFillerCount: 1,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
    ...overrides,
  };
}

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 'Order food',
    activeSpeakingSec: 120,
    totalWordCount: 100,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [],
    evaluationMode: 'multimodal_audio',
    evaluation: evaluation(),
    ...overrides,
  };
}

function bankEntry(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'bank-1',
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Past simple',
    userUtterance: 'I go',
    correctedUtterance: 'I went',
    explanationVi: 'x',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function input(overrides: Partial<DebriefViewModelInput> = {}): DebriefViewModelInput {
  return {
    session: session(),
    mistakes: [],
    sessions: [],
    goalMinutes: 10,
    dailyPlan: null,
    hasWav: false,
    emptySession: false,
    canReplay: true,
    now: 1_700_000_200_000,
    ...overrides,
  };
}

const extracted = (n: number, category: 'grammar_tense' | 'ending_sound' = 'grammar_tense') => ({
  category,
  patternSummary: `Pattern ${n}`,
  userUtterance: `said ${n}`,
  correctedUtterance: `fixed ${n}`,
  explanationVi: `why ${n}`,
});

describe('useDebriefViewModel / buildDebriefViewModel (UX-DBF-46)', () => {
  it('keeps at most 2 top mistakes ranked by Mistake Bank occurrences (UX-DBF-11)', () => {
    const vm = buildDebriefViewModel(
      input({
        session: session({
          evaluation: evaluation({
            extractedMistakes: [extracted(0), extracted(1), extracted(2)],
          }),
        }),
        mistakes: [
          bankEntry({ id: 'b0', patternSummary: 'Pattern 0', occurrences: 1 }),
          bankEntry({ id: 'b1', patternSummary: 'Pattern 1', occurrences: 7, resolvedCount: 2 }),
          bankEntry({ id: 'b2', patternSummary: 'Pattern 2', occurrences: 3 }),
        ],
      }),
    );
    expect(vm.topMistakes.map((m) => m.index)).toEqual([1, 2]);
    expect(vm.topMistakes[0]).toMatchObject({ occurrences: 7, resolvedCount: 2, mistakeId: 'b1' });
    expect(vm.rankedMistakes.map((m) => m.index)).toEqual([1, 2, 0]);
  });

  it('shows the score ring only for audio trust and never a default 70/72% (UX-DBF-06)', () => {
    const audio = buildDebriefViewModel(input());
    expect(audio.showRing).toBe(true);
    expect(audio.ringPct).toBeGreaterThan(12);

    const placeholder = buildDebriefViewModel(
      input({
        session: session({
          evaluationMode: 'text_fallback',
          evaluation: evaluation({ isLocalPlaceholder: true }),
        }),
      }),
    );
    expect(placeholder.showRing).toBe(false);
    expect(placeholder.ringPct).toBeNull();

    const unscored = buildDebriefViewModel(
      input({ session: session({ evaluation: undefined, evaluationMode: undefined }) }),
    );
    expect(unscored.showRing).toBe(false);
    expect(unscored.ringPct).toBeNull();
  });

  it('has no ring value when nothing can be derived instead of a default percentage', () => {
    expect(
      estimateRingProgressPct(
        session({ evaluation: evaluation({ overallBand: 'n/a', cefrEquivalent: '??' }) }),
      ),
    ).toBeNull();
    expect(estimateRingProgressPct(session({ evaluation: undefined }))).toBeNull();
  });

  it('maps trust level to confidence and one summary sentence only for audio', () => {
    const audio = buildDebriefViewModel(input());
    expect(audio.confidence.level).toBe('high');
    expect(audio.summaryLine).toBe('Bạn nói trôi chảy.');

    const partial = buildDebriefViewModel(
      input({ session: session({ evaluation: evaluation({ partialSampleWarning: true }) }) }),
    );
    expect(partial.confidence.level).toBe('medium');

    const estimated = buildDebriefViewModel(
      input({ session: session({ evaluationMode: 'text_fallback' }) }),
    );
    expect(estimated.confidence.level).toBe('low');
    expect(estimated.summaryLine).toBeNull();

    const placeholder = buildDebriefViewModel(
      input({
        session: session({
          evaluationMode: 'text_fallback',
          evaluation: evaluation({ isLocalPlaceholder: true }),
        }),
      }),
    );
    expect(placeholder.confidence.level).toBe('none');
  });

  it('exposes the target gap only for numeric bands on an audio score', () => {
    const vm = buildDebriefViewModel(input());
    expect(vm.target).toEqual({ label: '6.5', gap: 0.5 });

    const cefr = buildDebriefViewModel(
      input({
        session: session({ targetBand: 'B1', evaluation: evaluation({ overallBand: 'B1' }) }),
      }),
    );
    expect(cefr.target).toEqual({ label: 'B1', gap: null });
  });

  it('feeds the next best action from session, mistakes bank and today minutes', () => {
    const vm = buildDebriefViewModel(
      input({
        session: session({
          evaluation: evaluation({ extractedMistakes: [extracted(0, 'ending_sound')] }),
        }),
        mistakes: [bankEntry({ id: 'b0', category: 'ending_sound', patternSummary: 'Pattern 0' })],
      }),
    );
    expect(vm.nextBestAction.primary.kind).toBe('retry_drill');
    expect(vm.nextBestAction.primary.launch?.targetMistakeIds).toEqual(['b0']);

    const fallback = buildDebriefViewModel(
      input({
        session: session({
          evaluationMode: 'text_fallback',
          evaluation: evaluation({ isLocalPlaceholder: true }),
        }),
        hasWav: true,
      }),
    );
    expect(fallback.nextBestAction.primary.kind).toBe('regrade_audio');
  });

  it('never replays an interpret session', () => {
    const vm = buildDebriefViewModel(
      input({
        session: session({ mode: 'interpret', evaluationMode: 'interpret_summary' }),
        canReplay: false,
      }),
    );
    expect(vm.nextBestAction.primary.kind).not.toBe('replay_twist');
  });
});

describe('summarizeMistakeProgress (UX-DBF-09 honest "resolved" chip)', () => {
  const bank = [
    bankEntry({ id: 'a', resolvedCount: 1 }),
    bankEntry({ id: 'b', resolvedCount: 3, status: 'resolved' }),
  ];

  it('counts mistakes that moved one step, with x/3 when only one', () => {
    expect(summarizeMistakeProgress(['a'], bank)).toEqual({
      progressed: 1,
      mastered: 0,
      single: { resolved: 1 },
    });
  });

  it('only reports "mastered" when the count just reached 3', () => {
    expect(summarizeMistakeProgress(['b'], bank)).toEqual({
      progressed: 0,
      mastered: 1,
      single: null,
    });
    expect(summarizeMistakeProgress(['a', 'b'], bank)).toEqual({
      progressed: 1,
      mastered: 1,
      single: null,
    });
    expect(summarizeMistakeProgress([], bank)).toEqual({
      progressed: 0,
      mastered: 0,
      single: null,
    });
  });
});
