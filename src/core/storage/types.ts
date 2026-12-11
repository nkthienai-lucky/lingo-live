/** Supported target language codes (`en`, `zh`, `ja`, `ko`, or custom pack code). */
export type LanguageCode = 'en' | 'zh' | 'ja' | 'ko' | string;

/** Curriculum track identifiers across all training flows. */
export type TrackId = 'beginner' | 'everyday' | 'workplace' | 'exam' | 'byo';

/** Tab identifiers for `LibraryScreen` deep-linking. */
export type LibraryTabId = 'mistakes' | 'phrasebook' | 'progress' | 'history';

/** Signed-in Google profile metadata returned by `/api/auth/me`. */
export interface GoogleAuthUser {
  id: string;
  email: string;
  name: string;
}

/** Server-backed Google OAuth readiness & authentication status. */
export type GoogleAuthStatus = 'unknown' | 'unconfigured' | 'signed_out' | 'signed_in';

/** Supported live and structured practice training modes (`M1`–`M4`). */
export type TrainingMode =
  | 'roleplay'
  | 'coach'
  | 'exam_sim'
  | 'shadowing'
  | 'placement'
  | 'diary'
  | 'drill_432'
  | 'debate'
  | 'interpret'
  | 'reflex'
  | 'pronunciation'
  | 'retell';

/** CEFR speaking proficiency levels (`A0..C2`) used alongside language-native catalog levels (`HSK 1..9`, `N5..N1+`, `TOPIK 1..6`). */
export type CefrLevel = 'A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

/** Where a per-language speaking-journey anchor came from (`WP-1.5c`); `checkpoint` > `placement` > `self`. */
export type JourneySource = 'placement' | 'checkpoint' | 'self';

/** Per-language speaking-journey anchor: current stage CEFR and the instant the stage started (`WP-1.5c`). */
export interface JourneyAnchor {
  cefr: CefrLevel;
  anchoredAt: number;
  source: JourneySource;
}

/** XP frozen onto a `SessionRecord` when it is saved so later rule changes never re-score it (`WP-1.5c`). */
export interface SessionXpAward {
  speaking: number;
  completion: number;
  mistakes: number;
  rulesVersion: number;
}

/** Canonical 12 real-world communication domains in the M4 speaking catalog. */
export type SpeakingDomainId =
  | 'daily_life'
  | 'food_shopping'
  | 'travel_transport'
  | 'health_emergency'
  | 'social_friends'
  | 'study_campus'
  | 'workplace_meetings'
  | 'job_interview'
  | 'business_negotiation'
  | 'tech_projects'
  | 'culture_media'
  | 'society_debate';

/** AI partner correction intensity preference (`M4-B`). */
export type CorrectionIntensity = 'gentle' | 'balanced' | 'strict';

/** AI partner speaking pace style preference (`M4-B`). */
export type AiPaceStyle = 'slow_clear' | 'natural' | 'fast_challenging';

/** AI partner mood/personality variant (`M4-A` / `M4-B`). */
export type PersonaMood = 'friendly' | 'busy' | 'skeptical';

/** Level-indexed speaking situation stored in `public/packs/catalog/{lang}-catalog.json` (`M4-A`). */
export interface CatalogSituation {
  id: string;
  num: number;
  language: LanguageCode;
  level: CefrLevel;
  /** Native level key when distinct from CEFR (e.g., `HSK 1..HSK 7-9`, `N5..N1+`, `TOPIK 1..6`). */
  nativeLevel?: string;
  domain: SpeakingDomainId;
  titleVi: string;
  setting: string;
  userRole: string;
  aiRole: string;
  goalVi: string;
  twists: [string, string, string];
  starterSentences: [string, string, string];
  recommendedModes?: TrainingMode[];
  isCustomAi?: boolean;
}

/** Array of `CatalogSituation` entries loaded from a language's catalog JSON file. */
export type CatalogPack = CatalogSituation[];

/** AI-generated custom exam pack stored in `AppSettings.customExams`. */
export type CustomExamPack = ExamPack;

/** Canonical mistake taxonomy categories used by Evaluator and Mistake Bank. */
export type MistakeCategory =
  | 'ending_sound'
  | 'tone'
  | 'pitch_mora'
  | 'particle'
  | 'honorifics'
  | 'grammar_tense'
  | 'word_choice'
  | 'fluency_filler';

/** Transcript text size preference (`UX-XC-22`). */
export type TranscriptFontScale = 'sm' | 'md' | 'lg';
/** Reduced-motion override: follow the OS or always reduce (`UX-XC-24`). */
export type MotionPreference = 'system' | 'reduce';
/** Screen-reader announcement verbosity during a session. */
export type SrAnnouncementLevel = 'off' | 'short' | 'full';
/** Default exam rigor: `strict` mimics the real exam, `practice` allows aids. */
export type ExamStrictness = 'strict' | 'practice';
/** How much inline correction the learner wants (distinct from AI-partner `CorrectionIntensity`). */
export type CorrectionLevel = 'none' | 'light' | 'thorough';
/** Time multiplier for timed drills (accessibility extension). */
export type DrillTimeExtension = 1 | 1.5 | 2;

/** First-run onboarding milestones (epoch ms), all optional. */
export interface OnboardingProgress {
  completedAt?: number;
  skippedAt?: number;
  trialDoneAt?: number;
}

/** Stored Gemini BYOK key profile metadata (and wrapped cipher on Web). */
export interface ApiKeyProfile {
  id: string;
  label: string;
  apiKey: string;
  isActive: boolean;
  discoveredLiveModels: string[];
  discoveredEvalModels: string[];
  discoveredTranslateModels?: string[];
  discoveredDecisionModels?: string[];
  lastError?: string;
  updatedAt: number;
}

/** Local-first user configuration stored in `settings` (`id = 'default'`). */
/** UI languages the app ships (`src/locales`). */
export type UiLanguage = 'vi' | 'en';

export interface AppSettings {
  id: 'default';
  liveModelId: string;
  evaluatorModelId: string;
  translateModelId: string;
  decisionModelId?: string;
  decisionEnabled?: boolean;
  preferredLanguage: LanguageCode;
  preferredTrack: TrackId;
  preferredBand: string;
  micMode: 'hands_free' | 'push_to_talk';
  a11yTapToTogglePtt: boolean;
  vadSilenceMs: 800 | 1200 | 2500;
  slowModeRate: 0.85 | 1.0;
  transcriptLevel: 0 | 1 | 2 | 3;
  theme?: 'system' | 'dark' | 'light';
  voiceByLanguage: Record<LanguageCode, string>;
  audioQuotaMb: number;
  maxAudioSessions: number;
  syncEnabled: boolean;
  syncIncludeApiKeys: boolean;
  syncEndpointUrl?: string;
  syncCursor?: string | null;
  lastSyncedAt?: number | null;
  studyPathProgress?: Record<string, { completedLessonIds: string[]; updatedAt: number }>;
  customLanguageProfiles?: LanguageProfile[];
  dailySpeakingGoalMinutes?: 5 | 10 | 15 | 20 | 30;
  completedSituationIds?: string[];
  favoriteSituationIds?: string[];
  customExams?: ExamPack[];
  correctionIntensity?: CorrectionIntensity;
  aiPaceStyle?: AiPaceStyle;
  personaMood?: PersonaMood;
  /**
   * UX v2 preferences (`WP-1.0`): all optional so older records/backups stay valid; read them
   * through `resolveUxSettings()` which applies `UX_V2_SETTINGS_DEFAULTS`.
   */
  singleKeyShortcuts?: boolean;
  transcriptFontScale?: TranscriptFontScale;
  hapticsEnabled?: boolean;
  motionPreference?: MotionPreference;
  drillTimeExtension?: DrillTimeExtension;
  srAnnouncements?: SrAnnouncementLevel;
  confirmEndSession?: boolean;
  examStrictnessDefault?: ExamStrictness;
  correctionLevel?: CorrectionLevel;
  celebrationsEnabled?: boolean;
  weeklyGoalMinutes?: number;
  onboarding?: OnboardingProgress;
  /**
   * UI language (`WP-3.9`, `UX-XC-20`): optional so older records/backups stay valid; absent means
   * `vi`. Unknown values from a newer client are dropped on parse. Not part of `UX_V2_SETTINGS_DEFAULTS`.
   */
  uiLanguage?: UiLanguage;
  /**
   * Per-language journey anchors (`WP-1.5c`). Optional: older clients/backups omit it and
   * sync/restore merges it monotonically via `mergeJourneyAnchors()` (never erased or demoted).
   */
  speakingJourneyByLanguage?: Partial<Record<LanguageCode, JourneyAnchor>>;
  updatedAt: number;
}

/** Single user or AI conversational turn inside a speaking session. */
export interface TurnRecord {
  id: string;
  speaker: 'user' | 'ai';
  text: string;
  phonetics?: string;
  translationVi?: string;
  audioCacheTurnId?: number;
  durationSec: number;
  hasAudioClip: boolean;
  examQuestionNum?: number;
  targetPromptText?: string;
  roundIndex?: number;
  timestampMs: number;
}

/** Individual rubric criterion score returned by the Multimodal Evaluator. */
export interface EvaluationDimensionScore {
  key: string;
  labelVi: string;
  score: number;
  maxScore: number;
}

/** Per-sentence pronunciation feedback returned by Multimodal Evaluator (`M4-B`). */
export interface PronunciationSentenceResult {
  promptText: string;
  passed: boolean;
  attempts?: number;
  feedbackVi?: string;
}

/** Retell key-point coverage summary returned by Evaluator (`M4-B`). */
export interface RetellKeyPointsCovered {
  covered: number;
  total: number;
  missedPointsVi: string[];
}

/** Calibrated probability & rubric summary produced by Gemini Decision 1 (`gemini-decision-1`). */
export interface DecisionCalibrationSummary {
  modelUsed: string;
  calibratedCefr: CefrLevel;
  cefrConfidence: number;
  cefrProbabilities: Record<string, number>;
  rubricScores: Array<{
    key: string;
    labelVi: string;
    score: number;
    maxScore: number;
    confidence: number;
  }>;
  resolvedMistakeIdsConfirmed: string[];
  retellCoveredCount?: number;
  inappropriateBanmalProb?: number;
  latencyMs?: number;
  calibrationDivergenceVi?: string;
}

/** Listening passage and key points prepared for `retell` mode (`M4-B`). */
export interface RetellPassage {
  titleVi?: string;
  storyText: string;
  keyPoints: string[];
}

/** Reflex quick-response timing metrics captured during a `reflex` session (`M4-B`). */
export interface ReflexMetrics {
  turnTimeLimitSec: 8 | 12 | 20;
  totalTurns: number;
  onTimeTurns: number;
  avgResponseLatencyMs: number;
}

/** Sentence drill progress captured during a `pronunciation` session (`M4-B`). */
export interface PronunciationMetrics {
  sentences: Array<{
    promptText: string;
    attempts: number;
    passed: boolean;
    feedbackVi?: string;
    avoidedMistakeIds?: string[];
  }>;
  passedCount: number;
  totalSentences: number;
}

/** One upgrade-ladder row returned by the Evaluator. */
export interface UpgradeLadderItem {
  /**
   * 1-based transcript index (`[n]` in the Evaluator prompt) of the learner turn quoted in
   * `userSaid`. Optional: older records and models that omit it make A/B compare hide (`UX-DBF-19`).
   */
  turnIndex?: number;
  userSaid: string;
  naturalTargetBand: string;
  plusOneBand: string;
  meaningVi?: string;
  whyBetterVi: string;
}

/** One mistake extracted by the Evaluator. */
export interface ExtractedMistake {
  /** 1-based transcript index of the learner turn that contains the mistake (optional, see above). */
  turnIndex?: number;
  category: MistakeCategory;
  patternSummary: string;
  userUtterance: string;
  correctedUtterance: string;
  explanationVi: string;
}

/** Structured post-session evaluation payload produced by Gemini Flash/Pro Evaluator. */
export interface EvaluationResult {
  overallBand: string;
  cefrEquivalent: string;
  scaledNumericScore?: number;
  dimensions: EvaluationDimensionScore[];
  audioPronunciationNotesVi: string;
  contextualFillerCount?: number;
  partialSampleWarning?: boolean;
  inappropriateBanmal?: boolean;
  honorificPenaltyApplied?: boolean;
  upgradeLadder: UpgradeLadderItem[];
  extractedMistakes: ExtractedMistake[];
  resolvedMistakeIds: string[];
  matchedPhraseIds?: string[];
  diaryNaturalRewrite?: string;
  diaryPlusOneRewrite?: string;
  pronunciationSentenceResults?: PronunciationSentenceResult[];
  retellKeyPointsCovered?: RetellKeyPointsCovered;
  decisionCalibration?: DecisionCalibrationSummary;
  /**
   * Persisted marker set only by the local text fallback (`buildTextFallbackEvaluation`): the band
   * is the target band, not a real score. Optional for backward compatibility (UX-0 residual (b)).
   */
  isLocalPlaceholder?: true;
}

/** One user-translated utterance pair recorded during `Live Interpret` (`FR-17`). */
export interface InterpretBilingualPair {
  sourceText: string;
  translatedText: string;
  direction: 'to_target' | 'to_vi';
  latencyMs?: number;
}

/** Metrics and summary captured for a `Live Interpret` session (`FR-17`). */
export interface InterpretMetrics {
  avgLatencyMs: number;
  p95LatencyMs: number;
  peakTpmTokens: number;
  rolloverCount: number;
  directionSwaps: number;
  bilingualPairs: InterpretBilingualPair[];
}

/** One timed round summary captured during a `4-3-2 Fluency Drill` (`FR-16`). */
export interface Drill432RoundMetric {
  roundIndex: 1 | 2 | 3;
  durationLimitSec: 180 | 120 | 90;
  activeSpeakingSec: number;
  wordCount: number;
  speedMetric: number | null;
  speedUnit: 'wpm' | 'spm' | 'cpm';
  interRoundTips?: string[];
}

/** Topic and opposing-stance configuration captured for a `Debate` session (`FR-16`). */
export interface DebateSessionConfig {
  motion: string;
  userStance: 'pro' | 'con';
}

/** Complete speaking practice or exam simulation record persisted in `sessions`. */
export interface SessionRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  endedAt?: number;
  language: LanguageCode;
  track: TrackId;
  mode: TrainingMode;
  targetBand: string;
  modelUsed: string;
  scenarioId: string;
  topicTitle: string;
  examType?: ExamPack['examType'];
  examPartFilter?: string;
  /** Seconds the Exam Sim clock stood still while the connection was down (`UX-MODE-07`). */
  reconnectPausedSec?: number;
  maxRawScore?: number;
  activeSpeakingSec: number;
  totalWordCount: number;
  speedMetric: number | null;
  speedUnit: 'wpm' | 'spm' | 'cpm';
  fillerCount: number;
  injectedMistakeIds: string[];
  turns: TurnRecord[];
  evaluation?: EvaluationResult;
  evaluationMode?: 'multimodal_audio' | 'text_fallback' | 'interpret_summary';
  interpretMetrics?: InterpretMetrics;
  drill432Rounds?: Drill432RoundMetric[];
  debateConfig?: DebateSessionConfig;
  situationId?: string;
  twistApplied?: string;
  reflexMetrics?: ReflexMetrics;
  pronunciationMetrics?: PronunciationMetrics;
  usedPhraseIds?: string[];
  /** XP frozen when the session was saved after scoring (`WP-1.5c`); absent on older sessions. */
  xpAwarded?: SessionXpAward;
}

/** Local-only 16kHz mono WAV clip associated with a user turn (`audioBlobs` store). */
export interface TurnAudioBlob {
  id: string;
  sessionId: string;
  turnId: string;
  mimeType: 'audio/wav';
  sampleRate: 16000;
  sizeBytes: number;
  durationSec: number;
  blob: Blob;
  createdAt: number;
}

/** Spaced-repetition mistake record tracked in `mistakes`. */
export interface MistakeEntry {
  id: string;
  language: LanguageCode;
  category: MistakeCategory;
  patternSummary: string;
  userUtterance: string;
  correctedUtterance: string;
  explanationVi: string;
  occurrences: number;
  resolvedCount: number;
  drillCount?: number;
  dueAt?: number;
  intervalDays?: number;
  lastReviewedAt?: number;
  status: 'open' | 'resolved';
  lastSeenAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  /**
   * Set when the learner reports "not a mistake" (`UX-DBF-29`): hidden from due lists and never
   * injected into Live prompts (`BR-18`). Cleared again by Undo.
   */
  dismissedAt?: number | null;
}

/** Learner-set usage status of a phrasebook entry (`UX-BM-13`); never changed by merely browsing. */
export type PhraseMastery = 'new' | 'practicing' | 'usable';

/** Saved vocabulary phrase pinned from Warm-up or Transcript WordLookup (`phrasebook`). */
export interface PhrasebookEntry {
  id: string;
  language: LanguageCode;
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  targetBand: string;
  contextNote?: string;
  practiceCount?: number;
  dueAt?: number;
  intervalDays?: number;
  lastPracticedAt?: number;
  /** Learner-chosen status; absent = derived from `practiceCount` (`UX-BM-13`). */
  mastery?: PhraseMastery;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

/** User-authored BYO scenario record persisted in `customScenarios`. */
export interface CustomScenarioRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  pack: ScenarioPack;
}

/** Strictly local-only cryptographic metadata stored in Store #8 (`vaultMeta`). */
export type VaultMetaRecord =
  | { id: 'wrappingKey'; key: CryptoKey; updatedAt: number }
  | { id: 'syncToken'; envelopeJson: string; updatedAt: number }
  | { id: 'vaultRevision'; updatedAt: number };

/** WebCrypto AES-GCM cipher envelope used for local IndexedDB key/secret wrapping. */
export interface LocalCipherEnvelope {
  v: 1;
  alg: 'AES-GCM';
  ivBase64: string;
  ctBase64: string;
}

/** Portable PBKDF2-HMAC-SHA-256 + AES-256-GCM envelope for Backup JSON and D1 Cloud Sync. */
export interface EncryptedVaultEnvelope {
  version: 1;
  algorithm: 'PBKDF2-AES-GCM';
  kdf: 'SHA-256';
  iterations: 600000;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
}

/** JSON Backup payload exported/imported locally (never embeds raw WAV blobs or unencrypted keys). */
export interface BackupExportPayload {
  schemaVersion: 1;
  exportedAt: number;
  includeApiKeys: boolean;
  settings: AppSettings;
  sessions: SessionRecord[];
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
  encryptedApiKeys?: EncryptedVaultEnvelope;
}

/** Syncable entity types stored in Cloudflare D1 `sync_items`. */
export type SyncEntityType =
  'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios' | 'encryptedKeyVault';

/** Single entity change envelope exchanged over `/api/sync`. */
export interface SyncEntityEnvelope {
  entityType: SyncEntityType;
  entityId: string;
  payloadJson: string;
  updatedAt: number;
  serverUpdatedAt?: number;
  deletedAt?: number | null;
}

/** Request payload sent to `POST /api/sync`. */
export interface SyncDeltaRequest {
  cursor: string | null;
  limit?: number;
  upserts: SyncEntityEnvelope[];
}

/** Response payload returned by `POST /api/sync`. */
export interface SyncDeltaResponse {
  serverTime: number;
  changes: SyncEntityEnvelope[];
  conflicts: Array<{
    entityType: SyncEntityType;
    entityId: string;
    serverRecord: SyncEntityEnvelope;
  }>;
  appliedCount: number;
  nextCursor: string | null;
  hasMore: boolean;
}

/** Language capability profile registered in `LanguageRegistry`. */
export interface LanguageProfile {
  code: LanguageCode;
  nameVi: string;
  bcp47: string;
  speedUnit: 'wpm' | 'spm' | 'cpm';
  phoneticsMode: 'none' | 'pinyin_lazy' | 'ruby_ast' | 'hangul_rr';
  defaultVoiceName: string;
  bandOptions: string[];
  availableTracks: TrackId[];
}

/** Pre-session warm-up vocabulary card item. */
export interface WarmupPhrase {
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  example: string;
}

/** Guided sentence template for Beginner/Everyday scaffolding. */
export interface GuidedTemplate {
  pattern: string;
  phonetics?: string;
  hintVi: string;
}

/** Static or BYO speaking scenario definition loaded on demand. */
export interface ScenarioPack {
  id: string;
  language: LanguageCode;
  track: TrackId;
  minBand: string;
  maxBand: string;
  titleVi: string;
  aiPersona: string;
  openingPrompt: string;
  objectiveChecklist: string[];
  warmupPhrases: WarmupPhrase[];
  templates: GuidedTemplate[];
  staticHints: string[];
  catalogMeta?: CatalogSituation;
}

/** Single question item inside an Exam Sim pack (`TOEIC`, `IELTS`, `HSKK`, `TOPIK`, `BJT`). */
export interface ExamQuestionItem {
  qNum: number;
  partId: string;
  turnControlMode?: 'locked_timer' | 'flexible_ptt';
  promptSource?: 'ai_live' | 'static_audio' | 'text_only';
  infoReadingSeconds?: number;
  sharedPrepGroupId?: string;
  sharedPrepSeconds?: number;
  prepSeconds: number;
  speakSeconds: number;
  hasScratchpad: boolean;
  cueCardBullets?: string[];
  promptText: string;
  imageAssetPath?: string;
  /** Neutral Vietnamese alt text for the picture; must not reveal the answer (`UX-MODE-11`). */
  imageAltVi?: string;
  audioAssetPath?: string;
  infoCard?: {
    title: string;
    subtitle?: string;
    rows: Array<{ time?: string; label: string; note?: string }>;
  };
}

/** Complete exam simulation pack loaded from `public/packs/exams/*.json`. */
export interface ExamPack {
  id: string;
  examType:
    | 'toeic_speaking'
    | 'ielts_speaking'
    | 'hskk_basic'
    | 'hskk_inter'
    | 'hskk_adv'
    | 'topik_speaking'
    | 'bjt';
  language: LanguageCode;
  titleVi: string;
  questions: ExamQuestionItem[];
}

/** Manifest index entry for a scenario pack file in `public/packs/manifest.json`. */
export interface PackManifestScenarioEntry {
  id: string;
  language: LanguageCode;
  track: TrackId;
  path: string;
  count?: number;
}

/** Manifest index entry for an exam pack file in `public/packs/manifest.json`. */
export interface PackManifestExamEntry {
  id: string;
  examType: ExamPack['examType'];
  language: LanguageCode;
  titleVi: string;
  path: string;
}

/** Manifest index entry for a level-indexed speaking catalog file in `public/packs/manifest.json`. */
export interface PackManifestCatalogEntry {
  id: string;
  language: LanguageCode;
  path: string;
  count: number;
}

/** Manifest index entry for a Study Path curriculum file in `public/packs/manifest.json`. */
export interface PackManifestStudyPathEntry {
  id: string;
  language: LanguageCode;
  titleVi: string;
  path: string;
  lessonCount: number;
}

/** Single guided lesson inside a language's 15-lesson Study Path (`FR-16`). */
export interface StudyPathLesson {
  id: string;
  order: number;
  titleVi: string;
  goalVi: string;
  track: TrackId;
  mode: TrainingMode;
  targetBand: string;
  scenarioId?: string;
  situationId?: string;
  examId?: string;
  estimatedMinutes: number;
}

/** Study Path pack JSON file stored in `public/packs/study-paths/*.json`. */
export interface StudyPathPack {
  id: string;
  language: LanguageCode;
  titleVi: string;
  descriptionVi: string;
  lessons: StudyPathLesson[];
}

/** Root index structure of `public/packs/manifest.json`. */
export interface PackManifest {
  version: number;
  scenarios: PackManifestScenarioEntry[];
  exams: PackManifestExamEntry[];
  studyPaths?: PackManifestStudyPathEntry[];
  catalogs?: PackManifestCatalogEntry[];
}

/** One part-of-speech sense entry returned by rich bilingual/monolingual lookup. */
export interface WordLookupSense {
  partOfSpeech?: string;
  meaningVi?: string;
  definitionL2?: string;
  example?: string;
}

/** Bilingual transcript word/phrase lookup result (`WordLookup` & `Phrasebook`). */
export interface WordLookupResult {
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  example?: string;
  partOfSpeech?: string;
  meaningDetailVi?: string;
  definitionL2?: string;
  senses?: WordLookupSense[];
  synonyms?: string[];
  exampleVi?: string;
  jlptOrLevel?: string;
}
