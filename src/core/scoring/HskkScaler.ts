import type { EvaluationDimensionScore } from '../storage/types';
import type { ExamScorer, ExamScoreSummary } from './ExamScorer';
import { normalizeDimensionToHundred, selectFourDimensions } from './scoringUtils';

export type HskkExamType = 'hskk_basic' | 'hskk_inter' | 'hskk_adv';

export const HSKK_PASS_THRESHOLD = 60;

const HSKK_DIMENSION_ALIASES = [
  ['tone_pronunciation', 'tone', 'pronunciation'],
  ['fluency', 'fluency_coherence'],
  ['grammar_vocab', 'grammar', 'lexical', 'grammar_vocabulary'],
  ['task_completion', 'task', 'completion'],
] as const;

interface HskkLevelCefrBands {
  highPassThreshold: number;
  highPassCefr: string;
  passCefr: string;
  failCefr: string;
}

const HSKK_CEFR_MAP: Record<HskkExamType, HskkLevelCefrBands> = {
  hskk_basic: { highPassThreshold: 85, highPassCefr: 'B1', passCefr: 'A2', failCefr: 'A1' },
  hskk_inter: { highPassThreshold: 85, highPassCefr: 'B2', passCefr: 'B1', failCefr: 'A2' },
  hskk_adv: { highPassThreshold: 85, highPassCefr: 'C1', passCefr: 'B2', failCefr: 'B1' },
};

/** Scaled HSKK (`0–100`, pass `>= 60`) result with level-appropriate CEFR mapping. */
export interface HskkScoreResult {
  examType: HskkExamType;
  scaledScore: number;
  passed: boolean;
  levelLabel: string;
  cefrEquivalent: string;
}

function mapHskkCefr(examType: HskkExamType, scaledScore: number): string {
  const cfg = HSKK_CEFR_MAP[examType];
  if (scaledScore >= cfg.highPassThreshold) {
    return cfg.highPassCefr;
  }
  if (scaledScore >= HSKK_PASS_THRESHOLD) {
    return cfg.passCefr;
  }
  return cfg.failCefr;
}

/**
 * Scales HSKK Speaking dimensions onto `0–100` using `SPEC-SCORE-01` §1.3:
 * `0.35 * tone + 0.25 * fluency + 0.25 * grammar + 0.15 * task`, pass `>= 60`.
 */
export function scaleHskkScore(
  examType: HskkExamType,
  dimensions: EvaluationDimensionScore[],
): HskkScoreResult {
  const [toneDim, fluencyDim, grammarDim, taskDim] = selectFourDimensions(
    examType,
    dimensions,
    HSKK_DIMENSION_ALIASES,
  );

  const weighted =
    0.35 * normalizeDimensionToHundred(toneDim) +
    0.25 * normalizeDimensionToHundred(fluencyDim) +
    0.25 * normalizeDimensionToHundred(grammarDim) +
    0.15 * normalizeDimensionToHundred(taskDim);

  const scaledScore = Math.min(100, Math.max(0, Math.round(weighted)));
  const passed = scaledScore >= HSKK_PASS_THRESHOLD;

  return {
    examType,
    scaledScore,
    passed,
    levelLabel: passed ? 'Đạt' : 'Chưa đạt',
    cefrEquivalent: mapHskkCefr(examType, scaledScore),
  };
}

/** Parameterized `ExamScorer` adapter for `hskk_basic`, `hskk_inter`, and `hskk_adv`. */
export class HskkExamScorer implements ExamScorer {
  readonly examType: HskkExamType;

  constructor(examType: HskkExamType) {
    this.examType = examType;
  }

  score(dimensions: EvaluationDimensionScore[]): ExamScoreSummary {
    const result = scaleHskkScore(this.examType, dimensions);
    return {
      examType: this.examType,
      overallBand: `${result.scaledScore} / 100 (${result.levelLabel})`,
      scaledNumericScore: result.scaledScore,
      cefrEquivalent: result.cefrEquivalent,
      levelLabel: result.levelLabel,
      maxRawScore: 100,
    };
  }
}
