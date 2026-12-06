import { describe, expect, it, vi } from 'vitest';
import { createAppError, LingoAppError } from '../../../src/core/errors/AppError';
import type { GeminiRestClient } from '../../../src/core/gemini/RestClient';
import {
  evaluatePlacementResponse,
  PLACEMENT_RUNGS,
  type PlacementTurnInput,
} from '../../../src/core/scoring/PlacementEvaluator';
import type { LanguageProfile } from '../../../src/core/storage/types';

function makeValidTurns(): PlacementTurnInput[] {
  return [
    {
      rungIndex: 1,
      durationLimitSec: 20,
      transcript: 'Hello, my name is Linh and I live in Hanoi.',
      activeSpeakingSec: 6.2,
    },
    {
      rungIndex: 2,
      durationLimitSec: 30,
      transcript: 'Every morning I drink coffee and walk to the office.',
      activeSpeakingSec: 8.5,
    },
  ];
}

describe('PlacementEvaluator (FR-11, TC-37)', () => {
  it('defines the 4 canonical rungs 20s / 30s / 45s / 60s', () => {
    expect(PLACEMENT_RUNGS.map((r) => r.durationLimitSec)).toEqual([20, 30, 45, 60]);
  });

  it('short-circuits locally to A0 with 0 REST calls when skipped is true (TC-37)', async () => {
    const evaluateJson = vi.fn();
    const restClient = { evaluateJson } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    const outcome = await evaluatePlacementResponse({
      language: 'en',
      turns: makeValidTurns(),
      skipped: true,
      activeSpeakingSec: 12,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).not.toHaveBeenCalled();
    expect(outcome.usedRestCall).toBe(false);
    expect(outcome.recommendedLevel).toBe('A0');
    expect(outcome.recommendedTrack).toBe('beginner');
    expect(outcome.recommendedBand).toBe('A0');
    expect(outcome.warningCode).toBeUndefined();
  });

  it('short-circuits locally to A0 with 0 REST calls and LL-AUD-307 when activeSpeakingSec < 2 or Steps 1–2 are silent (TC-37)', async () => {
    const evaluateJson = vi.fn();
    const restClient = { evaluateJson } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    // Case 1: activeSpeakingSec < 2
    const tooShort = await evaluatePlacementResponse({
      language: 'ja',
      turns: [
        {
          rungIndex: 1,
          durationLimitSec: 20,
          transcript: 'こんにちは',
          activeSpeakingSec: 1.4,
        },
      ],
      skipped: false,
      activeSpeakingSec: 1.4,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).not.toHaveBeenCalled();
    expect(tooShort.usedRestCall).toBe(false);
    expect(tooShort.recommendedLevel).toBe('A0');
    expect(tooShort.recommendedTrack).toBe('beginner');
    expect(tooShort.recommendedBand).toBe('A0');
    expect(tooShort.warningCode).toBe('LL-AUD-307');

    // Case 2: Steps 1-2 silent/insufficient
    const silentSteps12 = await evaluatePlacementResponse({
      language: 'ko',
      turns: [
        { rungIndex: 1, durationLimitSec: 20, transcript: '', activeSpeakingSec: 0.4 },
        { rungIndex: 2, durationLimitSec: 30, transcript: '   ', activeSpeakingSec: 0.5 },
        { rungIndex: 3, durationLimitSec: 45, transcript: '한국어 연습', activeSpeakingSec: 3.0 },
      ],
      skipped: false,
      activeSpeakingSec: 3.9,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).not.toHaveBeenCalled();
    expect(silentSteps12.usedRestCall).toBe(false);
    expect(silentSteps12.recommendedLevel).toBe('A0');
    expect(silentSteps12.warningCode).toBe('LL-AUD-307');

    // Case 3: Regression - Rungs 1-2 < 2s even when hasAudioClip is true and Rung 3 >= 2s
    const briefWithClip = await evaluatePlacementResponse({
      language: 'en',
      turns: [
        {
          rungIndex: 1,
          durationLimitSec: 20,
          transcript: '',
          activeSpeakingSec: 0.7,
          hasAudioClip: true,
        },
        {
          rungIndex: 2,
          durationLimitSec: 30,
          transcript: '',
          activeSpeakingSec: 0.8,
          hasAudioClip: true,
        },
        {
          rungIndex: 3,
          durationLimitSec: 45,
          transcript: 'Yesterday I visited my friend.',
          activeSpeakingSec: 4.5,
          hasAudioClip: true,
        },
      ],
      skipped: false,
      activeSpeakingSec: 6.0,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).not.toHaveBeenCalled();
    expect(briefWithClip.usedRestCall).toBe(false);
    expect(briefWithClip.recommendedLevel).toBe('A0');
    expect(briefWithClip.warningCode).toBe('LL-AUD-307');
  });

  it('evaluates via REST structured output and maps recommendedLevel to language-specific track and band', async () => {
    const evaluateJson = vi.fn().mockResolvedValue({
      recommendedLevel: 'B1+',
      rationaleVi: 'Bạn trả lời trôi chảy, dùng được thì quá khứ và giải thích ý kiến rõ ràng.',
    });
    const restClient = { evaluateJson } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    const outcome = await evaluatePlacementResponse({
      language: 'zh',
      turns: makeValidTurns(),
      skipped: false,
      activeSpeakingSec: 14.7,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).toHaveBeenCalledTimes(1);
    expect(outcome.usedRestCall).toBe(true);
    expect(outcome.recommendedLevel).toBe('B1+');
    expect(outcome.recommendedTrack).toBe('everyday');
    expect(outcome.recommendedBand).toBe('HSK 4');
    expect(outcome.rationaleVi).toContain('trôi chảy');
  });

  it('falls back cleanly when REST fails (429/schema mismatch) without throwing', async () => {
    const evaluateJson = vi
      .fn()
      .mockRejectedValue(createAppError('LL-EVAL-503', { httpStatus: 429 }));
    const restClient = { evaluateJson } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    const outcome = await evaluatePlacementResponse({
      language: 'ja',
      turns: makeValidTurns(),
      skipped: false,
      activeSpeakingSec: 14.7,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });

    expect(evaluateJson).toHaveBeenCalledTimes(1);
    expect(outcome.usedRestCall).toBe(true);
    expect(outcome.fallbackUsed).toBe(true);
    expect(['A1', 'A2', 'B1+']).toContain(outcome.recommendedLevel);
    expect(outcome.recommendedBand.length).toBeGreaterThan(0);
  });

  it('rethrows LL-AUTH-102, normalizes language casing, and respects custom targetProfile availableTracks', async () => {
    const authFailClient = {
      evaluateJson: vi.fn().mockRejectedValue(createAppError('LL-AUTH-102', { httpStatus: 401 })),
    } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    await expect(
      evaluatePlacementResponse({
        language: ' EN ',
        turns: makeValidTurns(),
        skipped: false,
        activeSpeakingSec: 12,
        apiKey: 'bad-key',
        modelId: 'gemini-2.5-flash',
        restClient: authFailClient,
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-AUTH-102',
    );

    const customProfile: LanguageProfile = {
      code: 'fr',
      nameVi: 'Tiếng Pháp',
      bcp47: 'fr-FR',
      speedUnit: 'wpm',
      phoneticsMode: 'none',
      defaultVoiceName: 'Aoede',
      bandOptions: ['A0', 'A1', 'A2', 'B1'],
      availableTracks: ['workplace'],
    };

    const skippedCustom = await evaluatePlacementResponse({
      language: 'fr',
      targetProfile: customProfile,
      turns: [],
      skipped: true,
      activeSpeakingSec: 0,
    });
    expect(skippedCustom.recommendedTrack).toBe('workplace');
    expect(skippedCustom.recommendedBand).toBe('A0');

    const restClient = {
      evaluateJson: vi.fn().mockResolvedValue({
        recommendedLevel: 'A2',
        rationaleVi: 'Giao tiếp khá ổn.',
      }),
    } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;

    const okCustom = await evaluatePlacementResponse({
      language: 'fr',
      targetProfile: customProfile,
      turns: makeValidTurns(),
      skipped: false,
      activeSpeakingSec: 10,
      apiKey: 'AIzaTestKey',
      modelId: 'gemini-2.5-flash',
      restClient,
    });
    expect(okCustom.recommendedTrack).toBe('workplace');
    expect(okCustom.recommendedBand).toBe('A2');
  });
});
