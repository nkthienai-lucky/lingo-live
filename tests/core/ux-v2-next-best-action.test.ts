import { describe, expect, it } from 'vitest';
import type { DailyPlanItem, DailySpeakingPlan } from '../../src/core/scoring/DailySpeakingPlanner';
import {
  planNextBestAction,
  NBA_MAX_DRILL_SENTENCES,
  NBA_MIN_DRILL_SENTENCES,
  type NextBestActionInput,
} from '../../src/core/scoring/NextBestActionPlanner';

function planItem(overrides: Partial<DailyPlanItem> = {}): DailyPlanItem {
  return {
    id: 'plan-1',
    kind: 'study_lesson',
    titleVi: 'Bài tiếp theo',
    subtitleVi: '',
    mode: 'roleplay',
    language: 'en',
    targetBand: 'B1',
    ...overrides,
  };
}

function dailyPlan(overrides: Partial<DailySpeakingPlan> = {}): DailySpeakingPlan {
  return {
    language: 'en',
    primary: null,
    quickDrills: [],
    dueMistakesCount: 0,
    duePhrasesCount: 0,
    weakestAxis: null,
    weakestScorePct: null,
    ...overrides,
  };
}

function input(overrides: Partial<NextBestActionInput> = {}): NextBestActionInput {
  return {
    session: { language: 'en', track: 'everyday', targetBand: 'B1', mode: 'roleplay' },
    trustLevel: 'audio',
    emptySession: false,
    hasWav: true,
    canReplay: true,
    sessionMistakes: [],
    extraSentences: [],
    dailyPlan: dailyPlan(),
    todayMinutes: 10,
    goalMinutes: 10,
    ...overrides,
  };
}

const mistakeA = {
  category: 'grammar_tense' as const,
  sentence: 'I went yesterday.',
  occurrences: 1,
  mistakeId: 'm-a',
};
const mistakeB = {
  category: 'ending_sound' as const,
  sentence: 'I worked late.',
  occurrences: 1,
  mistakeId: 'm-b',
};
const mistakeC = {
  category: 'word_choice' as const,
  sentence: 'I would like coffee.',
  occurrences: 5,
  mistakeId: 'm-c',
};

describe('UX-DBF-13 NextBestActionPlanner decision tree (audit 05 §4.3)', () => {
  it('text_fallback with WAV still available -> regrade with audio, replay as secondary', () => {
    const plan = planNextBestAction(
      input({ trustLevel: 'placeholder', evaluationMode: 'text_fallback', hasWav: true }),
    );
    expect(plan.primary.kind).toBe('regrade_audio');
    expect(plan.secondary.map((a) => a.kind)).toEqual(['replay_twist']);
  });

  it('text_fallback without WAV falls through the tree (no regrade offered)', () => {
    const plan = planNextBestAction(
      input({
        trustLevel: 'placeholder',
        evaluationMode: 'text_fallback',
        hasWav: false,
        todayMinutes: 3,
      }),
    );
    expect(plan.primary.kind).toBe('replay_twist');
    expect(plan.primary.minutesLeft).toBe(7);
  });

  it('empty session -> check microphone and retry', () => {
    const plan = planNextBestAction(input({ emptySession: true, trustLevel: 'unscored' }));
    expect(plan.primary.kind).toBe('check_mic');
    expect(plan.secondary.map((a) => a.kind)).toContain('replay_twist');
  });

  it('audio mistakes -> Retry Drill capped at 5 sentences, highest occurrences first, with launch params', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      category: 'grammar_tense' as const,
      sentence: `Sentence ${i}.`,
      occurrences: i + 1,
      mistakeId: `m-${i}`,
    }));
    const plan = planNextBestAction(input({ sessionMistakes: many }));
    expect(plan.primary.kind).toBe('retry_drill');
    const launch = plan.primary.launch!;
    expect(launch.mode).toBe('pronunciation');
    expect(launch.targetSentences).toHaveLength(NBA_MAX_DRILL_SENTENCES);
    expect(launch.targetSentences![0]).toBe('Sentence 6.');
    expect(launch.targetMistakeIds).toEqual(['m-6', 'm-5', 'm-4', 'm-3', 'm-2']);
    expect(launch).toMatchObject({ language: 'en', track: 'everyday', targetBand: 'B1' });
  });

  it('prefers phonological categories when occurrences tie and de-duplicates sentences', () => {
    const plan = planNextBestAction(
      input({
        sessionMistakes: [mistakeA, mistakeB, { ...mistakeB, mistakeId: 'm-b2' }],
        extraSentences: ['Extra one.', 'Extra two.'],
      }),
    );
    expect(plan.primary.launch!.targetSentences![0]).toBe('I worked late.');
    const sentences = plan.primary.launch!.targetSentences!;
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it('pads a short drill up to the minimum with upgrade-ladder sentences', () => {
    const plan = planNextBestAction(
      input({
        sessionMistakes: [mistakeC],
        extraSentences: ['Pad A.', 'Pad B.', 'Pad C.'],
      }),
    );
    expect(plan.primary.launch!.targetSentences).toHaveLength(NBA_MIN_DRILL_SENTENCES);
    expect(plan.primary.count).toBe(NBA_MIN_DRILL_SENTENCES);
    expect(plan.primary.estMinutes).toBeGreaterThan(0);
  });

  it('never proposes a drill from a text-only estimate (no trusted mistakes)', () => {
    const plan = planNextBestAction(
      input({
        trustLevel: 'estimated',
        evaluationMode: 'text_fallback',
        hasWav: false,
        sessionMistakes: [mistakeA],
      }),
    );
    expect(plan.primary.kind).not.toBe('retry_drill');
  });

  it('due SRS mistakes -> review N due mistakes using the planner quick drill', () => {
    const drill = planItem({
      id: 'plan-drill-mistakes',
      kind: 'mistake_drill',
      mode: 'pronunciation',
      targetSentences: ['A.', 'B.'],
      targetMistakeIds: ['x', 'y'],
    });
    const plan = planNextBestAction(
      input({ dailyPlan: dailyPlan({ dueMistakesCount: 2, quickDrills: [drill] }) }),
    );
    expect(plan.primary.kind).toBe('review_due');
    expect(plan.primary.count).toBe(2);
    expect(plan.primary.planItem).toBe(drill);
  });

  it('goal not reached -> replay with a new twist and minutes left', () => {
    const plan = planNextBestAction(input({ todayMinutes: 6.2, goalMinutes: 10 }));
    expect(plan.primary.kind).toBe('replay_twist');
    expect(plan.primary.minutesLeft).toBe(4);
  });

  it('does not offer replay for interpret sessions or when replay is not possible', () => {
    const plan = planNextBestAction(input({ canReplay: false, todayMinutes: 1 }));
    expect(plan.primary.kind).not.toBe('replay_twist');
  });

  it('goal reached + eligible radar -> weakest skill drill', () => {
    const weak = planItem({
      id: 'plan-drill-weakness-grammar',
      kind: 'weakness_drill',
      mode: 'coach',
    });
    const plan = planNextBestAction(
      input({
        dailyPlan: dailyPlan({ weakestAxis: 'grammar', weakestScorePct: 55, quickDrills: [weak] }),
      }),
    );
    expect(plan.primary.kind).toBe('practice_weakest');
    expect(plan.primary.axis).toBe('grammar');
    expect(plan.primary.planItem).toBe(weak);
  });

  describe('practice_weakest needs a drill for that very axis (UX-DBF-13)', () => {
    const matching = planItem({
      id: 'plan-drill-weakness-grammar',
      kind: 'weakness_drill',
      mode: 'coach',
    });
    const transfer = planItem({ id: 'upgrade-transfer', kind: 'weakness_drill', mode: 'coach' });
    const otherAxis = planItem({
      id: 'plan-drill-weakness-fluency',
      kind: 'weakness_drill',
      mode: 'coach',
    });
    const primary = planItem();

    it.each([
      { name: 'no weakness drill listed', drills: [], withPrimary: false, expected: 'rest' },
      {
        name: 'only the upgrade-transfer drill',
        drills: [transfer],
        withPrimary: false,
        expected: 'rest',
      },
      {
        name: 'drill belongs to another axis',
        drills: [otherAxis],
        withPrimary: false,
        expected: 'rest',
      },
      {
        name: 'no matching drill but a Study Path primary',
        drills: [transfer],
        withPrimary: true,
        expected: 'plan_primary',
      },
      {
        name: 'upgrade-transfer first, matching drill second',
        drills: [transfer, matching],
        withPrimary: false,
        expected: 'practice_weakest',
      },
    ])('$name -> $expected', ({ drills, withPrimary, expected }) => {
      const plan = planNextBestAction(
        input({
          dailyPlan: dailyPlan({
            weakestAxis: 'grammar',
            weakestScorePct: 60,
            quickDrills: drills,
            primary: withPrimary ? primary : null,
          }),
        }),
      );
      expect(plan.primary.kind).toBe(expected);
      if (expected === 'practice_weakest') {
        expect(plan.primary.planItem).toBe(matching);
      }
      expect(
        [plan.primary, ...plan.secondary].some(
          (action) => action.kind === 'practice_weakest' && !action.planItem,
        ),
      ).toBe(false);
    });
  });

  it('otherwise -> the Study Path primary, or "enough for today"', () => {
    const primary = planItem();
    const withPath = planNextBestAction(input({ dailyPlan: dailyPlan({ primary }) }));
    expect(withPath.primary.kind).toBe('plan_primary');
    expect(withPath.primary.planItem).toBe(primary);

    const rest = planNextBestAction(input());
    expect(rest.primary.kind).toBe('rest');
    expect(rest.secondary).toEqual([]);
    expect(rest.goalReached).toBe(true);
  });

  it('keeps at most 2 distinct secondary actions and never repeats the primary', () => {
    const plan = planNextBestAction(
      input({
        sessionMistakes: [mistakeA, mistakeB, mistakeC],
        todayMinutes: 0,
        dailyPlan: dailyPlan({
          dueMistakesCount: 3,
          quickDrills: [planItem({ kind: 'mistake_drill', mode: 'pronunciation' })],
          weakestAxis: 'fluency',
          weakestScorePct: 40,
          primary: planItem(),
        }),
      }),
    );
    expect(plan.primary.kind).toBe('retry_drill');
    expect(plan.secondary).toHaveLength(2);
    const kinds = [plan.primary.kind, ...plan.secondary.map((a) => a.kind)];
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});
