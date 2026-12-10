import { decodeWavPcm16 } from '../core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../core/errors/AppError';
import { stripJaRubyAnnotations } from '../core/languages/JaRubyParser';
import type { CompileCatalogOptions } from '../core/packs/CatalogCompiler';
import type { PlacementRungSpec, PlacementTurnInput } from '../core/scoring/PlacementEvaluator';
import { calculateSpeedMetric } from '../core/scoring/WpmSpmCpmCalculator';
import { scrubObject } from '../core/storage/DiagnosticsScrubber';
import { t } from '../locales';
import type {
  CatalogSituation,
  ExamPack,
  ExamQuestionItem,
  InterpretBilingualPair,
  InterpretMetrics,
  LanguageCode,
  PronunciationMetrics,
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

const META_SLOT_RE = /\[[^[\]/]+\]/;
const VI_BRACKET_CHOICE_RE =
  /\[[^[\]]*(?:\b(?:tên|thành phố|vấn đề|công ty|ngày|giờ|món|địa điểm|cà phê|nhạc|bóng đá|người|việc|lý do)\b|[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ])[^[\]]*\]/i;

/** Returns true when a template string can be expanded into a clean L2 drill sentence without meta slots or Vietnamese choices. */
export function isDrillableTemplatePattern(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  if (META_SLOT_RE.test(trimmed) || VI_BRACKET_CHOICE_RE.test(trimmed)) {
    return false;
  }
  return true;
}

/** Expands bracket choice templates (e.g., `"I [like / need] [two books / three cups]."`) into the first option. */
export function expandBracketTemplate(raw: string): string {
  return raw
    .replace(/\[([^[\]]+)\]/g, (_match, inner: string) => {
      const first = inner.split('/')[0]?.trim() ?? '';
      return first;
    })
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Builds ordered Shadowing sample sentence entries from custom sentences, warmup phrases, starter sentences, cleaned templates, or language defaults. */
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

  if (scenario?.catalogMeta?.starterSentences?.length) {
    const starterEntries = scenario.catalogMeta.starterSentences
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
    if (starterEntries.length > 0) {
      return starterEntries;
    }
  }

  if (scenario?.templates?.length) {
    const templateEntries = scenario.templates
      .filter((tpl) => isDrillableTemplatePattern(tpl.pattern))
      .map((tpl) => expandBracketTemplate(tpl.pattern))
      .filter(Boolean)
      .map((promptText, index) => ({
        index,
        promptText,
        modelCacheTurnId: null,
        userTurnId: null,
        hasModelAudio: false,
        hasUserAudio: false,
      }));
    if (templateEntries.length > 0) {
      return templateEntries;
    }
  }

  const fallbackPrompt =
    language === 'zh'
      ? '你好，很高兴认识你。'
      : language === 'ja'
        ? 'はじめまして、よろしくお{願|ねが}いします。'
        : language === 'ko'
          ? '안녕하세요, 만나서 반갑습니다.'
          : 'Hello, nice to meet you today.';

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

/** Exam titles that are brand names stay as-is; the HSKK levels are localized (`uxShell.examType.*`). */
const EXAM_TYPE_LABELS: Record<ExamPack['examType'], () => string> = {
  toeic_speaking: () => 'TOEIC Speaking',
  ielts_speaking: () => 'IELTS Speaking',
  hskk_basic: () => t('uxShell.examType.hskk_basic'),
  hskk_inter: () => t('uxShell.examType.hskk_inter'),
  hskk_adv: () => t('uxShell.examType.hskk_adv'),
  topik_speaking: () => 'TOPIK Speaking',
  bjt: () => 'BJT Business Japanese',
};

/** Formats a human-readable exam title for Debrief and Exam Control UI (`M1`/`M2`). */
export function formatExamTypeLabel(examType?: ExamPack['examType']): string {
  if (!examType) {
    return t('uxShell.examType.practice');
  }
  return EXAM_TYPE_LABELS[examType]?.() ?? examType;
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

/** Rung timing is fixed; the learner-facing label/hint resolve in the active UI locale (`uxHome.placement.*`). */
const PLACEMENT_RUNG_LIMITS_SEC = [20, 30, 45, 60] as const;

function buildPlacementRungs(): ReadonlyArray<PlacementRungSpec> {
  return PLACEMENT_RUNG_LIMITS_SEC.map((durationLimitSec, idx) => {
    const n = (idx + 1) as 1 | 2 | 3 | 4;
    return {
      rungIndex: n,
      durationLimitSec,
      labelVi: t(`uxHome.placement.rung${n}.label`),
      promptHintVi: t(`uxHome.placement.rung${n}.hint`),
    };
  });
}

/** Creates an active 4-rung (`20s/30s/45s/60s`) Quick Placement session state (`TC-37`). */
export function createInitialPlacementState(language: LanguageCode): PlacementRuntimeState {
  return {
    status: 'active',
    language,
    rungs: buildPlacementRungs(),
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

/** Builds `PronunciationMetrics` from `PronunciationRuntimeState`. */
export function buildPronunciationMetrics(
  state: PronunciationRuntimeState | null,
): PronunciationMetrics | undefined {
  if (!state) {
    return undefined;
  }
  const sentences = state.sentences.map((entry) => ({
    promptText: entry.promptText,
    attempts: state.attemptsByIndex[entry.index] ?? entry.attempts,
    passed: Boolean(state.completedByIndex[entry.index] ?? entry.passed),
    ...(entry.feedbackVi ? { feedbackVi: entry.feedbackVi } : {}),
    ...(entry.avoidedMistakeIds !== undefined
      ? { avoidedMistakeIds: entry.avoidedMistakeIds }
      : {}),
  }));
  return {
    sentences,
    passedCount: sentences.filter((s) => s.passed).length,
    totalSentences: sentences.length,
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
    topicTitle:
      latest.activeScenario?.titleVi ?? rt.examPack?.titleVi ?? t('uxShell.examType.free_topic'),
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
