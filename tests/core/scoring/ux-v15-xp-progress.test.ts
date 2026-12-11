import { describe, expect, it } from 'vitest';
import {
  COMPLETION_XP_DAILY_CAP,
  COMPLETION_XP_MAX,
  JOURNEY_STAGES,
  MISTAKE_RESOLVED_XP,
  MODE_XP_MULTIPLIER,
  SPEAKING_XP_DAILY_CAP,
  STEP_XP,
  XP_RULES_VERSION,
  computeJourney,
  computeSessionXpAward,
  confirmedMistakeIds,
  deriveSelfAnchor,
  resolveSessionXp,
} from '../../../src/core/scoring/xpProgress';
import type {
  EvaluationResult,
  SessionRecord,
  SessionXpAward,
} from '../../../src/core/storage/types';
import { TEXT_FALLBACK_NOTES_VI } from '../../../src/state/evaluationHelpers';

/** Local noon so `createdAt`/`endedAt` stay on the same local day whatever the runner timezone. */
const T0 = new Date(2026, 11, 11, 12, 0, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;

/** Minimal valid `EvaluationResult` (adapted from `MistakeBankManager.test.ts`). */
const EVAL: EvaluationResult = {
  overallBand: 'B1',
  cefrEquivalent: 'B1',
  dimensions: [{ key: 'FC', labelVi: 'Độ trôi chảy', score: 6, maxScore: 9 }],
  audioPronunciationNotesVi: 'Phát âm rõ.',
  contextualFillerCount: 1,
  upgradeLadder: [],
  extractedMistakes: [],
  resolvedMistakeIds: [],
};

const s = (o: Partial<SessionRecord>) =>
  ({
    id: crypto.randomUUID(),
    createdAt: T0,
    endedAt: T0 + 1,
    language: 'en',
    mode: 'roleplay',
    activeSpeakingSec: 0,
    injectedMistakeIds: [],
    ...o,
  }) as SessionRecord;

/** Session under test: same local day as `s()` priors but strictly later (`createdAt` order). */
const cur = (o: Partial<SessionRecord>) => s({ createdAt: T0 + 100, endedAt: T0 + 101, ...o });

const award = (speaking: number, completion = 0, mistakes = 0): SessionXpAward => ({
  speaking,
  completion,
  mistakes,
  rulesVersion: 1,
});

describe('xpProgress constants (spec §5.5)', () => {
  it('exposes the rules version, caps and stage table', () => {
    expect(XP_RULES_VERSION).toBe(1);
    expect(SPEAKING_XP_DAILY_CAP).toBe(120);
    expect(COMPLETION_XP_MAX).toBe(20);
    expect(COMPLETION_XP_DAILY_CAP).toBe(20);
    expect(MISTAKE_RESOLVED_XP).toBe(25);
    expect(STEP_XP).toBe(100);
    expect(MODE_XP_MULTIPLIER).toEqual({
      shadowing: 0.5,
      pronunciation: 0.5,
      interpret: 0.5,
      placement: 0,
    });
    expect(JOURNEY_STAGES.map((st) => [st.cefr, st.checkpointXp])).toEqual([
      ['A0', 150],
      ['A1', 300],
      ['A2', 600],
      ['B1', 1100],
      ['B2', 1900],
      ['C1', 3000],
      ['C2', null],
    ]);
  });
});

describe('computeSessionXpAward', () => {
  it('awards speaking + completion XP with floors, minimum and caps', () => {
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 600 }), [])).toEqual({
      speaking: 60,
      completion: 20,
      mistakes: 0,
      rulesVersion: 1,
    });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 59 }), [])).toMatchObject({
      speaking: 5,
      completion: 0,
    });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 180 }), []).completion).toBe(6);
  });

  it('applies the 120 XP daily speaking cap per local day and per language', () => {
    // trần 120/ngày: trước đó đã 100
    expect(
      computeSessionXpAward(cur({ activeSpeakingSec: 2000 }), [s({ activeSpeakingSec: 1000 })])
        .speaking,
    ).toBe(20);
    // trần tính riêng từng ngôn ngữ
    expect(
      computeSessionXpAward(cur({ activeSpeakingSec: 2000 }), [
        s({ activeSpeakingSec: 1000, language: 'zh' }),
      ]).speaking,
    ).toBe(120);
  });

  it('resets the daily cap on the next local day (day key = endedAt ?? createdAt)', () => {
    const yesterday = s({ activeSpeakingSec: 2000, createdAt: T0 - DAY, endedAt: T0 - DAY + 1 });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 2000 }), [yesterday]).speaking).toBe(120);
    const noEnd = s({ activeSpeakingSec: 2000, createdAt: T0 - DAY, endedAt: undefined });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 2000 }), [noEnd]).speaking).toBe(120);
  });

  it('uses the persisted speaking XP of prior sessions for the daily cap', () => {
    const prior = s({ activeSpeakingSec: 0, xpAwarded: award(110, 20) });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 600 }), [prior]).speaking).toBe(10);
  });

  it('ignores deleted prior sessions for the daily cap', () => {
    const deleted = s({ activeSpeakingSec: 1200, deletedAt: T0 + 5 });
    expect(computeSessionXpAward(cur({ activeSpeakingSec: 600 }), [deleted]).speaking).toBe(60);
  });

  it('applies mode multipliers', () => {
    expect(
      computeSessionXpAward(cur({ activeSpeakingSec: 600, mode: 'pronunciation' }), []).speaking,
    ).toBe(30);
    expect(
      computeSessionXpAward(cur({ activeSpeakingSec: 600, mode: 'placement' }), []),
    ).toMatchObject({ speaking: 0, completion: 0 });
  });

  it('gives exam_sim completion XP only for a real scoring result, never the local placeholder', () => {
    const exam = (o: Partial<SessionRecord>) =>
      computeSessionXpAward(
        s({ activeSpeakingSec: 600, mode: 'exam_sim', examPartFilter: 'all', ...o }),
        [],
      ).completion;
    // The runner always stores an evaluation; the local text fallback is a placeholder (band = target).
    expect(
      exam({
        evaluationMode: 'text_fallback',
        evaluation: { ...EVAL, isLocalPlaceholder: true },
      }),
    ).toBe(0);
    // Records saved before the persisted flag are recognised by the fallback note.
    expect(
      exam({
        evaluationMode: 'text_fallback',
        evaluation: { ...EVAL, audioPronunciationNotesVi: TEXT_FALLBACK_NOTES_VI },
      }),
    ).toBe(0);
    // A text-only Evaluator result that really scored counts ("Ước lượng").
    expect(exam({ evaluationMode: 'text_fallback', evaluation: EVAL })).toBe(20);
    // So does a placeholder replaced by the Decision calibration.
    expect(
      exam({
        evaluationMode: 'text_fallback',
        evaluation: {
          ...EVAL,
          isLocalPlaceholder: true,
          decisionCalibration: {} as NonNullable<EvaluationResult['decisionCalibration']>,
        },
      }),
    ).toBe(20);
    expect(exam({ evaluationMode: 'multimodal_audio', evaluation: EVAL })).toBe(20);
    // Non-exam modes keep completion XP with any (or no) evaluation.
    expect(
      computeSessionXpAward(
        s({
          activeSpeakingSec: 600,
          evaluationMode: 'text_fallback',
          evaluation: { ...EVAL, isLocalPlaceholder: true },
        }),
        [],
      ).completion,
    ).toBe(20);
  });

  it('gives exam_sim completion XP only for the full exam with an evaluation', () => {
    expect(
      computeSessionXpAward(
        s({ activeSpeakingSec: 600, mode: 'exam_sim', examPartFilter: 'part2', evaluation: EVAL }),
        [],
      ).completion,
    ).toBe(0);
    expect(
      computeSessionXpAward(
        s({ activeSpeakingSec: 600, mode: 'exam_sim', examPartFilter: 'all', evaluation: EVAL }),
        [],
      ).completion,
    ).toBe(20);
    expect(
      computeSessionXpAward(cur({ activeSpeakingSec: 600, mode: 'exam_sim', evaluation: EVAL }), [])
        .completion,
    ).toBe(20);
    expect(
      computeSessionXpAward(
        s({ activeSpeakingSec: 600, mode: 'exam_sim', examPartFilter: 'all' }),
        [],
      ).completion,
    ).toBe(0);
  });

  it('awards +25 only on the third confirmation of a mistake, once', () => {
    const fix = (id: string) =>
      s({ injectedMistakeIds: [id], evaluation: { ...EVAL, resolvedMistakeIds: [id] } });
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => ({ ...fix('m1'), createdAt: T0 + i }));
    expect(computeSessionXpAward(a, []).mistakes).toBe(0);
    expect(computeSessionXpAward(b, [a]).mistakes).toBe(0);
    expect(computeSessionXpAward(c, [a, b]).mistakes).toBe(25);
    expect(computeSessionXpAward(d, [a, b, c]).mistakes).toBe(0);
  });

  it('counts confirmations per language and skips deleted priors', () => {
    const fix = (o: Partial<SessionRecord>) =>
      s({ injectedMistakeIds: ['m1'], evaluation: { ...EVAL, resolvedMistakeIds: ['m1'] }, ...o });
    const zh = fix({ language: 'zh' });
    const deleted = fix({ deletedAt: T0 + 5 });
    expect(computeSessionXpAward(fix({ createdAt: T0 + 100 }), [fix({}), zh]).mistakes).toBe(0);
    expect(computeSessionXpAward(fix({ createdAt: T0 + 100 }), [fix({}), deleted]).mistakes).toBe(
      0,
    );
    expect(computeSessionXpAward(fix({ createdAt: T0 + 100 }), [fix({}), fix({})]).mistakes).toBe(
      25,
    );
  });

  it('awards several mistakes reaching 3/3 in the same session', () => {
    const fix = (createdAt = T0) =>
      s({
        createdAt,
        injectedMistakeIds: ['m1', 'm2'],
        evaluation: { ...EVAL, resolvedMistakeIds: ['m1', 'm2', 'm1'] },
      });
    expect(computeSessionXpAward(fix(T0 + 100), [fix(), fix()]).mistakes).toBe(
      2 * MISTAKE_RESOLVED_XP,
    );
  });

  it('breaks createdAt ties by id: a prior counts only if (createdAt, id) sorts before the session', () => {
    const a = s({ id: 'a', activeSpeakingSec: 1000 });
    const b = s({ id: 'b', activeSpeakingSec: 1000 });
    expect(computeSessionXpAward(b, [a]).speaking).toBe(20); // a is earlier: 100 already used
    expect(computeSessionXpAward(a, [b]).speaking).toBe(100); // b is later: not a prior
    // the replay order no longer depends on input order
    const forward = resolveSessionXp([a, b], 'en');
    const backward = resolveSessionXp([b, a], 'en');
    expect(backward.get('a')).toEqual(forward.get('a'));
    expect(backward.get('b')).toEqual(forward.get('b'));
    expect(forward.get('a')).toMatchObject({ speaking: 100, completion: 20 });
    expect(forward.get('b')).toMatchObject({ speaking: 20, completion: 0 });
  });
});

describe('confirmedMistakeIds', () => {
  it('ignores confirmations not injected, from pronunciation mode, or listed as avoided', () => {
    expect(
      confirmedMistakeIds(
        s({ injectedMistakeIds: [], evaluation: { ...EVAL, resolvedMistakeIds: ['m1'] } }),
      ),
    ).toEqual([]);
    expect(
      confirmedMistakeIds(
        s({
          mode: 'pronunciation',
          injectedMistakeIds: ['m1'],
          evaluation: { ...EVAL, resolvedMistakeIds: ['m1'] },
        }),
      ),
    ).toEqual([]);
    expect(
      confirmedMistakeIds(
        s({
          injectedMistakeIds: ['m1', 'm2'],
          evaluation: { ...EVAL, resolvedMistakeIds: ['m1', 'm2'] },
          pronunciationMetrics: {
            sentences: [
              { promptText: 'x', attempts: 1, passed: true, avoidedMistakeIds: ['m2'] },
              { promptText: 'y', attempts: 1, passed: true },
            ],
            passedCount: 2,
            totalSentences: 2,
          },
        }),
      ),
    ).toEqual(['m1']);
    expect(confirmedMistakeIds(s({ injectedMistakeIds: ['m1'] }))).toEqual([]);
  });

  it('prefers decisionCalibration.resolvedMistakeIdsConfirmed over evaluation.resolvedMistakeIds', () => {
    const calibration = {
      modelUsed: 'gemini-x',
      calibratedCefr: 'B1' as const,
      cefrConfidence: 0.8,
      cefrProbabilities: { B1: 0.8 },
      rubricScores: [],
    };
    const session = s({
      injectedMistakeIds: ['m1', 'm2'],
      evaluation: {
        ...EVAL,
        resolvedMistakeIds: ['m1', 'm2'],
        decisionCalibration: { ...calibration, resolvedMistakeIdsConfirmed: ['m2'] },
      },
    });
    expect(confirmedMistakeIds(session)).toEqual(['m2']);
    const emptyConfirmed = s({
      injectedMistakeIds: ['m1'],
      evaluation: {
        ...EVAL,
        resolvedMistakeIds: ['m1'],
        decisionCalibration: { ...calibration, resolvedMistakeIdsConfirmed: [] },
      },
    });
    expect(confirmedMistakeIds(emptyConfirmed)).toEqual([]);
  });

  it('deduplicates ids within one session', () => {
    expect(
      confirmedMistakeIds(
        s({
          injectedMistakeIds: ['m1'],
          evaluation: { ...EVAL, resolvedMistakeIds: ['m1', 'm1'] },
        }),
      ),
    ).toEqual(['m1']);
  });
});

describe('resolveSessionXp', () => {
  const sum = (a: SessionXpAward[]) => a.reduce((n, x) => n + x.speaking + x.completion, 0);

  it('one long session never earns less than the same time split into short ones (same day)', () => {
    const long = [...resolveSessionXp([s({ activeSpeakingSec: 600 })], 'en').values()];
    const short = [
      ...resolveSessionXp(
        Array.from({ length: 10 }, (_, i) => s({ activeSpeakingSec: 60, createdAt: T0 + i })),
        'en',
      ).values(),
    ];
    expect(sum(long)).toBeGreaterThanOrEqual(sum(short)); // 60 + 20 = 80 so với 10 × (6 + 2) = 80
  });

  it('1200 s as one session earns at least as much as 20 × 60 s the same day (140 vs 140)', () => {
    const long = [...resolveSessionXp([s({ activeSpeakingSec: 1200 })], 'en').values()];
    const split = [
      ...resolveSessionXp(
        Array.from({ length: 20 }, (_, i) => s({ activeSpeakingSec: 60, createdAt: T0 + i })),
        'en',
      ).values(),
    ];
    expect(sum(long)).toBe(140);
    expect(sum(split)).toBe(140);
    expect(sum(split)).toBeLessThanOrEqual(sum(long));
  });

  it('split ≤ long for speaking + completion over many durations and chunk sizes (one day)', () => {
    for (const total of [600, 900, 1500, 3000]) {
      for (const chunk of [60, 120, 300]) {
        const long = sum([...resolveSessionXp([s({ activeSpeakingSec: total })], 'en').values()]);
        const count = Math.ceil(total / chunk);
        const split = sum([
          ...resolveSessionXp(
            Array.from({ length: count }, (_, i) =>
              s({ activeSpeakingSec: Math.min(chunk, total - i * chunk), createdAt: T0 + i }),
            ),
            'en',
          ).values(),
        ]);
        expect(split, `${total} s in ${chunk} s chunks`).toBeLessThanOrEqual(long);
      }
    }
  });

  it('caps completion XP per local day per language; next day resets', () => {
    const first = s({ activeSpeakingSec: 600 });
    const second = s({ activeSpeakingSec: 600, createdAt: T0 + 10 });
    expect(computeSessionXpAward(second, [first]).completion).toBe(0);
    const tomorrow = s({ activeSpeakingSec: 600, createdAt: T0 + DAY, endedAt: T0 + DAY + 1 });
    expect(computeSessionXpAward(tomorrow, [first, second]).completion).toBe(20);
    const zh = s({ activeSpeakingSec: 600, createdAt: T0 + 10, language: 'zh' });
    expect(computeSessionXpAward(zh, [first]).completion).toBe(20);
    const partial = s({ activeSpeakingSec: 600, createdAt: T0 + 10 });
    expect(computeSessionXpAward(partial, [s({ activeSpeakingSec: 180 })]).completion).toBe(14);
  });

  it('uses persisted xpAwarded over recomputation', () => {
    const persisted = s({ activeSpeakingSec: 600, xpAwarded: { ...award(7, 3), rulesVersion: 0 } });
    const fresh = s({ activeSpeakingSec: 600, createdAt: T0 + 10 });
    const map = resolveSessionXp([fresh, persisted], 'en');
    expect(map.get(persisted.id)).toEqual({
      speaking: 7,
      completion: 3,
      mistakes: 0,
      rulesVersion: 0,
    });
    // fresh is recomputed after the persisted one (createdAt order): 7 speaking + 3 completion
    // already used today leave room for 60 speaking but only 17 completion.
    expect(map.get(fresh.id)).toEqual({
      speaking: 60,
      completion: 17,
      mistakes: 0,
      rulesVersion: 1,
    });
  });

  it('reconstructs the daily cap and mistake confirmations chronologically', () => {
    const fix = (createdAt: number, sec: number) =>
      s({
        createdAt,
        activeSpeakingSec: sec,
        injectedMistakeIds: ['m1'],
        evaluation: { ...EVAL, resolvedMistakeIds: ['m1'] },
      });
    const a = fix(T0, 600);
    const b = fix(T0 + 10, 600);
    const c = fix(T0 + 20, 600);
    const map = resolveSessionXp([c, a, b], 'en');
    expect(map.get(a.id)).toMatchObject({ speaking: 60, completion: 20, mistakes: 0 });
    expect(map.get(b.id)).toMatchObject({ speaking: 60, completion: 0, mistakes: 0 });
    expect(map.get(c.id)).toMatchObject({ speaking: 0, completion: 0, mistakes: 25 });
  });

  it('skips deleted sessions and other languages', () => {
    const kept = s({ activeSpeakingSec: 600 });
    const deleted = s({ activeSpeakingSec: 600, deletedAt: T0 + 5 });
    const other = s({ activeSpeakingSec: 600, language: 'zh' });
    const map = resolveSessionXp([kept, deleted, other], 'en');
    expect([...map.keys()]).toEqual([kept.id]);
  });
});

describe('computeJourney', () => {
  it('counts only sessions since the anchor and reports steps/overflow', () => {
    const j = computeJourney({
      language: 'en',
      anchor: { cefr: 'A1', anchoredAt: T0, source: 'self' },
      sessions: [
        s({ xpAwarded: award(120, 20, 0), createdAt: T0 - 1 }), // trước mốc: chỉ vào lifetime
        s({ xpAwarded: award(300, 20, 50) }),
      ],
    });
    expect(j).toMatchObject({
      cefr: 'A1',
      stageIndex: 1,
      verified: false,
      xpInStage: 370,
      xpToCheckpoint: 300,
      checkpointUnlocked: true,
      overflowXp: 70,
      stepsTotal: 3,
      stepIndex: 3,
      lifetimeXp: 510,
      nativeLabel: 'A1',
    });
  });

  it('reports partial progress, native label, verified flag and last session breakdown', () => {
    const first = s({ language: 'zh', xpAwarded: award(100, 20, 25) });
    const last = s({ language: 'zh', createdAt: T0 + 10, xpAwarded: award(30, 6, 0) });
    const j = computeJourney({
      language: 'zh',
      anchor: { cefr: 'A2', anchoredAt: T0, source: 'placement' },
      sessions: [last, first, s({ xpAwarded: award(999) })],
    });
    expect(j).toMatchObject({
      language: 'zh',
      stageIndex: 2,
      cefr: 'A2',
      nativeLabel: 'HSK 2',
      stageNameKey: 'uxJourney.stage.a2',
      verified: true,
      xpInStage: 181,
      xpToCheckpoint: 600,
      checkpointUnlocked: false,
      overflowXp: 0,
      stepsTotal: 6,
      stepIndex: 1,
      lifetimeXp: 181,
    });
    expect(j.lastSessionBreakdown).toEqual(award(30, 6, 0));
  });

  it('handles an empty history', () => {
    const j = computeJourney({
      language: 'en',
      anchor: { cefr: 'A0', anchoredAt: T0, source: 'self' },
      sessions: [],
    });
    expect(j).toMatchObject({
      stageIndex: 0,
      xpInStage: 0,
      xpToCheckpoint: 150,
      stepsTotal: 2,
      stepIndex: 0,
      overflowXp: 0,
      checkpointUnlocked: false,
      lifetimeXp: 0,
      lastSessionBreakdown: null,
    });
  });

  it('C2 has no checkpoint', () => {
    const j = computeJourney({
      language: 'en',
      anchor: { cefr: 'C2', anchoredAt: T0, source: 'checkpoint' },
      sessions: [s({ xpAwarded: award(250, 20) })],
    });
    expect(j).toMatchObject({
      stageIndex: 6,
      cefr: 'C2',
      verified: true,
      xpInStage: 270,
      xpToCheckpoint: null,
      checkpointUnlocked: false,
      overflowXp: 0,
      stepsTotal: 0,
      stepIndex: 2,
    });
  });
});

describe('deriveSelfAnchor', () => {
  it('deriveSelfAnchor: latest targetBand of that language via mapBandToCefrFloor, else fallbackBand (band của tình huống đang chọn), else A0; anchoredAt = createdAt của phiên đầu tiên (không có phiên thì now)', () => {
    const now = T0 + 99 * DAY;
    const sessions = [
      s({ language: 'zh', targetBand: 'HSK 4', createdAt: T0 + 10 }),
      s({ language: 'zh', targetBand: 'HSK 2', createdAt: T0 - 50 }),
      s({ language: 'zh', targetBand: 'HSK 6', createdAt: T0 - 100, deletedAt: T0 }),
      s({ language: 'en', targetBand: 'C1', createdAt: T0 + 20 }),
    ];
    expect(deriveSelfAnchor('zh', sessions, 'HSK 1', now)).toEqual({
      cefr: 'B1',
      anchoredAt: T0 - 50,
      source: 'self',
    });
    expect(deriveSelfAnchor('ja', sessions, 'N4', now)).toEqual({
      cefr: 'A2',
      anchoredAt: now,
      source: 'self',
    });
    expect(deriveSelfAnchor('ja', sessions, undefined, now)).toEqual({
      cefr: 'A0',
      anchoredAt: now,
      source: 'self',
    });
    expect(deriveSelfAnchor('en', [s({ targetBand: 'B1+' })], undefined, now).cefr).toBe('B1');
  });

  it('deriveSelfAnchor gives A0 for a custom language profile', () => {
    expect(
      deriveSelfAnchor('vi-custom', [s({ language: 'vi-custom', targetBand: 'B2' })], 'C1', T0),
    ).toEqual({ cefr: 'A0', anchoredAt: T0, source: 'self' });
  });
});
