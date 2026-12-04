import { createAppError } from '../core/errors/AppError';
import { type ExamScorerRegistry } from '../core/scoring/ExamScorer';
import { scrubObject } from '../core/storage/DiagnosticsScrubber';
import type {
  EvaluationDimensionScore,
  EvaluationResult,
  ExamPack,
  ExamQuestionItem,
  LanguageCode,
  TrackId,
  TurnRecord,
} from '../core/storage/types';
import type { DiagnosticEvent } from './sessionStore';

export const DIAGNOSTIC_RING_LIMIT = 50;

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
    return 'Còn 30 giây';
  }
  if (remainingSec === 10) {
    return 'Còn 10 giây';
  }
  if (remainingSec === 0) {
    return 'Hết giờ';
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

  if (params.examType && params.examScorerRegistry.has(params.examType)) {
    try {
      const scored = params.examScorerRegistry.score(params.examType, dimensions, {
        isPartialPart: params.isPartialPart,
      });
      overallBand = scored.overallBand;
      cefrEquivalent = scored.cefrEquivalent;
      scaledNumericScore = scored.scaledNumericScore;
    } catch {
      // Keep default fallback band labels if dimensions don't match exam scorer requirements.
    }
  }

  return {
    overallBand,
    cefrEquivalent,
    ...(scaledNumericScore !== undefined ? { scaledNumericScore } : {}),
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
      },
      maxRawScore: scored.maxRawScore,
    };
  } catch {
    return { evaluation: evalResult };
  }
}

export function generateSessionId(now: number): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `session-${randomUuid}`;
  }
  return `session-${now}-${Math.random().toString(36).slice(2, 8)}`;
}

export function toSessionAppError(
  err: unknown,
  fallbackCode: 'LL-NET-202' | 'LL-EVAL-506' | 'LL-AUD-304',
): ReturnType<typeof createAppError> {
  return err instanceof Error && 'code' in err
    ? (err as ReturnType<typeof createAppError>)
    : createAppError(fallbackCode);
}
