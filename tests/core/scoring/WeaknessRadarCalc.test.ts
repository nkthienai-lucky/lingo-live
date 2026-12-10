import { describe, expect, it } from 'vitest';
import {
  computeEarlierWeaknessRadar,
  computeWeaknessRadar,
  mapDimensionKeyToWeaknessAxis,
} from '../../../src/core/scoring/WeaknessRadarCalc';
import type { SessionRecord } from '../../../src/core/storage/types';

function makeSession(id: string, overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B2',
    modelUsed: 'gemini-4-hydrogen',
    scenarioId: 'en-ev-1',
    topicTitle: 'Sample',
    activeSpeakingSec: 45,
    totalWordCount: 90,
    speedMetric: 120,
    speedUnit: 'wpm',
    fillerCount: 2,
    injectedMistakeIds: [],
    turns: [
      {
        id: 't1',
        speaker: 'user',
        text: 'Hello there',
        durationSec: 5,
        hasAudioClip: true,
        timestampMs: 1_700_000_001_000,
      },
    ],
    evaluationMode: 'multimodal_audio',
    evaluation: {
      overallBand: 'B2',
      cefrEquivalent: 'B2',
      dimensions: [
        { key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 },
        { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
        { key: 'grammar', labelVi: 'Ngữ pháp', score: 6, maxScore: 10 },
        { key: 'pronunciation', labelVi: 'Phát âm', score: 9, maxScore: 10 },
      ],
      audioPronunciationNotesVi: 'Tốt',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
    },
    ...overrides,
  };
}

describe('WeaknessRadarCalc (FR-16, TC-49)', () => {
  it('requires >= 3 non-deleted evaluated non-interpret sessions with turns for selected language', () => {
    const res2 = computeWeaknessRadar(
      [
        makeSession('s1'),
        makeSession('s2'),
        makeSession('s-del', { deletedAt: 1_700_000_005_000 }),
        makeSession('s-interp', { mode: 'interpret', evaluationMode: 'interpret_summary' }),
        makeSession('s-empty', { turns: [] }),
        makeSession('s-zh', { language: 'zh' }),
      ],
      'en',
    );
    expect(res2.eligible).toBe(false);
    expect(res2.sessionCount).toBe(2);
    expect(res2.minRequired).toBe(3);
  });

  it('normalizes mixed rubrics (TOEIC, IELTS, HSKK, TOPIK, BJT) to 0..100 across 4 axes', () => {
    expect(mapDimensionKeyToWeaknessAxis('delivery_pacing')).toBe('fluency');
    expect(mapDimensionKeyToWeaknessAxis('keigo_register')).toBe('grammar');
    expect(mapDimensionKeyToWeaknessAxis('tone_accuracy')).toBe('pronunciation');
    expect(mapDimensionKeyToWeaknessAxis('vocabulary_range')).toBe('lexical');

    const sessions: SessionRecord[] = [
      makeSession('ja-1', {
        language: 'ja',
        evaluation: {
          overallBand: 'J2',
          cefrEquivalent: 'B2',
          dimensions: [
            { key: 'task_completion', labelVi: 'Hoàn thành', score: 4, maxScore: 5 }, // 80%
            { key: 'vocabulary', labelVi: 'Từ vựng', score: 3, maxScore: 5 }, // 60%
            { key: 'keigo_register', labelVi: 'Kính ngữ', score: 2, maxScore: 5 }, // 40%
            { key: 'pitch_accent', labelVi: 'Cao độ', score: 5, maxScore: 5 }, // 100%
          ],
          audioPronunciationNotesVi: 'Note',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      }),
      makeSession('ja-2', {
        language: 'ja',
        evaluation: {
          overallBand: 'J2',
          cefrEquivalent: 'B2',
          dimensions: [
            { key: 'fluency_coherence', labelVi: 'Trôi chảy', score: 9, maxScore: 10 }, // 90%
            { key: 'lexical_resource', labelVi: 'Từ vựng', score: 8, maxScore: 10 }, // 80%
            { key: 'grammar_accuracy', labelVi: 'Ngữ pháp', score: 6, maxScore: 10 }, // 60%
            { key: 'pronunciation_mora', labelVi: 'Phát âm', score: 8, maxScore: 10 }, // 80%
          ],
          audioPronunciationNotesVi: 'Note',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      }),
      makeSession('ja-3', {
        language: 'ja',
        evaluation: {
          overallBand: 'J2',
          cefrEquivalent: 'B2',
          dimensions: [
            { key: 'delivery', labelVi: 'Truyền đạt', score: 7, maxScore: 10 }, // 70%
            { key: 'word_choice', labelVi: 'Dùng từ', score: 7, maxScore: 10 }, // 70%
            { key: 'politeness', labelVi: 'Lịch sự', score: 5, maxScore: 10 }, // 50%
            { key: 'intonation', labelVi: 'Ngữ điệu', score: 9, maxScore: 10 }, // 90%
          ],
          audioPronunciationNotesVi: 'Note',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      }),
    ];

    const summary = computeWeaknessRadar(sessions, 'ja');
    expect(summary.eligible).toBe(true);
    expect(summary.sessionCount).toBe(3);
    expect(summary.textOnlyPronunciation).toBe(false);
    expect(summary.axes).toEqual([
      { axis: 'fluency', scorePercent: 80, sampleCount: 3 },
      { axis: 'lexical', scorePercent: 70, sampleCount: 3 },
      { axis: 'grammar', scorePercent: 50, sampleCount: 3 },
      { axis: 'pronunciation', scorePercent: 90, sampleCount: 3 },
    ]);
    expect(summary.strongestAxis).toBe('pronunciation');
    expect(summary.weakestAxis).toBe('grammar');
  });

  it('marks textOnlyPronunciation true when all valid sessions use text_fallback', () => {
    const summary = computeWeaknessRadar(
      [
        makeSession('f1', { evaluationMode: 'text_fallback' }),
        makeSession('f2', { evaluationMode: 'text_fallback' }),
        makeSession('f3', { evaluationMode: 'text_fallback' }),
      ],
      'en',
    );
    expect(summary.eligible).toBe(true);
    expect(summary.textOnlyPronunciation).toBe(true);
  });

  it('maps exact TOEIC (q1_q2..q11), IELTS (fc/lr/gra/pr), HSKK, TOPIK, and BJT rubric keys cleanly (C-1 regression)', () => {
    const toeicDimensions = [
      { key: 'q1_q2', labelVi: 'Q1-Q2', score: 6, maxScore: 6 },
      { key: 'q3_q4', labelVi: 'Q3-Q4', score: 3, maxScore: 6 },
      { key: 'q5_q7', labelVi: 'Q5-Q7', score: 9, maxScore: 9 },
      { key: 'q8_q10', labelVi: 'Q8-Q10', score: 6, maxScore: 9 },
      { key: 'q11', labelVi: 'Q11', score: 4, maxScore: 5 },
    ];
    const ieltsDimensions = [
      { key: 'fc', labelVi: 'FC', score: 7.5, maxScore: 9 },
      { key: 'lr', labelVi: 'LR', score: 6.5, maxScore: 9 },
      { key: 'gra', labelVi: 'GRA', score: 7.0, maxScore: 9 },
      { key: 'pr', labelVi: 'PR', score: 8.0, maxScore: 9 },
    ];
    const enExamRadar = computeWeaknessRadar(
      [
        makeSession('t1', {
          language: 'en',
          mode: 'exam_sim',
          evaluation: {
            overallBand: '150',
            cefrEquivalent: 'B2',
            dimensions: toeicDimensions,
            audioPronunciationNotesVi: 'ok',
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
        makeSession('i1', {
          language: 'en',
          mode: 'exam_sim',
          evaluation: {
            overallBand: '7.0',
            cefrEquivalent: 'C1',
            dimensions: ieltsDimensions,
            audioPronunciationNotesVi: 'ok',
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
        makeSession('i2', {
          language: 'en',
          mode: 'exam_sim',
          evaluation: {
            overallBand: '7.0',
            cefrEquivalent: 'C1',
            dimensions: ieltsDimensions,
            audioPronunciationNotesVi: 'ok',
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
      ],
      'en',
    );
    expect(enExamRadar.eligible).toBe(true);
    for (const axis of enExamRadar.axes) {
      expect(axis.sampleCount).toBeGreaterThan(0);
      expect(axis.scorePercent).toBeGreaterThan(0);
    }

    // HSKK + TOPIK compound grammar_vocab / grammar_particles populate BOTH grammar and lexical
    const zhRadar = computeWeaknessRadar(
      ['h1', 'h2', 'h3'].map((id) =>
        makeSession(id, {
          language: 'zh',
          mode: 'exam_sim',
          evaluation: {
            overallBand: '80',
            cefrEquivalent: 'B2',
            dimensions: [
              { key: 'tone_pronunciation', labelVi: 'Tone', score: 80, maxScore: 100 },
              { key: 'fluency', labelVi: 'Fluency', score: 70, maxScore: 100 },
              { key: 'grammar_vocab', labelVi: 'Grammar & Vocab', score: 60, maxScore: 100 },
              { key: 'task_completion', labelVi: 'Task', score: 90, maxScore: 100 },
            ],
            audioPronunciationNotesVi: 'ok',
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
      ),
      'zh',
    );
    expect(zhRadar.axes.find((a) => a.axis === 'lexical')?.scorePercent).toBe(60);
    expect(zhRadar.axes.find((a) => a.axis === 'grammar')?.scorePercent).toBe(60);

    // BJT business_appropriateness populates grammar & lexical alongside keigo_accuracy
    const jaBjtRadar = computeWeaknessRadar(
      ['b1', 'b2', 'b3'].map((id) =>
        makeSession(id, {
          language: 'ja',
          mode: 'exam_sim',
          evaluation: {
            overallBand: 'J2',
            cefrEquivalent: 'B2',
            dimensions: [
              { key: 'keigo_accuracy', labelVi: 'Keigo', score: 160, maxScore: 200 },
              { key: 'business_appropriateness', labelVi: 'Business', score: 140, maxScore: 200 },
              { key: 'fluency', labelVi: 'Fluency', score: 180, maxScore: 200 },
              { key: 'pronunciation', labelVi: 'Pron', score: 170, maxScore: 200 },
            ],
            audioPronunciationNotesVi: 'ok',
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        }),
      ),
      'ja',
    );
    expect(jaBjtRadar.axes.find((a) => a.axis === 'lexical')?.scorePercent).toBe(70);
  });
});

describe('computeEarlierWeaknessRadar (UX-DBF-32)', () => {
  const withScores = (id: string, createdAt: number, grammar: number): SessionRecord => {
    const base = makeSession(id, { createdAt });
    return {
      ...base,
      evaluation: {
        ...base.evaluation!,
        dimensions: base.evaluation!.dimensions.map((d) =>
          d.key === 'grammar' ? { ...d, score: grammar } : d,
        ),
      },
    };
  };

  it('leaves out the latest 5 sessions and needs 3 older ones as a baseline', () => {
    const older = [1, 2, 3].map((n) => withScores(`old-${n}`, n * 1000, 4));
    const recent = [4, 5, 6, 7, 8].map((n) => withScores(`new-${n}`, n * 1000, 9));
    const earlier = computeEarlierWeaknessRadar([...older, ...recent], 'en');
    expect(earlier?.sessionCount).toBe(3);
    expect(earlier?.axes.find((a) => a.axis === 'grammar')?.scorePercent).toBe(40);
    expect(
      computeWeaknessRadar([...older, ...recent], 'en').axes.find((a) => a.axis === 'grammar')
        ?.scorePercent,
    ).toBeGreaterThan(40);
  });

  it('is null when fewer than 3 sessions remain after skipping', () => {
    const sessions = [1, 2, 3, 4, 5, 6, 7].map((n) => withScores(`s-${n}`, n * 1000, 5));
    expect(computeEarlierWeaknessRadar(sessions, 'en')).toBeNull();
  });
});
