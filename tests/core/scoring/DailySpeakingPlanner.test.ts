import { describe, expect, it } from 'vitest';
import { buildDailySpeakingPlan } from '../../../src/core/scoring/DailySpeakingPlanner';
import {
  applyResolvedMistakes,
  isMistakeDue,
  mergeEvaluationMistakes,
  selectTopInjectedMistakes,
} from '../../../src/core/scoring/MistakeBankManager';
import {
  classifyPaceAgainstBenchmark,
  getCefrPaceBenchmark,
} from '../../../src/core/scoring/WpmSpmCpmCalculator';
import type {
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  StudyPathPack,
} from '../../../src/core/storage/types';

function makeStudyPathPack(): StudyPathPack {
  return {
    id: 'sp-en',
    language: 'en',
    titleVi: 'EN Roadmap',
    descriptionVi: 'Roadmap',
    lessons: [
      {
        id: 'en-1',
        order: 1,
        titleVi: 'A0 Greetings',
        goalVi: 'Greet cleanly',
        track: 'beginner',
        mode: 'roleplay',
        targetBand: 'A0',
        scenarioId: 'sc-1',
        estimatedMinutes: 5,
      },
      {
        id: 'en-2',
        order: 2,
        titleVi: 'B1 Sprint Update',
        goalVi: 'Negotiate scope',
        track: 'workplace',
        mode: 'coach',
        targetBand: 'B1',
        scenarioId: 'sc-2',
        estimatedMinutes: 8,
      },
    ],
  };
}

function makeEvalSession(
  id: string,
  pronunciationScore: number,
  grammarScore: number,
  createdAt: number,
): SessionRecord {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'gemini-4-hydrogen',
    scenarioId: 'sc-x',
    topicTitle: 'Topic',
    activeSpeakingSec: 60,
    totalWordCount: 110,
    speedMetric: 110,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      {
        id: 't1',
        speaker: 'user',
        text: 'Sample spoken response',
        durationSec: 12,
        hasAudioClip: true,
        timestampMs: createdAt + 1000,
      },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: 'B1',
      cefrEquivalent: 'B1',
      dimensions: [
        { key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 },
        { key: 'lexical', labelVi: 'Từ vựng', score: 8, maxScore: 10 },
        { key: 'grammar', labelVi: 'Ngữ pháp', score: grammarScore, maxScore: 10 },
        { key: 'pronunciation', labelVi: 'Phát âm', score: pronunciationScore, maxScore: 10 },
      ],
      audioPronunciationNotesVi: 'Clear',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
  };
}

describe('DailySpeakingPlanner, SRS Anti-Parroting & Pace Benchmarks', () => {
  it('skips beginner A0 lesson when learner preferredBand is B2 and surfaces due SRS quick drills', () => {
    const now = 1_750_000_000_000;
    const dueMistake: MistakeEntry = {
      id: 'm-due',
      language: 'en',
      category: 'ending_sound',
      patternSummary: 'Drop final /d/',
      userUtterance: 'I work yesterday',
      correctedUtterance: 'I worked yesterday',
      explanationVi: 'Phát âm /t/.',
      occurrences: 2,
      resolvedCount: 1,
      status: 'open',
      dueAt: now - 10_000,
      lastSeenAt: now - 86_400_000,
      updatedAt: now - 86_400_000,
    };
    const duePhrase: PhrasebookEntry = {
      id: 'p-due',
      language: 'en',
      phrase: 'push back the deadline',
      meaningVi: 'dời hạn chót',
      targetBand: 'B2',
      createdAt: now - 200_000,
      updatedAt: now - 200_000,
    };

    const plan = buildDailySpeakingPlan({
      language: 'en',
      preferredBand: 'B2',
      sessions: [
        makeEvalSession('s1', 5, 8, now - 300_000),
        makeEvalSession('s2', 5, 8, now - 200_000),
        makeEvalSession('s3', 5, 8, now - 100_000),
      ],
      mistakes: [dueMistake],
      phrasebook: [duePhrase],
      studyPathPack: makeStudyPathPack(),
      completedLessonIds: [],
      now,
    });

    expect(plan.primary?.lessonId).toBe('en-2');
    expect(plan.dueMistakesCount).toBe(1);
    expect(plan.duePhrasesCount).toBe(1);
    expect(plan.weakestAxis).toBe('pronunciation');
    expect(plan.quickDrills.map((d) => d.kind)).toContain('mistake_drill');
    expect(plan.quickDrills.map((d) => d.kind)).toContain('phrase_drill');
  });

  it('prevents parroting in pronunciation mode from resolving mistakes past 2/3, requiring spontaneous transfer', () => {
    const now = 1_750_000_000_000;
    const initial: MistakeEntry[] = [
      {
        id: 'm1',
        language: 'en',
        category: 'grammar_tense',
        patternSummary: 'Irregular past went',
        userUtterance: 'I go yesterday',
        correctedUtterance: 'I went yesterday',
        explanationVi: 'Quá khứ đơn.',
        occurrences: 2,
        resolvedCount: 1,
        status: 'open',
        lastSeenAt: now - 50_000,
        updatedAt: now - 50_000,
      },
    ];

    const evalPass = {
      overallBand: 'B1',
      cefrEquivalent: 'B1',
      dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 }],
      audioPronunciationNotesVi: 'Ok',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: ['m1'],
    };

    const afterDrill1 = mergeEvaluationMistakes(initial, evalPass, 'en', now, {
      mode: 'pronunciation',
    });
    expect(afterDrill1[0]?.resolvedCount).toBe(2);
    expect(afterDrill1[0]?.drillCount).toBe(1);
    expect(afterDrill1[0]?.status).toBe('open');

    const afterDrill2 = mergeEvaluationMistakes(afterDrill1, evalPass, 'en', now + 10_000, {
      mode: 'pronunciation',
    });
    expect(afterDrill2[0]?.resolvedCount).toBe(2);
    expect(afterDrill2[0]?.drillCount).toBe(2);
    expect(afterDrill2[0]?.status).toBe('open');

    const afterRoleplay = applyResolvedMistakes(afterDrill2, ['m1'], now + 90_000_000, {
      mode: 'roleplay',
    });
    expect(afterRoleplay[0]?.resolvedCount).toBe(3);
    expect(afterRoleplay[0]?.status).toBe('resolved');
    expect(afterRoleplay[0]?.dueAt).toBe(now + 90_000_000 + 7 * 86_400_000);
    expect(isMistakeDue(afterRoleplay[0]!, now + 90_000_000)).toBe(false);
    expect(isMistakeDue(afterRoleplay[0]!, now + 90_000_000 + 8 * 86_400_000)).toBe(true);
  });

  it('prioritizes overdue SRS mistakes when preferDueSrs=true and computes CEFR pace benchmarks', () => {
    const now = 1_750_000_000_000;
    const dueLowOcc: MistakeEntry = {
      id: 'due-low',
      language: 'en',
      category: 'word_choice',
      patternSummary: 'Due mistake',
      userUtterance: 'a',
      correctedUtterance: 'b',
      explanationVi: 'c',
      occurrences: 1,
      resolvedCount: 1,
      status: 'open',
      dueAt: now - 1_000,
      lastSeenAt: now - 50_000,
      updatedAt: now - 50_000,
    };
    const notDueHighOcc: MistakeEntry = {
      id: 'future-high',
      language: 'en',
      category: 'grammar_tense',
      patternSummary: 'Future due mistake',
      userUtterance: 'd',
      correctedUtterance: 'e',
      explanationVi: 'f',
      occurrences: 8,
      resolvedCount: 2,
      status: 'open',
      dueAt: now + 86_400_000,
      lastSeenAt: now - 1_000,
      updatedAt: now - 1_000,
    };

    const selected = selectTopInjectedMistakes([notDueHighOcc, dueLowOcc], 'en', 2, {
      now,
      preferDueSrs: true,
    });
    expect(selected.map((m) => m.id)).toEqual(['due-low', 'future-high']);

    const bench = getCefrPaceBenchmark('en', 'B1');
    expect(classifyPaceAgainstBenchmark(115, bench)).toBe('optimal');
    expect(classifyPaceAgainstBenchmark(65, bench)).toBe('slow');
    expect(classifyPaceAgainstBenchmark(190, bench)).toBe('fast');
  });
});
