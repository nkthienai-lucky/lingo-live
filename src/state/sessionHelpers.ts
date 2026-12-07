import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../core/errors/AppError';
import { stripJaRubyAnnotations } from '../core/languages/JaRubyParser';
import type { CompileCatalogOptions } from '../core/packs/CatalogCompiler';
import { type ExamScorerRegistry } from '../core/scoring/ExamScorer';
import type { PlacementRungSpec, PlacementTurnInput } from '../core/scoring/PlacementEvaluator';
import { hasPositiveBanmalEvidence } from '../core/scoring/TopikScaler';
import { calculateSpeedMetric } from '../core/scoring/WpmSpmCpmCalculator';
import { scrubObject } from '../core/storage/DiagnosticsScrubber';
import { t } from '../locales';
import type {
  CatalogSituation,
  EvaluationDimensionScore,
  EvaluationResult,
  ExamPack,
  ExamQuestionItem,
  InterpretBilingualPair,
  InterpretMetrics,
  LanguageCode,
  PronunciationMetrics,
  PronunciationSentenceResult,
  ReflexMetrics,
  ScenarioPack,
  SessionRecord,
  TrackId,
  TrainingMode,
  TurnRecord,
} from '../core/storage/types';
import type { TurnAudioInput } from '../core/gemini/RestClient';
import type { useAppStore } from './appStore';
import type {
  DiagnosticEvent,
  PlacementRuntimeState,
  PlacementTurnSubmission,
  PronunciationRuntimeState,
  ReflexRuntimeState,
  SessionRuntime,
  SessionStoreState,
  ShadowingPhase,
  ShadowingTurnEntry,
} from './sessionTypes';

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
  const spokenPrompt = stripJaRubyAnnotations(question.promptText);
  if (question.infoCard) {
    const rowsText = question.infoCard.rows
      .map((r) =>
        [
          r.time ? stripJaRubyAnnotations(r.time) : undefined,
          r.label ? stripJaRubyAnnotations(r.label) : undefined,
          r.note ? stripJaRubyAnnotations(r.note) : undefined,
        ]
          .filter(Boolean)
          .join(' — '),
      )
      .join('; ');
    const title = stripJaRubyAnnotations(question.infoCard.title);
    const subtitle = question.infoCard.subtitle
      ? stripJaRubyAnnotations(question.infoCard.subtitle)
      : '';
    return (
      `Exam Question ${question.qNum}. Reference info: ${title}` +
      `${subtitle ? ` (${subtitle})` : ''}: ${rowsText}. ` +
      `Read the following prompt aloud clearly and concisely without extra commentary: "${spokenPrompt}"`
    );
  }

  return `Exam Question ${question.qNum}. Read the following prompt aloud clearly and concisely without extra commentary: "${spokenPrompt}"`;
}

/** Builds ordered Shadowing sample sentence entries from custom sentences, scenario warmup phrases, or defaults. */
export function buildShadowingTurns(
  scenario: ScenarioPack | null,
  language: LanguageCode,
  customSentences?: string[],
): ShadowingTurnEntry[] {
  if (customSentences && customSentences.length > 0) {
    return customSentences
      .map((s) => s.trim())
      .filter(Boolean)
      .map((promptText, index) => ({
        index,
        promptText,
        modelCacheTurnId: null,
        userTurnId: null,
        hasModelAudio: false,
        hasUserAudio: false,
      }));
  }

  if (scenario && scenario.warmupPhrases.length > 0) {
    return scenario.warmupPhrases.map((wp, index) => ({
      index,
      promptText: wp.example.trim() || wp.phrase.trim(),
      ...(wp.phonetics ? { phonetics: wp.phonetics } : {}),
      modelCacheTurnId: null,
      userTurnId: null,
      hasModelAudio: false,
      hasUserAudio: false,
    }));
  }

  const fallbackPrompt =
    scenario?.openingPrompt?.trim() ||
    (language === 'zh'
      ? '你好，很高兴认识你。'
      : language === 'ja'
        ? 'はじめまして、よろしくお{願|ねが}いします。'
        : language === 'ko'
          ? '안녕하세요, 만나서 반갑습니다.'
          : 'Hello, nice to meet you today.');

  return [
    {
      index: 0,
      promptText: fallbackPrompt,
      modelCacheTurnId: null,
      userTurnId: null,
      hasModelAudio: false,
      hasUserAudio: false,
    },
  ];
}

/** Reads raw bytes from a `Blob` with Safari/JSDOM fallbacks. */
export async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read Blob as ArrayBuffer'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
      reader.readAsArrayBuffer(blob);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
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

const EXAM_TYPE_LABELS: Record<ExamPack['examType'], string> = {
  toeic_speaking: 'TOEIC Speaking',
  ielts_speaking: 'IELTS Speaking',
  hskk_basic: 'HSKK Sơ cấp',
  hskk_inter: 'HSKK Trung cấp',
  hskk_adv: 'HSKK Cao cấp',
  topik_speaking: 'TOPIK Speaking',
  bjt: 'BJT Business Japanese',
};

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

/** Formats a human-readable exam title for Debrief and Exam Control UI (`M1`/`M2`). */
export function formatExamTypeLabel(examType?: ExamPack['examType']): string {
  if (!examType) {
    return 'Luyện nói';
  }
  return EXAM_TYPE_LABELS[examType] ?? examType;
}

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

export type CompileCatalogFn = (
  situation: CatalogSituation,
  opts?: CompileCatalogOptions,
) => ScenarioPack;

/** Resolves the active ScenarioPack synchronously across `scenariosByKey` and `customScenarios`, optionally compiling catalog items when `compileCatalog` is supplied. */
export function resolveScenarioFromApp(
  appState: ReturnType<typeof useAppStore.getState>,
  language: LanguageCode,
  track: TrackId,
  override?: ScenarioPack | null,
  compileCatalog?: CompileCatalogFn,
): ScenarioPack | null {
  if (override !== undefined) {
    return override;
  }
  const selectedId = appState.selectedScenarioId;
  if (track === 'byo') {
    const byos = appState.customScenarios.filter(
      (c) => !c.deletedAt && !c.pack.catalogMeta && c.pack.language === language,
    );
    return byos.find((c) => c.pack.id === selectedId)?.pack ?? byos[0]?.pack ?? null;
  }

  const list = appState.scenariosByKey[`${language}:${track}`] ?? [];
  if (selectedId) {
    const staticMatch = list.find((s) => s.id === selectedId);
    if (staticMatch) {
      return staticMatch;
    }

    const twistIndex = appState.selectedSituationTwistIndex ?? null;
    const personaMood = appState.settings?.personaMood;
    const cachedWarmup = appState.catalogWarmupById?.[selectedId];

    const aiCatalogMatch = appState.customScenarios.find(
      (c) =>
        !c.deletedAt &&
        Boolean(c.pack.catalogMeta) &&
        c.pack.language === language &&
        c.pack.id === selectedId,
    );
    if (aiCatalogMatch?.pack.catalogMeta) {
      const basePack =
        compileCatalog && (twistIndex != null || personaMood !== undefined)
          ? compileCatalog(aiCatalogMatch.pack.catalogMeta, {
              twistIndex,
              personaMood,
            })
          : aiCatalogMatch.pack;
      return cachedWarmup
        ? {
            ...basePack,
            warmupPhrases: cachedWarmup.warmupPhrases,
            templates: cachedWarmup.templates,
            staticHints: cachedWarmup.staticHints,
          }
        : basePack;
    }

    const catalogMatch = (appState.catalogsByLanguage?.[language] ?? []).find(
      (sit) => sit.id === selectedId,
    );
    if (catalogMatch && compileCatalog) {
      const compiled = compileCatalog(catalogMatch, {
        twistIndex,
        personaMood,
      });
      return cachedWarmup
        ? {
            ...compiled,
            warmupPhrases: cachedWarmup.warmupPhrases,
            templates: cachedWarmup.templates,
            staticHints: cachedWarmup.staticHints,
          }
        : compiled;
    }
  }

  return list[0] ?? null;
}

/** Returns true when `resolveScenarioFromAppAsync` requires dynamically loading `CatalogCompiler`. */
export function needsCatalogScenarioCompile(
  appState: ReturnType<typeof useAppStore.getState>,
  language: LanguageCode,
  track: TrackId,
  override?: ScenarioPack | null,
): boolean {
  if (override !== undefined || track === 'byo') {
    return false;
  }
  const selectedId = appState.selectedScenarioId;
  if (!selectedId) {
    return false;
  }
  const syncMatch = resolveScenarioFromApp(appState, language, track, override);
  const matchedSelectedId = syncMatch?.id === selectedId;
  return (
    !matchedSelectedId ||
    (Boolean(syncMatch?.catalogMeta) &&
      (appState.selectedSituationTwistIndex != null ||
        appState.settings?.personaMood !== undefined))
  );
}

/** Lazily loads `CatalogCompiler` only when a catalog situation or twist/mood override needs compilation. */
export async function resolveScenarioFromAppAsync(
  appState: ReturnType<typeof useAppStore.getState>,
  language: LanguageCode,
  track: TrackId,
  override?: ScenarioPack | null,
): Promise<ScenarioPack | null> {
  if (override !== undefined) {
    return override;
  }
  if (!needsCatalogScenarioCompile(appState, language, track, override)) {
    return resolveScenarioFromApp(appState, language, track, override);
  }
  const { compileCatalogSituationToScenario } = await import('../core/packs/CatalogCompiler');
  return resolveScenarioFromApp(
    appState,
    language,
    track,
    override,
    compileCatalogSituationToScenario,
  );
}

/** Resolves the clean non-playing Shadowing phase for a sentence entry. */
export function resolveRestoredShadowingPhase(
  entry: ShadowingTurnEntry | undefined,
): ShadowingPhase {
  if (!entry) {
    return 'ShadowingUser';
  }
  if (entry.hasUserAudio) {
    return 'ShadowingCompare';
  }
  if (entry.hasModelAudio) {
    return 'ShadowingUser';
  }
  return 'ShadowingModel';
}

const PLACEMENT_RUNGS_SPEC: ReadonlyArray<PlacementRungSpec> = [
  {
    rungIndex: 1,
    durationLimitSec: 20,
    labelVi: 'Nấc 1 · Chào hỏi & giới thiệu (20s)',
    promptHintVi: 'Nói tên, nghề nghiệp hoặc nơi sống trong 1–2 câu ngắn.',
  },
  {
    rungIndex: 2,
    durationLimitSec: 30,
    labelVi: 'Nấc 2 · Thói quen hằng ngày (30s)',
    promptHintVi: 'Kể bạn thường làm gì vào buổi sáng hoặc cuối tuần.',
  },
  {
    rungIndex: 3,
    durationLimitSec: 45,
    labelVi: 'Nấc 3 · Kể chuyện quá khứ (45s)',
    promptHintVi: 'Kể ngắn một trải nghiệm hoặc chuyến đi đáng nhớ gần đây.',
  },
  {
    rungIndex: 4,
    durationLimitSec: 60,
    labelVi: 'Nấc 4 · Ý kiến ngắn (60s)',
    promptHintVi: 'Nêu quan điểm và 1 lý do về thói quen học hoặc làm việc từ xa.',
  },
];

/** Creates an active 4-rung (`20s/30s/45s/60s`) Quick Placement session state (`TC-37`). */
export function createInitialPlacementState(language: LanguageCode): PlacementRuntimeState {
  return {
    status: 'active',
    language,
    rungs: PLACEMENT_RUNGS_SPEC,
    currentRungIndex: 0,
    turns: [],
    clips: [],
    activeSpeakingSec: 0,
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    transcriptDraft: '',
    outcome: null,
    error: null,
  };
}

function buildPlacementClip(
  rungIndex: number,
  submission: PlacementTurnSubmission,
): TurnAudioInput | null {
  let pcm: Int16Array | null = null;
  if (submission.pcm16k && submission.pcm16k.length > 0) {
    pcm = submission.pcm16k.slice();
  } else if (submission.wavBytes && submission.wavBytes.byteLength > 0) {
    const decoded = decodeWavPcm16(submission.wavBytes);
    if (decoded.length > 0) {
      pcm = decoded;
    }
  }
  if (!pcm) {
    return null;
  }
  return {
    turnId: `placement-rung-${rungIndex}`,
    pcm16k: pcm,
  };
}

/** Appends a single Quick Placement rung turn and optional audio clip, advancing `currentRungIndex`. */
export function appendPlacementTurn(
  current: PlacementRuntimeState,
  submission: PlacementTurnSubmission,
): PlacementRuntimeState {
  if (current.status !== 'active' || current.currentRungIndex >= current.rungs.length) {
    return current;
  }

  const rung = current.rungs[current.currentRungIndex];
  const activeSec = Math.max(0, submission.activeSpeakingSec);
  const clip = buildPlacementClip(rung.rungIndex, submission);

  const turn: PlacementTurnInput = {
    rungIndex: rung.rungIndex,
    durationLimitSec: rung.durationLimitSec,
    transcript: submission.transcript,
    activeSpeakingSec: activeSec,
    hasAudioClip: Boolean(clip),
  };

  return {
    ...current,
    currentRungIndex: current.currentRungIndex + 1,
    turns: [...current.turns, turn],
    clips: clip ? [...current.clips, clip].slice(0, 4) : current.clips,
    activeSpeakingSec: Number((current.activeSpeakingSec + activeSec).toFixed(2)),
    isRecordingTurn: false,
    recordingElapsedSec: 0,
    transcriptDraft: '',
  };
}

/** Resolves the active ExamPack from override, `examPacksById`, or `settings.customExams` when `mode === 'exam_sim'`. */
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
  return (
    appState.examPacksById[appState.selectedExamId] ??
    appState.settings?.customExams?.find((exam) => exam.id === appState.selectedExamId) ??
    null
  );
}

function buildInterpretMetrics(rt: SessionRuntime, turns: TurnRecord[]): InterpretMetrics {
  const bilingualPairs: InterpretBilingualPair[] = [];
  let latencyCursor = 0;

  let i = 0;
  while (i < turns.length) {
    const first = turns[i]!;
    if (first.speaker === 'user') {
      const userGroup: TurnRecord[] = [first];
      i += 1;
      while (i < turns.length && turns[i]?.speaker === 'user') {
        userGroup.push(turns[i]!);
        i += 1;
      }
      const aiGroup: TurnRecord[] = [];
      while (i < turns.length && turns[i]?.speaker === 'ai') {
        aiGroup.push(turns[i]!);
        i += 1;
      }
      const sourceText = userGroup
        .map((t) => t.text.trim())
        .filter(Boolean)
        .join(' ');
      const translatedText = aiGroup
        .map((t) => t.text.trim())
        .filter(Boolean)
        .join(' ');
      if (!sourceText && !translatedText) {
        continue;
      }
      const latencyMs = aiGroup.length > 0 ? rt.interpretLatenciesMs[latencyCursor++] : undefined;
      bilingualPairs.push({
        sourceText,
        translatedText,
        direction: first.targetPromptText === 'to_vi' ? 'to_vi' : 'to_target',
        ...(latencyMs !== undefined ? { latencyMs } : {}),
      });
    } else {
      const translatedText = first.text.trim();
      i += 1;
      if (translatedText) {
        bilingualPairs.push({
          sourceText: '',
          translatedText,
          direction: rt.interpretDirection,
        });
      }
    }
  }

  const sortedLatencies = [...rt.interpretLatenciesMs].sort((a, b) => a - b);
  const avgLatencyMs =
    sortedLatencies.length > 0
      ? Math.round(sortedLatencies.reduce((acc, v) => acc + v, 0) / sortedLatencies.length)
      : 0;
  const p95Idx =
    sortedLatencies.length > 0
      ? Math.min(sortedLatencies.length - 1, Math.floor(0.95 * (sortedLatencies.length - 1)))
      : 0;
  const p95LatencyMs = sortedLatencies.length > 0 ? Math.round(sortedLatencies[p95Idx]!) : 0;

  return {
    avgLatencyMs,
    p95LatencyMs,
    peakTpmTokens: rt.peakTpmTokens,
    rolloverCount: rt.interpretRolloverCount,
    directionSwaps: rt.interpretDirectionSwaps,
    bilingualPairs,
  };
}

/** Builds `ReflexMetrics` summary from `ReflexRuntimeState`. */
export function buildReflexMetrics(state: ReflexRuntimeState | null): ReflexMetrics | undefined {
  if (!state) {
    return undefined;
  }
  const avgResponseLatencyMs =
    state.latenciesMs.length > 0
      ? Math.round(state.latenciesMs.reduce((sum, v) => sum + v, 0) / state.latenciesMs.length)
      : 0;
  return {
    turnTimeLimitSec: state.turnTimeLimitSec,
    totalTurns: state.totalTurns,
    onTimeTurns: state.onTimeTurns,
    avgResponseLatencyMs,
  };
}

/** Builds `PronunciationMetrics` from `PronunciationRuntimeState` and optional Evaluator results. */
export function buildPronunciationMetrics(
  state: PronunciationRuntimeState | null,
  evalResults?: PronunciationSentenceResult[],
): PronunciationMetrics | undefined {
  if (!state) {
    return undefined;
  }
  const baseSentences = state.sentences.map((entry) => ({
    promptText: entry.promptText,
    attempts: state.attemptsByIndex[entry.index] ?? entry.attempts,
    passed: Boolean(state.completedByIndex[entry.index] ?? entry.passed),
    ...(entry.feedbackVi ? { feedbackVi: entry.feedbackVi } : {}),
  }));
  const baseMetrics: PronunciationMetrics = {
    sentences: baseSentences,
    passedCount: baseSentences.filter((s) => s.passed).length,
    totalSentences: baseSentences.length,
  };
  return mergePronunciationResultsIntoMetrics(baseMetrics, evalResults);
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
    };
  });
  return {
    sentences: mergedSentences,
    passedCount: mergedSentences.filter((s) => s.passed).length,
    totalSentences: mergedSentences.length,
  };
}

/** Builds the pre-evaluation `SessionRecord` snapshot from finalized turns and active speaking stats. */
export function buildBaseSessionRecord(
  rt: SessionRuntime,
  latest: SessionStoreState,
  speedUnitOverride?: SessionRecord['speedUnit'],
): SessionRecord {
  const now = rt.nowFn();
  const activeSpeakingSec = Number(rt.activeSpeakingCalc.activeSpeakingSec.toFixed(2));
  const userTranscript = latest.turns
    .filter((t) => t.speaker === 'user')
    .map((t) => t.text)
    .filter(Boolean)
    .join(' ');
  const speed = calculateSpeedMetric(
    latest.activeLanguage,
    userTranscript,
    activeSpeakingSec,
    speedUnitOverride,
  );
  const reflexMetrics =
    latest.activeMode === 'reflex' ? buildReflexMetrics(latest.reflexState) : undefined;
  const pronunciationMetrics =
    latest.activeMode === 'pronunciation'
      ? buildPronunciationMetrics(latest.pronunciationState)
      : undefined;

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
    ...(rt.situationId ? { situationId: rt.situationId } : {}),
    ...(rt.twistApplied ? { twistApplied: rt.twistApplied } : {}),
    activeSpeakingSec,
    totalWordCount: speed.tokenCount,
    speedMetric: speed.speedMetric,
    speedUnit: speed.speedUnit,
    fillerCount: 0,
    injectedMistakeIds: rt.injectedMistakes.map((m) => m.id),
    turns: latest.turns,
    ...(latest.activeMode === 'interpret'
      ? { interpretMetrics: buildInterpretMetrics(rt, latest.turns) }
      : {}),
    ...(latest.activeMode === 'drill_432' && latest.drill432State?.rounds.length
      ? { drill432Rounds: latest.drill432State.rounds }
      : {}),
    ...(latest.activeMode === 'debate' && latest.debateConfig
      ? { debateConfig: latest.debateConfig }
      : {}),
    ...(reflexMetrics ? { reflexMetrics } : {}),
    ...(pronunciationMetrics ? { pronunciationMetrics } : {}),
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
