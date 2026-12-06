import { createAppError } from '../errors/AppError';
import type { EvaluationDimensionScore, ExamPack } from '../storage/types';
import { BjtExamScorer } from './BjtScaler';
import { HskkExamScorer } from './HskkScaler';
import { IeltsExamScorer } from './IeltsScaler';
import { ToeicExamScorer } from './ToeicScaler';
import { TopikExamScorer } from './TopikScaler';

/** Standardized post-session exam score output consumed by Debrief UI and persistence. */
export interface ExamScoreSummary {
  examType: ExamPack['examType'];
  overallBand: string;
  scaledNumericScore: number;
  cefrEquivalent: string;
  partialSampleWarning?: boolean;
  honorificPenaltyApplied?: boolean;
  adjustedDimensionScore?: { key: string; score: number };
  levelLabel?: string;
  rawTotal?: number;
  maxRawScore?: number;
}

/** Optional exam scoring context flags (e.g., partial-part TOEIC or TOPIK formal banmal penalty). */
export interface ExamScoreOptions {
  isPartialPart?: boolean;
  formalContext?: boolean;
  inappropriateBanmal?: boolean;
  honorificPenaltyApplied?: boolean;
  honorificPenaltyRate?: number;
}

/** Strategy contract implemented by each exam scaler (`TOEIC`, `IELTS`, `HSKK`, `TOPIK`, `BJT`). */
export interface ExamScorer {
  readonly examType: ExamPack['examType'];
  score(dimensions: EvaluationDimensionScore[], options?: ExamScoreOptions): ExamScoreSummary;
}

/**
 * Registry mapping `ExamPack['examType']` identifiers to their scoring strategies.
 * Pre-registers all built-in scorers (`toeic_speaking`, `ielts_speaking`, `hskk_*`, `topik_speaking`, `bjt`).
 */
export class ExamScorerRegistry {
  private readonly scorers = new Map<ExamPack['examType'], ExamScorer>();

  constructor(options: { registerDefaults?: boolean } = {}) {
    if (options.registerDefaults ?? true) {
      this.register(new ToeicExamScorer());
      this.register(new IeltsExamScorer());
      this.register(new HskkExamScorer('hskk_basic'));
      this.register(new HskkExamScorer('hskk_inter'));
      this.register(new HskkExamScorer('hskk_adv'));
      this.register(new TopikExamScorer());
      this.register(new BjtExamScorer());
    }
  }

  /** Registers or overrides a scorer for a specific exam type. */
  register(scorer: ExamScorer): void {
    this.scorers.set(scorer.examType, scorer);
  }

  /** Returns true if a scorer is registered for the given exam type. */
  has(examType: ExamPack['examType']): boolean {
    return this.scorers.has(examType);
  }

  /** Retrieves the registered scorer for the given exam type, if any. */
  get(examType: ExamPack['examType']): ExamScorer | undefined {
    return this.scorers.get(examType);
  }

  /** Lists all currently registered exam types. */
  listTypes(): ExamPack['examType'][] {
    return Array.from(this.scorers.keys());
  }

  /** Scores evaluation dimensions using the registered strategy, throwing `LL-CNT-702` if missing. */
  score(
    examType: ExamPack['examType'],
    dimensions: EvaluationDimensionScore[],
    options?: ExamScoreOptions,
  ): ExamScoreSummary {
    const scorer = this.scorers.get(examType);
    if (!scorer) {
      throw createAppError('LL-CNT-702', {
        safeContext: { examType },
      });
    }
    return scorer.score(dimensions, options);
  }
}
