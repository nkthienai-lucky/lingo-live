import type { SessionDecisionEvaluationOutput } from '../core/gemini/DecisionClient';
import { mapCefrToTargetBand } from '../core/languages/LanguageRegistry';
import type { ExamScorerRegistry } from '../core/scoring/ExamScorer';
import { hasPositiveBanmalEvidence } from '../core/scoring/TopikScaler';
import type {
  EvaluationDimensionScore,
  EvaluationResult,
  ExamPack,
  LanguageCode,
  PronunciationMetrics,
  PronunciationSentenceResult,
  SessionRecord,
  TrackId,
  TurnRecord,
} from '../core/storage/types';

const HSKK_FALLBACK_DIMENSIONS = [
  { key: 'tone_pronunciation', labelVi: 'Thanh điệu & Phát âm', maxScore: 100 },
  { key: 'fluency', labelVi: 'Độ lưu loát', maxScore: 100 },
  { key: 'grammar_vocab', labelVi: 'Ngữ pháp & Từ vựng', maxScore: 100 },
  { key: 'task_completion', labelVi: 'Hoàn thành nhiệm vụ', maxScore: 100 },
] as const;

const EXAM_FALLBACK_DIMENSIONS: Record<
  ExamPack['examType'],
  ReadonlyArray<{ key: string; labelVi: string; maxScore: number }>
> = {
  toeic_speaking: [
    { key: 'q1_q2', labelVi: 'Q1–Q2 Đọc thành tiếng', maxScore: 6 },
    { key: 'q3_q4', labelVi: 'Q3–Q4 Miêu tả tranh', maxScore: 6 },
    { key: 'q5_q7', labelVi: 'Q5–Q7 Trả lời câu hỏi', maxScore: 9 },
    { key: 'q8_q10', labelVi: 'Q8–Q10 Trả lời theo thông tin', maxScore: 9 },
    { key: 'q11', labelVi: 'Q11 Trình bày quan điểm', maxScore: 5 },
  ],
  ielts_speaking: [
    { key: 'fc', labelVi: 'Lưu loát & Mạch lạc (FC)', maxScore: 9 },
    { key: 'lr', labelVi: 'Vốn từ vựng (LR)', maxScore: 9 },
    { key: 'gra', labelVi: 'Ngữ pháp (GRA)', maxScore: 9 },
    { key: 'pr', labelVi: 'Phát âm (PR)', maxScore: 9 },
  ],
  hskk_basic: HSKK_FALLBACK_DIMENSIONS,
  hskk_inter: HSKK_FALLBACK_DIMENSIONS,
  hskk_adv: HSKK_FALLBACK_DIMENSIONS,
  topik_speaking: [
    { key: 'honorifics_register', labelVi: 'Kính ngữ & Sắc thái (높임말)', maxScore: 50 },
    { key: 'grammar_particles', labelVi: 'Ngữ pháp & Tiểu từ', maxScore: 50 },
    { key: 'pronunciation_batchim', labelVi: 'Phát âm & Batchim', maxScore: 50 },
    { key: 'fluency_task', labelVi: 'Lưu loát & Hoàn thành đề', maxScore: 50 },
  ],
  bjt: [
    { key: 'keigo_accuracy', labelVi: 'Độ chính xác Kính ngữ (Keigo)', maxScore: 200 },
    { key: 'business_appropriateness', labelVi: 'Ứng xử tình huống công sở', maxScore: 200 },
    { key: 'fluency', labelVi: 'Độ lưu loát', maxScore: 200 },
    { key: 'pronunciation', labelVi: 'Phát âm & Ngữ điệu', maxScore: 200 },
  ],
};

/** Builds deterministic fallback rubric dimensions matched to the active `examType` scaler. */
export function buildFallbackDimensions(
  examType: ExamPack['examType'] | undefined,
  totalWordCount: number,
  activeSpeakingSec: number,
): EvaluationDimensionScore[] {
  const hasRichSpeech = totalWordCount >= 20 && activeSpeakingSec >= 6;
  const ratio = hasRichSpeech ? 0.65 : totalWordCount > 0 ? 0.45 : 0.35;

  if (examType && EXAM_FALLBACK_DIMENSIONS[examType]) {
    const specs = EXAM_FALLBACK_DIMENSIONS[examType];
    return specs.map((spec) => ({
      key: spec.key,
      labelVi: spec.labelVi,
      maxScore: spec.maxScore,
      score:
        examType === 'ielts_speaking'
          ? Math.min(spec.maxScore, Math.max(1, Math.round(spec.maxScore * ratio)))
          : Math.round(spec.maxScore * ratio),
    }));
  }

  const base10 = Number((10 * ratio).toFixed(1));
  return [
    { key: 'fluency', labelVi: 'Trôi chảy & Mạch lạc', score: base10, maxScore: 10 },
    { key: 'lexical', labelVi: 'Vốn từ vựng', score: base10, maxScore: 10 },
    { key: 'grammar', labelVi: 'Ngữ pháp', score: base10, maxScore: 10 },
    { key: 'pronunciation', labelVi: 'Phát âm (ước lượng văn bản)', score: base10, maxScore: 10 },
  ];
}

/** Marker note written only by `buildTextFallbackEvaluation` (persisted verbatim on the session). */
export const TEXT_FALLBACK_NOTES_VI =
  'Chấm nhanh từ transcript (Audio Evaluator tạm thời quá tải hoặc ngoại tuyến). Các đoạn ghi âm WAV vẫn được giữ lại để bạn bấm "Chấm lại bằng audio".';

/**
 * Display-only trust level of a persisted evaluation (`HF-01`, `BR-17`):
 * - `audio`: real Evaluator result (multimodal audio or legacy/interpret modes).
 * - `estimated`: real text-only result or Decision-calibrated fallback — show as "Ước lượng".
 * - `placeholder`: deterministic local fallback (band = target band, hardcoded ratios) — no real score.
 * - `unscored`: no evaluation stored.
 */
export type EvaluationTrustLevel = 'audio' | 'estimated' | 'placeholder' | 'unscored';

/** Derives the display trust level from persisted fields (`isLocalPlaceholder`, legacy marker note). */
export function getEvaluationTrustLevel(
  session: Pick<SessionRecord, 'evaluation' | 'evaluationMode'>,
): EvaluationTrustLevel {
  const evaluation = session.evaluation;
  if (!evaluation) {
    return 'unscored';
  }
  if (session.evaluationMode !== 'text_fallback') {
    return 'audio';
  }
  // Persisted flag first (copy-proof); the note match stays for records saved before the flag.
  if (
    !evaluation.decisionCalibration &&
    (evaluation.isLocalPlaceholder === true ||
      evaluation.audioPronunciationNotesVi === TEXT_FALLBACK_NOTES_VI)
  ) {
    return 'placeholder';
  }
  return 'estimated';
}

/** Returns the band that may be shown as a score, or `null` when no real score exists. */
export function getTrustedBandDisplay(
  session: Pick<SessionRecord, 'evaluation' | 'evaluationMode'>,
): string | null {
  const level = getEvaluationTrustLevel(session);
  if (level === 'audio' || level === 'estimated') {
    return session.evaluation?.overallBand ?? null;
  }
  return null;
}

/**
 * Generates a deterministic local `text_fallback` evaluation when the Multimodal Audio Evaluator
 * fails (`429`/`503`/offline), preserving WAV clips for `retryAudioEvaluation()` (`BR-17`, `TC-19`).
 */
export function buildTextFallbackEvaluation(params: {
  language: LanguageCode;
  track: TrackId;
  targetBand: string;
  examType?: ExamPack['examType'];
  turns: TurnRecord[];
  activeSpeakingSec: number;
  totalWordCount: number;
  examScorerRegistry: ExamScorerRegistry;
  isPartialPart?: boolean;
}): EvaluationResult {
  const dimensions = buildFallbackDimensions(
    params.examType,
    params.totalWordCount,
    params.activeSpeakingSec,
  );

  let overallBand = params.targetBand;
  let cefrEquivalent = params.totalWordCount >= 20 ? 'B1' : 'A2';
  let scaledNumericScore: number | undefined;
  let partialSampleWarning: boolean | undefined;

  if (params.examType && params.examScorerRegistry.has(params.examType)) {
    try {
      const scored = params.examScorerRegistry.score(params.examType, dimensions, {
        isPartialPart: params.isPartialPart,
      });
      overallBand = scored.overallBand;
      cefrEquivalent = scored.cefrEquivalent;
      scaledNumericScore = scored.scaledNumericScore;
      partialSampleWarning = scored.partialSampleWarning;
    } catch {
      // Keep default fallback band labels if dimensions don't match exam scorer requirements.
    }
  }

  return {
    overallBand,
    cefrEquivalent,
    ...(scaledNumericScore !== undefined ? { scaledNumericScore } : {}),
    ...(partialSampleWarning !== undefined ? { partialSampleWarning } : {}),
    dimensions,
    audioPronunciationNotesVi: TEXT_FALLBACK_NOTES_VI,
    contextualFillerCount: 0,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
    isLocalPlaceholder: true,
  };
}

const FOUR_CRITERION_EXAMS = new Set<ExamPack['examType']>([
  'ielts_speaking',
  'hskk_basic',
  'hskk_inter',
  'hskk_adv',
  'topik_speaking',
]);

function hasPositiveCasualHonorificEvidence(text: string): boolean {
  if (hasPositiveBanmalEvidence(text)) {
    return true;
  }
  return (
    /\bcasual\b/i.test(text) &&
    !/\b(?:no|not|never|avoid(?:ed|ing)?|without)\s+casual\b/i.test(text)
  );
}

/** Resolves whether a TOPIK Speaking evaluation reports inappropriate formal-context `반말`. */
export function detectTopikBanmalViolation(evalResult: EvaluationResult): boolean {
  if (evalResult.inappropriateBanmal !== undefined) {
    return evalResult.inappropriateBanmal;
  }
  if (hasPositiveBanmalEvidence(evalResult.audioPronunciationNotesVi)) {
    return true;
  }
  return evalResult.extractedMistakes.some(
    (m) =>
      m.category === 'honorifics' &&
      (hasPositiveCasualHonorificEvidence(m.patternSummary) ||
        hasPositiveCasualHonorificEvidence(m.explanationVi)),
  );
}

/** Applies official exam score scaling (`TOEIC`, `IELTS`, `HSKK`, `TOPIK`, `BJT`) when applicable. */
export function applyExamScoring(
  evalResult: EvaluationResult,
  examType: ExamPack['examType'] | undefined,
  examScorerRegistry: ExamScorerRegistry,
  isPartialPart: boolean,
): { evaluation: EvaluationResult; maxRawScore?: number } {
  if (!examType || !examScorerRegistry.has(examType)) {
    return { evaluation: evalResult };
  }
  if (evalResult.dimensions.length === 0) {
    return { evaluation: evalResult };
  }
  if (FOUR_CRITERION_EXAMS.has(examType) && evalResult.dimensions.length < 4) {
    return { evaluation: evalResult };
  }

  const inappropriateBanmal =
    examType === 'topik_speaking' ? detectTopikBanmalViolation(evalResult) : undefined;

  try {
    const scored = examScorerRegistry.score(examType, evalResult.dimensions, {
      isPartialPart,
      ...(examType === 'topik_speaking'
        ? {
            formalContext: true,
            inappropriateBanmal,
            ...(evalResult.honorificPenaltyApplied !== undefined
              ? { honorificPenaltyApplied: evalResult.honorificPenaltyApplied }
              : {}),
          }
        : {}),
    });
    const adjustedDim = scored.adjustedDimensionScore;
    const updatedDimensions = adjustedDim
      ? evalResult.dimensions.map((d) =>
          d.key === adjustedDim.key ? { ...d, score: adjustedDim.score } : d,
        )
      : evalResult.dimensions;

    return {
      evaluation: {
        ...evalResult,
        dimensions: updatedDimensions,
        overallBand: scored.overallBand,
        scaledNumericScore: scored.scaledNumericScore,
        cefrEquivalent: scored.cefrEquivalent,
        ...(scored.partialSampleWarning !== undefined
          ? { partialSampleWarning: scored.partialSampleWarning }
          : {}),
        ...(scored.honorificPenaltyApplied !== undefined
          ? { honorificPenaltyApplied: scored.honorificPenaltyApplied }
          : {}),
      },
      maxRawScore: scored.maxRawScore,
    };
  } catch {
    return { evaluation: evalResult };
  }
}

/** Merges optional Evaluator `pronunciationSentenceResults` into persisted `PronunciationMetrics`. */
export function mergePronunciationResultsIntoMetrics(
  baseMetrics: PronunciationMetrics,
  evalResults?: PronunciationSentenceResult[],
): PronunciationMetrics {
  if (!evalResults || evalResults.length === 0) {
    return baseMetrics;
  }
  const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
  const byPrompt = new Map<string, PronunciationSentenceResult>();
  for (const res of evalResults) {
    byPrompt.set(normalize(res.promptText), res);
  }
  const mergedSentences = baseMetrics.sentences.map((item, idx) => {
    const match =
      byPrompt.get(normalize(item.promptText)) ??
      (evalResults.length === baseMetrics.sentences.length ? evalResults[idx] : undefined);
    if (!match) {
      return item;
    }
    const feedback = match.feedbackVi?.trim() || item.feedbackVi;
    return {
      promptText: item.promptText,
      attempts: Math.max(item.attempts, match.attempts ?? 0),
      passed: match.passed,
      ...(feedback ? { feedbackVi: feedback } : {}),
      ...(item.avoidedMistakeIds?.length ? { avoidedMistakeIds: item.avoidedMistakeIds } : {}),
    };
  });
  return {
    sentences: mergedSentences,
    passedCount: mergedSentences.filter((s) => s.passed).length,
    totalSentences: mergedSentences.length,
  };
}

const CEFR_STEP_RANK: Record<string, number> = {
  A0: 0,
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

function parseCefrStepRank(raw: string): number | null {
  const match = raw.toUpperCase().match(/\b(A0|A1|A2|B1|B2|C1|C2)\b/);
  return match ? (CEFR_STEP_RANK[match[1]!] ?? null) : null;
}

/** Merges parallel Gemini Decision 1 calibration, TOPIK banmal, retell, and BR-19 results into primary evaluation. */
export function applyDecisionToPrimaryEvaluation(
  baseEval: EvaluationResult,
  decisionOutput: SessionDecisionEvaluationOutput | null,
): EvaluationResult {
  if (!decisionOutput) {
    return baseEval;
  }
  const mergedResolved = Array.from(
    new Set([...baseEval.resolvedMistakeIds, ...decisionOutput.resolvedMistakeIds]),
  );
  const { calibration } = decisionOutput;
  const primaryRank = parseCefrStepRank(baseEval.cefrEquivalent);
  const calibratedRank = parseCefrStepRank(calibration.calibratedCefr);
  const divergenceNote =
    calibration.cefrConfidence >= 0.72 &&
    primaryRank !== null &&
    calibratedRank !== null &&
    Math.abs(primaryRank - calibratedRank) >= 2
      ? `Gemini Decision 1 hiệu chuẩn mức ${calibration.calibratedCefr} (${Math.round(calibration.cefrConfidence * 100)}% tin cậy), lệch so với thang sơ bộ ${baseEval.cefrEquivalent} — ưu tiên luyện theo mức thực tế.`
      : undefined;

  return {
    ...baseEval,
    resolvedMistakeIds: mergedResolved,
    ...(baseEval.inappropriateBanmal === undefined &&
    decisionOutput.inappropriateBanmal !== undefined
      ? { inappropriateBanmal: decisionOutput.inappropriateBanmal }
      : {}),
    ...(baseEval.retellKeyPointsCovered === undefined && decisionOutput.retellKeyPointsCovered
      ? { retellKeyPointsCovered: decisionOutput.retellKeyPointsCovered }
      : {}),
    ...(baseEval.pronunciationSentenceResults === undefined && decisionOutput.pronunciationResults
      ? { pronunciationSentenceResults: decisionOutput.pronunciationResults }
      : {}),
    decisionCalibration: divergenceNote
      ? { ...calibration, calibrationDivergenceVi: divergenceNote }
      : calibration,
  };
}

/**
 * Upgrades a local `text_fallback` evaluation using calibrated Gemini Decision 1 results
 * when the primary text-generation Evaluator failed (`429`/timeout), preserving exam scoring rules.
 */
export function applyDecisionToFallbackEvaluation(params: {
  fallbackEval: EvaluationResult;
  decisionOutput: SessionDecisionEvaluationOutput | null;
  language: LanguageCode;
  examType?: ExamPack['examType'];
  examScorerRegistry: ExamScorerRegistry;
  isPartialPart: boolean;
}): { evaluation: EvaluationResult; maxRawScore?: number } {
  const { fallbackEval, decisionOutput, language, examType, examScorerRegistry, isPartialPart } =
    params;
  if (!decisionOutput) {
    return { evaluation: fallbackEval };
  }

  const { calibration } = decisionOutput;
  const calibratedBand = mapCefrToTargetBand(language, calibration.calibratedCefr);

  const canReplaceDimensions = examType !== 'toeic_speaking' && calibration.rubricScores.length > 0;
  const dimensions: EvaluationDimensionScore[] = canReplaceDimensions
    ? calibration.rubricScores.map((r) => ({
        key: r.key,
        labelVi: r.labelVi,
        maxScore: r.maxScore,
        score:
          examType === 'ielts_speaking'
            ? Math.min(r.maxScore, Math.max(1, Math.round(r.score)))
            : r.score,
      }))
    : fallbackEval.dimensions;

  const pct = Math.round(calibration.cefrConfidence * 100);
  const upgradedBase: EvaluationResult = {
    ...fallbackEval,
    overallBand: calibratedBand,
    cefrEquivalent: calibration.calibratedCefr,
    dimensions,
    resolvedMistakeIds: [...decisionOutput.resolvedMistakeIds],
    ...(decisionOutput.inappropriateBanmal !== undefined
      ? { inappropriateBanmal: decisionOutput.inappropriateBanmal }
      : {}),
    ...(decisionOutput.retellKeyPointsCovered
      ? { retellKeyPointsCovered: decisionOutput.retellKeyPointsCovered }
      : {}),
    ...(decisionOutput.pronunciationResults
      ? { pronunciationSentenceResults: decisionOutput.pronunciationResults }
      : {}),
    decisionCalibration: calibration,
    audioPronunciationNotesVi: `Đã hiệu chuẩn điểm nói & phát âm bằng Gemini Decision 1 (CEFR ${calibration.calibratedCefr} · ${pct}% tin cậy). Bộ nhận xét văn bản chi tiết đang quá tải; bạn có thể bấm "Chấm lại bằng audio" để lấy thêm gợi ý sửa câu.`,
  };

  if (examType && examScorerRegistry.has(examType)) {
    return applyExamScoring(upgradedBase, examType, examScorerRegistry, isPartialPart);
  }
  return { evaluation: upgradedBase };
}
