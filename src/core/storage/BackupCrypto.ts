import { z } from 'zod';
import { bytesToBase64 } from '../audio/wavEncoder';
import { createAppError } from '../errors/AppError';
import {
  ApiKeyProfileSchema,
  BackupExportPayloadSchema,
  EncryptedVaultEnvelopeSchema,
  FORBIDDEN_RECORD_KEYS,
  parseWithSchema,
} from './schemas';
import type {
  ApiKeyProfile,
  AppSettings,
  BackupExportPayload,
  CatalogSituation,
  CustomScenarioRecord,
  EncryptedVaultEnvelope,
  EvaluationResult,
  ExamPack,
  JourneyAnchor,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
} from './types';

/** OWASP-recommended PBKDF2-HMAC-SHA-256 iteration count for E2EE vault exports and cloud sync. */
export const PBKDF2_ITERATIONS = 600_000;

const SALT_BYTES = 16;
const IV_BYTES = 12;

export type VaultKeyInput = ApiKeyProfile & { rawApiKey?: string };

export interface BackupCryptoOptions {
  cryptoProvider?: Crypto;
}

export interface BuildBackupData {
  settings: AppSettings;
  sessions: SessionRecord[];
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
  includeApiKeys?: boolean;
  apiKeys?: VaultKeyInput[];
  exportedAt?: number;
}

function getCrypto(options?: BackupCryptoOptions): Crypto {
  const cryptoApi = options?.cryptoProvider ?? globalThis.crypto;
  if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
    throw createAppError('LL-AUTH-103');
  }
  return cryptoApi;
}

function utf8ToBufferBytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}

function base64ToBufferBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(
  cryptoApi: Crypto,
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    utf8ToBufferBytes(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

function setSafeOwnProperty<T>(target: Record<string, T>, key: string, value: T): void {
  if (FORBIDDEN_RECORD_KEYS.has(key)) {
    return;
  }
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function cloneExamPack(exam: ExamPack): ExamPack {
  return {
    id: exam.id,
    examType: exam.examType,
    language: exam.language,
    titleVi: exam.titleVi,
    questions: exam.questions.map((q) => ({
      ...q,
      ...(Array.isArray(q.cueCardBullets) ? { cueCardBullets: [...q.cueCardBullets] } : {}),
      ...(q.infoCard !== undefined
        ? {
            infoCard: {
              ...q.infoCard,
              rows: q.infoCard.rows.map((r) => ({ ...r })),
            },
          }
        : {}),
    })),
  };
}

function cloneCatalogMeta(meta: CatalogSituation): CatalogSituation {
  return {
    ...meta,
    twists: [...meta.twists] as [string, string, string],
    starterSentences: [...meta.starterSentences] as [string, string, string],
    ...(Array.isArray(meta.recommendedModes)
      ? { recommendedModes: [...meta.recommendedModes] }
      : {}),
  };
}

/**
 * Strips any accidental secret properties (e.g. `syncToken`, `wrappingKey`, `apiKey`, `passphrase`)
 * and prototype-polluting record keys by reconstructing an explicit allowlisted `AppSettings` clone.
 */
function sanitizeSettingsForBackup(settings: AppSettings): AppSettings {
  const sanitizedVoiceMap: Record<string, string> = {};
  for (const [lang, voice] of Object.entries(settings.voiceByLanguage ?? {})) {
    if (typeof voice === 'string') {
      setSafeOwnProperty(sanitizedVoiceMap, lang, voice);
    }
  }

  const sanitized: AppSettings = {
    id: 'default',
    liveModelId: settings.liveModelId,
    evaluatorModelId: settings.evaluatorModelId,
    translateModelId: settings.translateModelId,
    ...(settings.decisionModelId !== undefined
      ? { decisionModelId: settings.decisionModelId }
      : {}),
    ...(settings.decisionEnabled !== undefined
      ? { decisionEnabled: settings.decisionEnabled }
      : {}),
    preferredLanguage: settings.preferredLanguage,
    preferredTrack: settings.preferredTrack,
    preferredBand: settings.preferredBand,
    micMode: settings.micMode,
    a11yTapToTogglePtt: settings.a11yTapToTogglePtt,
    vadSilenceMs: settings.vadSilenceMs,
    slowModeRate: settings.slowModeRate,
    transcriptLevel: settings.transcriptLevel,
    voiceByLanguage: sanitizedVoiceMap,
    audioQuotaMb: settings.audioQuotaMb,
    maxAudioSessions: settings.maxAudioSessions,
    syncEnabled: settings.syncEnabled,
    syncIncludeApiKeys: settings.syncIncludeApiKeys,
    updatedAt: settings.updatedAt,
  };

  if (settings.theme !== undefined) {
    sanitized.theme = settings.theme;
  }
  if (settings.syncEndpointUrl !== undefined) {
    sanitized.syncEndpointUrl = settings.syncEndpointUrl;
  }
  if (settings.syncCursor !== undefined) {
    sanitized.syncCursor = settings.syncCursor;
  }
  if (settings.lastSyncedAt !== undefined) {
    sanitized.lastSyncedAt = settings.lastSyncedAt;
  }
  if (settings.studyPathProgress !== undefined) {
    const progressCopy: Record<string, { completedLessonIds: string[]; updatedAt: number }> = {};
    for (const [trackKey, progress] of Object.entries(settings.studyPathProgress)) {
      if (FORBIDDEN_RECORD_KEYS.has(trackKey) || !progress || typeof progress !== 'object') {
        continue;
      }
      setSafeOwnProperty(progressCopy, trackKey, {
        completedLessonIds: Array.isArray(progress.completedLessonIds)
          ? [...progress.completedLessonIds]
          : [],
        updatedAt: progress.updatedAt,
      });
    }
    sanitized.studyPathProgress = progressCopy;
  }
  if (Array.isArray(settings.customLanguageProfiles)) {
    sanitized.customLanguageProfiles = settings.customLanguageProfiles.map((profile) => ({
      code: profile.code,
      nameVi: profile.nameVi,
      bcp47: profile.bcp47,
      speedUnit: profile.speedUnit,
      phoneticsMode: profile.phoneticsMode,
      defaultVoiceName: profile.defaultVoiceName,
      bandOptions: [...profile.bandOptions],
      availableTracks: [...profile.availableTracks],
    }));
  }
  if (settings.dailySpeakingGoalMinutes !== undefined) {
    sanitized.dailySpeakingGoalMinutes = settings.dailySpeakingGoalMinutes;
  }
  if (Array.isArray(settings.completedSituationIds)) {
    sanitized.completedSituationIds = [...settings.completedSituationIds];
  }
  if (Array.isArray(settings.favoriteSituationIds)) {
    sanitized.favoriteSituationIds = [...settings.favoriteSituationIds];
  }
  if (Array.isArray(settings.customExams)) {
    sanitized.customExams = settings.customExams.map(cloneExamPack);
  }
  if (settings.correctionIntensity !== undefined) {
    sanitized.correctionIntensity = settings.correctionIntensity;
  }
  if (settings.aiPaceStyle !== undefined) {
    sanitized.aiPaceStyle = settings.aiPaceStyle;
  }
  if (settings.personaMood !== undefined) {
    sanitized.personaMood = settings.personaMood;
  }
  // UX v2 preferences (`WP-1.0`): explicit allow-list copy so they survive export/import.
  if (settings.singleKeyShortcuts !== undefined) {
    sanitized.singleKeyShortcuts = settings.singleKeyShortcuts;
  }
  if (settings.transcriptFontScale !== undefined) {
    sanitized.transcriptFontScale = settings.transcriptFontScale;
  }
  if (settings.hapticsEnabled !== undefined) {
    sanitized.hapticsEnabled = settings.hapticsEnabled;
  }
  if (settings.motionPreference !== undefined) {
    sanitized.motionPreference = settings.motionPreference;
  }
  if (settings.drillTimeExtension !== undefined) {
    sanitized.drillTimeExtension = settings.drillTimeExtension;
  }
  if (settings.srAnnouncements !== undefined) {
    sanitized.srAnnouncements = settings.srAnnouncements;
  }
  if (settings.confirmEndSession !== undefined) {
    sanitized.confirmEndSession = settings.confirmEndSession;
  }
  if (settings.examStrictnessDefault !== undefined) {
    sanitized.examStrictnessDefault = settings.examStrictnessDefault;
  }
  if (settings.correctionLevel !== undefined) {
    sanitized.correctionLevel = settings.correctionLevel;
  }
  if (settings.celebrationsEnabled !== undefined) {
    sanitized.celebrationsEnabled = settings.celebrationsEnabled;
  }
  if (settings.weeklyGoalMinutes !== undefined) {
    sanitized.weeklyGoalMinutes = settings.weeklyGoalMinutes;
  }
  if (settings.uiLanguage !== undefined) {
    sanitized.uiLanguage = settings.uiLanguage;
  }
  if (settings.onboarding !== undefined) {
    sanitized.onboarding = { ...settings.onboarding };
  }
  // Journey anchors (`WP-1.5c`): per-language allow-listed copy, prototype keys skipped.
  if (settings.speakingJourneyByLanguage !== undefined) {
    const anchorsCopy: Record<string, JourneyAnchor> = {};
    for (const [lang, anchor] of Object.entries(settings.speakingJourneyByLanguage)) {
      if (anchor && typeof anchor === 'object') {
        setSafeOwnProperty(anchorsCopy, lang, {
          cefr: anchor.cefr,
          anchoredAt: anchor.anchoredAt,
          source: anchor.source,
        });
      }
    }
    sanitized.speakingJourneyByLanguage = anchorsCopy;
  }

  return sanitized;
}

function normalizeVaultKeys(keys: VaultKeyInput[]): ApiKeyProfile[] {
  return keys.map((key) => {
    const { rawApiKey, ...rest } = key;
    const normalized: ApiKeyProfile = {
      id: rest.id,
      label: rest.label,
      apiKey: rawApiKey ?? rest.apiKey,
      isActive: rest.isActive,
      discoveredLiveModels: Array.isArray(rest.discoveredLiveModels)
        ? [...rest.discoveredLiveModels]
        : [],
      discoveredEvalModels: Array.isArray(rest.discoveredEvalModels)
        ? [...rest.discoveredEvalModels]
        : [],
      ...(Array.isArray(rest.discoveredTranslateModels)
        ? { discoveredTranslateModels: [...rest.discoveredTranslateModels] }
        : {}),
      ...(Array.isArray(rest.discoveredDecisionModels)
        ? { discoveredDecisionModels: [...rest.discoveredDecisionModels] }
        : {}),
      updatedAt: rest.updatedAt,
    };
    if (rest.lastError !== undefined) {
      normalized.lastError = rest.lastError;
    }
    return normalized;
  });
}

function cloneEvaluationResult(evaluation: EvaluationResult): EvaluationResult {
  return {
    ...evaluation,
    dimensions: evaluation.dimensions.map((d) => ({ ...d })),
    upgradeLadder: evaluation.upgradeLadder.map((u) => ({ ...u })),
    extractedMistakes: evaluation.extractedMistakes.map((m) => ({ ...m })),
    resolvedMistakeIds: [...evaluation.resolvedMistakeIds],
    ...(Array.isArray(evaluation.pronunciationSentenceResults)
      ? {
          pronunciationSentenceResults: evaluation.pronunciationSentenceResults.map((r) => ({
            ...r,
          })),
        }
      : {}),
    ...(evaluation.retellKeyPointsCovered !== undefined
      ? {
          retellKeyPointsCovered: {
            ...evaluation.retellKeyPointsCovered,
            missedPointsVi: [...evaluation.retellKeyPointsCovered.missedPointsVi],
          },
        }
      : {}),
    ...(evaluation.decisionCalibration !== undefined
      ? {
          decisionCalibration: {
            ...evaluation.decisionCalibration,
            cefrProbabilities: { ...evaluation.decisionCalibration.cefrProbabilities },
            rubricScores: evaluation.decisionCalibration.rubricScores.map((r) => ({ ...r })),
            resolvedMistakeIdsConfirmed: [
              ...evaluation.decisionCalibration.resolvedMistakeIdsConfirmed,
            ],
          },
        }
      : {}),
  };
}

/**
 * Encrypts raw `ApiKeyProfile[]` (or `keyVault.exportRawKeys()` entries) using
 * PBKDF2-HMAC-SHA-256 (`600_000` iterations) + AES-256-GCM with a fresh 16-byte CSPRNG salt and 12-byte IV.
 */
export async function encryptVaultPayload(
  keys: VaultKeyInput[],
  passphrase: string,
  options?: BackupCryptoOptions,
): Promise<EncryptedVaultEnvelope> {
  if (!passphrase) {
    throw createAppError('LL-AUTH-105');
  }

  const cryptoApi = getCrypto(options);
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  cryptoApi.getRandomValues(salt);
  cryptoApi.getRandomValues(iv);

  const normalizedKeys = normalizeVaultKeys(keys);

  try {
    const aesKey = await deriveAesGcmKey(cryptoApi, passphrase, salt, ['encrypt']);
    const plaintextBytes = utf8ToBufferBytes(JSON.stringify(normalizedKeys));
    const ciphertextBuffer = await cryptoApi.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      plaintextBytes,
    );

    return {
      version: 1,
      algorithm: 'PBKDF2-AES-GCM',
      kdf: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      saltBase64: bytesToBase64(salt),
      ivBase64: bytesToBase64(iv),
      ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuffer)),
    };
  } catch {
    throw createAppError('LL-AUTH-103');
  }
}

/**
 * Structurally valid but meaningless envelope (random bytes, nothing decryptable) used as the payload
 * of a tombstone when the user removes their synced API keys from the server: the server validates
 * every `encryptedKeyVault` payload, and overwriting the real ciphertext deletes the data (`BR-35`).
 */
export function createTombstoneVaultEnvelope(
  options?: BackupCryptoOptions,
): EncryptedVaultEnvelope {
  const cryptoApi = getCrypto(options);
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  const filler = new Uint8Array(new ArrayBuffer(32));
  cryptoApi.getRandomValues(salt);
  cryptoApi.getRandomValues(iv);
  cryptoApi.getRandomValues(filler);
  return {
    version: 1,
    algorithm: 'PBKDF2-AES-GCM',
    kdf: 'SHA-256',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(filler),
  };
}

/**
 * Decrypts a `PBKDF2-AES-GCM` vault envelope and returns the underlying `ApiKeyProfile[]`.
 * Throws `LL-AUTH-105` (backup) or `LL-SYNC-804` (cloud sync) on wrong passphrase or tamper.
 */
export async function decryptVaultPayload(
  envelope: EncryptedVaultEnvelope,
  passphrase: string,
  errorCode: 'LL-AUTH-105' | 'LL-SYNC-804' = 'LL-AUTH-105',
  options?: BackupCryptoOptions,
): Promise<ApiKeyProfile[]> {
  if (!passphrase) {
    throw createAppError(errorCode);
  }

  const parsedEnvelope = EncryptedVaultEnvelopeSchema.safeParse(envelope);
  if (!parsedEnvelope.success) {
    throw createAppError(errorCode);
  }

  const cryptoApi = getCrypto(options);

  try {
    const salt = base64ToBufferBytes(parsedEnvelope.data.saltBase64);
    const iv = base64ToBufferBytes(parsedEnvelope.data.ivBase64);
    const ciphertext = base64ToBufferBytes(parsedEnvelope.data.ciphertextBase64);

    const aesKey = await deriveAesGcmKey(cryptoApi, passphrase, salt, ['decrypt']);
    const plaintextBuffer = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext,
    );

    const decoded = new TextDecoder().decode(plaintextBuffer);
    const parsedKeys: unknown = JSON.parse(decoded);
    const validatedKeys = z.array(ApiKeyProfileSchema).safeParse(parsedKeys);
    if (!validatedKeys.success) {
      throw createAppError(errorCode);
    }
    return validatedKeys.data;
  } catch {
    throw createAppError(errorCode);
  }
}

/**
 * Constructs a sanitized `BackupExportPayload` (`BR-22`, `BR-23`).
 * Always strips secret fields from `settings` and omits `encryptedApiKeys` (`undefined`)
 * unless `includeApiKeys !== false` AND a non-empty `passphrase` is provided.
 */
export async function buildBackupPayload(
  data: BuildBackupData,
  passphrase?: string,
  options?: BackupCryptoOptions,
): Promise<BackupExportPayload> {
  const shouldIncludeEncryptedKeys =
    data.includeApiKeys !== false && typeof passphrase === 'string' && passphrase.length > 0;

  const basePayload: BackupExportPayload = {
    schemaVersion: 1,
    exportedAt: data.exportedAt ?? Date.now(),
    includeApiKeys: shouldIncludeEncryptedKeys,
    settings: sanitizeSettingsForBackup(data.settings),
    sessions: data.sessions.map((session) => ({
      ...session,
      injectedMistakeIds: [...session.injectedMistakeIds],
      turns: session.turns.map((turn) => ({ ...turn })),
      ...(session.evaluation !== undefined
        ? { evaluation: cloneEvaluationResult(session.evaluation) }
        : {}),
      ...(session.reflexMetrics !== undefined
        ? { reflexMetrics: { ...session.reflexMetrics } }
        : {}),
      ...(session.xpAwarded !== undefined ? { xpAwarded: { ...session.xpAwarded } } : {}),
      ...(session.pronunciationMetrics !== undefined
        ? {
            pronunciationMetrics: {
              ...session.pronunciationMetrics,
              sentences: session.pronunciationMetrics.sentences.map((s) => ({ ...s })),
            },
          }
        : {}),
    })),
    mistakes: data.mistakes.map((mistake) => ({ ...mistake })),
    phrasebook: data.phrasebook.map((phrase) => ({ ...phrase })),
    customScenarios: data.customScenarios.map((scenario) => ({
      ...scenario,
      pack: {
        ...scenario.pack,
        objectiveChecklist: [...scenario.pack.objectiveChecklist],
        warmupPhrases: scenario.pack.warmupPhrases.map((p) => ({ ...p })),
        templates: scenario.pack.templates.map((t) => ({ ...t })),
        staticHints: [...scenario.pack.staticHints],
        ...(scenario.pack.catalogMeta !== undefined
          ? { catalogMeta: cloneCatalogMeta(scenario.pack.catalogMeta) }
          : {}),
      },
    })),
  };

  if (shouldIncludeEncryptedKeys && passphrase) {
    basePayload.encryptedApiKeys = await encryptVaultPayload(
      data.apiKeys ?? [],
      passphrase,
      options,
    );
  }

  return basePayload;
}

/**
 * Parses raw JSON backup text and validates it against `BackupExportPayloadSchema`,
 * throwing `LL-DB-605` on malformed JSON or schema violations.
 */
export function parseAndValidateBackup(rawJson: string): BackupExportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw createAppError('LL-DB-605');
  }

  return parseWithSchema(BackupExportPayloadSchema, parsed, 'LL-DB-605');
}
