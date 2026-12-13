import { describe, expect, it, vi } from 'vitest';
import type { GeminiRestClient } from '../../../src/core/gemini/RestClient';
import {
  evaluatePlacementResponse,
  type PlacementTurnInput,
} from '../../../src/core/scoring/PlacementEvaluator';
import type { LanguageProfile } from '../../../src/core/storage/types';

function turns(rungs: number, transcript: string, secEach: number): PlacementTurnInput[] {
  return Array.from({ length: rungs }, (_, i) => ({
    rungIndex: (i + 1) as 1 | 2 | 3 | 4,
    durationLimitSec: ([20, 30, 45, 60] as const)[i],
    transcript,
    activeSpeakingSec: secEach,
    hasAudioClip: true,
  }));
}

describe('Placement offline heuristic (no REST client)', () => {
  it.each([
    ['long audio only across 3 rungs', turns(3, '', 16), 48, 'B1+'],
    ['some audio only across 2 rungs', turns(2, '', 11), 22, 'A2'],
    ['short audio only', turns(2, '', 3), 6, 'A1'],
    ['long transcript up to rung 3', turns(3, 'x'.repeat(30), 10), 30, 'B1+'],
    ['medium transcript', turns(2, 'x'.repeat(20), 6), 12, 'A2'],
    ['very little speech', turns(2, 'hi', 2), 4, 'A1'],
  ])('rates %s', async (_name, input, activeSpeakingSec, level) => {
    const outcome = await evaluatePlacementResponse({
      language: 'en',
      turns: input,
      skipped: false,
      activeSpeakingSec,
    });

    expect(outcome).toMatchObject({
      recommendedLevel: level,
      usedRestCall: false,
      fallbackUsed: true,
    });
  });

  it.each([
    ['no turns at all', [] as PlacementTurnInput[]],
    ['only late rungs', turns(4, 'hello', 5).slice(2)],
  ])('stays at A0 with LL-AUD-307 for %s', async (_name, input) => {
    const outcome = await evaluatePlacementResponse({
      language: 'en',
      turns: input,
      skipped: false,
      activeSpeakingSec: 30,
    });

    expect(outcome).toMatchObject({ recommendedLevel: 'A0', warningCode: 'LL-AUD-307' });
  });
});

describe('Placement band mapping for a language without a built-in table', () => {
  const profile = (availableTracks: string[], bandOptions: string[]) =>
    ({ code: 'fr', availableTracks, bandOptions }) as unknown as LanguageProfile;

  async function place(level: string, targetProfile?: LanguageProfile) {
    const restClient = {
      evaluateJson: vi.fn(async () => ({ recommendedLevel: level, rationaleVi: 'ok' })),
    } as unknown as Pick<GeminiRestClient, 'evaluateJson'>;
    return evaluatePlacementResponse({
      language: 'fr',
      targetProfile,
      turns: turns(2, 'bonjour', 5),
      skipped: false,
      activeSpeakingSec: 10,
      apiKey: 'AIzaSyTEST',
      modelId: 'm',
      restClient,
    });
  }

  const numbered = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6'];

  it.each([
    ['A0', 'n0'],
    ['A1', 'n1'],
    ['A2', 'n2'],
    ['B1+', 'n3'],
    ['B2', 'n4'],
    ['C1', 'n5'],
    ['C2', 'n6'],
  ])('maps %s onto the matching position of the profile bands', async (level, band) => {
    const outcome = await place(level, profile(['everyday'], numbered));

    expect(outcome.recommendedBand).toBe(band);
  });

  it('clamps to the last band when the profile has fewer than the CEFR ladder', async () => {
    const outcome = await place('C2', profile(['everyday'], ['easy', 'hard']));

    expect(outcome.recommendedBand).toBe('hard');
  });

  it('puts A1 on the beginner track when the profile offers no everyday track', async () => {
    const outcome = await place('A1', profile(['beginner'], ['A0', 'A1']));

    expect(outcome).toMatchObject({ recommendedTrack: 'beginner', recommendedBand: 'A1' });
  });

  it('falls back to a generic ladder without a profile', async () => {
    await expect(place('B2')).resolves.toMatchObject({
      recommendedTrack: 'everyday',
      recommendedBand: 'B1',
    });
    await expect(place('A0')).resolves.toMatchObject({
      recommendedTrack: 'beginner',
      recommendedBand: 'A0',
    });
  });
});
