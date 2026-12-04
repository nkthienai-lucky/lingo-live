import { createAppError } from '../errors/AppError';
import type { EvaluationDimensionScore, ExamPack } from '../storage/types';
import { IeltsExamScorer } from './IeltsScaler';
import { ToeicExamScorer } from './ToeicScaler';

/** Standardized post-session exam score output consumed by Debrief UI and persistence. */
export interface ExamScoreSummary {
  examType: ExamPack['examType'];
  overallBand: string;
  scaledNumericScore: number;
  cefrEquivalent: string;
  partialSampleWarning?: boolean;
  levelLabel?: string;
  rawTotal?: number;
  maxRawScore?: number;
}

/** Optional exam scoring context flags (e.g., partial-part TOEIC practice). */
export interface ExamScoreOptions {
  isPartialPart?: boolean;
}

/** Strategy contract implemented by each exam scaler (`TOEIC`, `IELTS`, M2 `HSKK`/`TOPIK`/`BJT`). */
export interface ExamScorer {
  readonly examType: ExamPack['examType'];
  score(dimensions: EvaluationDimensionScore[], options?: ExamScoreOptions): ExamScoreSummary;
}

/**
 * Registry mapping `ExamPack['examType']` identifiers to their scoring strategies.
 * Pre-registers M1 built-in scorers (`toeic_speaking`, `ielts_speaking`) and accepts M2 extensions.
 */
export class ExamScorerRegistry {
  private readonly scorers = new Map<ExamPack['examType'], ExamScorer>();

  constructor(options: { registerDefaults?: boolean } = {}) {
    if (options.registerDefaults ?? true) {
      this.register(new ToeicExamScorer());
      this.register(new IeltsExamScorer());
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
