import { z } from 'zod';
import { createAppError, type LingoErrorCode } from '../errors/AppError';
import {
  BUILTIN_LANGUAGE_CODES,
  FORBIDDEN_RECORD_KEYS,
  isDevOrTestRuntime,
  isSafePackAssetPath,
  isValidSyncEndpointUrl,
  PACK_PATH_RE,
} from './constants';

export {
  BUILTIN_LANGUAGE_CODES,
  FORBIDDEN_RECORD_KEYS,
  isDevOrTestRuntime,
  isSafePackAssetPath,
  isValidSyncEndpointUrl,
  PACK_PATH_RE,
};

// Disable Zod v4 JIT `new Function(...)` compilation so strict CSP (`script-src 'self'`) never blocks parsing.
z.config({ jitless: true });

const PackAssetPathSchema = z
  .string()
  .min(1)
  .refine(isSafePackAssetPath, 'Asset path must start with /packs/ without traversal');

const SafeRecordKeySchema = z
  .string()
  .refine((key) => !FORBIDDEN_RECORD_KEYS.has(key), 'Forbidden prototype key');

function safeRecord<T extends z.ZodTypeAny>(valueSchema: T) {
  return z
    .unknown()
    .superRefine((raw, ctx) => {
      if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
        for (const key of Object.keys(raw)) {
          if (FORBIDDEN_RECORD_KEYS.has(key)) {
            ctx.addIssue({
              code: 'custom',
              path: [key],
              message: 'Forbidden prototype key',
            });
          }
        }
      }
    })
    .pipe(z.record(SafeRecordKeySchema, valueSchema));
}
import type {
  ApiKeyProfile,
  AppSettings,
  BackupExportPayload,
  CatalogPack,
  CatalogSituation,
  CustomScenarioRecord,
  DecisionCalibrationSummary,
  EncryptedVaultEnvelope,
  ExamPack,
  ExamQuestionItem,
  LanguageProfile,
  MistakeEntry,
  PackManifest,
  PhrasebookEntry,
  PronunciationMetrics,
  PronunciationSentenceResult,
  ReflexMetrics,
  RetellKeyPointsCovered,
  ScenarioPack,
  SessionRecord,
  SyncDeltaRequest,
  SyncDeltaResponse,
  SyncEntityEnvelope,
  WordLookupResult,
  WordLookupSense,
} from './types';

export const TrackIdSchema = z.enum(['beginner', 'everyday', 'workplace', 'exam', 'byo']);

export const TrainingModeSchema = z.enum([
  'roleplay',
  'coach',
  'exam_sim',
  'shadowing',
  'placement',
  'diary',
  'drill_432',
  'debate',
  'interpret',
  'reflex',
  'pronunciation',
  'retell',
]);

export const CefrLevelSchema = z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

/** Per-language speaking-journey anchor (`WP-1.5c`). */
export const JourneyAnchorSchema = z.object({
  cefr: CefrLevelSchema,
  anchoredAt: z.number().finite().nonnegative(),
  source: z.enum(['placement', 'checkpoint', 'self']),
});

/** XP frozen onto a saved session (`WP-1.5c`). */
export const SessionXpAwardSchema = z.object({
  speaking: z.number().finite().nonnegative(),
  completion: z.number().finite().nonnegative(),
  mistakes: z.number().finite().nonnegative(),
  rulesVersion: z.number().int().nonnegative(),
});

export const SpeakingDomainIdSchema = z.enum([
  'daily_life',
  'food_shopping',
  'travel_transport',
  'health_emergency',
  'social_friends',
  'study_campus',
  'workplace_meetings',
  'job_interview',
  'business_negotiation',
  'tech_projects',
  'culture_media',
  'society_debate',
]);

export const CorrectionIntensitySchema = z.enum(['gentle', 'balanced', 'strict']);
export const AiPaceStyleSchema = z.enum(['slow_clear', 'natural', 'fast_challenging']);
export const PersonaMoodSchema = z.enum(['friendly', 'busy', 'skeptical']);

export const MistakeCategorySchema = z.enum([
  'ending_sound',
  'tone',
  'pitch_mora',
  'particle',
  'honorifics',
  'grammar_tense',
  'word_choice',
  'fluency_filler',
]);

export const ExamTypeSchema = z.enum([
  'toeic_speaking',
  'ielts_speaking',
  'hskk_basic',
  'hskk_inter',
  'hskk_adv',
  'topik_speaking',
  'bjt',
]);

export const WarmupPhraseSchema = z.object({
  phrase: z.string().min(1),
  phonetics: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  meaningVi: z.string().min(1),
  example: z.string().min(1),
});

export const GuidedTemplateSchema = z.object({
  pattern: z.string().min(1),
  phonetics: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  hintVi: z.string().min(1),
});

/** Zod runtime schema validating `CatalogSituation` entries (`M4-A`). */
export const CatalogSituationSchema: z.ZodType<CatalogSituation> = z.object({
  id: z.string().min(1),
  num: z.number().int().positive(),
  language: z.string().min(1),
  level: CefrLevelSchema,
  nativeLevel: z.string().min(1).optional(),
  domain: SpeakingDomainIdSchema,
  titleVi: z.string().min(1),
  setting: z.string().min(1),
  userRole: z.string().min(1),
  aiRole: z.string().min(1),
  goalVi: z.string().min(1),
  twists: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
  starterSentences: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
  recommendedModes: z.array(TrainingModeSchema).optional(),
  isCustomAi: z.boolean().optional(),
});

/** Zod runtime schema validating `public/packs/catalog/{lang}-catalog.json` arrays (`M4-A`). */
export const CatalogPackSchema: z.ZodType<CatalogPack> = z.array(CatalogSituationSchema);

/** Zod runtime schema validating `ScenarioPack` JSON definitions. */
export const ScenarioPackSchema: z.ZodType<ScenarioPack> = z.object({
  id: z.string().min(1),
  language: z.string().min(1),
  track: TrackIdSchema,
  minBand: z.string().min(1),
  maxBand: z.string().min(1),
  titleVi: z.string().min(1),
  aiPersona: z.string().min(1),
  openingPrompt: z.string().min(1),
  objectiveChecklist: z.array(z.string().min(1)).min(1),
  warmupPhrases: z.array(WarmupPhraseSchema),
  templates: z.array(GuidedTemplateSchema),
  staticHints: z.array(z.string().min(1)),
  catalogMeta: CatalogSituationSchema.nullish().transform((v) => v ?? undefined),
});

export const ExamQuestionItemSchema: z.ZodType<ExamQuestionItem> = z.object({
  qNum: z.number().int().positive(),
  partId: z.string().min(1),
  turnControlMode: z.enum(['locked_timer', 'flexible_ptt']).optional(),
  promptSource: z.enum(['ai_live', 'static_audio', 'text_only']).optional(),
  infoReadingSeconds: z.number().int().nonnegative().optional(),
  sharedPrepGroupId: z.string().min(1).optional(),
  sharedPrepSeconds: z.number().int().nonnegative().optional(),
  prepSeconds: z.number().int().nonnegative(),
  speakSeconds: z.number().int().positive(),
  hasScratchpad: z.boolean(),
  cueCardBullets: z.array(z.string().min(1)).optional(),
  promptText: z.string().min(1),
  imageAssetPath: PackAssetPathSchema.optional(),
  imageAltVi: z.string().min(1).max(240).optional(),
  audioAssetPath: PackAssetPathSchema.optional(),
  infoCard: z
    .object({
      title: z.string().min(1),
      subtitle: z.string().optional(),
      rows: z.array(
        z.object({
          time: z.string().optional(),
          label: z.string().min(1),
          note: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

/** Zod runtime schema validating `ExamPack` JSON definitions. */
export const ExamPackSchema: z.ZodType<ExamPack> = z.object({
  id: z.string().min(1),
  examType: ExamTypeSchema,
  language: z.string().min(1),
  titleVi: z.string().min(1),
  questions: z.array(ExamQuestionItemSchema).min(1),
});

const BoundedCustomExamQuestionSchema: z.ZodType<ExamQuestionItem> = z.object({
  qNum: z.number().int().positive(),
  partId: z.string().min(1).max(64),
  turnControlMode: z.enum(['locked_timer', 'flexible_ptt']).optional(),
  promptSource: z.enum(['ai_live', 'static_audio', 'text_only']).optional(),
  infoReadingSeconds: z.number().int().nonnegative().optional(),
  sharedPrepGroupId: z.string().min(1).max(64).optional(),
  sharedPrepSeconds: z.number().int().nonnegative().optional(),
  prepSeconds: z.number().int().nonnegative(),
  speakSeconds: z.number().int().positive(),
  hasScratchpad: z.boolean(),
  cueCardBullets: z.array(z.string().min(1).max(240)).max(8).optional(),
  promptText: z.string().min(1).max(1200),
  imageAssetPath: PackAssetPathSchema.optional(),
  audioAssetPath: PackAssetPathSchema.optional(),
  infoCard: z
    .object({
      title: z.string().min(1).max(200),
      subtitle: z.string().max(300).optional(),
      rows: z
        .array(
          z.object({
            time: z.string().max(64).optional(),
            label: z.string().min(1).max(200),
            note: z.string().max(200).optional(),
          }),
        )
        .max(12),
    })
    .optional(),
});

/** Bounded `ExamPack` schema for `AppSettings.customExams` (max 8 exams, strictly << 256 KiB total). */
export const BoundedCustomExamPackSchema: z.ZodType<ExamPack> = z.object({
  id: z.string().min(1).max(120),
  examType: ExamTypeSchema,
  language: z.string().min(1).max(32),
  titleVi: z.string().min(1).max(200),
  questions: z.array(BoundedCustomExamQuestionSchema).min(1).max(12),
});

/** Zod runtime schema validating `LanguageProfile` metadata. */
export const LanguageProfileSchema: z.ZodType<LanguageProfile> = z.object({
  code: z
    .string()
    .min(1)
    .refine(
      (val) => val === val.trim() && !/\s/.test(val),
      'Language code must not contain whitespace',
    )
    .refine((val) => !FORBIDDEN_RECORD_KEYS.has(val), 'Forbidden prototype key'),
  nameVi: z.string().min(1),
  bcp47: z.string().min(1),
  speedUnit: z.enum(['wpm', 'spm', 'cpm']),
  phoneticsMode: z.enum(['none', 'pinyin_lazy', 'ruby_ast', 'hangul_rr']),
  defaultVoiceName: z.string().min(1),
  bandOptions: z.array(z.string().min(1)).min(1),
  availableTracks: z.array(TrackIdSchema).min(1),
});

/** Zod runtime schema validating custom `LanguageProfile` entries (rejects built-in & prototype codes). */
export const CustomLanguageProfileSchema: z.ZodType<LanguageProfile> = LanguageProfileSchema.refine(
  (profile) => !BUILTIN_LANGUAGE_CODES.has(profile.code.toLowerCase()),
  'Custom language code cannot overwrite built-in languages',
);

/** Zod runtime schema validating `public/packs/manifest.json`. */
export const PackManifestSchema: z.ZodType<PackManifest> = z.object({
  version: z.number().int().positive(),
  scenarios: z.array(
    z.object({
      id: z.string().min(1),
      language: z.string().min(1),
      track: TrackIdSchema,
      path: PackAssetPathSchema,
      count: z.number().int().nonnegative().optional(),
    }),
  ),
  exams: z.array(
    z.object({
      id: z.string().min(1),
      examType: ExamTypeSchema,
      language: z.string().min(1),
      titleVi: z.string().min(1),
      path: PackAssetPathSchema,
    }),
  ),
  studyPaths: z
    .array(
      z.object({
        id: z.string().min(1),
        language: z.string().min(1),
        titleVi: z.string().min(1),
        path: PackAssetPathSchema,
        lessonCount: z.number().int().positive(),
      }),
    )
    .optional(),
  catalogs: z
    .array(
      z.object({
        id: z.string().min(1),
        language: z.string().min(1),
        path: PackAssetPathSchema,
        count: z.number().int().nonnegative(),
      }),
    )
    .optional(),
});

export const StudyPathLessonSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().positive(),
  titleVi: z.string().min(1),
  goalVi: z.string().min(1),
  track: TrackIdSchema,
  mode: TrainingModeSchema,
  targetBand: z.string().min(1),
  scenarioId: z.string().min(1).optional(),
  situationId: z.string().min(1).optional(),
  examId: z.string().min(1).optional(),
  estimatedMinutes: z.number().int().positive(),
});

export const StudyPathPackSchema = z.object({
  id: z.string().min(1),
  language: z.string().min(1),
  titleVi: z.string().min(1),
  descriptionVi: z.string().min(1),
  lessons: z.array(StudyPathLessonSchema).min(1),
});

/** Zod runtime schema enforcing PBKDF2-SHA-256 (600,000 iterations) + AES-GCM vault envelope. */
export const EncryptedVaultEnvelopeSchema: z.ZodType<EncryptedVaultEnvelope> = z.object({
  version: z.literal(1),
  algorithm: z.literal('PBKDF2-AES-GCM'),
  kdf: z.literal('SHA-256'),
  iterations: z.literal(600_000),
  saltBase64: z.string().min(1),
  ivBase64: z.string().min(1),
  ciphertextBase64: z.string().min(1),
});

/** Zod runtime schema validating `ApiKeyProfile` metadata and decrypted vault entries. */
export const ApiKeyProfileSchema: z.ZodType<ApiKeyProfile> = z.object({
  id: z.string().min(1),
  label: z.string(),
  apiKey: z.string().min(1),
  isActive: z.boolean(),
  discoveredLiveModels: z.array(z.string()),
  discoveredEvalModels: z.array(z.string()),
  discoveredTranslateModels: z.array(z.string()).optional(),
  discoveredDecisionModels: z.array(z.string()).optional(),
  lastError: z.string().optional(),
  updatedAt: z.number(),
});

export const AppSettingsSchema: z.ZodType<AppSettings> = z.object({
  id: z.literal('default'),
  liveModelId: z.string(),
  evaluatorModelId: z.string(),
  translateModelId: z.string(),
  decisionModelId: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  decisionEnabled: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  preferredLanguage: z.string().min(1),
  preferredTrack: TrackIdSchema,
  preferredBand: z.string().min(1),
  micMode: z.enum(['hands_free', 'push_to_talk']),
  a11yTapToTogglePtt: z.boolean(),
  vadSilenceMs: z.union([z.literal(800), z.literal(1200), z.literal(2500)]),
  slowModeRate: z.union([z.literal(0.85), z.literal(1.0)]),
  transcriptLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  theme: z.enum(['system', 'dark', 'light']).optional(),
  voiceByLanguage: safeRecord(z.string()),
  audioQuotaMb: z.number().positive(),
  maxAudioSessions: z.number().int().positive(),
  syncEnabled: z.boolean(),
  syncIncludeApiKeys: z.boolean(),
  syncEndpointUrl: z
    .string()
    .refine((val) => isValidSyncEndpointUrl(val), 'Invalid sync endpoint URL')
    .optional(),
  syncCursor: z.string().nullable().optional(),
  lastSyncedAt: z.number().nullable().optional(),
  studyPathProgress: safeRecord(
    z.object({
      completedLessonIds: z.array(z.string()),
      updatedAt: z.number(),
    }),
  ).optional(),
  customLanguageProfiles: z.array(CustomLanguageProfileSchema).optional(),
  dailySpeakingGoalMinutes: z
    .union([z.literal(5), z.literal(10), z.literal(15), z.literal(20), z.literal(30)])
    .nullish()
    .transform((v) => v ?? undefined),
  completedSituationIds: z
    .array(z.string().min(1))
    .max(5000)
    .nullish()
    .transform((v) => v ?? undefined),
  favoriteSituationIds: z
    .array(z.string().min(1))
    .max(5000)
    .nullish()
    .transform((v) => v ?? undefined),
  customExams: z
    .array(BoundedCustomExamPackSchema)
    .max(8)
    .nullish()
    .transform((v) => v ?? undefined),
  correctionIntensity: CorrectionIntensitySchema.nullish().transform((v) => v ?? undefined),
  aiPaceStyle: AiPaceStyleSchema.nullish().transform((v) => v ?? undefined),
  personaMood: PersonaMoodSchema.nullish().transform((v) => v ?? undefined),
  singleKeyShortcuts: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  transcriptFontScale: z
    .enum(['sm', 'md', 'lg'])
    .nullish()
    .transform((v) => v ?? undefined),
  hapticsEnabled: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  motionPreference: z
    .enum(['system', 'reduce'])
    .nullish()
    .transform((v) => v ?? undefined),
  drillTimeExtension: z
    .union([z.literal(1), z.literal(1.5), z.literal(2)])
    .nullish()
    .transform((v) => v ?? undefined),
  srAnnouncements: z
    .enum(['off', 'short', 'full'])
    .nullish()
    .transform((v) => v ?? undefined),
  confirmEndSession: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  examStrictnessDefault: z
    .enum(['strict', 'practice'])
    .nullish()
    .transform((v) => v ?? undefined),
  correctionLevel: z
    .enum(['none', 'light', 'thorough'])
    .nullish()
    .transform((v) => v ?? undefined),
  celebrationsEnabled: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  weeklyGoalMinutes: z
    .number()
    .int()
    .min(1)
    .max(10_080)
    .nullish()
    .transform((v) => v ?? undefined),
  // Lenient on purpose: a locale a newer client added must not invalidate the whole record.
  uiLanguage: z
    .string()
    .nullish()
    .transform((v) => (v === 'vi' || v === 'en' ? v : undefined)),
  onboarding: z
    .object({
      completedAt: z.number().nonnegative().optional(),
      skippedAt: z.number().nonnegative().optional(),
      trialDoneAt: z.number().nonnegative().optional(),
    })
    .nullish()
    .transform((v) => v ?? undefined),
  speakingJourneyByLanguage: safeRecord(JourneyAnchorSchema)
    .nullish()
    .transform((v) => v ?? undefined),
  updatedAt: z.number(),
});

export const TurnRecordSchema = z.object({
  id: z.string().min(1),
  speaker: z.enum(['user', 'ai']),
  text: z.string(),
  phonetics: z.string().optional(),
  translationVi: z.string().optional(),
  audioCacheTurnId: z.number().int().nonnegative().optional(),
  durationSec: z.number().nonnegative(),
  hasAudioClip: z.boolean(),
  examQuestionNum: z.number().int().positive().optional(),
  targetPromptText: z.string().optional(),
  roundIndex: z.number().int().positive().optional(),
  timestampMs: z.number(),
});

export const EvaluationDimensionScoreSchema = z.object({
  key: z.string().min(1),
  labelVi: z.string().min(1),
  score: z.number(),
  maxScore: z.number().positive(),
});

export const PronunciationSentenceResultSchema: z.ZodType<PronunciationSentenceResult> = z.object({
  promptText: z.string().min(1),
  passed: z.boolean(),
  attempts: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  feedbackVi: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
});

export const RetellKeyPointsCoveredSchema: z.ZodType<RetellKeyPointsCovered> = z.object({
  covered: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  missedPointsVi: z.array(z.string()),
});

export const DecisionCalibrationSummarySchema: z.ZodType<DecisionCalibrationSummary> = z.object({
  modelUsed: z.string().min(1),
  calibratedCefr: CefrLevelSchema,
  cefrConfidence: z.number().min(0).max(1),
  cefrProbabilities: safeRecord(z.number()),
  rubricScores: z.array(
    z.object({
      key: z.string().min(1),
      labelVi: z.string().min(1),
      score: z.number(),
      maxScore: z.number().positive(),
      confidence: z.number().min(0).max(1),
    }),
  ),
  resolvedMistakeIdsConfirmed: z.array(z.string()),
  retellCoveredCount: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  inappropriateBanmalProb: z
    .number()
    .min(0)
    .max(1)
    .nullish()
    .transform((v) => v ?? undefined),
  latencyMs: z
    .number()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  calibrationDivergenceVi: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
});

/**
 * Optional 1-based transcript index (`[n]` in the Evaluator prompt) of the learner turn an item was
 * extracted from (`UX-DBF-19`). Old records and malformed model output parse to `undefined`, which
 * makes the Debrief A/B compare button hide instead of guessing a turn.
 */
const EvaluatorTurnIndexSchema = z
  .number()
  .int()
  .positive()
  .nullish()
  .catch(undefined)
  .transform((v) => v ?? undefined);

export const EvaluationResultSchema = z.object({
  overallBand: z.string().min(1),
  cefrEquivalent: z.string().min(1),
  scaledNumericScore: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  dimensions: z.array(EvaluationDimensionScoreSchema),
  audioPronunciationNotesVi: z.string(),
  contextualFillerCount: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  partialSampleWarning: z.boolean().optional(),
  inappropriateBanmal: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  honorificPenaltyApplied: z
    .boolean()
    .nullish()
    .transform((v) => v ?? undefined),
  upgradeLadder: z.array(
    z.object({
      turnIndex: EvaluatorTurnIndexSchema,
      userSaid: z.string(),
      naturalTargetBand: z.string(),
      plusOneBand: z.string(),
      meaningVi: z
        .string()
        .nullish()
        .transform((v) => v ?? undefined),
      whyBetterVi: z.string(),
    }),
  ),
  extractedMistakes: z.array(
    z.object({
      turnIndex: EvaluatorTurnIndexSchema,
      category: MistakeCategorySchema,
      patternSummary: z.string(),
      userUtterance: z.string(),
      correctedUtterance: z.string(),
      explanationVi: z.string(),
    }),
  ),
  resolvedMistakeIds: z.array(z.string()),
  matchedPhraseIds: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? undefined),
  diaryNaturalRewrite: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  diaryPlusOneRewrite: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
  pronunciationSentenceResults: z
    .array(PronunciationSentenceResultSchema)
    .nullish()
    .transform((v) => v ?? undefined),
  retellKeyPointsCovered: RetellKeyPointsCoveredSchema.nullish().transform((v) => v ?? undefined),
  decisionCalibration: DecisionCalibrationSummarySchema.nullish().transform((v) => v ?? undefined),
  isLocalPlaceholder: z
    .literal(true)
    .nullish()
    .transform((v) => v ?? undefined),
});

export const InterpretBilingualPairSchema = z.object({
  sourceText: z.string(),
  translatedText: z.string(),
  direction: z.enum(['to_target', 'to_vi']),
  latencyMs: z.number().nonnegative().optional(),
});

export const InterpretMetricsSchema = z.object({
  avgLatencyMs: z.number().nonnegative(),
  p95LatencyMs: z.number().nonnegative(),
  peakTpmTokens: z.number().int().nonnegative(),
  rolloverCount: z.number().int().nonnegative(),
  directionSwaps: z.number().int().nonnegative(),
  bilingualPairs: z.array(InterpretBilingualPairSchema),
});

export const Drill432RoundMetricSchema = z.object({
  roundIndex: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  durationLimitSec: z.union([z.literal(180), z.literal(120), z.literal(90)]),
  activeSpeakingSec: z.number().nonnegative(),
  wordCount: z.number().int().nonnegative(),
  speedMetric: z.number().nullable(),
  speedUnit: z.enum(['wpm', 'spm', 'cpm']),
  interRoundTips: z.array(z.string()).optional(),
});

export const DebateSessionConfigSchema = z.object({
  motion: z.string().min(1),
  userStance: z.enum(['pro', 'con']),
});

export const ReflexMetricsSchema: z.ZodType<ReflexMetrics> = z.object({
  turnTimeLimitSec: z.union([z.literal(8), z.literal(12), z.literal(20)]),
  totalTurns: z.number().int().nonnegative(),
  onTimeTurns: z.number().int().nonnegative(),
  avgResponseLatencyMs: z.number().nonnegative(),
});

export const PronunciationMetricsSchema: z.ZodType<PronunciationMetrics> = z.object({
  sentences: z.array(
    z.object({
      promptText: z.string().min(1),
      attempts: z.number().int().nonnegative(),
      passed: z.boolean(),
      feedbackVi: z.string().optional(),
      avoidedMistakeIds: z.array(z.string()).optional(),
    }),
  ),
  passedCount: z.number().int().nonnegative(),
  totalSentences: z.number().int().nonnegative(),
});

export const SessionRecordSchema: z.ZodType<SessionRecord> = z.object({
  id: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
  endedAt: z.number().optional(),
  language: z.string().min(1),
  track: TrackIdSchema,
  mode: TrainingModeSchema,
  targetBand: z.string().min(1),
  modelUsed: z.string(),
  scenarioId: z.string(),
  topicTitle: z.string(),
  examType: ExamTypeSchema.optional(),
  examPartFilter: z.string().optional(),
  reconnectPausedSec: z.number().int().nonnegative().optional(),
  maxRawScore: z.number().optional(),
  activeSpeakingSec: z.number().nonnegative(),
  totalWordCount: z.number().int().nonnegative(),
  speedMetric: z.number().nullable(),
  speedUnit: z.enum(['wpm', 'spm', 'cpm']),
  fillerCount: z.number().int().nonnegative(),
  injectedMistakeIds: z.array(z.string()),
  turns: z.array(TurnRecordSchema),
  evaluation: EvaluationResultSchema.optional(),
  evaluationMode: z.enum(['multimodal_audio', 'text_fallback', 'interpret_summary']).optional(),
  interpretMetrics: InterpretMetricsSchema.optional(),
  drill432Rounds: z.array(Drill432RoundMetricSchema).optional(),
  debateConfig: DebateSessionConfigSchema.optional(),
  situationId: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? undefined),
  twistApplied: z
    .string()
    .min(1)
    .nullish()
    .transform((v) => v ?? undefined),
  reflexMetrics: ReflexMetricsSchema.nullish().transform((v) => v ?? undefined),
  pronunciationMetrics: PronunciationMetricsSchema.nullish().transform((v) => v ?? undefined),
  usedPhraseIds: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? undefined),
  xpAwarded: SessionXpAwardSchema.nullish().transform((v) => v ?? undefined),
});

export const MistakeEntrySchema: z.ZodType<MistakeEntry> = z.object({
  id: z.string().min(1),
  language: z.string().min(1),
  category: MistakeCategorySchema,
  patternSummary: z.string().min(1),
  userUtterance: z.string(),
  correctedUtterance: z.string(),
  explanationVi: z.string(),
  occurrences: z.number().int().nonnegative(),
  resolvedCount: z.number().int().nonnegative(),
  drillCount: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  dueAt: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  intervalDays: z
    .number()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  lastReviewedAt: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  status: z.enum(['open', 'resolved']),
  lastSeenAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
  dismissedAt: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
});

export const PhrasebookEntrySchema: z.ZodType<PhrasebookEntry> = z.object({
  id: z.string().min(1),
  language: z.string().min(1),
  phrase: z.string().min(1),
  phonetics: z.string().optional(),
  meaningVi: z.string().min(1),
  targetBand: z.string(),
  contextNote: z.string().optional(),
  practiceCount: z
    .number()
    .int()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  dueAt: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  intervalDays: z
    .number()
    .nonnegative()
    .nullish()
    .transform((v) => v ?? undefined),
  lastPracticedAt: z
    .number()
    .nullish()
    .transform((v) => v ?? undefined),
  mastery: z
    .enum(['new', 'practicing', 'usable'])
    .nullish()
    .catch(undefined)
    .transform((v) => v ?? undefined),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
});

export const CustomScenarioRecordSchema: z.ZodType<CustomScenarioRecord> = z.object({
  id: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  deletedAt: z.number().nullable().optional(),
  pack: ScenarioPackSchema,
});

/** Zod runtime schema validating `BackupExportPayload` imports & exports (`BR-22`, `BR-23`). */
export const BackupExportPayloadSchema: z.ZodType<BackupExportPayload> = z
  .object({
    schemaVersion: z.literal(1),
    exportedAt: z.number(),
    includeApiKeys: z.boolean(),
    settings: AppSettingsSchema,
    sessions: z.array(SessionRecordSchema),
    mistakes: z.array(MistakeEntrySchema),
    phrasebook: z.array(PhrasebookEntrySchema),
    customScenarios: z.array(CustomScenarioRecordSchema),
    encryptedApiKeys: EncryptedVaultEnvelopeSchema.optional(),
  })
  .superRefine((payload, ctx) => {
    if (!payload.includeApiKeys && payload.encryptedApiKeys !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['encryptedApiKeys'],
        message: 'encryptedApiKeys must be omitted when includeApiKeys is false',
      });
    }
    if (payload.includeApiKeys && payload.encryptedApiKeys === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['encryptedApiKeys'],
        message: 'encryptedApiKeys is required when includeApiKeys is true',
      });
    }
  });

export const SyncEntityTypeSchema = z.enum([
  'settings',
  'sessions',
  'mistakes',
  'phrasebook',
  'customScenarios',
  'encryptedKeyVault',
]);

export const SyncEntityEnvelopeSchema: z.ZodType<SyncEntityEnvelope> = z.object({
  entityType: SyncEntityTypeSchema,
  entityId: z.string().min(1),
  payloadJson: z.string().min(1).max(262_144),
  updatedAt: z.number(),
  serverUpdatedAt: z.number().optional(),
  deletedAt: z.number().nullable().optional(),
});

/** Zod runtime schema validating `POST /api/sync` request payloads (`SPEC-API-01` §2.3). */
export const SyncDeltaRequestSchema: z.ZodType<SyncDeltaRequest> = z.object({
  cursor: z.string().nullable(),
  limit: z.number().int().min(1).max(200).optional(),
  upserts: z.array(SyncEntityEnvelopeSchema).max(100),
});

export const SyncDeltaResponseSchema: z.ZodType<SyncDeltaResponse> = z.object({
  serverTime: z.number(),
  changes: z.array(SyncEntityEnvelopeSchema),
  conflicts: z.array(
    z.object({
      entityType: SyncEntityTypeSchema,
      entityId: z.string().min(1),
      serverRecord: SyncEntityEnvelopeSchema,
    }),
  ),
  appliedCount: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});

const WordLookupSenseSchema: z.ZodType<WordLookupSense> = z
  .object({
    partOfSpeech: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    meaningVi: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    definitionL2: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    example: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
  })
  .transform((sense) => ({
    ...(sense.partOfSpeech ? { partOfSpeech: sense.partOfSpeech } : {}),
    ...(sense.meaningVi ? { meaningVi: sense.meaningVi } : {}),
    ...(sense.definitionL2 ? { definitionL2: sense.definitionL2 } : {}),
    ...(sense.example ? { example: sense.example } : {}),
  }));

/** Zod runtime schema validating transcript `WordLookupResult` payloads. */
export const WordLookupResultSchema: z.ZodType<WordLookupResult> = z
  .object({
    phrase: z.string().min(1),
    phonetics: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v : undefined)),
    meaningVi: z.string().min(1),
    example: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v : undefined)),
    partOfSpeech: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    meaningDetailVi: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    definitionL2: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    senses: z
      .array(WordLookupSenseSchema)
      .nullish()
      .transform((arr) => {
        if (!arr) return undefined;
        const filtered = arr.filter((s) => Boolean(s.meaningVi || s.definitionL2 || s.example));
        return filtered.length > 0 ? filtered : undefined;
      }),
    synonyms: z
      .array(z.string())
      .nullish()
      .transform((arr) => {
        if (!arr) return undefined;
        const filtered = arr.map((s) => s.trim()).filter((s) => s.length > 0);
        return filtered.length > 0 ? filtered : undefined;
      }),
    exampleVi: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
    jlptOrLevel: z
      .string()
      .nullish()
      .transform((v) => (v && v.trim() ? v.trim() : undefined)),
  })
  .transform((val) => ({
    phrase: val.phrase,
    ...(val.phonetics !== undefined ? { phonetics: val.phonetics } : {}),
    meaningVi: val.meaningVi,
    ...(val.example !== undefined ? { example: val.example } : {}),
    ...(val.partOfSpeech !== undefined ? { partOfSpeech: val.partOfSpeech } : {}),
    ...(val.meaningDetailVi !== undefined ? { meaningDetailVi: val.meaningDetailVi } : {}),
    ...(val.definitionL2 !== undefined ? { definitionL2: val.definitionL2 } : {}),
    ...(val.senses !== undefined ? { senses: val.senses } : {}),
    ...(val.synonyms !== undefined ? { synonyms: val.synonyms } : {}),
    ...(val.exampleVi !== undefined ? { exampleVi: val.exampleVi } : {}),
    ...(val.jlptOrLevel !== undefined ? { jlptOrLevel: val.jlptOrLevel } : {}),
  }));

/**
 * Validates unknown input against a Zod schema and throws a standardized `LingoAppError`
 * containing only non-sensitive field path metadata in `safeContext`.
 */
export function parseWithSchema<T>(
  schema: z.ZodType<T>,
  data: unknown,
  errorCode: LingoErrorCode = 'LL-DB-605',
): T {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const firstIssue = result.error.issues[0];
  const firstPath =
    firstIssue && firstIssue.path.length > 0 ? firstIssue.path.map(String).join('.') : 'root';
  throw createAppError(errorCode, {
    safeContext: {
      issueCount: result.error.issues.length,
      firstPath,
    },
  });
}
