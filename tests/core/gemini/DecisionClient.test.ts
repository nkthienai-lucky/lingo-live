import { describe, expect, it, vi } from 'vitest';
import {
  buildCompactWavInputBlock,
  evaluateLiveObjectivesDecision,
  evaluatePlacementDecision,
  evaluateSessionDecisionRubric,
  evaluateTurnPronunciationDecision,
  requestGeminiDecision,
  resolveActiveDecisionModel,
} from '../../../src/core/gemini/DecisionClient';
import { GeminiRestClient } from '../../../src/core/gemini/RestClient';
import type { TurnRecord } from '../../../src/core/storage/types';

function makeOkJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('DecisionClient & Updated Model Ranking', () => {
  it('resolveActiveDecisionModel respects decisionEnabled flag, configured ID, and discovered models', () => {
    expect(
      resolveActiveDecisionModel(
        { decisionEnabled: true, decisionModelId: 'gemini-decision-1' },
        { discoveredDecisionModels: ['gemini-decision-1'] },
      ),
    ).toBe('gemini-decision-1');

    expect(
      resolveActiveDecisionModel(
        { decisionEnabled: false, decisionModelId: 'gemini-decision-1' },
        { discoveredDecisionModels: ['gemini-decision-1'] },
      ),
    ).toBeNull();

    expect(
      resolveActiveDecisionModel({}, { discoveredDecisionModels: ['models/gemini-decision-1'] }),
    ).toBe('gemini-decision-1');

    expect(resolveActiveDecisionModel({}, { discoveredDecisionModels: [] })).toBeNull();
  });

  it('requestGeminiDecision sends x-goog-api-key header, retries 503 once, and maps auth/rate/validation errors', async () => {
    const fetchRetry = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(makeOkJsonResponse({ error: 'busy' }, 503))
      .mockResolvedValueOnce(
        makeOkJsonResponse({
          answers: { q1: { type: 'noul', noul: 0.91, confidence: 0.91 } },
          usage: { total_input_tokens: 120, total_output_tokens: 0 },
        }),
      );

    const res = await requestGeminiDecision({
      apiKey: 'mock-key-decision-001',
      modelId: 'models/gemini-decision-1',
      input: [{ type: 'text', text: 'hello' }],
      questions: { q1: { type: 'noul', instructions: 'Did speaker greet?' } },
      fetchFn: fetchRetry,
      retryDelayMs: 0,
    });

    expect(fetchRetry).toHaveBeenCalledTimes(2);
    const [url, init] = fetchRetry.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/decisions');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'mock-key-decision-001',
    );
    expect(JSON.parse(String(init?.body)).model).toBe('gemini-decision-1');
    expect(res.answers.q1).toMatchObject({ type: 'noul', noul: 0.91 });
    expect(res.usage?.total_output_tokens).toBe(0);

    await expect(
      requestGeminiDecision({
        apiKey: '',
        modelId: 'gemini-decision-1',
        input: [{ type: 'text', text: 'hi' }],
        questions: {},
        fetchFn: vi.fn<typeof fetch>(),
      }),
    ).rejects.toMatchObject({ code: 'LL-AUTH-101' });

    await expect(
      requestGeminiDecision({
        apiKey: 'mock-key',
        modelId: 'gemini-decision-1',
        input: [{ type: 'text', text: 'hi' }],
        questions: {},
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(makeOkJsonResponse({}, 403)),
      }),
    ).rejects.toMatchObject({ code: 'LL-AUTH-102' });

    await expect(
      requestGeminiDecision({
        apiKey: 'mock-key',
        modelId: 'gemini-decision-1',
        input: [{ type: 'text', text: 'hi' }],
        questions: {},
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(makeOkJsonResponse({}, 429)),
      }),
    ).rejects.toMatchObject({ code: 'LL-EVAL-503' });
  });

  it('buildCompactWavInputBlock caps audio length to <= 12s WAV base64', () => {
    const pcm = new Int16Array(250_000);
    pcm[100] = 3200;
    const block = buildCompactWavInputBlock(pcm, 1600);
    expect(block.type).toBe('audio');
    if (block.type === 'audio') {
      expect(block.mime_type).toBe('audio/wav');
      const rawBytes = Buffer.from(block.data, 'base64');
      expect(rawBytes.toString('ascii', 0, 4)).toBe('RIFF');
      expect(rawBytes.byteLength).toBe(44 + 1600 * 2);
    }
  });

  it('evaluateTurnPronunciationDecision evaluates clarity_score, pronunciation_pass, and target mistake avoidance', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeOkJsonResponse({
        answers: {
          pronunciation_pass: { type: 'noul', noul: 0.89, confidence: 0.89 },
          clarity_score: {
            type: 'score',
            score: 3.46,
            probabilities: { '3': 0.54, '4': 0.46 },
            confidence: 0.54,
          },
          mistake_avoided_0: { type: 'noul', noul: 0.84, confidence: 0.84 },
        },
      }),
    );

    const out = await evaluateTurnPronunciationDecision({
      apiKey: 'mock-key',
      modelId: 'gemini-decision-1',
      language: 'en',
      targetBand: 'B1',
      targetSentence: 'Could you share the deployment schedule?',
      userTranscript: 'Could you share the deployment schedule?',
      pcm16k: new Int16Array(1600),
      targetMistakes: [{ id: 'm-1', patternSummary: 'Dropped /d/ ending sound' }],
      fetchFn: fetchMock,
    });

    expect(out.passed).toBe(true);
    expect(out.passProb).toBeCloseTo(0.89);
    expect(out.scoreOutOf4).toBe(3.5);
    expect(out.avoidedMistakeIds).toEqual(['m-1']);
  });

  it('evaluateLiveObjectivesDecision filters unchecked items meeting >= 0.78 threshold', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeOkJsonResponse({
        answers: {
          obj_0: { type: 'noul', noul: 0.92, confidence: 0.92 },
          obj_2: { type: 'noul', noul: 0.61, confidence: 0.61 },
        },
      }),
    );

    const turns: TurnRecord[] = [
      {
        id: 't1',
        speaker: 'user',
        text: 'Hi, can I book a quiet table for two at 7pm?',
        durationSec: 4,
        hasAudioClip: false,
        timestampMs: 1000,
      },
    ];

    const out = await evaluateLiveObjectivesDecision({
      apiKey: 'mock-key',
      modelId: 'gemini-decision-1',
      language: 'en',
      scenarioTitle: 'Đặt bàn nhà hàng',
      objectives: [
        { index: 0, text: 'Nêu số người và khung giờ' },
        { index: 2, text: 'Xác nhận chính sách hủy bàn' },
      ],
      recentTurns: turns,
      fetchFn: fetchMock,
    });

    expect(out.completedIndices).toEqual([{ index: 0, confidence: 0.92 }]);
  });

  it('evaluateSessionDecisionRubric supports TOPIK banmal guard, BR-19 mistakes, retell key points, and IELTS linear scores', async () => {
    const fetchTopik = vi.fn<typeof fetch>().mockResolvedValue(
      makeOkJsonResponse({
        answers: {
          cefr_level: {
            type: 'choice',
            choice: 'B1',
            probabilities: { A0: 0.01, A1: 0.05, A2: 0.14, B1: 0.71, B2: 0.08, C1: 0.01 },
            confidence: 0.71,
          },
          rubric_honorifics_register: {
            type: 'score',
            score: 2.5,
            probabilities: { '2': 0.5, '3': 0.5 },
            confidence: 0.5,
          },
          rubric_grammar_particles: {
            type: 'score',
            score: 3.5,
            probabilities: { '3': 0.5, '4': 0.5 },
            confidence: 0.5,
          },
          rubric_pronunciation_batchim: {
            type: 'score',
            score: 3.0,
            probabilities: { '3': 1 },
            confidence: 1,
          },
          rubric_fluency_task: {
            type: 'score',
            score: 3.2,
            probabilities: { '3': 0.8, '4': 0.2 },
            confidence: 0.8,
          },
          inappropriate_banmal: { type: 'noul', noul: 0.88, confidence: 0.88 },
          mistake_resolved_0: { type: 'noul', noul: 0.91, confidence: 0.91 },
        },
      }),
    );

    const topikOut = await evaluateSessionDecisionRubric({
      apiKey: 'mock-key',
      modelId: 'gemini-decision-1',
      language: 'ko',
      track: 'exam',
      targetBand: 'TOPIK 4',
      mode: 'exam_sim',
      examType: 'topik_speaking',
      turns: [
        {
          id: 'u1',
          speaker: 'user',
          text: '응, 나는 그렇게 생각해.',
          durationSec: 4,
          hasAudioClip: false,
          timestampMs: 1,
        },
      ],
      injectedMistakes: [{ id: 'mk-ko-1', patternSummary: 'Use 존댓말 endings' }],
      fetchFn: fetchTopik,
    });

    expect(topikOut.calibration.calibratedCefr).toBe('B1');
    expect(topikOut.inappropriateBanmal).toBe(true);
    expect(topikOut.calibration.inappropriateBanmalProb).toBeCloseTo(0.88);
    expect(topikOut.resolvedMistakeIds).toEqual(['mk-ko-1']);
    expect(topikOut.calibration.rubricScores).toHaveLength(4);
    expect(topikOut.calibration.rubricScores[0]?.maxScore).toBe(50);

    const placementOut = await evaluatePlacementDecision({
      apiKey: 'mock-key',
      modelId: 'gemini-decision-1',
      language: 'en',
      turns: [
        {
          rungLevel: 'Rung 1',
          promptText: 'Introduce yourself',
          transcript: 'I work in design.',
          activeSpeakingSec: 8,
        },
      ],
      fetchFn: vi.fn<typeof fetch>().mockResolvedValue(
        makeOkJsonResponse({
          answers: {
            cefr_level: {
              type: 'choice',
              choice: 'B1',
              probabilities: { B1: 0.82, A2: 0.18 },
              confidence: 0.82,
            },
            intelligible_speech: { type: 'noul', noul: 0.95, confidence: 0.95 },
          },
        }),
      ),
    });
    expect(placementOut.cefr).toBe('B1');
    expect(placementOut.confidence).toBeCloseTo(0.82);
    expect(placementOut.intelligible).toBe(true);
  });

  it('RestClient.discoverModels discovers gemini-decision-1 and prioritizes newest Live & Eval models', async () => {
    const rest = new GeminiRestClient(
      vi.fn<typeof fetch>().mockResolvedValue(
        makeOkJsonResponse({
          models: [
            {
              name: 'models/gemini-2.5-flash-native-audio-latest',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-3.8-live-extended-thinking',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
            { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
            {
              name: 'models/gemini-3.5-live-translate-preview',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-decision-1', supportedGenerationMethods: ['createDecision'] },
          ],
        }),
      ),
      { retryDelayMs: 0 },
    );

    const discovered = await rest.discoverModels('mock-key');
    expect(discovered.recommendedLiveModel).toBe('gemini-4-live');
    expect(discovered.liveModels).toEqual([
      'gemini-4-live',
      'gemini-3.8-live',
      'gemini-3.8-live-extended-thinking',
      'gemini-2.5-flash-native-audio-latest',
    ]);
    expect(discovered.recommendedTranslateModel).toBe('gemini-4-live-translate');
    expect(discovered.recommendedEvalModel).toBe('gemini-4-hydrogen');
    expect(discovered.evalModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash',
    ]);
    expect(discovered.decisionModels).toEqual(['gemini-decision-1']);
    expect(discovered.recommendedDecisionModel).toBe('gemini-decision-1');
  });
});
