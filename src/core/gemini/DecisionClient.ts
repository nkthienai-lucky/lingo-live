import { bytesToBase64, encodePcm16kToWav } from '../audio/wavEncoder';
import { createAppError } from '../errors/AppError';
import type {
  ApiKeyProfile,
  AppSettings,
  CefrLevel,
  DecisionCalibrationSummary,
  ExamPack,
  LanguageCode,
  MistakeEntry,
  PronunciationSentenceResult,
  RetellKeyPointsCovered,
  TrackId,
  TrainingMode,
  TurnRecord,
} from '../storage/types';
import type { SelectedAudioClip } from './RestClient';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const DEFAULT_DECISION_TIMEOUT_MS = 12_000;
const DEFAULT_DECISION_RETRY_DELAY_MS = 800;
const MAX_SESSION_AUDIO_CLIPS = 4;
const MAX_SESSION_AUDIO_BASE64_BYTES = 2_500_000;
const VALID_CEFR_LEVELS: ReadonlyArray<CefrLevel> = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export type DecisionInputBlock =
  { type: 'text'; text: string } | { type: 'audio'; data: string; mime_type: 'audio/wav' };

export type DecisionQuestion =
  | { type: 'noul'; instructions: string }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'score'; instructions: string; criteria: string[] };

export interface DecisionNoulAnswer {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface DecisionChoiceAnswer {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionScoreAnswer {
  type: 'score';
  score: number;
  legend?: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

export type DecisionAnswer = DecisionNoulAnswer | DecisionChoiceAnswer | DecisionScoreAnswer;

export interface CreateDecisionResponse {
  answers: Record<string, DecisionAnswer>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_tokens?: number;
  };
}

export interface RequestDecisionParams {
  apiKey: string;
  modelId: string;
  input: DecisionInputBlock[];
  questions: Record<string, DecisionQuestion>;
  baseUrl?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetchFn?: typeof fetch;
}

export interface RequestDecisionResult {
  answers: Record<string, DecisionAnswer>;
  usage?: CreateDecisionResponse['usage'];
  latencyMs: number;
}

/**
 * Returns the active Decision model ID (e.g. `'gemini-decision-1'`) when enabled
 * and available in settings or the active key profile, otherwise `null`.
 */
export function resolveActiveDecisionModel(
  settings: Pick<AppSettings, 'decisionEnabled' | 'decisionModelId'>,
  profile?: Pick<ApiKeyProfile, 'discoveredDecisionModels'> | null,
): string | null {
  if (settings.decisionEnabled === false) {
    return null;
  }
  const configured = settings.decisionModelId?.trim().replace(/^models\//, '') ?? '';
  if (configured.length > 0) {
    return configured;
  }
  const discovered = profile?.discoveredDecisionModels?.[0]?.trim().replace(/^models\//, '') ?? '';
  return discovered.length > 0 ? discovered : null;
}

/**
 * Encodes up to `maxSamples` (default `192_000` ~= 12s @ 16kHz) of PCM16k audio into
 * a compact base64 WAV input block suitable for `/v1beta/decisions`.
 */
export function buildCompactWavInputBlock(
  pcm16k: Int16Array,
  maxSamples = 192_000,
): DecisionInputBlock {
  const sliced = pcm16k.length > maxSamples ? pcm16k.subarray(0, maxSamples) : pcm16k;
  const wavBytes = encodePcm16kToWav(sliced);
  return {
    type: 'audio',
    data: bytesToBase64(wavBytes),
    mime_type: 'audio/wav',
  };
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function mapDecisionHttpError(status: number) {
  if (status === 401 || status === 403) {
    return createAppError('LL-AUTH-102', { httpStatus: status });
  }
  if (status === 429) {
    return createAppError('LL-EVAL-503', { httpStatus: status });
  }
  if (status === 400 || status === 404) {
    return createAppError('LL-NET-207', { httpStatus: status });
  }
  return createAppError('LL-EVAL-506', { httpStatus: status });
}

/** Sends a structured batch decision request to `POST /v1beta/decisions` (with single 503 retry). */
export async function requestGeminiDecision(
  params: RequestDecisionParams,
): Promise<RequestDecisionResult> {
  const apiKey = params.apiKey.trim();
  const modelId = params.modelId.trim().replace(/^models\//, '');
  if (!apiKey) {
    throw createAppError('LL-AUTH-101');
  }
  if (!modelId) {
    throw createAppError('LL-NET-207');
  }

  const baseUrl = (params.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/v1beta/decisions`;
  const fetchImpl =
    params.fetchFn ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const timeoutMs = params.timeoutMs ?? DEFAULT_DECISION_TIMEOUT_MS;
  const retryDelayMs = params.retryDelayMs ?? DEFAULT_DECISION_RETRY_DELAY_MS;

  const bodyText = JSON.stringify({
    model: modelId,
    input: params.input,
    questions: params.questions,
  });

  const startedAt = Date.now();
  let lastResponse: Response | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: bodyText,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (isAbortError(err)) {
        throw createAppError('LL-NET-204', {
          safeContext: { operation: 'createDecision', timeoutMs },
        });
      }
      throw createAppError('LL-EVAL-506', {
        safeContext: { operation: 'createDecision' },
      });
    } finally {
      clearTimeout(timer);
    }

    lastResponse = response;
    if (response.status === 503 && attempt === 0) {
      await sleepMs(retryDelayMs);
      continue;
    }
    break;
  }

  if (!lastResponse) {
    throw createAppError('LL-EVAL-506');
  }
  if (!lastResponse.ok) {
    throw mapDecisionHttpError(lastResponse.status);
  }

  let json: unknown;
  try {
    json = await lastResponse.json();
  } catch {
    throw createAppError('LL-EVAL-502', {
      safeContext: { operation: 'createDecision', reason: 'invalid_json' },
    });
  }

  if (
    typeof json !== 'object' ||
    json === null ||
    !('answers' in json) ||
    typeof (json as { answers?: unknown }).answers !== 'object' ||
    (json as { answers?: unknown }).answers === null
  ) {
    throw createAppError('LL-EVAL-502', {
      safeContext: { operation: 'createDecision', reason: 'missing_answers' },
    });
  }

  const parsed = json as CreateDecisionResponse;
  return {
    answers: parsed.answers,
    usage: parsed.usage,
    latencyMs: Math.max(0, Date.now() - startedAt),
  };
}

function asNoulAnswer(ans: DecisionAnswer | undefined): DecisionNoulAnswer | null {
  return ans && ans.type === 'noul' && typeof ans.noul === 'number' ? ans : null;
}

function asChoiceAnswer(ans: DecisionAnswer | undefined): DecisionChoiceAnswer | null {
  return ans && ans.type === 'choice' && typeof ans.choice === 'string' ? ans : null;
}

function asScoreAnswer(ans: DecisionAnswer | undefined): DecisionScoreAnswer | null {
  return ans && ans.type === 'score' && typeof ans.score === 'number' ? ans : null;
}

function clampScore(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function normalizeCefr(raw: string | undefined): CefrLevel {
  const upper = raw?.trim().toUpperCase();
  return VALID_CEFR_LEVELS.includes(upper as CefrLevel) ? (upper as CefrLevel) : 'B1';
}

const CEFR_CRITERIA: Record<CefrLevel, string> = {
  A0: 'Fragmented single words, severe breakdowns, cannot sustain basic phrases.',
  A1: 'Short memorized everyday phrases, frequent pauses, basic pronunciation errors.',
  A2: 'Simple connected everyday sentences about routine topics with noticeable hesitation.',
  B1: 'Clear connected speech handling everyday and workplace situations with minor errors.',
  B2: 'Fluent, varied structures, effective reasoning and clear pronunciation under nuance.',
  C1: 'Natural near-native pace, precise register/idioms, nuanced articulation and minimal errors.',
  C2: 'Near-native mastery, effortless idiomatic precision, nuanced pragmatics/keigo/register, zero systematic breakdown.',
};

export interface TurnPronunciationDecisionResult {
  passed: boolean;
  passProb: number;
  confidence: number;
  scoreOutOf4: number;
  avoidedMistakeIds: string[];
  latencyMs: number;
}

function getLanguagePronunciationFocus(language: LanguageCode): string {
  const norm = language.trim().toLowerCase();
  if (norm === 'zh') {
    return 'Focus on Mandarin tone contours (1st–4th tones, neutral tone) and Tone-3 sandhi transitions.';
  }
  if (norm === 'ja') {
    return 'Focus on Japanese mora timing (long vowels, geminate sokuon っ, moraic nasal ん) and pitch accent.';
  }
  if (norm === 'ko') {
    return 'Focus on Korean batchim assimilation/liaison and tense vs. aspirated vs. plain stop contrasts.';
  }
  if (norm === 'en') {
    return 'Focus on English final consonant clusters (-s/-ed endings), word stress, and rhythm.';
  }
  return `Focus on accurate ${language} pronunciation, stress/tone clarity, and natural rhythm.`;
}

/**
 * Workflow A: Instant Stage evaluation of one spoken pronunciation drill turn
 * returning calibrated pass/fail probability, 0..4 clarity score, and mistake avoidance.
 */
export async function evaluateTurnPronunciationDecision(params: {
  apiKey: string;
  modelId: string;
  language: LanguageCode;
  targetBand: string;
  targetSentence: string;
  userTranscript: string;
  pcm16k?: Int16Array;
  targetMistakes?: Array<Pick<MistakeEntry, 'id' | 'patternSummary'>>;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<TurnPronunciationDecisionResult> {
  const mistakes = (params.targetMistakes ?? []).slice(0, 3);
  const languageFocus = getLanguagePronunciationFocus(params.language);
  const input: DecisionInputBlock[] = [
    {
      type: 'text',
      text: [
        `Target Language: ${params.language}`,
        `Target Band: ${params.targetBand}`,
        `Pronunciation Criteria: ${languageFocus}`,
        `Expected Target Sentence: ${params.targetSentence}`,
        `Learner ASR Transcript: ${params.userTranscript || '(audio only)'}`,
        '',
      ].join('\n'),
    },
  ];
  if (params.pcm16k && params.pcm16k.length > 0) {
    input.push(buildCompactWavInputBlock(params.pcm16k));
  }

  const questions: Record<string, DecisionQuestion> = {
    pronunciation_pass: {
      type: 'noul',
      instructions: `Did the learner pronounce and deliver the Expected Target Sentence clearly and accurately enough to pass at the Target Band? ${languageFocus}`,
    },
    clarity_score: {
      type: 'score',
      instructions: `Rate pronunciation clarity, stress/tone accuracy, and rhythm from 0 to 4. ${languageFocus}`,
      criteria: [
        'Unintelligible or completely off-target sentence',
        'Heavy pronunciation or word errors making meaning unclear',
        'Understandable but clear accent, tone, or rhythm errors remain',
        'Mostly clear, accurate wording and natural phrasing',
        'Clear, accurate pronunciation and natural rhythm',
      ],
    },
  };

  mistakes.forEach((m, idx) => {
    questions[`mistake_avoided_${idx}`] = {
      type: 'noul',
      instructions: `In this spoken attempt, did the learner avoid repeating this tracked error pattern: "${m.patternSummary}"?`,
    };
  });

  const res = await requestGeminiDecision({
    apiKey: params.apiKey,
    modelId: params.modelId,
    input,
    questions,
    baseUrl: params.baseUrl,
    fetchFn: params.fetchFn,
  });

  const passAns = asNoulAnswer(res.answers.pronunciation_pass);
  const scoreAns = asScoreAnswer(res.answers.clarity_score);
  const passProb = passAns ? clampScore(passAns.noul, 0, 1) : 0;
  const confidence = passAns ? clampScore(passAns.confidence, 0, 1) : 0;
  const scoreOutOf4 = scoreAns ? Math.round(clampScore(scoreAns.score, 0, 4) * 10) / 10 : 0;

  const avoidedMistakeIds: string[] = [];
  mistakes.forEach((m, idx) => {
    const ans = asNoulAnswer(res.answers[`mistake_avoided_${idx}`]);
    if (ans && ans.noul >= 0.78 && ans.confidence >= 0.78) {
      avoidedMistakeIds.push(m.id);
    }
  });

  return {
    passed: passProb >= 0.72,
    passProb,
    confidence,
    scoreOutOf4,
    avoidedMistakeIds,
    latencyMs: res.latencyMs,
  };
}

export interface LiveObjectivesDecisionResult {
  completedIndices: Array<{ index: number; confidence: number }>;
  latencyMs: number;
}

/**
 * Workflow B: Evaluates unchecked scenario `objectiveChecklist` items against recent turns
 * so completed objectives auto-tick cleanly during live conversation.
 */
export async function evaluateLiveObjectivesDecision(params: {
  apiKey: string;
  modelId: string;
  language: LanguageCode;
  scenarioTitle: string;
  objectives: Array<{ index: number; text: string }>;
  recentTurns: TurnRecord[];
  baseUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<LiveObjectivesDecisionResult> {
  const targetObjectives = params.objectives.slice(0, 6);
  const recentTranscript = params.recentTurns
    .slice(-16)
    .map((t) => `${t.speaker === 'user' ? 'Learner' : 'AI'}: ${t.text}`)
    .join('\n');

  if (targetObjectives.length === 0 || !recentTranscript.trim()) {
    return { completedIndices: [], latencyMs: 0 };
  }

  const questions: Record<string, DecisionQuestion> = {};
  for (const item of targetObjectives) {
    questions[`obj_${item.index}`] = {
      type: 'noul',
      instructions: `Based strictly on the Learner lines in the conversation transcript, has the learner clearly accomplished this scenario objective: "${item.text}"?`,
    };
  }

  const res = await requestGeminiDecision({
    apiKey: params.apiKey,
    modelId: params.modelId,
    input: [
      {
        type: 'text',
        text: `Language: ${params.language}\nScenario: ${params.scenarioTitle}\n\nRecent Conversation:\n${recentTranscript}`,
      },
    ],
    questions,
    baseUrl: params.baseUrl,
    fetchFn: params.fetchFn,
  });

  const completedIndices: Array<{ index: number; confidence: number }> = [];
  for (const item of targetObjectives) {
    const ans = asNoulAnswer(res.answers[`obj_${item.index}`]);
    if (ans && ans.noul >= 0.78 && ans.confidence >= 0.78) {
      completedIndices.push({ index: item.index, confidence: ans.confidence });
    }
  }

  return {
    completedIndices,
    latencyMs: res.latencyMs,
  };
}

interface RubricQuestionSpec {
  key: string;
  labelVi: string;
  scaleMax: number;
  instructions: string;
  criteria: string[];
}

function getRubricSpecs(examType?: ExamPack['examType']): RubricQuestionSpec[] {
  if (examType === 'ielts_speaking') {
    const ieltsCriteria = [
      '0 Non-attempt',
      '1 Minimal isolated words',
      '2 Isolated words only',
      '3 Extremely limited',
      '4 Basic communication',
      '5 Modest control',
      '6 Competent effective speech',
      '7 Good fluent varied control',
      '8 Very good native-like nuance',
      '9 Expert full operational command',
    ];
    return [
      {
        key: 'FC',
        labelVi: 'Trôi chảy & Mạch lạc',
        scaleMax: 9,
        instructions: 'Score IELTS Speaking Fluency and Coherence (0 to 9).',
        criteria: ieltsCriteria,
      },
      {
        key: 'LR',
        labelVi: 'Vốn từ vựng',
        scaleMax: 9,
        instructions: 'Score IELTS Speaking Lexical Resource (0 to 9).',
        criteria: ieltsCriteria,
      },
      {
        key: 'GRA',
        labelVi: 'Ngữ pháp & Độ chính xác',
        scaleMax: 9,
        instructions: 'Score IELTS Speaking Grammatical Range and Accuracy (0 to 9).',
        criteria: ieltsCriteria,
      },
      {
        key: 'PR',
        labelVi: 'Phát âm',
        scaleMax: 9,
        instructions:
          'Score IELTS Speaking Pronunciation from the speech audio/transcript (0 to 9).',
        criteria: ieltsCriteria,
      },
    ];
  }

  if (examType === 'topik_speaking') {
    const topikCriteria = [
      'Level 0 No response',
      'Level 1 Very basic isolated words',
      'Level 2 Simple survival sentences',
      'Level 3 Everyday routine accuracy',
      'Level 4 Connected formal control',
      'Level 5-6 Fluent natural high-register Korean',
    ];
    return [
      {
        key: 'honorifics_register',
        labelVi: 'Kính ngữ (높임말)',
        scaleMax: 50,
        instructions: 'Rate TOPIK honorifics and register consistency (0 to 5).',
        criteria: topikCriteria,
      },
      {
        key: 'grammar_particles',
        labelVi: 'Ngữ pháp & Tiểu từ',
        scaleMax: 50,
        instructions: 'Rate Korean grammar and particle accuracy (0 to 5).',
        criteria: topikCriteria,
      },
      {
        key: 'pronunciation_batchim',
        labelVi: 'Phát âm & Batchim',
        scaleMax: 50,
        instructions: 'Rate Korean pronunciation and batchim clarity (0 to 5).',
        criteria: topikCriteria,
      },
      {
        key: 'fluency_task',
        labelVi: 'Trôi chảy & Hoàn thành yêu cầu',
        scaleMax: 50,
        instructions: 'Rate TOPIK task completion and fluency (0 to 5).',
        criteria: topikCriteria,
      },
    ];
  }

  if (examType === 'bjt') {
    const bjtCriteria = [
      '0 No Japanese',
      '1 J5 Beginner fragments',
      '2 J4 Basic phrases',
      '3 J3 Clear everyday Japanese',
      '4 J2 Solid business communication',
      '5 J1+ Fluent Keigo mastery',
    ];
    return [
      {
        key: 'keigo_accuracy',
        labelVi: 'Kính ngữ (Keigo)',
        scaleMax: 200,
        instructions: 'Rate Business Japanese Keigo accuracy (0 to 5).',
        criteria: bjtCriteria,
      },
      {
        key: 'business_appropriateness',
        labelVi: 'Phù hợp bối cảnh công sở',
        scaleMax: 200,
        instructions: 'Rate business tone and situational appropriateness (0 to 5).',
        criteria: bjtCriteria,
      },
      {
        key: 'fluency',
        labelVi: 'Trôi chảy & Phản xạ',
        scaleMax: 200,
        instructions: 'Rate conversational fluency and responsiveness (0 to 5).',
        criteria: bjtCriteria,
      },
      {
        key: 'pronunciation',
        labelVi: 'Phát âm & Nhịp Mora',
        scaleMax: 200,
        instructions: 'Rate Japanese mora rhythm and pitch articulation (0 to 5).',
        criteria: bjtCriteria,
      },
    ];
  }

  const maxScore = examType?.startsWith('hskk') ? 100 : 10;
  const generalCriteria = [
    '0 No intelligible speech',
    '1 Severely limited phrases',
    '2 Basic communication with frequent errors',
    '3 Clear, accurate, appropriate level',
    '4 Fluent, natural, expressive mastery',
  ];
  return [
    {
      key: 'fluency',
      labelVi: 'Trôi chảy & Phản xạ',
      scaleMax: maxScore,
      instructions: 'Rate speaking fluency, pacing, and responsiveness from 0 to 4.',
      criteria: generalCriteria,
    },
    {
      key: 'pronunciation',
      labelVi: 'Phát âm & Ngữ điệu',
      scaleMax: maxScore,
      instructions:
        'Rate pronunciation clarity, intonation/tones, and intelligibility from 0 to 4.',
      criteria: generalCriteria,
    },
    {
      key: 'grammar_vocab',
      labelVi: 'Ngữ pháp & Từ vựng',
      scaleMax: maxScore,
      instructions: 'Rate lexical choice and grammatical accuracy from 0 to 4.',
      criteria: generalCriteria,
    },
    {
      key: 'task_completion',
      labelVi: 'Hoàn thành nhiệm vụ',
      scaleMax: maxScore,
      instructions: 'Rate completeness and appropriateness for the speaking goal from 0 to 4.',
      criteria: generalCriteria,
    },
  ];
}

export interface SessionDecisionEvaluationOutput {
  calibration: DecisionCalibrationSummary;
  resolvedMistakeIds: string[];
  inappropriateBanmal?: boolean;
  pronunciationResults?: PronunciationSentenceResult[];
  retellKeyPointsCovered?: RetellKeyPointsCovered;
}

/**
 * Workflow C: Parallel multimodal session calibrator producing calibrated CEFR probabilities,
 * linear rubric scores, TOPIK banmal guard, BR-19 mistake resolution, and retell/pronunciation checks.
 */
export async function evaluateSessionDecisionRubric(params: {
  apiKey: string;
  modelId: string;
  language: LanguageCode;
  track: TrackId;
  targetBand: string;
  mode: TrainingMode;
  examType?: ExamPack['examType'];
  turns: TurnRecord[];
  clips?: SelectedAudioClip[];
  injectedMistakes?: Array<Pick<MistakeEntry, 'id' | 'patternSummary'>>;
  pronunciationSentences?: string[];
  retellKeyPoints?: string[];
  baseUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<SessionDecisionEvaluationOutput> {
  const transcriptText = params.turns
    .slice(-20)
    .map((t) => `${t.speaker === 'user' ? 'Learner' : 'AI'}: ${t.text}`)
    .join('\n');

  const input: DecisionInputBlock[] = [
    {
      type: 'text',
      text: [
        `Language: ${params.language} | Track: ${params.track} | Target Band: ${params.targetBand} | Mode: ${params.mode}`,
        params.examType ? `Exam Rubric: ${params.examType}` : '',
        'Conversation Transcript:',
        transcriptText || '(no transcript; inspect audio)',
        '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  let audioBytesUsed = 0;
  for (const clip of (params.clips ?? []).slice(0, MAX_SESSION_AUDIO_CLIPS)) {
    if (
      !clip.wavBase64 ||
      audioBytesUsed + clip.wavBase64.length > MAX_SESSION_AUDIO_BASE64_BYTES
    ) {
      continue;
    }
    audioBytesUsed += clip.wavBase64.length;
    input.push({
      type: 'audio',
      data: clip.wavBase64,
      mime_type: 'audio/wav',
    });
  }

  const questions: Record<string, DecisionQuestion> = {
    cefr_level: {
      type: 'choice',
      instructions:
        'Classify the learner overall spoken proficiency level across the session (audio + transcript).',
      criteria: CEFR_CRITERIA,
    },
  };

  const rubricSpecs = getRubricSpecs(params.examType);
  for (const spec of rubricSpecs) {
    questions[`rubric_${spec.key}`] = {
      type: 'score',
      instructions: spec.instructions,
      criteria: spec.criteria,
    };
  }

  if (params.examType === 'topik_speaking') {
    questions.inappropriate_banmal = {
      type: 'noul',
      instructions:
        'Did the learner inappropriately use casual informal 반말 instead of polite formal Korean honorifics (높임말) in formal TOPIK exam answers?',
    };
  }

  const mistakes = (params.injectedMistakes ?? []).slice(0, 5);
  mistakes.forEach((m, idx) => {
    questions[`mistake_resolved_${idx}`] = {
      type: 'noul',
      instructions: `Based on the Learner utterances, did the learner actively and accurately use the corrected form without repeating the old error pattern "${m.patternSummary}"?`,
    };
  });

  const retellPoints = params.mode === 'retell' ? (params.retellKeyPoints ?? []).slice(0, 6) : [];
  retellPoints.forEach((pt, idx) => {
    questions[`retell_kp_${idx}`] = {
      type: 'noul',
      instructions: `Did the learner clearly cover this key story point in their retelling: "${pt}"?`,
    };
  });

  const pronSentences =
    params.mode === 'pronunciation' ? (params.pronunciationSentences ?? []).slice(0, 8) : [];
  pronSentences.forEach((sentence, idx) => {
    questions[`pron_sent_${idx}`] = {
      type: 'noul',
      instructions: `Did the learner pronounce this target sentence accurately and intelligibly: "${sentence}"?`,
    };
  });

  const res = await requestGeminiDecision({
    apiKey: params.apiKey,
    modelId: params.modelId,
    input,
    questions,
    baseUrl: params.baseUrl,
    fetchFn: params.fetchFn,
  });

  const cefrAns = asChoiceAnswer(res.answers.cefr_level);
  const calibratedCefr = normalizeCefr(cefrAns?.choice);
  const cefrConfidence = cefrAns ? clampScore(cefrAns.confidence, 0, 1) : 0.5;
  const cefrProbabilities: Record<string, number> = {};
  if (cefrAns?.probabilities) {
    for (const [lvl, prob] of Object.entries(cefrAns.probabilities)) {
      if (typeof prob === 'number' && Number.isFinite(prob)) {
        cefrProbabilities[lvl] = prob;
      }
    }
  }

  const rubricScores = rubricSpecs.map((spec) => {
    const ans = asScoreAnswer(res.answers[`rubric_${spec.key}`]);
    const levelMax = Math.max(1, spec.criteria.length - 1);
    const rawLevel = ans ? clampScore(ans.score, 0, levelMax) : 0;
    const scaled = Number(((rawLevel / levelMax) * spec.scaleMax).toFixed(1));
    return {
      key: spec.key,
      labelVi: spec.labelVi,
      score: Math.min(spec.scaleMax, scaled),
      maxScore: spec.scaleMax,
      confidence: ans ? clampScore(ans.confidence, 0, 1) : 0,
    };
  });

  const resolvedMistakeIds: string[] = [];
  mistakes.forEach((m, idx) => {
    const ans = asNoulAnswer(res.answers[`mistake_resolved_${idx}`]);
    if (ans && ans.noul >= 0.8 && ans.confidence >= 0.8) {
      resolvedMistakeIds.push(m.id);
    }
  });

  let inappropriateBanmal: boolean | undefined;
  let inappropriateBanmalProb: number | undefined;
  if (params.examType === 'topik_speaking') {
    const banmalAns = asNoulAnswer(res.answers.inappropriate_banmal);
    if (banmalAns) {
      inappropriateBanmalProb = clampScore(banmalAns.noul, 0, 1);
      inappropriateBanmal = banmalAns.noul >= 0.72;
    }
  }

  let retellKeyPointsCovered: RetellKeyPointsCovered | undefined;
  let retellCoveredCount: number | undefined;
  if (retellPoints.length > 0) {
    let covered = 0;
    const missedPointsVi: string[] = [];
    retellPoints.forEach((pt, idx) => {
      const ans = asNoulAnswer(res.answers[`retell_kp_${idx}`]);
      if (ans && ans.noul >= 0.75) {
        covered += 1;
      } else {
        missedPointsVi.push(pt);
      }
    });
    retellCoveredCount = covered;
    retellKeyPointsCovered = {
      covered,
      total: retellPoints.length,
      missedPointsVi,
    };
  }

  let pronunciationResults: PronunciationSentenceResult[] | undefined;
  if (pronSentences.length > 0) {
    pronunciationResults = pronSentences.map((promptText, idx) => {
      const ans = asNoulAnswer(res.answers[`pron_sent_${idx}`]);
      const prob = ans ? clampScore(ans.noul, 0, 1) : 0;
      return {
        promptText,
        passed: prob >= 0.72,
      };
    });
  }

  return {
    calibration: {
      modelUsed: params.modelId,
      calibratedCefr,
      cefrConfidence,
      cefrProbabilities,
      rubricScores,
      resolvedMistakeIdsConfirmed: resolvedMistakeIds,
      ...(retellCoveredCount !== undefined ? { retellCoveredCount } : {}),
      ...(inappropriateBanmalProb !== undefined ? { inappropriateBanmalProb } : {}),
      latencyMs: res.latencyMs,
    },
    resolvedMistakeIds,
    ...(inappropriateBanmal !== undefined ? { inappropriateBanmal } : {}),
    ...(pronunciationResults ? { pronunciationResults } : {}),
    ...(retellKeyPointsCovered ? { retellKeyPointsCovered } : {}),
  };
}

export interface PlacementDecisionResult {
  cefr: CefrLevel;
  confidence: number;
  probabilities: Record<string, number>;
  intelligible: boolean;
  latencyMs: number;
}

/**
 * Workflow D: Calibrated Quick Placement classifier evaluating up to 2 placement audio clips
 * + transcripts into `A0..C2` probabilities.
 */
export async function evaluatePlacementDecision(params: {
  apiKey: string;
  modelId: string;
  language: LanguageCode;
  turns: Array<{
    rungLevel: string;
    promptText: string;
    transcript: string;
    activeSpeakingSec: number;
  }>;
  clips?: SelectedAudioClip[];
  baseUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<PlacementDecisionResult> {
  const turnSummary = params.turns
    .map(
      (t, idx) =>
        `Rung ${idx + 1} (${t.rungLevel}, ${t.activeSpeakingSec}s): Prompt="${t.promptText}" | Learner="${t.transcript || '(audio only)'}"`,
    )
    .join('\n');

  const input: DecisionInputBlock[] = [
    {
      type: 'text',
      text: `Language: ${params.language}\nQuick Placement Samples:\n${turnSummary}\n`,
    },
  ];
  for (const clip of (params.clips ?? []).slice(0, 2)) {
    if (clip.wavBase64) {
      input.push({
        type: 'audio',
        data: clip.wavBase64,
        mime_type: 'audio/wav',
      });
    }
  }

  const res = await requestGeminiDecision({
    apiKey: params.apiKey,
    modelId: params.modelId,
    input,
    questions: {
      cefr_level: {
        type: 'choice',
        instructions: 'Classify the learner speaking CEFR proficiency level from these responses.',
        criteria: CEFR_CRITERIA,
      },
      intelligible_speech: {
        type: 'noul',
        instructions:
          'Did the learner produce intelligible, meaningful spoken responses in the target language?',
      },
    },
    baseUrl: params.baseUrl,
    fetchFn: params.fetchFn,
  });

  const cefrAns = asChoiceAnswer(res.answers.cefr_level);
  const intellAns = asNoulAnswer(res.answers.intelligible_speech);
  const probabilities: Record<string, number> = {};
  if (cefrAns?.probabilities) {
    for (const [k, v] of Object.entries(cefrAns.probabilities)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        probabilities[k] = v;
      }
    }
  }

  return {
    cefr: normalizeCefr(cefrAns?.choice),
    confidence: cefrAns ? clampScore(cefrAns.confidence, 0, 1) : 0.5,
    probabilities,
    intelligible: intellAns ? intellAns.noul >= 0.5 : true,
    latencyMs: res.latencyMs,
  };
}
