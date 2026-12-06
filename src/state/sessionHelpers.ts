import { createAppError, LingoAppError } from '../core/errors/AppError';
import { type ExamScorerRegistry } from '../core/scoring/ExamScorer';
import { calculateSpeedMetric } from '../core/scoring/WpmSpmCpmCalculator';
import { scrubObject } from '../core/storage/DiagnosticsScrubber';
import { t } from '../locales';
import type {
  EvaluationDimensionScore,
  EvaluationResult,
  ExamPack,
  ExamQuestionItem,
  LanguageCode,
  ScenarioPack,
  SessionRecord,
  TrackId,
  TrainingMode,
  TurnRecord,
} from '../core/storage/types';
import type { useAppStore } from './appStore';
import type { DiagnosticEvent, SessionRuntime, SessionStoreState } from './sessionTypes';

export const DIAGNOSTIC_RING_LIMIT = 50;
const TOEIC_FULL_QUESTION_COUNT = 11;

const CJK_NO_SPACE_RE = /^(?:zh|ja)$/i;
const LEADING_PUNCT_RE = /^[.,!?;:、。！？；：]/;

/**
 * Appends a scrubbed, allowlisted transition/error entry to the 50-entry ring buffer (`TC-40`).
 * Never retains API keys, raw URLs, transcripts, or audio payloads.
 */
export function appendDiagnosticEvent(
  events: DiagnosticEvent[],
  entry: DiagnosticEvent,
): DiagnosticEvent[] {
  const sanitized: DiagnosticEvent = scrubObject({
    timestamp: entry.timestamp,
    fromState: entry.fromState,
    toState: entry.toState,
    ...(entry.httpStatus !== undefined ? { httpStatus: entry.httpStatus } : {}),
    ...(entry.wsCloseCode !== undefined ? { wsCloseCode: entry.wsCloseCode } : {}),
    ...(entry.errorCode !== undefined ? { errorCode: entry.errorCode } : {}),
    ...(entry.estimatedTpm !== undefined ? { estimatedTpm: entry.estimatedTpm } : {}),
  });

  const next = [...events, sanitized];
  return next.length > DIAGNOSTIC_RING_LIMIT ? next.slice(-DIAGNOSTIC_RING_LIMIT) : next;
}

/** Concatenates incremental transcript chunks cleanly according to script spacing rules. */
export function appendTranscriptChunk(prev: string, chunk: string, language: LanguageCode): string {
  const incoming = chunk.trim();
  if (!incoming) {
    return prev;
  }
  if (!prev) {
    return incoming;
  }
  if (prev.endsWith(' ') || LEADING_PUNCT_RE.test(incoming) || CJK_NO_SPACE_RE.test(language)) {
    return `${prev}${incoming}`;
  }
  return `${prev} ${incoming}`;
}

/**
 * Returns the assertive Screen Reader milestone text ONLY at `30s`, `10s`, and `0s` (`SPEC-UX-01` §5).
 */
export function formatMilestoneAnnouncement(remainingSec: number): string | null {
  if (remainingSec === 30) {
    return t('exam.milestones.thirtySeconds');
  }
  if (remainingSec === 10) {
    return t('exam.milestones.tenSeconds');
  }
  if (remainingSec === 0) {
    return t('exam.milestones.timeUp');
  }
  return null;
}

/** Builds the `clientContent` instruction sent to Gemini Live for an Exam Sim question. */
export function buildExamPromptText(question: ExamQuestionItem): string {
  if (question.infoCard) {
    const rowsText = question.infoCard.rows
      .map((r) => [r.time, r.label, r.note].filter(Boolean).join(' — '))
      .join('; ');
    return (
      `Exam Question ${question.qNum}. Reference info: ${question.infoCard.title}` +
      `${question.infoCard.subtitle ? ` (${question.infoCard.subtitle})` : ''}: ${rowsText}. ` +
      `Read the following prompt aloud clearly and concisely without extra commentary: "${question.promptText}"`
    );
  }

  return `Exam Question ${question.qNum}. Read the following prompt aloud clearly and concisely without extra commentary: "${question.promptText}"`;
}

/** Checks whether the session contains at least one valid user turn (text or audio clip). */
export function hasValidUserContent(turns: TurnRecord[], pendingClipsCount: number): boolean {
  if (pendingClipsCount > 0) {
    return true;
  }
  return turns.some(
    (turn) => turn.speaker === 'user' && (turn.text.trim().length > 0 || turn.hasAudioClip),
  );
}

function buildFallbackDimensions(
  examType: ExamPack['examType'] | undefined,
  totalWordCount: number,
  activeSpeakingSec: number,
): EvaluationDimensionScore[] {
  const hasRichSpeech = totalWordCount >= 20 && activeSpeakingSec >= 6;
  const ratio = hasRichSpeech ? 0.65 : totalWordCount > 0 ? 0.45 : 0.35;

  if (examType === 'toeic_speaking') {
    const tasks: Array<{ key: string; labelVi: string; maxScore: number }> = [
      { key: 'q1_q2', labelVi: 'Q1–Q2 Đọc thành tiếng', maxScore: 6 },
      { key: 'q3_q4', labelVi: 'Q3–Q4 Miêu tả tranh', maxScore: 6 },
      { key: 'q5_q7', labelVi: 'Q5–Q7 Trả lời câu hỏi', maxScore: 9 },
      { key: 'q8_q10', labelVi: 'Q8–Q10 Trả lời theo thông tin', maxScore: 9 },
      { key: 'q11', labelVi: 'Q11 Trình bày quan điểm', maxScore: 5 },
    ];
    return tasks.map((task) => ({
      ...task,
      score: Math.round(task.maxScore * ratio),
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
    audioPronunciationNotesVi:
      'Chấm nhanh từ transcript (Audio Evaluator tạm thời quá tải hoặc ngoại tuyến). Các đoạn ghi âm WAV vẫn được giữ lại để bạn bấm "Chấm lại bằng audio".',
    contextualFillerCount: 0,
    upgradeLadder: [],
    extractedMistakes: [],
    resolvedMistakeIds: [],
  };
}

/** Applies official exam score scaling (`TOEIC 0–200` / `IELTS 1.0–9.0`) when applicable. */
export function applyExamScoring(
  evalResult: EvaluationResult,
  examType: ExamPack['examType'] | undefined,
  examScorerRegistry: ExamScorerRegistry,
  isPartialPart: boolean,
): { evaluation: EvaluationResult; maxRawScore?: number } {
  if (!examType || !examScorerRegistry.has(examType)) {
    return { evaluation: evalResult };
  }
  if (examType === 'ielts_speaking' && evalResult.dimensions.length < 4) {
    return { evaluation: evalResult };
  }
  if (evalResult.dimensions.length === 0) {
    return { evaluation: evalResult };
  }

  try {
    const scored = examScorerRegistry.score(examType, evalResult.dimensions, { isPartialPart });
    return {
      evaluation: {
        ...evalResult,
        overallBand: scored.overallBand,
        scaledNumericScore: scored.scaledNumericScore,
        cefrEquivalent: scored.cefrEquivalent,
        ...(scored.partialSampleWarning !== undefined
          ? { partialSampleWarning: scored.partialSampleWarning }
          : {}),
      },
      maxRawScore: scored.maxRawScore,
    };
  } catch {
    return { evaluation: evalResult };
  }
}

/**
 * Resolves whether a TOEIC Exam Sim session is partial-part (filtered part or fewer than 11 questions).
 * Shared across `endSession` and `retryAudioEvaluation` so score scaling never diverges.
 */
export function resolveIsPartialExam(params: {
  examType?: ExamPack['examType'];
  examPartFilter?: string;
  examPack?: ExamPack | null;
}): boolean {
  if (params.examType !== 'toeic_speaking') {
    return false;
  }
  if (params.examPartFilter && params.examPartFilter !== 'all') {
    return true;
  }
  return (
    (params.examPack?.questions.length ?? TOEIC_FULL_QUESTION_COUNT) < TOEIC_FULL_QUESTION_COUNT
  );
}

/** Resolves the active ScenarioPack from override or appStore selection. */
export function resolveScenarioFromApp(
  appState: ReturnType<typeof useAppStore.getState>,
  language: LanguageCode,
  track: TrackId,
  override?: ScenarioPack | null,
): ScenarioPack | null {
  if (override !== undefined) {
    return override;
  }
  const selectedId = appState.selectedScenarioId;
  if (track === 'byo') {
    const byo = appState.customScenarios.find(
      (c) =>
        !c.deletedAt && c.pack.language === language && (!selectedId || c.pack.id === selectedId),
    );
    return byo?.pack ?? null;
  }
  const list = appState.scenariosByKey[`${language}:${track}`] ?? [];
  return list.find((s) => s.id === selectedId) ?? list[0] ?? null;
}

/** Resolves the active ExamPack from override or appStore selection when `mode === 'exam_sim'`. */
export function resolveExamFromApp(
  appState: ReturnType<typeof useAppStore.getState>,
  mode: TrainingMode,
  override?: ExamPack | null,
): ExamPack | null {
  if (override !== undefined) {
    return override;
  }
  if (mode !== 'exam_sim') {
    return null;
  }
  return appState.examPacksById[appState.selectedExamId] ?? null;
}

/** Builds the pre-evaluation `SessionRecord` snapshot from finalized turns and active speaking stats. */
export function buildBaseSessionRecord(
  rt: SessionRuntime,
  latest: SessionStoreState,
): SessionRecord {
  const now = rt.nowFn();
  const activeSpeakingSec = Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2));
  const userTranscript = latest.turns
    .filter((t) => t.speaker === 'user')
    .map((t) => t.text)
    .filter(Boolean)
    .join(' ');
  const speed = calculateSpeedMetric(latest.activeLanguage, userTranscript, activeSpeakingSec);

  return {
    id: rt.sessionId,
    createdAt: rt.startedAtMs,
    updatedAt: now,
    deletedAt: null,
    endedAt: now,
    language: latest.activeLanguage,
    track: latest.activeTrack,
    mode: latest.activeMode,
    targetBand: latest.activeTargetBand,
    modelUsed: rt.liveModelId,
    scenarioId: latest.activeScenario?.id ?? rt.examPack?.id ?? 'custom',
    topicTitle: latest.activeScenario?.titleVi ?? rt.examPack?.titleVi ?? 'Luyện nói tự do',
    ...(rt.examPack?.examType ? { examType: rt.examPack.examType } : {}),
    ...(latest.activeMode === 'exam_sim' ? { examPartFilter: rt.examPartFilter } : {}),
    activeSpeakingSec,
    totalWordCount: speed.tokenCount,
    speedMetric: speed.speedMetric,
    speedUnit: speed.speedUnit,
    fillerCount: 0,
    injectedMistakeIds: rt.injectedMistakes.map((m) => m.id),
    turns: latest.turns,
  };
}

/** Generates a deterministic-prefix unique session identifier. */
export function generateSessionId(now: number): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `session-${randomUuid}`;
  }
  return `session-${now}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Normalizes unknown caught values to `LingoAppError`, avoiding DOMException `.code` misclassification. */
export function toSessionAppError(
  err: unknown,
  fallbackCode:
    'LL-NET-202' | 'LL-EVAL-506' | 'LL-AUD-304' | 'LL-AUTH-101' | 'LL-AUTH-103' | 'LL-DB-603',
): LingoAppError {
  return err instanceof LingoAppError ? err : createAppError(fallbackCode);
}
