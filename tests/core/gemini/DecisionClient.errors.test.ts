import { describe, expect, it, vi } from 'vitest';
import {
  evaluateLiveObjectivesDecision,
  evaluatePlacementDecision,
  evaluateSessionDecisionRubric,
  evaluateTurnPronunciationDecision,
  requestGeminiDecision,
  type DecisionAnswer,
} from '../../../src/core/gemini/DecisionClient';
import type { TurnRecord } from '../../../src/core/storage/types';

const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const answering = (answers: Record<string, DecisionAnswer>) =>
  vi.fn<typeof fetch>().mockImplementation(async () => json({ answers }));

const BASE = { apiKey: 'AIzaSyTEST', modelId: 'models/gemini-decision-1' };
const REQUEST = { ...BASE, input: [], questions: {}, retryDelayMs: 0 };
const userTurn = { speaker: 'user', text: 'Hello' } as TurnRecord;

describe('requestGeminiDecision failure mapping', () => {
  it.each([
    [{ apiKey: '  ' }, 'LL-AUTH-101'],
    [{ modelId: 'models/' }, 'LL-NET-207'],
  ])('rejects %o with %s without a request', async (override, code) => {
    const fetchFn = vi.fn<typeof fetch>();

    await expect(requestGeminiDecision({ ...REQUEST, fetchFn, ...override })).rejects.toMatchObject(
      { code },
    );
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'LL-NET-207'],
    [404, 'LL-NET-207'],
    [403, 'LL-AUTH-102'],
    [429, 'LL-EVAL-503'],
    [500, 'LL-EVAL-506'],
  ])('maps HTTP %i to %s', async (status, code) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json({}, status));

    await expect(requestGeminiDecision({ ...REQUEST, fetchFn })).rejects.toMatchObject({ code });
  });

  it('gives up after a second 503', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async () => json({}, 503));

    await expect(requestGeminiDecision({ ...REQUEST, fetchFn })).rejects.toMatchObject({
      code: 'LL-EVAL-506',
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('distinguishes a timeout from a network failure', async () => {
    const timeout = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException('aborted', 'AbortError'));
    const offline = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));

    await expect(requestGeminiDecision({ ...REQUEST, fetchFn: timeout })).rejects.toMatchObject({
      code: 'LL-NET-204',
    });
    await expect(requestGeminiDecision({ ...REQUEST, fetchFn: offline })).rejects.toMatchObject({
      code: 'LL-EVAL-506',
    });
  });

  it.each([
    ['unparsable JSON', new Response('<html>', { status: 200 })],
    ['no answers field', json({})],
    ['a null answers field', json({ answers: null })],
  ])('rejects a body with %s as LL-EVAL-502', async (_name, response) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);

    await expect(requestGeminiDecision({ ...REQUEST, fetchFn })).rejects.toMatchObject({
      code: 'LL-EVAL-502',
    });
  });
});

describe('decision workflows with missing answers', () => {
  it.each(['zh', 'ja', 'ko', 'en', 'fr'])(
    'fails a %s pronunciation turn closed when the model answers nothing',
    async (language) => {
      const result = await evaluateTurnPronunciationDecision({
        ...BASE,
        language,
        targetBand: 'B1',
        targetSentence: 'x',
        userTranscript: '',
        targetMistakes: [{ id: 'm1', patternSummary: 'p' }],
        fetchFn: answering({}),
      });

      expect(result).toMatchObject({
        passed: false,
        passProb: 0,
        scoreOutOf4: 0,
        avoidedMistakeIds: [],
      });
    },
  );

  it('skips the request when there is nothing to check', async () => {
    const fetchFn = vi.fn<typeof fetch>();

    await expect(
      evaluateLiveObjectivesDecision({
        ...BASE,
        language: 'en',
        scenarioTitle: 'Cafe',
        objectives: [],
        recentTurns: [userTurn],
        fetchFn,
      }),
    ).resolves.toEqual({ completedIndices: [], latencyMs: 0 });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    ['bjt', 'keigo_accuracy', 200],
    ['hskk_basic', 'fluency', 100],
    [undefined, 'fluency', 10],
  ] as const)('scales the %s rubric to its own maximum', async (examType, key, maxScore) => {
    const levels = examType === 'bjt' ? 5 : 4;

    const { calibration } = await evaluateSessionDecisionRubric({
      ...BASE,
      language: 'ja',
      track: 'workplace',
      targetBand: 'N2',
      mode: 'roleplay',
      examType,
      turns: [userTurn],
      fetchFn: answering({
        [`rubric_${key}`]: {
          type: 'score',
          score: levels,
          probabilities: {},
          confidence: 2,
        },
      }),
    });

    expect(calibration.rubricScores[0]).toMatchObject({
      key,
      score: maxScore,
      maxScore,
      confidence: 1,
    });
    // Nothing else was answered: CEFR falls back to a neutral B1, the other criteria to zero.
    expect(calibration).toMatchObject({ calibratedCefr: 'B1', cefrConfidence: 0.5 });
    expect(calibration.rubricScores.slice(1).every((row) => row.score === 0)).toBe(true);
  });

  it('counts unanswered retell points as missed and unanswered sentences as failed', async () => {
    const common = {
      ...BASE,
      language: 'en',
      track: 'everyday' as const,
      targetBand: 'B1',
      turns: [],
      fetchFn: answering({}),
    };

    const retell = await evaluateSessionDecisionRubric({
      ...common,
      mode: 'retell',
      retellKeyPoints: ['a', 'b'],
      clips: [{ wavBase64: '' }, { wavBase64: 'QUJD' }] as never,
    });
    const pronunciation = await evaluateSessionDecisionRubric({
      ...common,
      mode: 'pronunciation',
      pronunciationSentences: ['one'],
    });

    expect(retell.retellKeyPointsCovered).toEqual({
      covered: 0,
      total: 2,
      missedPointsVi: ['a', 'b'],
    });
    expect(pronunciation.pronunciationResults).toEqual([{ promptText: 'one', passed: false }]);
  });

  it('defaults an unanswered placement to a neutral, intelligible B1', async () => {
    const result = await evaluatePlacementDecision({
      ...BASE,
      language: 'en',
      turns: [{ rungLevel: 'A1', promptText: 'Hi', transcript: '', activeSpeakingSec: 3 }],
      clips: [{ wavBase64: 'QUJD' }, { wavBase64: '' }] as never,
      fetchFn: answering({}),
    });

    expect(result).toMatchObject({
      cefr: 'B1',
      confidence: 0.5,
      probabilities: {},
      intelligible: true,
    });
  });
});
