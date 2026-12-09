import { describe, expect, it } from 'vitest';
import { ExamScorerRegistry } from '../../src/core/scoring/ExamScorer';
import { EvaluationResultSchema } from '../../src/core/storage/schemas';
import type { EvaluationResult, SessionRecord } from '../../src/core/storage/types';
import {
  buildTextFallbackEvaluation,
  getEvaluationTrustLevel,
  getTrustedBandDisplay,
} from '../../src/state/evaluationHelpers';

function makeFallback(examType?: 'ielts_speaking'): EvaluationResult {
  return buildTextFallbackEvaluation({
    language: 'en',
    track: 'everyday',
    targetBand: '6.5',
    ...(examType ? { examType } : {}),
    turns: [],
    activeSpeakingSec: 30,
    totalWordCount: 60,
    examScorerRegistry: new ExamScorerRegistry(),
  });
}

function makeRealEval(overallBand: string): EvaluationResult {
  return {
    overallBand,
    cefrEquivalent: 'B1',
    dimensions: [],
    audioPronunciationNotesVi: 'Ghi chú thật từ Evaluator.',
    contextualFillerCount: 1,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
  };
}

type TrustInput = Pick<SessionRecord, 'evaluation' | 'evaluationMode'>;

describe('HF-01 evaluation trust level (BR-17, UX-DBF-01..04)', () => {
  it('reports unscored when a session has no evaluation', () => {
    const session: TrustInput = { evaluation: undefined, evaluationMode: undefined };
    expect(getEvaluationTrustLevel(session)).toBe('unscored');
    expect(getTrustedBandDisplay(session)).toBeNull();
  });

  it('reports placeholder for the deterministic local text fallback (band = targetBand is not a real score)', () => {
    const session: TrustInput = { evaluation: makeFallback(), evaluationMode: 'text_fallback' };
    expect(session.evaluation?.overallBand).toBe('6.5');
    expect(getEvaluationTrustLevel(session)).toBe('placeholder');
    expect(getTrustedBandDisplay(session)).toBeNull();
  });

  it('reports placeholder for exam-scaled local fallback built from hardcoded ratios', () => {
    const session: TrustInput = {
      evaluation: makeFallback('ielts_speaking'),
      evaluationMode: 'text_fallback',
    };
    expect(getEvaluationTrustLevel(session)).toBe('placeholder');
    expect(getTrustedBandDisplay(session)).toBeNull();
  });

  it('reports estimated for a text-only evaluator result or a Decision-calibrated fallback', () => {
    const textOnly: TrustInput = {
      evaluation: makeRealEval('5.5'),
      evaluationMode: 'text_fallback',
    };
    expect(getEvaluationTrustLevel(textOnly)).toBe('estimated');
    expect(getTrustedBandDisplay(textOnly)).toBe('5.5');

    const calibrated: TrustInput = {
      evaluation: {
        ...makeFallback(),
        overallBand: '5.0',
        decisionCalibration: {
          calibratedCefr: 'B1',
          cefrConfidence: 0.8,
          cefrProbabilities: {},
          rubricScores: [],
        } as unknown as NonNullable<EvaluationResult['decisionCalibration']>,
      },
      evaluationMode: 'text_fallback',
    };
    expect(getEvaluationTrustLevel(calibrated)).toBe('estimated');
    expect(getTrustedBandDisplay(calibrated)).toBe('5.0');
  });

  it('reports audio for a real multimodal audio evaluation', () => {
    const session: TrustInput = {
      evaluation: makeRealEval('7.0'),
      evaluationMode: 'multimodal_audio',
    };
    expect(getEvaluationTrustLevel(session)).toBe('audio');
    expect(getTrustedBandDisplay(session)).toBe('7.0');
  });
});

describe('UX-0 residual (b): persisted isLocalPlaceholder flag (WP-1.0)', () => {
  it('marks every locally built text fallback with isLocalPlaceholder: true', () => {
    expect(makeFallback().isLocalPlaceholder).toBe(true);
    expect(makeFallback('ielts_speaking').isLocalPlaceholder).toBe(true);
  });

  it('stays placeholder when the note copy changes but the flag is present', () => {
    const session: TrustInput = {
      evaluation: { ...makeFallback(), audioPronunciationNotesVi: 'Câu chữ mới sau khi đổi copy.' },
      evaluationMode: 'text_fallback',
    };
    expect(getEvaluationTrustLevel(session)).toBe('placeholder');
    expect(getTrustedBandDisplay(session)).toBeNull();
  });

  it('still recognizes legacy records that only carry the marker note (no flag)', () => {
    const { isLocalPlaceholder: _flag, ...legacy } = makeFallback();
    void _flag;
    expect(legacy).not.toHaveProperty('isLocalPlaceholder');
    const session: TrustInput = { evaluation: legacy, evaluationMode: 'text_fallback' };
    expect(getEvaluationTrustLevel(session)).toBe('placeholder');
  });

  it('reports estimated when the flag is present but a Decision calibration exists', () => {
    const session: TrustInput = {
      evaluation: {
        ...makeFallback(),
        overallBand: '5.0',
        decisionCalibration: {
          calibratedCefr: 'B1',
          cefrConfidence: 0.8,
          cefrProbabilities: {},
          rubricScores: [],
        } as unknown as NonNullable<EvaluationResult['decisionCalibration']>,
      },
      evaluationMode: 'text_fallback',
    };
    expect(getEvaluationTrustLevel(session)).toBe('estimated');
  });

  it('keeps the flag through EvaluationResultSchema (Backup/Sync round-trip) and omits it otherwise', () => {
    const parsed = EvaluationResultSchema.parse(JSON.parse(JSON.stringify(makeFallback())));
    expect(parsed.isLocalPlaceholder).toBe(true);
    const real = EvaluationResultSchema.parse(JSON.parse(JSON.stringify(makeRealEval('6.0'))));
    expect(real.isLocalPlaceholder).toBeUndefined();
  });
});
