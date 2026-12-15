import { create } from 'zustand';
import {
  createAppError,
  LingoAppError,
  type LingoErrorCode,
  type RecoveryAction,
} from '../core/errors/AppError';
import type { ByoAiAttitude } from '../core/gemini/ByoGenerator';
import type {
  HydrateSituationWarmupResult,
  SituationWarmupData,
} from '../core/gemini/CatalogAiGenerator';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  isFallbackEligibleModelError,
  isGemini4Model,
  resolveModelFallbackCandidates,
  type DiscoveredModels,
} from '../core/gemini/modelFallback';
import { markReturningVisitor } from './returningVisitor';
import { t } from '../locales';
import { applyUiLanguage } from '../locales/uiLanguage';
import { createLazyRestClient } from '../core/gemini/lazyRestClient';
import type { GeminiRestClient } from '../core/gemini/RestClient';
import {
  deriveTrackFromCatalog,
  getAllowedBandsForTrack,
  LanguageRegistry,
  mapCatalogLevelToTargetBand,
  resolveSituationNativeLevel,
} from '../core/languages/LanguageRegistry';
import type { PackLoader } from '../core/packs/PackLoader';
import { PHRASE_SRS_INTERVAL_DAYS } from '../core/scoring/phraseSrs';
import {
  buildRedactedDiagnostics,
  type DiagnosticEvent,
} from '../core/storage/DiagnosticsScrubber';
import { isValidSyncEndpointUrl } from '../core/storage/constants';
import { mergeJourneyAnchors, type JourneyAnchorMap } from '../core/storage/journeyAnchors';
import { UX_V2_SETTINGS_DEFAULTS } from '../core/storage/uxSettingsDefaults';
import type { PlatformAdapters } from '../core/storage/ports';
import type {
  ApiKeyProfile,
  AppSettings,
  UiLanguage,
  BackupExportPayload,
  CatalogSituation,
  CefrLevel,
  CustomScenarioRecord,
  DebateSessionConfig,
  ExamPack,
  GoogleAuthStatus,
  GoogleAuthUser,
  LanguageCode,
  LanguageProfile,
  LibraryTabId,
  MistakeEntry,
  PackManifest,
  PhrasebookEntry,
  ScenarioPack,
  SessionRecord,
  SpeakingDomainId,
  TrackId,
  TrainingMode,
} from '../core/storage/types';
import { useToastStore } from './toastStore';

export type AppScreen =
  'home' | 'warmup' | 'stage' | 'debrief' | 'library' | 'settings' | 'explore' | 'review';
export type AppTheme = 'system' | 'dark' | 'light';
export type M1PracticeMode = Exclude<TrainingMode, 'placement'>;

export interface CreateByoScenarioOptions {
  language?: LanguageCode;
  targetBand?: string;
  attitude?: ByoAiAttitude;
}

export interface CreateByoScenarioResult {
  record: CustomScenarioRecord;
  scenario: ScenarioPack;
  usedLocalFallback: boolean;
  fallbackReasonCode?: LingoErrorCode;
}

export interface BootstrapOptions {
  packLoader?: PackLoader;
  restClient?: GeminiRestClient;
  languageRegistry?: LanguageRegistry;
  isSecureContext?: boolean;
  appVersion?: string;
}

export interface SetupAxisPatch {
  language?: LanguageCode;
  track?: TrackId;
  band?: string;
  mode?: M1PracticeMode;
  scenarioId?: string | null;
  examId?: string;
  examPartFilter?: string;
  /**
   * Set only by UI controls where the user picks the target band directly (SetupSheet): a
   * `self` journey anchor follows such edits; bands from situations, lessons, replays or
   * placement do not move it (`WP-1.5c`).
   */
  bandEditedByUser?: true;
  /** Verified placement anchor, written in the same settings write as the axis (`WP-1.5c`). */
  journeyAnchor?: { language: LanguageCode; cefr: CefrLevel; source: 'placement' };
}

export interface PinPhraseInput {
  language: LanguageCode;
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  contextNote?: string;
}

export interface BackupExportResult {
  json: string;
  filename: string;
  payload: BackupExportPayload;
}

export interface DiagnosticsExportResult {
  json: string;
  filename: string;
}

export interface CloudSyncResult {
  pushed: number;
  pulled: number;
  lwwConflicts: number;
  vaultPendingPassphrase?: boolean;
  /** The synced vault was decrypted and imported in this run. */
  vaultUnlocked?: boolean;
  /** A vault exists on the server but no longer opens with the passphrase held in memory. */
  vaultDecryptFailed?: boolean;
  /** The vault was removed from the server (another device turned key sync off). */
  vaultRemoved?: boolean;
  /** Dry run only: ids and labels (never raw keys) of what an envelope contains. */
  vaultPreview?: Array<{ id: string; label: string }>;
}

export interface GenerateAiCatalogBatchOptions {
  language?: LanguageCode;
  level: CefrLevel;
  nativeLevel?: string;
  domain?: SpeakingDomainId;
  topicHint?: string;
  count?: number;
}

export interface GenerateCustomExamOptions {
  examType: ExamPack['examType'];
  language?: LanguageCode;
  topicHint?: string;
}

export interface MergedExamEntry {
  id: string;
  examType: ExamPack['examType'];
  language: LanguageCode;
  titleVi: string;
  source: 'manifest' | 'custom';
  path?: string;
  pack?: ExamPack;
}

export interface AppStoreState {
  adapters: PlatformAdapters | null;
  bootstrapped: boolean;
  dbMode: 'normal' | 'versionless_fallback';
  isSecureContext: boolean;
  activeScreen: AppScreen;
  activeLibraryTab: LibraryTabId;
  /** One-shot Settings section to scroll/focus after an error recovery CTA (UX-NAV-42/43). */
  settingsFocusSection: SettingsFocusSection | null;
  theme: AppTheme;
  appVersion: string;

  settings: AppSettings;
  apiKeys: ApiKeyProfile[];
  activeKeyId: string | null;
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  sessions: SessionRecord[];
  customScenarios: CustomScenarioRecord[];
  customLanguageProfiles: LanguageProfile[];
  byoFallbackNotice: LingoAppError | null;

  manifest: PackManifest | null;
  scenariosByKey: Record<string, ScenarioPack[]>;
  examPacksById: Record<string, ExamPack>;
  catalogsByLanguage: Record<LanguageCode, CatalogSituation[]>;
  selectedSituationTwistIndex: number | null;
  catalogWarmupById: Record<string, SituationWarmupData>;
  selectedScenarioId: string | null;
  selectedExamId: string;
  examPartFilter: string;
  selectedMode: M1PracticeMode;
  debateDraft: DebateSessionConfig;
  activeStudyPathLessonId: string | null;

  pwaUpdateAvailable: boolean;
  pwaApplyUpdate: (() => Promise<void>) | null;

  syncTokenConfigured: boolean;
  syncBusy: boolean;
  syncLastResult: CloudSyncResult | null;
  googleAuthStatus: GoogleAuthStatus;
  googleUser: GoogleAuthUser | null;
  googleDbReady: boolean;
  /**
   * `true` while the user's Sync Passphrase is held in memory, i.e. API keys are being synced
   * end-to-end encrypted (`UX-NAV-11`, `BR-35`, `ADR-005` §4.2). Never persisted; reset on reload.
   */
  keySyncUnlocked: boolean;
  googleAuthError: string | null;
  lastAppError: LingoAppError | null;

  packLoader: PackLoader;
  restClient: GeminiRestClient;
  languageRegistry: LanguageRegistry;

  bootstrap: (adapters: PlatformAdapters, options?: BootstrapOptions) => Promise<void>;
  setActiveScreen: (screen: AppScreen) => void;
  clearSettingsFocusSection: () => void;
  setActiveLibraryTab: (tab: LibraryTabId) => void;
  openLibraryTab: (tab: LibraryTabId) => void;
  setTheme: (theme: AppTheme) => void;
  /** Switches the UI language (`WP-3.9`): loads it first, then persists; `false` when it can't load. */
  setUiLanguage: (language: UiLanguage) => Promise<boolean>;
  clearLastError: () => void;
  setPwaUpdateReady: (applyFn: () => Promise<void>) => void;
  triggerPwaUpdate: () => Promise<void>;
  /** `silent`: a failed save still throws but does not set `lastAppError` (no error banner). */
  updateSettings: (patch: Partial<AppSettings>, options?: { silent?: boolean }) => Promise<void>;
  selectSetupAxis: (patch: SetupAxisPatch) => Promise<void>;
  loadCatalogForLanguage: (lang: LanguageCode) => Promise<CatalogSituation[]>;
  selectCatalogSituation: (situationId: string, twistIndex?: number | null) => Promise<void>;
  hydrateCatalogWarmup: (situation: CatalogSituation) => Promise<HydrateSituationWarmupResult>;
  saveAiCatalogSituations: (situations: CatalogSituation[]) => Promise<CustomScenarioRecord[]>;
  generateAiCatalogBatch: (opts: GenerateAiCatalogBatchOptions) => Promise<CatalogSituation[]>;
  saveCustomExamPack: (exam: ExamPack) => Promise<ExamPack[]>;
  deleteCustomExamPack: (id: string) => Promise<void>;
  generateCustomExam: (opts: GenerateCustomExamOptions) => Promise<ExamPack>;
  markSituationCompleted: (id: string) => Promise<void>;
  toggleFavoriteSituation: (id: string) => Promise<void>;
  setDailySpeakingGoal: (minutes: 5 | 10 | 15 | 20 | 30) => Promise<void>;
  /** Persists a `self` journey anchor for `language` unless one exists (`WP-1.5c`). */
  ensureJourneyAnchor: (language: LanguageCode) => Promise<void>;
  addAndTestApiKey: (
    label: string,
    rawKey: string,
    customLiveModelId?: string,
  ) => Promise<{ profile: ApiKeyProfile; discovered: DiscoveredModels }>;
  switchActiveKey: (id: string) => Promise<void>;
  deleteApiKey: (id: string) => Promise<void>;
  pinPhrase: (input: PinPhraseInput) => Promise<PhrasebookEntry>;
  markPhrasesPracticed: (
    phraseIds: string[],
    nowOrOpts?: number | { now?: number; regressedIds?: string[] },
  ) => Promise<void>;
  deletePhrase: (id: string) => Promise<void>;
  deleteMistake: (id: string) => Promise<void>;
  registerCustomLanguageProfile: (rawJson: string) => Promise<LanguageProfile>;
  removeCustomLanguageProfile: (code: LanguageCode) => Promise<void>;
  createByoScenario: (
    rawText: string,
    options?: CreateByoScenarioOptions,
  ) => Promise<CreateByoScenarioResult>;
  deleteCustomScenario: (id: string) => Promise<void>;
  /** Undo of `deleteCustomScenario` (soft delete): clears the tombstone of a record taken before it. */
  restoreCustomScenario: (record: CustomScenarioRecord) => Promise<void>;
  clearByoFallbackNotice: () => void;
  setDebateDraft: (patch: Partial<DebateSessionConfig>) => void;
  setActiveStudyPathLesson: (lessonId: string | null) => void;
  recordCompletedSession: (session: SessionRecord, updatedMistakes: MistakeEntry[]) => void;
  exportBackup: (opts: {
    includeApiKeys: boolean;
    passphrase?: string;
  }) => Promise<BackupExportResult>;
  importBackup: (rawJson: string, passphrase?: string) => Promise<void>;
  exportDiagnostics: (events: DiagnosticEvent[]) => DiagnosticsExportResult;
  saveSyncToken: (token: string) => Promise<void>;
  clearSyncToken: () => Promise<void>;
  refreshGoogleAuth: () => Promise<void>;
  signInWithGoogle: (returnTo?: string) => void;
  signOutGoogle: () => Promise<void>;
  /** Wipes all local data + keys; resolves `false` (no-op) unless `SessionState ∈ {Idle, Debrief}` (`BR-31`). */
  eraseAllLocalData: () => Promise<boolean>;
  clearGoogleAuthError: () => void;
  testCloudSync: () => Promise<{ ok: boolean; serverTime?: number; errorCode?: LingoErrorCode }>;
  runCloudSync: (passphrase?: string) => Promise<CloudSyncResult>;
  /**
   * Opt-in step 1 for syncing API keys (`BR-35`): pulls once and reports what the user must do —
   * `create` a new Sync Passphrase (no keys on the server yet), `enter` the one they already set on
   * another device, or `migrate` keys that an older version encrypted with a server-issued key.
   */
  startKeySync: () => Promise<KeySyncStart>;
  /** Opt-in step 2: verifies/creates the Sync Passphrase, turns key sync on and keeps it in RAM only. */
  enableKeySync: (passphrase: string, mode: KeySyncStartMode) => Promise<void>;
  /** Turns key sync off (keys stay on this device); optionally overwrites the server copy. */
  disableKeySync: (options?: { removeFromServer?: boolean }) => Promise<void>;
}

export type KeySyncStartMode = 'create' | 'enter' | 'migrate';
export interface KeySyncStart {
  mode: KeySyncStartMode;
  /** `migrate` only: the keys (ids + labels) found in the old server-keyed envelope, for confirmation. */
  legacyPreview?: Array<{ id: string; label: string }>;
}
/** Minimum Sync Passphrase length (the PBKDF2 `600.000` rounds do the rest). */
export const MIN_SYNC_PASSPHRASE_LENGTH = 12;

const DEFAULT_EXAM_ID = 'toeic-speaking-01';
const MAX_CUSTOM_EXAMS = 8;
const MAX_LOCAL_WARMUP_ENTRIES = 200;
const WARMUP_LOCAL_CACHE_KEY = 'lingo_live_catalog_warmup_v1';
const AUTO_SYNC_DEBOUNCE_MS = 2500;
let axisSelectionSeq = 0;
let axisSelectionsInFlight = 0;
/**
 * Verified placement anchors (`BR-38`) an axis write could not carry: the lazy XP chunk failed or a
 * newer `selectSetupAxis` superseded the request. The next axis write merges them in; the last
 * request to settle saves any left on their own (silent, `mergeJourneyAnchors` never demotes).
 */
let pendingJourneyAnchors: JourneyAnchorMap | undefined;
const loadXpEngine = () => import('../core/scoring/xpProgress');
let autoSyncTimerId: ReturnType<typeof setTimeout> | null = null;
/**
 * Preferences chosen before the database finished opening (a brand-new visitor can already use the
 * header and Settings while `bootstrap` runs). They are applied on top of the stored settings once
 * boot ends, instead of being shown for a moment and then lost.
 */
let pendingBootSettings: Partial<AppSettings> | null = null;
/** In-memory only (`ADR-005` §4.2): the Sync Passphrase never reaches storage, backups or logs. */
let keySyncPassphrase: string | null = null;

/**
 * Legacy (before E2EE key sync): older versions encrypted the synced key vault with a per-account
 * secret issued by the server. Used only to read that envelope once and migrate it (`BR-35`).
 */
async function fetchLegacyAccountVaultSecret(): Promise<string | null> {
  if (typeof globalThis.fetch !== 'function') {
    return null;
  }
  try {
    const res = await globalThis.fetch('/api/auth/vault-key', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { vaultKey?: unknown };
    return typeof data.vaultKey === 'string' && data.vaultKey.trim().length >= 16
      ? data.vaultKey.trim()
      : null;
  } catch {
    return null;
  }
}

/** Maps the `?auth_error=` code of the Google OAuth redirect to a sentence in the active UI locale. */
export function mapAuthErrorMessage(code: string): string {
  switch (code) {
    case 'not_configured':
      return t('err.oauth.not_configured');
    case 'oauth_cancelled':
      return t('err.oauth.cancelled');
    case 'oauth_state_mismatch':
      return t('err.oauth.state_mismatch');
    case 'oauth_token_exchange_failed':
    case 'oauth_userinfo_failed':
      return t('err.oauth.verify_failed');
    default:
      return t('err.oauth.incomplete');
  }
}

function scheduleAutoGoogleSync(get: () => AppStoreState): void {
  if (autoSyncTimerId !== null) {
    clearTimeout(autoSyncTimerId);
    autoSyncTimerId = null;
  }
  const state = get();
  if (state.googleAuthStatus !== 'signed_in' || !state.googleDbReady || !state.adapters) {
    return;
  }
  autoSyncTimerId = setTimeout(() => {
    autoSyncTimerId = null;
    const latest = get();
    if (latest.googleAuthStatus === 'signed_in' && latest.googleDbReady && !latest.syncBusy) {
      void latest.runCloudSync().catch(() => undefined);
    }
  }, AUTO_SYNC_DEBOUNCE_MS);
}

/** For state modules outside the store (phrase status, dismissed mistakes): debounce a cloud sync. */
export function requestAutoGoogleSync(): void {
  scheduleAutoGoogleSync(useAppStore.getState);
}

/** Returns active BYO scenarios (`!c.pack.catalogMeta`), isolated from `#101+` AI Catalog situations. */
export function selectByoScenarios(
  customScenarios: CustomScenarioRecord[],
  language?: LanguageCode,
): CustomScenarioRecord[] {
  return customScenarios.filter(
    (c) =>
      !c.deletedAt &&
      !c.pack.catalogMeta &&
      (language === undefined || c.pack.language === language),
  );
}

/** Returns active `#101+` AI Catalog `CustomScenarioRecord` items (`Boolean(c.pack.catalogMeta)`). */
export function selectAiCatalogScenarios(
  customScenarios: CustomScenarioRecord[],
  language?: LanguageCode,
): CustomScenarioRecord[] {
  return customScenarios.filter(
    (c) =>
      !c.deletedAt &&
      Boolean(c.pack.catalogMeta) &&
      (language === undefined || c.pack.language === language),
  );
}

/** Returns active `#101+` AI Catalog `CatalogSituation` items filtered by optional language, CEFR level, and native level. */
export function selectAiCatalogSituations(
  customScenarios: CustomScenarioRecord[],
  language?: LanguageCode,
  level?: CefrLevel,
  nativeLevel?: string,
): CatalogSituation[] {
  const results: CatalogSituation[] = [];
  for (const record of selectAiCatalogScenarios(customScenarios, language)) {
    const meta = record.pack.catalogMeta;
    if (!meta) {
      continue;
    }
    if (level !== undefined && meta.level !== level) {
      continue;
    }
    if (
      nativeLevel !== undefined &&
      !(
        meta.nativeLevel === nativeLevel ||
        (meta.nativeLevel === undefined && resolveSituationNativeLevel(meta) === nativeLevel)
      )
    ) {
      continue;
    }
    results.push(meta);
  }
  return results;
}

/** Merges manifest exams and `settings.customExams` for a target language without duplicates. */
export function selectAllExamsForLanguage(
  manifest: PackManifest | null,
  settings: Pick<AppSettings, 'customExams'>,
  language: LanguageCode,
): MergedExamEntry[] {
  const seen = new Set<string>();
  const merged: MergedExamEntry[] = [];
  for (const entry of manifest?.exams ?? []) {
    if (entry.language === language && !seen.has(entry.id)) {
      seen.add(entry.id);
      merged.push({
        id: entry.id,
        examType: entry.examType,
        language: entry.language,
        titleVi: entry.titleVi,
        source: 'manifest',
        path: entry.path,
      });
    }
  }
  for (const custom of settings.customExams ?? []) {
    if (custom.language === language && !seen.has(custom.id)) {
      seen.add(custom.id);
      merged.push({
        id: custom.id,
        examType: custom.examType,
        language: custom.language,
        titleVi: custom.titleVi,
        source: 'custom',
        pack: custom,
      });
    }
  }
  return merged;
}

/**
 * Returns true when a completed `SessionRecord` meets the mastery threshold
 * required to auto-complete an active Study Path lesson (`>= 15s` active speaking
 * or structured `pronunciation`/`shadowing`/`retell` drill with at least 1 spoken turn).
 */
export function getMasteryThresholdPassed(session: SessionRecord): boolean {
  if (session.deletedAt) {
    return false;
  }
  const hasSpokenTurn = session.turns.some((t) => t.speaker === 'user');
  if (!hasSpokenTurn) {
    return false;
  }
  return (
    session.activeSpeakingSec >= 15 ||
    session.mode === 'pronunciation' ||
    session.mode === 'shadowing' ||
    session.mode === 'retell'
  );
}

function readWarmupCacheMap(): Record<string, SituationWarmupData> {
  try {
    const raw = globalThis.localStorage?.getItem(WARMUP_LOCAL_CACHE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, SituationWarmupData>;
  } catch {
    return {};
  }
}

function readWarmupFromLocalStorage(situationId: string): SituationWarmupData | null {
  const map = readWarmupCacheMap();
  const entry = map[situationId];
  if (
    !entry ||
    !Array.isArray(entry.warmupPhrases) ||
    !Array.isArray(entry.templates) ||
    !Array.isArray(entry.staticHints)
  ) {
    return null;
  }
  return entry;
}

function writeWarmupToLocalStorage(situationId: string, data: SituationWarmupData): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    const map = readWarmupCacheMap();
    const keys = Object.keys(map).filter((k) => k !== situationId);
    const trimmedKeys =
      keys.length >= MAX_LOCAL_WARMUP_ENTRIES
        ? keys.slice(keys.length - MAX_LOCAL_WARMUP_ENTRIES + 1)
        : keys;
    const nextMap: Record<string, SituationWarmupData> = {};
    for (const k of trimmedKeys) {
      nextMap[k] = map[k];
    }
    nextMap[situationId] = data;
    storage.setItem(WARMUP_LOCAL_CACHE_KEY, JSON.stringify(nextMap));
  } catch {
    // Ignore localStorage quota / private browsing errors cleanly.
  }
}

/**
 * localStorage flag of the one-time UX-1.5 switch to the light default (`SPEC-UX-VIS-01` §5.1 D9).
 * Kept by "Xóa toàn bộ dữ liệu" like `lingo.theme.v1`: a display marker, no learner data.
 */
export const THEME_DEFAULT_MIGRATION_KEY = 'lingo.themeDefaultLight.v1';

/**
 * A `'system'` theme saved before UX-1.5 is almost always the old default (the theme picker came
 * later), so it becomes `'light'` once, with one toast. An explicit `'dark'` is kept, and `'system'`
 * picked again afterwards is respected. Runs on every bootstrap but acts only while the flag is
 * missing; the flag is set on any first run (fresh installs too) so a later `'system'` choice is
 * never migrated. Blocked storage skips it entirely, so the toast can never repeat.
 */
function migrateLegacySystemTheme(theme: AppTheme | undefined, setTheme: (next: AppTheme) => void) {
  try {
    const storage = globalThis.localStorage;
    if (!storage || storage.getItem(THEME_DEFAULT_MIGRATION_KEY) !== null) {
      return;
    }
    storage.setItem(THEME_DEFAULT_MIGRATION_KEY, '1');
  } catch {
    return;
  }
  if (theme !== 'system') {
    return;
  }
  setTheme('light');
  useToastStore.getState().push({ tone: 'info', message: t('uxShell.themeDefaultLight') });
}

/** Queues a placement anchor for a later write; same level keeps `anchoredAt` (like the XP chunk). */
function queueJourneyAnchor(
  anchor: NonNullable<SetupAxisPatch['journeyAnchor']>,
  journey: JourneyAnchorMap | undefined,
): void {
  const existing =
    journey && Object.prototype.hasOwnProperty.call(journey, anchor.language)
      ? journey[anchor.language]
      : undefined;
  const anchoredAt = existing?.cefr === anchor.cefr ? existing.anchoredAt : Date.now();
  pendingJourneyAnchors = mergeJourneyAnchors(pendingJourneyAnchors, {
    [anchor.language]: { cefr: anchor.cefr, anchoredAt, source: 'placement' },
  });
}

function createDefaultSettings(): AppSettings {
  return {
    id: 'default',
    liveModelId: '',
    evaluatorModelId: '',
    translateModelId: '',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'push_to_talk',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    theme: 'light',
    voiceByLanguage: {},
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    syncCursor: null,
    lastSyncedAt: null,
    ...UX_V2_SETTINGS_DEFAULTS,
    updatedAt: 0,
  };
}

function detectIsSecureContext(): boolean {
  return typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : true;
}

function detectDefaultAppVersion(): string {
  const pkgVersion = import.meta.env?.VITE_APP_VERSION;
  const ver =
    typeof pkgVersion === 'string' && pkgVersion.trim().length > 0 ? pkgVersion.trim() : '0.3.0';
  const sha = import.meta.env?.VITE_APP_COMMIT_SHA;
  const shortSha =
    typeof sha === 'string' && sha.trim().length > 0 ? sha.trim().slice(0, 7) : 'dev';
  return `${ver} (${shortSha})`;
}

function generateId(prefix: string): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `${prefix}-${randomUuid}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatExportFilename(prefix: string): string {
  return `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
}

function toAppError(err: unknown, fallbackCode: LingoErrorCode): LingoAppError {
  return err instanceof LingoAppError ? err : createAppError(fallbackCode);
}

function requireAdapters(state: Pick<AppStoreState, 'adapters'>): PlatformAdapters {
  if (!state.adapters) {
    throw createAppError('LL-DB-607');
  }
  return state.adapters;
}

function scenarioAxisKey(language: LanguageCode, track: TrackId): string {
  return `${language}:${track}`;
}

function clampLanguageAxis(
  registry: LanguageRegistry,
  candidateLanguage: LanguageCode,
  candidateTrack: TrackId,
  candidateBand: string,
  manifest: PackManifest | null = null,
  examId?: string,
  customExams: ExamPack[] = [],
): { language: LanguageCode; track: TrackId; band: string } {
  const profile = registry.getProfile(candidateLanguage) ?? registry.requireProfile('en');
  const language = profile.code;

  const hasExamsForLang =
    manifest === null ||
    manifest.exams.some((exam) => exam.language === language) ||
    customExams.some((exam) => exam.language === language);
  const trackAllowed =
    (candidateTrack === 'byo' || profile.availableTracks.includes(candidateTrack)) &&
    (candidateTrack !== 'exam' || hasExamsForLang);
  const track = trackAllowed
    ? candidateTrack
    : (profile.availableTracks.find((tr) => tr !== 'exam' || hasExamsForLang) ??
      profile.availableTracks[0]);

  const matchingExam =
    track === 'exam'
      ? (manifest?.exams.find((e) => e.language === language && e.id === examId) ??
        customExams.find((e) => e.language === language && e.id === examId) ??
        manifest?.exams.find((e) => e.language === language) ??
        customExams.find((e) => e.language === language))
      : undefined;
  const allowedBands = getAllowedBandsForTrack(profile, track, matchingExam?.examType);

  let band = candidateBand;
  if (language.trim().toLowerCase() === 'zh' && band === 'HSK 1-2') {
    band = 'HSK 1';
  }
  if (!allowedBands.includes(band)) {
    if (track === 'exam' && allowedBands.includes('TOEIC 140+')) {
      band = 'TOEIC 140+';
    } else if (allowedBands.includes('B1')) {
      band = 'B1';
    } else if (allowedBands.includes('HSK 3')) {
      band = 'HSK 3';
    } else {
      band = allowedBands[0];
    }
  }

  return { language, track, band };
}

function resolvePracticeMode(track: TrackId, requestedMode: M1PracticeMode): M1PracticeMode {
  if (track === 'exam') {
    return 'exam_sim';
  }
  return requestedMode === 'exam_sim' ? 'roleplay' : requestedMode;
}

function sortSessionsNewestFirst(sessions: SessionRecord[]): SessionRecord[] {
  return [...sessions].filter((s) => s.deletedAt == null).sort((a, b) => b.createdAt - a.createdAt);
}

function sortMistakesActive(mistakes: MistakeEntry[]): MistakeEntry[] {
  return [...mistakes]
    .filter((m) => m.deletedAt == null)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
}

function syncCustomProfilesIntoRegistry(
  registry: LanguageRegistry,
  profiles: LanguageProfile[] | undefined,
): LanguageProfile[] {
  registry.clearCustomProfiles();
  const valid: LanguageProfile[] = [];
  for (const profile of profiles ?? []) {
    try {
      const registered = registry.registerCustomProfile(profile);
      valid.push(registered);
    } catch {
      // Skip invalid, built-in-colliding, or prototype-polluting entries cleanly.
    }
  }
  return valid;
}

async function reconcileSnapshotState(params: {
  snapshot: Awaited<ReturnType<typeof loadDomainSnapshot>>;
  languageRegistry: LanguageRegistry;
  packLoader: PackLoader;
  manifest: PackManifest | null;
  scenariosByKey: Record<string, ScenarioPack[]>;
  examPacksById: Record<string, ExamPack>;
  catalogsByLanguage: Record<LanguageCode, CatalogSituation[]>;
  selectedScenarioId: string | null;
  selectedExamId: string;
  selectedMode: M1PracticeMode;
}) {
  const customExams = params.snapshot.settings.customExams ?? [];
  const customLanguageProfiles = syncCustomProfilesIntoRegistry(
    params.languageRegistry,
    params.snapshot.settings.customLanguageProfiles,
  );
  const clamped = clampLanguageAxis(
    params.languageRegistry,
    params.snapshot.settings.preferredLanguage,
    params.snapshot.settings.preferredTrack,
    params.snapshot.settings.preferredBand,
    params.manifest,
    params.selectedExamId,
    customExams,
  );
  const normalizedSettings: AppSettings = {
    ...params.snapshot.settings,
    ...(params.snapshot.settings.customLanguageProfiles !== undefined
      ? { customLanguageProfiles }
      : {}),
    preferredLanguage: clamped.language,
    preferredTrack: clamped.track,
    preferredBand: clamped.band,
  };
  const selectedMode = resolvePracticeMode(clamped.track, params.selectedMode);

  let scenariosByKey = params.scenariosByKey;
  let examPacksById = hydrateCustomExamsIntoMap(params.examPacksById, customExams, params.manifest);
  let selectedScenarioId = params.selectedScenarioId;
  let selectedExamId = params.selectedExamId;
  let packError: LingoAppError | null = null;

  if (params.manifest) {
    try {
      const loaded = await loadPacksForAxis({
        manifest: params.manifest,
        packLoader: params.packLoader,
        scenariosByKey,
        examPacksById,
        customScenarios: params.snapshot.customScenarios,
        customExams,
        catalogsByLanguage: params.catalogsByLanguage,
        language: clamped.language,
        track: clamped.track,
        requestedScenarioId: selectedScenarioId,
        requestedExamId: selectedExamId,
      });
      scenariosByKey = loaded.scenariosByKey;
      examPacksById = loaded.examPacksById;
      selectedScenarioId = loaded.selectedScenarioId;
      selectedExamId = loaded.selectedExamId;
    } catch (err) {
      packError = toAppError(err, 'LL-CNT-701');
    }
  }

  return {
    customLanguageProfiles,
    settings: normalizedSettings,
    selectedMode,
    scenariosByKey,
    examPacksById,
    selectedScenarioId,
    selectedExamId,
    packError,
  };
}

function hydrateCustomExamsIntoMap(
  examPacksById: Record<string, ExamPack>,
  customExams: ExamPack[],
  manifest: PackManifest | null,
): Record<string, ExamPack> {
  const manifestIds = manifest ? new Set(manifest.exams.map((e) => e.id)) : null;
  const customIds = new Set(customExams.map((e) => e.id));
  const next: Record<string, ExamPack> = {};
  for (const [id, pack] of Object.entries(examPacksById)) {
    if (!manifestIds || manifestIds.has(id) || customIds.has(id)) {
      next[id] = pack;
    }
  }
  for (const exam of customExams) {
    next[exam.id] = exam;
  }
  return next;
}

async function loadDomainSnapshot(adapters: PlatformAdapters) {
  const [settings, apiKeys, syncToken, mistakes, phrasebook, sessions, customScenarios] =
    await Promise.all([
      adapters.localDb.getSettings(),
      adapters.keyStorage.listKeys(),
      adapters.keyStorage.getLocalSecret('sync_token'),
      adapters.localDb.listMistakes(),
      adapters.localDb.listPhrasebook(),
      adapters.localDb.listSessions(),
      adapters.localDb.listCustomScenarios(),
    ]);

  return {
    settings,
    apiKeys,
    activeKeyId: apiKeys.find((k) => k.isActive)?.id ?? null,
    syncTokenConfigured: Boolean(syncToken),
    mistakes: sortMistakesActive(mistakes),
    phrasebook: [...phrasebook]
      .filter((p) => p.deletedAt == null)
      .sort((a, b) => b.createdAt - a.createdAt),
    sessions: sortSessionsNewestFirst(sessions),
    customScenarios: [...customScenarios].filter((c) => c.deletedAt == null),
  };
}

async function loadPacksForAxis(params: {
  manifest: PackManifest;
  packLoader: PackLoader;
  scenariosByKey: Record<string, ScenarioPack[]>;
  examPacksById: Record<string, ExamPack>;
  customScenarios: CustomScenarioRecord[];
  customExams?: ExamPack[];
  catalogsByLanguage?: Record<LanguageCode, CatalogSituation[]>;
  language: LanguageCode;
  track: TrackId;
  requestedScenarioId?: string | null;
  explicitNullScenario?: boolean;
  requestedExamId: string;
}): Promise<{
  scenariosByKey: Record<string, ScenarioPack[]>;
  examPacksById: Record<string, ExamPack>;
  selectedScenarioId: string | null;
  selectedExamId: string;
}> {
  const {
    manifest,
    packLoader,
    scenariosByKey,
    examPacksById,
    customScenarios,
    customExams = [],
    catalogsByLanguage = {},
    language,
    track,
    requestedScenarioId,
    explicitNullScenario = false,
    requestedExamId,
  } = params;

  const hydratedExamPacks = hydrateCustomExamsIntoMap(examPacksById, customExams, manifest);

  if (track === 'exam') {
    const customExamsForLang = customExams.filter((e) => e.language === language);
    const requestedCustomExam = customExamsForLang.find((e) => e.id === requestedExamId);
    if (requestedCustomExam) {
      return {
        scenariosByKey,
        examPacksById: hydratedExamPacks,
        selectedScenarioId: requestedScenarioId ?? null,
        selectedExamId: requestedCustomExam.id,
      };
    }

    const matchingExams = manifest.exams.filter((e) => e.language === language);
    const examEntry = matchingExams.find((e) => e.id === requestedExamId) ?? matchingExams[0];

    if (!examEntry) {
      const fallbackCustom = customExamsForLang[0];
      return {
        scenariosByKey,
        examPacksById: hydratedExamPacks,
        selectedScenarioId: requestedScenarioId ?? null,
        selectedExamId: fallbackCustom?.id ?? requestedExamId,
      };
    }

    let nextExamPacks = hydratedExamPacks;
    if (!nextExamPacks[examEntry.id]) {
      const loadedExam = await packLoader.loadExamPack(examEntry.path);
      nextExamPacks = { ...nextExamPacks, [examEntry.id]: loadedExam };
    }

    return {
      scenariosByKey,
      examPacksById: nextExamPacks,
      selectedScenarioId: requestedScenarioId ?? null,
      selectedExamId: examEntry.id,
    };
  }

  if (track === 'byo') {
    const byoPacks = selectByoScenarios(customScenarios, language).map((c) => c.pack);
    const matchingRequested =
      requestedScenarioId && byoPacks.some((s) => s.id === requestedScenarioId)
        ? requestedScenarioId
        : (byoPacks[0]?.id ?? null);

    return {
      scenariosByKey,
      examPacksById: hydratedExamPacks,
      selectedScenarioId: explicitNullScenario ? null : matchingRequested,
      selectedExamId: requestedExamId,
    };
  }

  const key = scenarioAxisKey(language, track);
  let nextScenariosByKey = scenariosByKey;
  let trackScenarios = scenariosByKey[key];

  if (!trackScenarios) {
    const entries = manifest.scenarios.filter(
      (entry) => entry.language === language && entry.track === track,
    );
    const loadedGroups = await Promise.all(
      entries.map((entry) => packLoader.loadScenarioPackFile(entry.path)),
    );
    trackScenarios = loadedGroups.flat();
    nextScenariosByKey = { ...scenariosByKey, [key]: trackScenarios };
  }

  const matchesCatalogOrAi = Boolean(
    requestedScenarioId &&
    (selectAiCatalogScenarios(customScenarios, language).some(
      (c) => c.pack.id === requestedScenarioId,
    ) ||
      (catalogsByLanguage[language] ?? []).some((sit) => sit.id === requestedScenarioId)),
  );

  let nextScenarioId: string | null;
  if (explicitNullScenario) {
    nextScenarioId = null;
  } else if (
    requestedScenarioId &&
    (trackScenarios.some((s) => s.id === requestedScenarioId) || matchesCatalogOrAi)
  ) {
    nextScenarioId = requestedScenarioId;
  } else {
    nextScenarioId = trackScenarios[0]?.id ?? null;
  }

  return {
    scenariosByKey: nextScenariosByKey,
    examPacksById: hydratedExamPacks,
    selectedScenarioId: nextScenarioId,
    selectedExamId: requestedExamId,
  };
}

function createLazyPackLoader(): PackLoader {
  let resolvedLoader: PackLoader | null = null;
  let loaderPromise: Promise<PackLoader> | null = null;

  const getLoader = (): Promise<PackLoader> => {
    if (resolvedLoader) {
      return Promise.resolve(resolvedLoader);
    }
    if (!loaderPromise) {
      loaderPromise = import('../core/packs/PackLoader').then((mod) => {
        resolvedLoader = mod.createPackLoader();
        return resolvedLoader;
      });
    }
    return loaderPromise;
  };

  return {
    async loadManifest() {
      return (await getLoader()).loadManifest();
    },
    async loadScenarioPackFile(path: string) {
      return (await getLoader()).loadScenarioPackFile(path);
    },
    async loadExamPack(path: string) {
      return (await getLoader()).loadExamPack(path);
    },
    async loadStudyPathPack(path: string) {
      const loader = await getLoader();
      if (!loader.loadStudyPathPack) {
        throw createAppError('LL-CNT-701', { safeContext: { reason: 'study_path_unsupported' } });
      }
      return loader.loadStudyPathPack(path);
    },
    peekStudyPathPack(path: string) {
      return resolvedLoader?.peekStudyPathPack?.(path);
    },
    async loadCatalogPack(path: string) {
      const loader = await getLoader();
      if (!loader.loadCatalogPack) {
        throw createAppError('LL-CNT-701', { safeContext: { reason: 'catalog_unsupported' } });
      }
      return loader.loadCatalogPack(path);
    },
    async loadImageAsBase64(path: string) {
      return (await getLoader()).loadImageAsBase64(path);
    },
    clearCache() {
      resolvedLoader?.clearCache();
    },
  };
}

function buildInitialDataState() {
  return {
    adapters: null as PlatformAdapters | null,
    bootstrapped: false,
    dbMode: 'normal' as const,
    isSecureContext: detectIsSecureContext(),
    activeScreen: 'home' as AppScreen,
    activeLibraryTab: 'mistakes' as LibraryTabId,
    settingsFocusSection: null as SettingsFocusSection | null,
    theme: 'light' as AppTheme,
    appVersion: detectDefaultAppVersion(),

    settings: createDefaultSettings(),
    apiKeys: [] as ApiKeyProfile[],
    activeKeyId: null as string | null,
    mistakes: [] as MistakeEntry[],
    phrasebook: [] as PhrasebookEntry[],
    sessions: [] as SessionRecord[],
    customScenarios: [] as CustomScenarioRecord[],
    customLanguageProfiles: [] as LanguageProfile[],
    byoFallbackNotice: null as LingoAppError | null,

    manifest: null as PackManifest | null,
    scenariosByKey: {} as Record<string, ScenarioPack[]>,
    examPacksById: {} as Record<string, ExamPack>,
    catalogsByLanguage: {} as Record<LanguageCode, CatalogSituation[]>,
    selectedSituationTwistIndex: null as number | null,
    catalogWarmupById: {} as Record<string, SituationWarmupData>,
    selectedScenarioId: null as string | null,
    selectedExamId: DEFAULT_EXAM_ID,
    examPartFilter: 'all',
    selectedMode: 'roleplay' as M1PracticeMode,
    debateDraft: {
      motion: 'AI assistants will make bilingual communication effortless for everyone.',
      userStance: 'pro' as const,
    },
    activeStudyPathLessonId: null as string | null,

    pwaUpdateAvailable: false,
    pwaApplyUpdate: null as (() => Promise<void>) | null,

    syncTokenConfigured: false,
    syncBusy: false,
    syncLastResult: null as CloudSyncResult | null,
    googleAuthStatus: 'unknown' as GoogleAuthStatus,
    googleUser: null as GoogleAuthUser | null,
    googleDbReady: false,
    keySyncUnlocked: false,
    googleAuthError: null as string | null,
    lastAppError: null as LingoAppError | null,

    packLoader: createLazyPackLoader(),
    restClient: createLazyRestClient(),
    languageRegistry: new LanguageRegistry(),
  };
}

/**
 * Root application, Key Vault, Library, Pack, PWA, and Cloud Sync Zustand store (`SPEC-P1-M1`).
 * Receives platform adapters via `bootstrap()` and depends strictly on `src/core/`.
 */
export type SettingsFocusSection = 'backup' | 'model' | 'sync';

function recoveryActionToSettingsSection(
  action: RecoveryAction | undefined,
): SettingsFocusSection | null {
  if (action === 'EXPORT_BACKUP') return 'backup';
  if (action === 'SELECT_MODEL') return 'model';
  if (action === 'CONFIGURE_SYNC') return 'sync';
  return null;
}

/**
 * Recovery target of the live session error (`EXPORT_BACKUP` / `SELECT_MODEL`). Stage error CTAs
 * call `resetToIdle()` (clearing the session error) and then `setActiveScreen('settings')` in the
 * same tick, so the target is promoted to `pendingRecoverySection` only when the error clears and
 * expires on the next macrotask. A plain nav click to Settings never consumes it.
 */
let activeErrorSection: SettingsFocusSection | null = null;
let pendingRecoverySection: SettingsFocusSection | null = null;
let pendingRecoveryTimer: ReturnType<typeof setTimeout> | null = null;

function clearPendingRecoverySection(): void {
  pendingRecoverySection = null;
  if (pendingRecoveryTimer !== null) {
    clearTimeout(pendingRecoveryTimer);
    pendingRecoveryTimer = null;
  }
}
let recoveryIntentSubscribed = false;

/**
 * Subscribes to session errors so a recovery CTA can deep-link Settings. `sessionStore` calls this once
 * when it loads (it imports this module, so the reverse static import would be a cycle); until then no
 * session exists, hence nothing to observe — and the large store stays off the first-paint path.
 */
export function attachRecoveryIntentSubscription(store: {
  subscribe(
    listener: (
      state: { error: { recoveryAction?: unknown } | null },
      prev: { error: { recoveryAction?: unknown } | null },
    ) => void,
  ): () => void;
}): void {
  if (recoveryIntentSubscribed) return;
  recoveryIntentSubscribed = true;
  store.subscribe((state, prev) => {
    if (state.error && state.error !== prev.error) {
      clearPendingRecoverySection();
      activeErrorSection = recoveryActionToSettingsSection(
        state.error.recoveryAction as Parameters<typeof recoveryActionToSettingsSection>[0],
      );
    } else if (!state.error && prev.error) {
      clearPendingRecoverySection();
      if (activeErrorSection) {
        pendingRecoverySection = activeErrorSection;
        pendingRecoveryTimer = setTimeout(clearPendingRecoverySection, 0);
      }
      activeErrorSection = null;
    }
  });
}

export const useAppStore = create<AppStoreState>()((set, get) => ({
  ...buildInitialDataState(),

  async bootstrap(adapters, options = {}) {
    const packLoader = options.packLoader ?? get().packLoader;
    const restClient = options.restClient ?? get().restClient;
    const languageRegistry = options.languageRegistry ?? get().languageRegistry;
    const isSecureContext =
      options.isSecureContext ?? (adapters.target === 'capacitor' ? true : detectIsSecureContext());
    const appVersion = options.appVersion ?? get().appVersion;

    // The manifest fetch does not depend on the database: start it now so the network round trip
    // overlaps the DB open + snapshot read instead of following them (first paint waits for both).
    const manifestRequest = packLoader.loadManifest().then(
      (loaded) => ({ loaded, error: null as unknown }),
      (error: unknown) => ({ loaded: null, error }),
    );
    const { mode } = await adapters.localDb.open();
    try {
      // A hint only: never hold the first render for it (it can wait on a browser prompt).
      void Promise.resolve(globalThis.navigator?.storage?.persist?.()).catch(() => undefined);
    } catch {
      // Optional persistent storage hint; safe to ignore when unavailable.
    }

    const snapshot = await loadDomainSnapshot(adapters);
    let manifest = get().manifest;
    let lastAppError: LingoAppError | null =
      mode === 'versionless_fallback' ? createAppError('LL-DB-601') : null;

    const manifestResult = await manifestRequest;
    if (manifestResult.loaded) {
      manifest = manifestResult.loaded;
    } else {
      lastAppError = toAppError(manifestResult.error, 'LL-CNT-701');
    }

    const reconciled = await reconcileSnapshotState({
      snapshot,
      languageRegistry,
      packLoader,
      manifest,
      scenariosByKey: get().scenariosByKey,
      examPacksById: get().examPacksById,
      catalogsByLanguage: get().catalogsByLanguage,
      selectedScenarioId: get().selectedScenarioId,
      selectedExamId: get().selectedExamId,
      selectedMode: get().selectedMode,
    });
    if (reconciled.packError) {
      lastAppError = reconciled.packError;
    }

    // Preferences changed while the database was still opening win over the stored ones (no flicker).
    const pending = pendingBootSettings;
    pendingBootSettings = null;
    const bootSettings = pending ? { ...reconciled.settings, ...pending } : reconciled.settings;

    set({
      adapters,
      bootstrapped: true,
      dbMode: mode,
      isSecureContext,
      appVersion,
      packLoader,
      restClient,
      languageRegistry,
      ...snapshot,
      customLanguageProfiles: reconciled.customLanguageProfiles,
      byoFallbackNotice: null,
      theme: bootSettings.theme ?? 'light',
      settings: bootSettings,
      selectedMode: reconciled.selectedMode,
      manifest,
      scenariosByKey: reconciled.scenariosByKey,
      examPacksById: reconciled.examPacksById,
      selectedScenarioId: reconciled.selectedScenarioId,
      selectedExamId: reconciled.selectedExamId,
      lastAppError,
    });
    migrateLegacySystemTheme(get().settings.theme, get().setTheme);

    markReturningVisitor();

    if (pending) {
      void get()
        .updateSettings(pending, { silent: true })
        .catch(() => undefined);
    }

    if (adapters.target === 'web' && !globalThis.__LINGO_TEST_ADAPTERS__?.cloudSync) {
      void get().refreshGoogleAuth();
    }
  },

  setActiveScreen(screen) {
    if (screen !== 'settings') {
      clearPendingRecoverySection();
      set({ activeScreen: screen, settingsFocusSection: null });
      return;
    }
    const section = pendingRecoverySection;
    clearPendingRecoverySection();
    set({ activeScreen: screen, settingsFocusSection: section });
  },

  clearSettingsFocusSection() {
    set({ settingsFocusSection: null });
  },

  setActiveLibraryTab(tab) {
    set({ activeLibraryTab: tab });
  },

  openLibraryTab(tab) {
    set({ activeLibraryTab: tab, activeScreen: 'review' });
  },

  setTheme(theme) {
    set((state) => ({
      theme,
      settings: { ...state.settings, theme },
    }));
    void get()
      .updateSettings({ theme })
      .catch(() => undefined);
  },

  async setUiLanguage(language) {
    if (!(await applyUiLanguage(language))) {
      return false;
    }
    await get().updateSettings({ uiLanguage: language });
    return true;
  },

  clearLastError() {
    set({ lastAppError: null });
  },

  setPwaUpdateReady(applyFn) {
    set({ pwaUpdateAvailable: true, pwaApplyUpdate: applyFn });
  },

  async triggerPwaUpdate() {
    const applyFn = get().pwaApplyUpdate;
    if (!applyFn) {
      return;
    }
    try {
      await applyFn();
      set({ pwaUpdateAvailable: false, pwaApplyUpdate: null });
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-706');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async updateSettings(patch, options) {
    const current = get().settings;
    if (patch.syncEndpointUrl !== undefined && !isValidSyncEndpointUrl(patch.syncEndpointUrl)) {
      const appErr = createAppError('LL-SYNC-802', {
        safeContext: { reason: 'invalid_sync_endpoint' },
      });
      set({ lastAppError: appErr });
      throw appErr;
    }

    const endpointChanged =
      patch.syncEndpointUrl !== undefined &&
      patch.syncEndpointUrl.trim() !== (current.syncEndpointUrl?.trim() ?? '/api/sync');

    const next: AppSettings = {
      ...current,
      ...patch,
      ...(endpointChanged ? { syncCursor: null, lastSyncedAt: null } : {}),
      id: 'default',
      updatedAt: Date.now(),
    };
    const adapters = get().adapters;
    if (!adapters) {
      pendingBootSettings = { ...pendingBootSettings, ...patch };
    }
    // The tap shows at once and the write follows: waiting for IndexedDB first left switches,
    // stars and pickers dead for one database round trip on a phone (`UX-PERF-17`). A failed write
    // puts the earlier settings back, unless a newer change already replaced this one.
    const previousTheme = get().theme;
    set((state) => ({
      settings: next,
      theme: next.theme ?? state.theme,
    }));
    if (adapters) {
      try {
        await adapters.localDb.saveSettings(next);
      } catch (err) {
        const appErr = toAppError(err, 'LL-DB-603');
        if (get().settings === next) {
          set({ settings: current, theme: previousTheme });
        }
        if (!options?.silent) {
          set({ lastAppError: appErr });
        }
        throw appErr;
      }
    }
    if (patch.syncCursor === undefined && patch.lastSyncedAt === undefined) {
      scheduleAutoGoogleSync(get);
    }
  },

  async selectSetupAxis(patch) {
    const requestSeq = ++axisSelectionSeq;
    axisSelectionsInFlight += 1;
    let anchorWritten = !patch.journeyAnchor;
    const state = get();
    let manifest = state.manifest;
    try {
      if (!manifest) {
        manifest = await state.packLoader.loadManifest();
        if (requestSeq !== axisSelectionSeq) {
          return;
        }
      }
      const latestForClamp = get();
      const clamped = clampLanguageAxis(
        latestForClamp.languageRegistry,
        patch.language ?? latestForClamp.settings.preferredLanguage,
        patch.track ?? latestForClamp.settings.preferredTrack,
        patch.band ?? latestForClamp.settings.preferredBand,
        manifest,
        patch.examId ?? latestForClamp.selectedExamId,
        latestForClamp.settings.customExams ?? [],
      );

      const nextMode = resolvePracticeMode(
        clamped.track,
        patch.mode ?? latestForClamp.selectedMode,
      );
      const nextExamPartFilter = patch.examPartFilter ?? latestForClamp.examPartFilter;

      const latestBeforeLoad = get();
      const loaded = await loadPacksForAxis({
        manifest,
        packLoader: latestBeforeLoad.packLoader,
        scenariosByKey: latestBeforeLoad.scenariosByKey,
        examPacksById: latestBeforeLoad.examPacksById,
        customScenarios: latestBeforeLoad.customScenarios,
        customExams: latestBeforeLoad.settings.customExams ?? [],
        catalogsByLanguage: latestBeforeLoad.catalogsByLanguage,
        language: clamped.language,
        track: clamped.track,
        requestedScenarioId:
          patch.scenarioId !== undefined ? patch.scenarioId : latestBeforeLoad.selectedScenarioId,
        explicitNullScenario: patch.scenarioId === null,
        requestedExamId: patch.examId ?? latestBeforeLoad.selectedExamId,
      });
      // Journey anchors (`WP-1.5c`, lazy XP chunk): a verified placement merges in; otherwise a
      // `self` anchor follows a band the user picked. A failed chunk load skips the anchor only.
      const journeyOps =
        patch.journeyAnchor || (patch.bandEditedByUser && get().settings.speakingJourneyByLanguage)
          ? await loadXpEngine().catch(() => null)
          : null;
      if (requestSeq !== axisSelectionSeq) {
        return;
      }

      const latest = get();
      if (!journeyOps && patch.journeyAnchor) {
        anchorWritten = true;
        queueJourneyAnchor(patch.journeyAnchor, latest.settings.speakingJourneyByLanguage);
      }
      const queuedAnchors = pendingJourneyAnchors;
      const axisChanged =
        clamped.language !== latest.settings.preferredLanguage ||
        clamped.track !== latest.settings.preferredTrack ||
        clamped.band !== latest.settings.preferredBand;

      const journey = latest.settings.speakingJourneyByLanguage;
      const axisJourney = journeyOps
        ? journeyOps.journeyAfterAxis(
            journey,
            patch.journeyAnchor,
            clamped.language,
            patch.bandEditedByUser && clamped.band,
            Date.now(),
          )
        : journey;
      const nextJourney = queuedAnchors
        ? mergeJourneyAnchors(axisJourney, queuedAnchors)
        : axisJourney;
      const settingsChanged = axisChanged || nextJourney !== journey;

      const nextSettings: AppSettings = settingsChanged
        ? {
            ...latest.settings,
            preferredLanguage: clamped.language,
            preferredTrack: clamped.track,
            preferredBand: clamped.band,
            ...(nextJourney ? { speakingJourneyByLanguage: nextJourney } : {}),
            updatedAt: Date.now(),
          }
        : latest.settings;

      if (settingsChanged && latest.adapters) {
        await latest.adapters.localDb.saveSettings(nextSettings);
        if (requestSeq !== axisSelectionSeq) {
          return;
        }
      }

      set({
        manifest,
        settings: nextSettings,
        selectedMode: nextMode,
        scenariosByKey: loaded.scenariosByKey,
        examPacksById: loaded.examPacksById,
        selectedScenarioId: loaded.selectedScenarioId,
        selectedSituationTwistIndex:
          loaded.selectedScenarioId !== latest.selectedScenarioId
            ? null
            : latest.selectedSituationTwistIndex,
        selectedExamId: loaded.selectedExamId,
        examPartFilter: nextExamPartFilter,
        lastAppError: null,
      });
      anchorWritten = true;
      if (pendingJourneyAnchors === queuedAnchors) {
        pendingJourneyAnchors = undefined;
      }
    } catch (err) {
      if (requestSeq !== axisSelectionSeq) {
        return;
      }
      const appErr = toAppError(err, 'LL-CNT-701');
      set({ lastAppError: appErr });
      throw appErr;
    } finally {
      axisSelectionsInFlight -= 1;
      if (!anchorWritten && patch.journeyAnchor) {
        queueJourneyAnchor(patch.journeyAnchor, get().settings.speakingJourneyByLanguage);
      }
      const leftover = pendingJourneyAnchors;
      if (leftover && axisSelectionsInFlight === 0) {
        pendingJourneyAnchors = undefined;
        void get()
          .updateSettings(
            {
              speakingJourneyByLanguage: mergeJourneyAnchors(
                get().settings.speakingJourneyByLanguage,
                leftover,
              ),
            },
            { silent: true },
          )
          .catch(() => {
            pendingJourneyAnchors = mergeJourneyAnchors(pendingJourneyAnchors, leftover);
          });
      }
    }
  },

  async loadCatalogForLanguage(lang) {
    const cached = get().catalogsByLanguage[lang];
    if (cached) {
      return cached;
    }
    try {
      const state = get();
      const manifest = state.manifest ?? (await state.packLoader.loadManifest());
      if (!get().manifest) {
        set({ manifest });
      }
      const catalogEntry = manifest.catalogs?.find((c) => c.language === lang);
      if (!catalogEntry || !state.packLoader.loadCatalogPack) {
        return [];
      }
      const items = await state.packLoader.loadCatalogPack(catalogEntry.path);
      set((prev) => ({
        catalogsByLanguage: {
          ...prev.catalogsByLanguage,
          [lang]: items,
        },
        lastAppError: null,
      }));
      return items;
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-701');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async selectCatalogSituation(situationId, twistIndex = null) {
    const state = get();
    const prefLang = state.settings.preferredLanguage;
    let found =
      (state.catalogsByLanguage[prefLang] ?? []).find((sit) => sit.id === situationId) ?? null;
    if (!found) {
      for (const items of Object.values(state.catalogsByLanguage)) {
        const match = items.find((sit) => sit.id === situationId);
        if (match) {
          found = match;
          break;
        }
      }
    }
    if (!found) {
      found =
        selectAiCatalogSituations(state.customScenarios).find((sit) => sit.id === situationId) ??
        null;
    }
    if (!found) {
      const err = createAppError('LL-CNT-702', { safeContext: { situationId } });
      set({ lastAppError: err });
      throw err;
    }

    const derivedTrack = deriveTrackFromCatalog(found.level, found.domain);
    const targetBand = mapCatalogLevelToTargetBand(
      found.language,
      resolveSituationNativeLevel(found),
      state.settings.preferredBand,
    );
    await get().selectSetupAxis({
      language: found.language,
      track: derivedTrack,
      band: targetBand,
      scenarioId: found.id,
    });
    set({ selectedSituationTwistIndex: twistIndex ?? null });
  },

  async hydrateCatalogWarmup(situation) {
    const state = get();
    const memCached = state.catalogWarmupById[situation.id];
    if (memCached) {
      return { ...memCached, fromCache: true, fallbackUsed: false };
    }
    const localCached = readWarmupFromLocalStorage(situation.id);
    if (localCached) {
      set((prev) => ({
        catalogWarmupById: {
          ...prev.catalogWarmupById,
          [situation.id]: localCached,
        },
      }));
      return { ...localCached, fromCache: true, fallbackUsed: false };
    }

    const activeKeyData = state.adapters
      ? await state.adapters.keyStorage.getActiveKey().catch(() => null)
      : null;

    try {
      const { hydrateSituationWarmup } = await import('../core/gemini/CatalogAiGenerator');
      const result = await hydrateSituationWarmup({
        situation,
        apiKey: activeKeyData?.rawApiKey,
        modelId: state.settings.evaluatorModelId,
        discoveredEvalModels: activeKeyData?.profile.discoveredEvalModels,
        restClient: state.restClient,
      });

      if (!result.fallbackUsed) {
        const warmupData: SituationWarmupData = {
          warmupPhrases: result.warmupPhrases,
          templates: result.templates,
          staticHints: result.staticHints,
        };
        writeWarmupToLocalStorage(situation.id, warmupData);
        set((prev) => ({
          catalogWarmupById: {
            ...prev.catalogWarmupById,
            [situation.id]: warmupData,
          },
          lastAppError: null,
        }));
      }
      return result;
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-707');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async saveAiCatalogSituations(situations) {
    const adapters = requireAdapters(get());
    const { compileCatalogSituationToScenario } = await import('../core/packs/CatalogCompiler');
    const now = Date.now();
    const records: CustomScenarioRecord[] = situations.map((sit) => ({
      id: sit.id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      pack: compileCatalogSituationToScenario(sit),
    }));

    try {
      for (const record of records) {
        await adapters.localDb.saveCustomScenario(record);
      }
      const reloaded = await adapters.localDb.listCustomScenarios();
      set({
        customScenarios: reloaded.filter((c) => c.deletedAt == null),
        lastAppError: null,
      });
      return records;
    } catch (err) {
      const appErr = toAppError(err, 'LL-DB-603');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async generateAiCatalogBatch(opts) {
    const adapters = requireAdapters(get());
    const initialLanguage = opts.language ?? get().settings.preferredLanguage;
    const activeKeyData = await adapters.keyStorage.getActiveKey().catch(() => null);
    if (!activeKeyData?.rawApiKey?.trim()) {
      const err = createAppError('LL-AUTH-101');
      set({ lastAppError: err });
      throw err;
    }

    if (!get().catalogsByLanguage[initialLanguage]) {
      await get()
        .loadCatalogForLanguage(initialLanguage)
        .catch(() => []);
    }

    const state = get();
    const cleanNativeLevel = opts.nativeLevel?.trim() || undefined;
    const existingFromCatalog = (state.catalogsByLanguage[initialLanguage] ?? []).filter(
      (s) =>
        s.level === opts.level &&
        (cleanNativeLevel === undefined || resolveSituationNativeLevel(s) === cleanNativeLevel),
    );
    const existingFromAi = selectAiCatalogSituations(
      state.customScenarios,
      initialLanguage,
      opts.level,
      cleanNativeLevel,
    );
    const existingSituations = [...existingFromCatalog, ...existingFromAi];

    try {
      const { expandCatalogSituations } = await import('../core/gemini/CatalogAiGenerator');
      const result = await expandCatalogSituations({
        language: initialLanguage,
        level: opts.level,
        ...(cleanNativeLevel ? { nativeLevel: cleanNativeLevel } : {}),
        domain: opts.domain,
        topicHint: opts.topicHint,
        count: opts.count,
        existingSituations,
        apiKey: activeKeyData.rawApiKey,
        modelId: state.settings.evaluatorModelId,
        discoveredEvalModels: activeKeyData.profile.discoveredEvalModels,
        restClient: state.restClient,
      });
      await get().saveAiCatalogSituations(result.situations);
      return result.situations;
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-707');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async saveCustomExamPack(exam) {
    const { BoundedCustomExamPackSchema, parseWithSchema } =
      await import('../core/storage/schemas');
    const validated = parseWithSchema(BoundedCustomExamPackSchema, exam, 'LL-CNT-707');
    const existing = get().settings.customExams ?? [];
    const deduped = existing.filter((e) => e.id !== validated.id);
    const nextExams = [...deduped, validated].slice(-MAX_CUSTOM_EXAMS);

    await get().updateSettings({ customExams: nextExams });
    const prevState = get();
    const manifestIds = new Set((prevState.manifest?.exams ?? []).map((e) => e.id));
    const activeCustomIds = new Set(nextExams.map((e) => e.id));
    const selectedWasEvicted =
      !activeCustomIds.has(prevState.selectedExamId) &&
      !manifestIds.has(prevState.selectedExamId) &&
      existing.some((e) => e.id === prevState.selectedExamId);

    let nextSelectedExamId = prevState.selectedExamId;
    if (selectedWasEvicted) {
      const available = selectAllExamsForLanguage(
        prevState.manifest,
        { customExams: nextExams },
        prevState.settings.preferredLanguage,
      );
      nextSelectedExamId = available[0]?.id ?? DEFAULT_EXAM_ID;
    }

    set((s) => {
      const nextById = { ...s.examPacksById, [validated.id]: validated };
      const sManifestIds = new Set((s.manifest?.exams ?? []).map((e) => e.id));
      for (const prev of existing) {
        if (!activeCustomIds.has(prev.id) && !sManifestIds.has(prev.id)) {
          delete nextById[prev.id];
        }
      }
      return {
        examPacksById: nextById,
        selectedExamId: nextSelectedExamId,
        lastAppError: null,
      };
    });

    if (selectedWasEvicted && get().settings.preferredTrack === 'exam') {
      await get()
        .selectSetupAxis({ examId: nextSelectedExamId })
        .catch(() => undefined);
    }
    return nextExams;
  },

  async deleteCustomExamPack(id) {
    const existing = get().settings.customExams ?? [];
    if (!existing.some((e) => e.id === id)) {
      return;
    }
    const nextExams = existing.filter((e) => e.id !== id);
    await get().updateSettings({ customExams: nextExams });

    const prevState = get();
    const wasSelected = prevState.selectedExamId === id;
    const available = wasSelected
      ? selectAllExamsForLanguage(
          prevState.manifest,
          { customExams: nextExams },
          prevState.settings.preferredLanguage,
        )
      : [];
    const nextSelectedExamId = wasSelected
      ? (available[0]?.id ?? DEFAULT_EXAM_ID)
      : prevState.selectedExamId;

    set((s) => {
      const manifestIds = new Set((s.manifest?.exams ?? []).map((e) => e.id));
      const nextById = { ...s.examPacksById };
      if (!manifestIds.has(id)) {
        delete nextById[id];
      }
      return {
        examPacksById: nextById,
        selectedExamId: nextSelectedExamId,
        lastAppError: null,
      };
    });

    if (wasSelected && get().settings.preferredTrack === 'exam') {
      await get()
        .selectSetupAxis({ examId: nextSelectedExamId })
        .catch(() => undefined);
    }
  },

  async generateCustomExam(opts) {
    const adapters = requireAdapters(get());
    const state = get();
    const activeKeyData = await adapters.keyStorage.getActiveKey().catch(() => null);
    if (!activeKeyData?.rawApiKey?.trim()) {
      const err = createAppError('LL-AUTH-101');
      set({ lastAppError: err });
      throw err;
    }

    try {
      const { generateAiExamPack } = await import('../core/gemini/CatalogAiGenerator');
      const exam = await generateAiExamPack({
        examType: opts.examType,
        language: opts.language,
        topicHint: opts.topicHint,
        apiKey: activeKeyData.rawApiKey,
        modelId: state.settings.evaluatorModelId,
        discoveredEvalModels: activeKeyData.profile.discoveredEvalModels,
        restClient: state.restClient,
      });
      await get().saveCustomExamPack(exam);
      return exam;
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-707');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async markSituationCompleted(id) {
    const cleanId = id.trim();
    if (!cleanId) {
      return;
    }
    const prev = get().settings.completedSituationIds ?? [];
    if (prev.includes(cleanId)) {
      return;
    }
    const next = [...prev, cleanId].slice(-5000);
    await get().updateSettings({ completedSituationIds: next });
  },

  async toggleFavoriteSituation(id) {
    const cleanId = id.trim();
    if (!cleanId) {
      return;
    }
    const prev = get().settings.favoriteSituationIds ?? [];
    const next = prev.includes(cleanId)
      ? prev.filter((item) => item !== cleanId)
      : [...prev, cleanId].slice(-5000);
    await get().updateSettings({ favoriteSituationIds: next });
  },

  async setDailySpeakingGoal(minutes) {
    await get().updateSettings({ dailySpeakingGoalMinutes: minutes });
  },

  async ensureJourneyAnchor(language) {
    const { withSelfAnchor } = await loadXpEngine();
    const { settings, sessions } = get();
    const next = withSelfAnchor(settings, sessions, language, Date.now());
    if (next) {
      // Background bookkeeping: a failed save must not raise the error banner (`WP-1.5c`).
      await get().updateSettings({ speakingJourneyByLanguage: next }, { silent: true });
    }
  },

  async addAndTestApiKey(label, rawKey, customLiveModelId) {
    const adapters = requireAdapters(get());
    const trimmedKey = rawKey.trim();
    // Key-form errors are shown inline by `GeminiApiKeyPanel`; they must not reach the global banner (UX-NAV-13).
    if (!trimmedKey) {
      throw createAppError('LL-AUTH-101');
    }

    const customModel = customLiveModelId?.trim();
    let discovered: DiscoveredModels;
    try {
      discovered = await get().restClient.discoverModels(
        trimmedKey,
        customModel ? { customLiveModelId: customModel } : undefined,
      );
    } catch (err) {
      throw toAppError(err, 'LL-AUTH-102');
    }

    const profile: ApiKeyProfile = {
      id: generateId('key'),
      label: label.trim() || 'Gemini Key',
      apiKey: trimmedKey,
      isActive: true,
      discoveredLiveModels: discovered.liveModels,
      discoveredEvalModels: discovered.evalModels,
      discoveredTranslateModels: discovered.translateModels,
      ...(discovered.decisionModels && discovered.decisionModels.length > 0
        ? { discoveredDecisionModels: discovered.decisionModels }
        : {}),
      updatedAt: Date.now(),
    };

    try {
      await adapters.keyStorage.saveKey(profile);
      const keys = await adapters.keyStorage.listKeys();
      const currentSettings = get().settings;
      const discoveredDecision = discovered.decisionModels ?? [];
      const recommendedDecision =
        discovered.recommendedDecisionModel ?? discoveredDecision[0] ?? '';
      const nextDecisionModelId =
        currentSettings.decisionModelId &&
        discoveredDecision.includes(currentSettings.decisionModelId)
          ? currentSettings.decisionModelId
          : recommendedDecision || currentSettings.decisionModelId;
      const nextSettings: AppSettings = {
        ...currentSettings,
        liveModelId: customModel || discovered.recommendedLiveModel || currentSettings.liveModelId,
        evaluatorModelId: discovered.recommendedEvalModel || currentSettings.evaluatorModelId,
        translateModelId:
          discovered.recommendedTranslateModel ||
          discovered.translateModels[0] ||
          currentSettings.translateModelId,
        ...(nextDecisionModelId ? { decisionModelId: nextDecisionModelId } : {}),
        ...(recommendedDecision
          ? { decisionEnabled: currentSettings.decisionEnabled ?? true }
          : {}),
        updatedAt: Date.now(),
      };
      await adapters.localDb.saveSettings(nextSettings);

      const savedRecord = keys.find((k) => k.id === profile.id) ?? { ...profile, apiKey: '' };
      set({
        apiKeys: keys,
        activeKeyId: savedRecord.id,
        settings: nextSettings,
        lastAppError: null,
      });
      if (get().keySyncUnlocked) {
        scheduleAutoGoogleSync(get);
      }
      return { profile: savedRecord, discovered };
    } catch (err) {
      throw toAppError(err, 'LL-AUTH-103');
    }
  },

  async switchActiveKey(id) {
    const adapters = requireAdapters(get());
    try {
      await adapters.keyStorage.setActiveKey(id);
      const keys = await adapters.keyStorage.listKeys();
      const activeKey = keys.find((k) => k.isActive) ?? keys.find((k) => k.id === id);
      const activeId = activeKey?.id ?? id;

      let nextSettings = get().settings;
      if (activeKey) {
        const pickReconciledModel = (
          current: string,
          discovered: ReadonlyArray<string>,
        ): string => {
          if (discovered.length === 0) return current;
          const top = discovered[0]!;
          if (!discovered.includes(current)) return top;
          if (!isGemini4Model(current) && isGemini4Model(top)) return top;
          return current;
        };
        const nextLive = pickReconciledModel(
          nextSettings.liveModelId,
          activeKey.discoveredLiveModels,
        );
        const nextEval = pickReconciledModel(
          nextSettings.evaluatorModelId,
          activeKey.discoveredEvalModels,
        );
        const nextTranslate = pickReconciledModel(
          nextSettings.translateModelId,
          activeKey.discoveredTranslateModels ?? [],
        );
        const discoveredDecision = activeKey.discoveredDecisionModels ?? [];
        const nextDecision =
          discoveredDecision.length > 0
            ? pickReconciledModel(nextSettings.decisionModelId ?? '', discoveredDecision)
            : nextSettings.decisionModelId;
        if (
          nextLive !== nextSettings.liveModelId ||
          nextEval !== nextSettings.evaluatorModelId ||
          nextTranslate !== nextSettings.translateModelId ||
          nextDecision !== nextSettings.decisionModelId
        ) {
          nextSettings = {
            ...nextSettings,
            liveModelId: nextLive,
            evaluatorModelId: nextEval,
            translateModelId: nextTranslate,
            ...(nextDecision !== undefined ? { decisionModelId: nextDecision } : {}),
            updatedAt: Date.now(),
          };
          await adapters.localDb.saveSettings(nextSettings);
        }
      }

      set({ apiKeys: keys, activeKeyId: activeId, settings: nextSettings, lastAppError: null });
      if (get().keySyncUnlocked) {
        scheduleAutoGoogleSync(get);
      }
    } catch (err) {
      throw toAppError(err, 'LL-AUTH-101');
    }
  },

  async deleteApiKey(id) {
    const adapters = requireAdapters(get());
    try {
      await adapters.keyStorage.deleteKey(id);
      const keys = await adapters.keyStorage.listKeys();
      const activeId = keys.find((k) => k.isActive)?.id ?? null;
      set({ apiKeys: keys, activeKeyId: activeId, lastAppError: null });
      if (get().keySyncUnlocked) {
        scheduleAutoGoogleSync(get);
      }
    } catch (err) {
      throw toAppError(err, 'LL-AUTH-103');
    }
  },

  async pinPhrase(input) {
    const adapters = requireAdapters(get());
    const trimmedPhrase = input.phrase.trim();
    if (!trimmedPhrase) {
      const err = createAppError('LL-EVAL-502', {
        safeContext: { reason: 'empty_pin_phrase' },
      });
      set({ lastAppError: err });
      throw err;
    }
    const normalizedLower = trimmedPhrase.toLowerCase();

    const existing = get().phrasebook.find(
      (entry) =>
        entry.language === input.language &&
        !entry.deletedAt &&
        entry.phrase.trim().toLowerCase() === normalizedLower,
    );
    if (existing) {
      return existing;
    }

    const now = Date.now();
    const entry: PhrasebookEntry = {
      id: generateId('phrase'),
      language: input.language,
      phrase: trimmedPhrase,
      ...(input.phonetics ? { phonetics: input.phonetics } : {}),
      meaningVi: input.meaningVi.trim() || trimmedPhrase,
      targetBand: get().settings.preferredBand,
      ...(input.contextNote ? { contextNote: input.contextNote } : {}),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    await adapters.localDb.savePhrase(entry);
    set((state) => ({
      phrasebook: [entry, ...state.phrasebook],
      lastAppError: null,
    }));
    scheduleAutoGoogleSync(get);
    return entry;
  },

  async markPhrasesPracticed(phraseIds, nowOrOpts = Date.now()) {
    const now = typeof nowOrOpts === 'number' ? nowOrOpts : (nowOrOpts?.now ?? Date.now());
    const regressedSet = new Set(
      typeof nowOrOpts === 'object' && Array.isArray(nowOrOpts?.regressedIds)
        ? nowOrOpts.regressedIds.map((id) => id.trim()).filter(Boolean)
        : [],
    );
    const uniqueIds = new Set([
      ...phraseIds.map((id) => id.trim()).filter(Boolean),
      ...regressedSet,
    ]);
    if (uniqueIds.size === 0) {
      return;
    }
    const adapters = get().adapters;
    const current = get().phrasebook;
    const updatedEntries: PhrasebookEntry[] = [];
    const nextPhrasebook = current.map((entry) => {
      if (!uniqueIds.has(entry.id) || entry.deletedAt) {
        return entry;
      }
      if (regressedSet.has(entry.id)) {
        const nextEntry: PhrasebookEntry = {
          ...entry,
          practiceCount: (entry.practiceCount ?? 0) + 1,
          intervalDays: 1,
          dueAt: now,
          lastPracticedAt: now,
          updatedAt: now,
        };
        updatedEntries.push(nextEntry);
        return nextEntry;
      }
      const currentInterval = entry.intervalDays ?? 0;
      const nextInterval =
        PHRASE_SRS_INTERVAL_DAYS.find((d) => d > currentInterval) ??
        PHRASE_SRS_INTERVAL_DAYS[PHRASE_SRS_INTERVAL_DAYS.length - 1];
      const nextEntry: PhrasebookEntry = {
        ...entry,
        practiceCount: (entry.practiceCount ?? 0) + 1,
        intervalDays: nextInterval,
        dueAt: now + nextInterval * 86_400_000,
        lastPracticedAt: now,
        updatedAt: now,
      };
      updatedEntries.push(nextEntry);
      return nextEntry;
    });
    if (updatedEntries.length === 0) {
      return;
    }
    if (adapters) {
      for (const updated of updatedEntries) {
        await adapters.localDb.savePhrase(updated);
      }
    }
    set({ phrasebook: nextPhrasebook, lastAppError: null });
    scheduleAutoGoogleSync(get);
  },

  async deletePhrase(id) {
    const adapters = requireAdapters(get());
    const target = get().phrasebook.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    const now = Date.now();
    const tombstone: PhrasebookEntry = {
      ...target,
      deletedAt: now,
      updatedAt: now,
    };
    await adapters.localDb.savePhrase(tombstone);
    set((state) => ({
      phrasebook: state.phrasebook.filter((entry) => entry.id !== id),
    }));
    scheduleAutoGoogleSync(get);
  },

  async deleteMistake(id) {
    const adapters = requireAdapters(get());
    const target = get().mistakes.find((entry) => entry.id === id);
    if (!target) {
      return;
    }

    const now = Date.now();
    const tombstone: MistakeEntry = {
      ...target,
      deletedAt: now,
      updatedAt: now,
    };
    await adapters.localDb.upsertMistakes([tombstone]);
    set((state) => ({
      mistakes: state.mistakes.filter((entry) => entry.id !== id),
    }));
    scheduleAutoGoogleSync(get);
  },

  async registerCustomLanguageProfile(rawJson) {
    const state = get();
    const prevProfiles = state.customLanguageProfiles;
    let registered: LanguageProfile;
    try {
      registered = state.languageRegistry.registerCustomProfileJson(rawJson);
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-702');
      set({ lastAppError: appErr });
      throw appErr;
    }

    const nextProfiles = [...prevProfiles.filter((p) => p.code !== registered.code), registered];
    try {
      await get().updateSettings({ customLanguageProfiles: nextProfiles });
      set({ customLanguageProfiles: nextProfiles, lastAppError: null });
      return registered;
    } catch (err) {
      syncCustomProfilesIntoRegistry(state.languageRegistry, prevProfiles);
      throw err;
    }
  },

  async removeCustomLanguageProfile(code) {
    const state = get();
    const prevProfiles = state.customLanguageProfiles;
    const nextProfiles = prevProfiles.filter((p) => p.code !== code);
    state.languageRegistry.unregisterCustomProfile(code);

    try {
      await get().updateSettings({ customLanguageProfiles: nextProfiles });
      set({ customLanguageProfiles: nextProfiles, lastAppError: null });
      if (get().settings.preferredLanguage === code) {
        await get().selectSetupAxis({ language: 'en' });
      }
    } catch (err) {
      syncCustomProfilesIntoRegistry(state.languageRegistry, prevProfiles);
      throw err;
    }
  },

  async createByoScenario(rawText, options = {}) {
    const adapters = requireAdapters(get());
    const state = get();
    const language = options.language ?? state.settings.preferredLanguage;
    const targetBand = options.targetBand ?? state.settings.preferredBand;

    const activeKeyData = await adapters.keyStorage.getActiveKey().catch(() => null);
    const evalCandidates = resolveModelFallbackCandidates(
      state.settings.evaluatorModelId,
      activeKeyData?.profile.discoveredEvalModels ?? [],
      3,
      DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
    );

    let generated: Awaited<
      ReturnType<typeof import('../core/gemini/ByoGenerator').generateByoScenario>
    >;
    try {
      const { generateByoScenario } = await import('../core/gemini/ByoGenerator');
      let candidateResult: typeof generated | null = null;
      for (let i = 0; i < evalCandidates.length; i += 1) {
        const candidateModel = evalCandidates[i];
        const attempt = await generateByoScenario({
          rawText,
          language,
          targetBand,
          attitude: options.attitude,
          apiKey: activeKeyData?.rawApiKey,
          modelId: candidateModel,
          restClient: state.restClient,
        });
        candidateResult = attempt;
        const shouldRetryNextModel =
          attempt.usedLocalFallback &&
          Boolean(activeKeyData?.rawApiKey?.trim()) &&
          attempt.fallbackReasonCode !== undefined &&
          isFallbackEligibleModelError(createAppError(attempt.fallbackReasonCode)) &&
          i < evalCandidates.length - 1;
        if (!shouldRetryNextModel) {
          break;
        }
      }
      generated = candidateResult!;
    } catch (err) {
      const appErr = toAppError(err, 'LL-CNT-702');
      set({ lastAppError: appErr });
      throw appErr;
    }

    const now = Date.now();
    const record: CustomScenarioRecord = {
      id: generated.scenario.id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      pack: generated.scenario,
    };

    try {
      await adapters.localDb.saveCustomScenario(record);
      const reloaded = await adapters.localDb.listCustomScenarios();
      const activeCustom = reloaded.filter((c) => c.deletedAt == null);
      const fallbackNotice =
        generated.usedLocalFallback && generated.fallbackReasonCode
          ? createAppError(generated.fallbackReasonCode)
          : null;
      set({
        customScenarios: activeCustom,
        byoFallbackNotice: fallbackNotice,
        lastAppError: null,
      });
      await get().selectSetupAxis({
        language,
        track: 'byo',
        band: targetBand,
        scenarioId: generated.scenario.id,
      });
      return {
        record,
        scenario: generated.scenario,
        usedLocalFallback: generated.usedLocalFallback,
        ...(generated.fallbackReasonCode
          ? { fallbackReasonCode: generated.fallbackReasonCode }
          : {}),
      };
    } catch (err) {
      const appErr = toAppError(err, 'LL-DB-603');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async deleteCustomScenario(id) {
    const adapters = requireAdapters(get());
    const target = get().customScenarios.find((entry) => entry.id === id);
    if (!target) {
      return;
    }
    const now = Date.now();
    const tombstone: CustomScenarioRecord = {
      ...target,
      deletedAt: now,
      updatedAt: now,
    };
    await adapters.localDb.saveCustomScenario(tombstone);
    set((state) => {
      const remaining = state.customScenarios.filter((entry) => entry.id !== id);
      const isTargetAiCatalog = Boolean(target.pack.catalogMeta);
      const nextSelected =
        state.selectedScenarioId === id
          ? (remaining.find(
              (c) =>
                c.pack.language === state.settings.preferredLanguage &&
                Boolean(c.pack.catalogMeta) === isTargetAiCatalog,
            )?.pack.id ?? null)
          : state.selectedScenarioId;
      return {
        customScenarios: remaining,
        selectedScenarioId: nextSelected,
      };
    });
    scheduleAutoGoogleSync(get);
  },

  async restoreCustomScenario(record) {
    const adapters = requireAdapters(get());
    const restored: CustomScenarioRecord = { ...record, deletedAt: null, updatedAt: Date.now() };
    await adapters.localDb.saveCustomScenario(restored);
    set((state) => ({
      customScenarios: [
        ...state.customScenarios.filter((entry) => entry.id !== record.id),
        restored,
      ],
    }));
    scheduleAutoGoogleSync(get);
  },

  clearByoFallbackNotice() {
    set({ byoFallbackNotice: null });
  },

  setDebateDraft(patch) {
    set((state) => ({
      debateDraft: {
        ...state.debateDraft,
        ...patch,
      },
    }));
  },

  setActiveStudyPathLesson(lessonId) {
    set({ activeStudyPathLessonId: lessonId });
  },

  recordCompletedSession(session, updatedMistakes) {
    const activeLessonId = get().activeStudyPathLessonId;
    const masteryPassed = getMasteryThresholdPassed(session);
    set((state) => {
      const remaining = state.sessions.filter((item) => item.id !== session.id);
      const mergedMistakesById = new Map(state.mistakes.map((item) => [item.id, item]));
      for (const updated of updatedMistakes) {
        mergedMistakesById.set(updated.id, updated);
      }

      let nextSettings = state.settings;
      let settingsMutated = false;
      const now = Date.now();
      if (activeLessonId && masteryPassed) {
        const currentProgress = nextSettings.studyPathProgress ?? {};
        const prevLangEntry = currentProgress[session.language];
        const prevIds = prevLangEntry?.completedLessonIds ?? [];
        const nextIds = prevIds.includes(activeLessonId) ? prevIds : [...prevIds, activeLessonId];
        nextSettings = {
          ...nextSettings,
          studyPathProgress: {
            ...currentProgress,
            [session.language]: {
              completedLessonIds: nextIds,
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
        settingsMutated = true;
      }

      if (session.situationId && masteryPassed && !session.deletedAt) {
        const prevCompleted = nextSettings.completedSituationIds ?? [];
        if (!prevCompleted.includes(session.situationId)) {
          nextSettings = {
            ...nextSettings,
            completedSituationIds: [...prevCompleted, session.situationId].slice(-5000),
            updatedAt: now,
          };
          settingsMutated = true;
        }
      }

      if (settingsMutated) {
        void state.adapters?.localDb.saveSettings(nextSettings).catch(() => undefined);
      }

      return {
        sessions: sortSessionsNewestFirst([session, ...remaining]),
        mistakes: sortMistakesActive(Array.from(mergedMistakesById.values())),
        settings: nextSettings,
        activeStudyPathLessonId: null,
      };
    });
    scheduleAutoGoogleSync(get);
  },

  async exportBackup(opts) {
    const adapters = requireAdapters(get());
    try {
      if (opts.includeApiKeys && !opts.passphrase) {
        throw createAppError('LL-AUTH-105');
      }

      const rawKeys = opts.includeApiKeys ? await adapters.keyStorage.exportRawKeys() : undefined;
      const state = get();
      const { buildBackupPayload } = await import('../core/storage/BackupCrypto');
      const payload = await buildBackupPayload(
        {
          settings: state.settings,
          sessions: state.sessions,
          mistakes: state.mistakes,
          phrasebook: state.phrasebook,
          customScenarios: state.customScenarios,
          includeApiKeys: opts.includeApiKeys,
          apiKeys: rawKeys,
        },
        opts.includeApiKeys ? opts.passphrase : undefined,
      );

      set({ lastAppError: null });
      return {
        json: JSON.stringify(payload, null, 2),
        filename: formatExportFilename('lingo-live-backup'),
        payload,
      };
    } catch (err) {
      const appErr = toAppError(err, opts.includeApiKeys ? 'LL-AUTH-103' : 'LL-DB-605');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async importBackup(rawJson, passphrase) {
    const adapters = requireAdapters(get());
    let writesAttempted = false;
    try {
      const { decryptVaultPayload, parseAndValidateBackup } =
        await import('../core/storage/BackupCrypto');
      const payload = parseAndValidateBackup(rawJson);
      const decryptedKeys =
        payload.includeApiKeys && payload.encryptedApiKeys
          ? await decryptVaultPayload(payload.encryptedApiKeys, passphrase ?? '', 'LL-AUTH-105')
          : null;

      writesAttempted = true;
      await adapters.localDb.importBackupSnapshot({
        settings: payload.settings,
        sessions: payload.sessions,
        mistakes: payload.mistakes,
        phrasebook: payload.phrasebook,
        customScenarios: payload.customScenarios,
      });

      if (decryptedKeys && decryptedKeys.length > 0) {
        await adapters.keyStorage.importRawKeys(
          decryptedKeys.map((key) => ({ ...key, rawApiKey: key.apiKey })),
        );
      }

      const snapshot = await loadDomainSnapshot(adapters);
      const curState = get();
      const reconciled = await reconcileSnapshotState({
        snapshot,
        languageRegistry: curState.languageRegistry,
        packLoader: curState.packLoader,
        manifest: curState.manifest,
        scenariosByKey: curState.scenariosByKey,
        examPacksById: curState.examPacksById,
        catalogsByLanguage: curState.catalogsByLanguage,
        selectedScenarioId: curState.selectedScenarioId,
        selectedExamId: curState.selectedExamId,
        selectedMode: curState.selectedMode,
      });
      set({
        ...snapshot,
        customLanguageProfiles: reconciled.customLanguageProfiles,
        settings: reconciled.settings,
        selectedMode: reconciled.selectedMode,
        scenariosByKey: reconciled.scenariosByKey,
        examPacksById: reconciled.examPacksById,
        selectedScenarioId: reconciled.selectedScenarioId,
        selectedExamId: reconciled.selectedExamId,
        theme: reconciled.settings.theme ?? curState.theme,
        lastAppError: reconciled.packError,
      });
    } catch (err) {
      const appErr = toAppError(err, 'LL-DB-605');
      if (writesAttempted) {
        try {
          const snapshot = await loadDomainSnapshot(adapters);
          const curState = get();
          const reconciled = await reconcileSnapshotState({
            snapshot,
            languageRegistry: curState.languageRegistry,
            packLoader: curState.packLoader,
            manifest: curState.manifest,
            scenariosByKey: curState.scenariosByKey,
            examPacksById: curState.examPacksById,
            catalogsByLanguage: curState.catalogsByLanguage,
            selectedScenarioId: curState.selectedScenarioId,
            selectedExamId: curState.selectedExamId,
            selectedMode: curState.selectedMode,
          });
          set({
            ...snapshot,
            customLanguageProfiles: reconciled.customLanguageProfiles,
            settings: reconciled.settings,
            selectedMode: reconciled.selectedMode,
            scenariosByKey: reconciled.scenariosByKey,
            examPacksById: reconciled.examPacksById,
            selectedScenarioId: reconciled.selectedScenarioId,
            selectedExamId: reconciled.selectedExamId,
            lastAppError: appErr,
          });
        } catch {
          set({ lastAppError: appErr });
        }
      } else {
        set({ lastAppError: appErr });
      }
      throw appErr;
    }
  },

  exportDiagnostics(events) {
    const state = get();
    const userAgent =
      typeof globalThis.navigator?.userAgent === 'string'
        ? globalThis.navigator.userAgent
        : 'unknown';

    const json = buildRedactedDiagnostics(events, {
      appVersion: state.appVersion,
      platform: state.adapters?.target ?? 'web',
      userAgent,
      sampleRate: state.adapters?.audio.getSampleRate() ?? null,
      isSecureContext: state.isSecureContext,
    });

    return {
      json,
      filename: formatExportFilename('lingo-live-diag'),
    };
  },

  async saveSyncToken(token) {
    const adapters = requireAdapters(get());
    const trimmed = token.trim();
    if (!trimmed) {
      const err = createAppError('LL-SYNC-801');
      set({ lastAppError: err });
      throw err;
    }
    await adapters.keyStorage.saveLocalSecret('sync_token', trimmed);
    set({ syncTokenConfigured: true, lastAppError: null });
  },

  async clearSyncToken() {
    const adapters = requireAdapters(get());
    await adapters.keyStorage.deleteLocalSecret('sync_token');
    set({ syncTokenConfigured: false });
  },

  clearGoogleAuthError() {
    set({ googleAuthError: null });
  },

  async refreshGoogleAuth() {
    if (typeof window !== 'undefined' && window.location?.search) {
      try {
        const currentUrl = new URL(window.location.href);
        const authParam = currentUrl.searchParams.get('auth');
        const authErrorParam = currentUrl.searchParams.get('auth_error');
        // Loaded on demand so the entry chunk does not carry the link parser (`ADR-001`).
        const { DEEP_LINK_PARAMS, applyDeepLinkToCatalogUi, parseDeepLink } =
          await import('../ui/nav/deepLinks');
        const link = parseDeepLink(currentUrl.search);
        // Deep links (`/?screen=settings` after OAuth, `?tab=explore&level=B1&q=...`, `?situation=<id>`)
        // only pre-select state; they never start a session (`ADR-002`).
        const deepLinkScreen = link.screen;
        if (authParam || authErrorParam || deepLinkScreen) {
          if (deepLinkScreen) {
            set({ activeScreen: deepLinkScreen });
          }
          if (link.libraryTab) {
            set({ activeLibraryTab: link.libraryTab });
          }
          applyDeepLinkToCatalogUi(
            link,
            `${get().settings.preferredLanguage}|${get().settings.preferredBand}`,
          );
          if (authParam === 'connected') {
            set({ activeScreen: 'settings' });
          }
          if (authErrorParam) {
            set({ googleAuthError: mapAuthErrorMessage(authErrorParam), activeScreen: 'settings' });
          }
          currentUrl.searchParams.delete('auth');
          currentUrl.searchParams.delete('auth_error');
          for (const name of DEEP_LINK_PARAMS) {
            currentUrl.searchParams.delete(name);
          }
          const nextSearch = currentUrl.searchParams.toString();
          const cleanPath = `${currentUrl.pathname}${nextSearch ? `?${nextSearch}` : ''}${currentUrl.hash}`;
          window.history.replaceState(window.history.state ?? {}, '', cleanPath);
        }
      } catch {
        // Ignore URL cleanup failures in restricted webviews
      }
    }

    if (typeof globalThis.fetch !== 'function') {
      set({ googleAuthStatus: 'unconfigured', googleUser: null, googleDbReady: false });
      return;
    }

    try {
      const res = await globalThis.fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        set({ googleAuthStatus: 'unconfigured', googleUser: null, googleDbReady: false });
        return;
      }
      const data = (await res.json()) as {
        configured?: unknown;
        dbReady?: unknown;
        authenticated?: unknown;
        user?: { id?: unknown; email?: unknown; name?: unknown } | null;
      };
      const configured = Boolean(data.configured);
      const dbReady = Boolean(data.dbReady);
      const authenticated =
        Boolean(data.authenticated) &&
        typeof data.user?.id === 'string' &&
        typeof data.user?.email === 'string' &&
        typeof data.user?.name === 'string';

      set({
        googleAuthStatus: !configured ? 'unconfigured' : authenticated ? 'signed_in' : 'signed_out',
        googleUser: authenticated
          ? {
              id: data.user!.id as string,
              email: data.user!.email as string,
              name: data.user!.name as string,
            }
          : null,
        googleDbReady: dbReady,
      });

      if (!authenticated) {
        keySyncPassphrase = null;
        set({ keySyncUnlocked: false });
      }

      if (authenticated && dbReady && get().adapters && !get().syncBusy) {
        void get()
          .runCloudSync()
          .catch(() => undefined);
      }
    } catch {
      set({ googleAuthStatus: 'unconfigured', googleUser: null, googleDbReady: false });
    }
  },

  signInWithGoogle(returnTo = '/?screen=settings') {
    set({ googleAuthError: null });
    if (typeof window !== 'undefined' && window.location?.assign) {
      window.location.assign(`/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`);
    }
  },

  async signOutGoogle() {
    keySyncPassphrase = null;
    if (autoSyncTimerId !== null) {
      clearTimeout(autoSyncTimerId);
      autoSyncTimerId = null;
    }
    try {
      if (typeof globalThis.fetch === 'function') {
        await globalThis.fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
        });
      }
    } catch {
      // Clear local session indicator even if network logout fails offline
    }
    set({
      googleAuthStatus: 'signed_out',
      googleUser: null,
      keySyncUnlocked: false,
      googleAuthError: null,
      syncLastResult: null,
    });
    const cur = get();
    if (cur.settings.syncCursor !== null || cur.settings.lastSyncedAt !== null) {
      await get()
        .updateSettings({ syncCursor: null, lastSyncedAt: null })
        .catch(() => undefined);
    }
  },

  async eraseAllLocalData() {
    const adapters = requireAdapters(get());
    const { useSessionStore } = await import('./sessionStore');
    const session = useSessionStore.getState();
    if (session.sessionState !== 'Idle' && session.sessionState !== 'Debrief') {
      return false;
    }
    // Sign out first so the surviving session cookie cannot pull the cloud copy straight back in.
    if (get().googleAuthStatus === 'signed_in') {
      await get().signOutGoogle();
    }
    const { wipeLocalData } = await import('./eraseLocalData');
    // The awaits above leave a window in which a session could have started: re-check (`BR-31`).
    const latest = useSessionStore.getState().sessionState;
    if (latest !== 'Idle' && latest !== 'Debrief') {
      return false;
    }
    await wipeLocalData(adapters);
    if (session.sessionState !== 'Idle') {
      session.resetToIdle();
    }
    await get().bootstrap(adapters);
    return true;
  },

  async testCloudSync() {
    const adapters = requireAdapters(get());
    const useSessionCookie = get().googleAuthStatus === 'signed_in';
    try {
      const result = await adapters.cloudSync.testConnection(
        useSessionCookie ? { useSessionCookie: true } : undefined,
      );
      if (!result.ok) {
        const lastCode = adapters.cloudSync.getLastStatus().lastErrorCode;
        const errorCode: LingoErrorCode =
          lastCode === 'LL-SYNC-801' ||
          lastCode === 'LL-SYNC-803' ||
          lastCode === 'LL-SYNC-804' ||
          lastCode === 'LL-SYNC-805'
            ? lastCode
            : 'LL-SYNC-802';
        set({ lastAppError: createAppError(errorCode) });
        return { ok: false, errorCode };
      }
      set({ lastAppError: null });
      return result;
    } catch (err) {
      const appErr = toAppError(err, 'LL-SYNC-802');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async runCloudSync(passphrase) {
    const adapters = requireAdapters(get());
    const useSessionCookie = get().googleAuthStatus === 'signed_in';
    if (autoSyncTimerId !== null) {
      clearTimeout(autoSyncTimerId);
      autoSyncTimerId = null;
    }
    set({ syncBusy: true, lastAppError: null });
    try {
      // The Sync Passphrase is the user's own secret (RAM only). Without it the data still syncs and
      // an envelope waiting on the server is reported as `vaultPendingPassphrase` (`BR-35`).
      const memoryPassphrase = get().settings.syncIncludeApiKeys
        ? (keySyncPassphrase ?? undefined)
        : undefined;
      const effectivePassphrase = passphrase ?? memoryPassphrase;
      const syncOpts =
        effectivePassphrase !== undefined || useSessionCookie
          ? {
              ...(effectivePassphrase !== undefined ? { passphrase: effectivePassphrase } : {}),
              ...(useSessionCookie ? { useSessionCookie: true } : {}),
              // Background sync with the remembered passphrase never stalls all data on a vault that
              // another device re-keyed: it is reported and the learner is asked again.
              ...(passphrase === undefined && memoryPassphrase !== undefined
                ? { lenientVault: true }
                : {}),
            }
          : undefined;
      const result = await adapters.cloudSync.syncDelta(syncOpts);
      if (result.vaultDecryptFailed || result.vaultRemoved) {
        // The remembered passphrase no longer matches (re-keyed elsewhere) or the vault was removed on
        // another device: lock here instead of re-pushing a vault the learner just turned off.
        keySyncPassphrase = null;
        set({ keySyncUnlocked: false });
        if (result.vaultRemoved && get().settings.syncIncludeApiKeys) {
          await get()
            .updateSettings({ syncIncludeApiKeys: false })
            .catch(() => undefined);
        }
      }
      if (
        result.pulled === 0 &&
        !result.vaultUnlocked &&
        !result.vaultDecryptFailed &&
        !result.vaultRemoved
      ) {
        // Nothing came down: the local records are already what the store holds, so only the sync
        // bookkeeping is read back. Reloading every list here re-rendered the whole app a few
        // seconds after each settings tap for signed-in learners (`UX-PERF-17`).
        const stored = await adapters.localDb.getSettings();
        set((state) => ({
          settings: {
            ...state.settings,
            syncCursor: stored.syncCursor,
            lastSyncedAt: stored.lastSyncedAt,
          },
          syncLastResult: result,
        }));
        return result;
      }
      const snapshot = await loadDomainSnapshot(adapters);
      const curState = get();
      const reconciled = await reconcileSnapshotState({
        snapshot,
        languageRegistry: curState.languageRegistry,
        packLoader: curState.packLoader,
        manifest: curState.manifest,
        scenariosByKey: curState.scenariosByKey,
        examPacksById: curState.examPacksById,
        catalogsByLanguage: curState.catalogsByLanguage,
        selectedScenarioId: curState.selectedScenarioId,
        selectedExamId: curState.selectedExamId,
        selectedMode: curState.selectedMode,
      });
      set({
        ...snapshot,
        customLanguageProfiles: reconciled.customLanguageProfiles,
        settings: reconciled.settings,
        selectedMode: reconciled.selectedMode,
        scenariosByKey: reconciled.scenariosByKey,
        examPacksById: reconciled.examPacksById,
        selectedScenarioId: reconciled.selectedScenarioId,
        selectedExamId: reconciled.selectedExamId,
        theme: reconciled.settings.theme ?? curState.theme,
        syncLastResult: result,
        lastAppError: reconciled.packError,
      });
      return result;
    } catch (err) {
      const appErr = toAppError(err, 'LL-SYNC-802');
      set({ lastAppError: appErr });
      throw appErr;
    } finally {
      set({ syncBusy: false });
    }
  },

  async startKeySync() {
    const adapters = requireAdapters(get());
    if (get().googleAuthStatus !== 'signed_in') {
      throw createAppError('LL-SYNC-801');
    }
    // Probe from the beginning (not from the saved cursor, which may already be past an envelope)
    // so `create` vs `enter` reflects what is really on the server.
    set({ syncBusy: true, lastAppError: null });
    let probe: Awaited<ReturnType<typeof adapters.cloudSync.syncDelta>>;
    try {
      probe = await adapters.cloudSync.syncDelta({ useSessionCookie: true, fullPull: true });
    } catch (err) {
      const appErr = toAppError(err, 'LL-SYNC-802');
      set({ lastAppError: appErr });
      throw appErr;
    } finally {
      set({ syncBusy: false });
    }
    if (!probe.vaultPendingPassphrase) {
      return { mode: 'create' };
    }
    // An older version used a server-issued secret. If it still opens the envelope, offer to migrate —
    // but only show what is inside (ids + labels): nothing is imported until the learner confirms,
    // because a hostile server could serve an envelope of its own keys under that same secret.
    const legacySecret = await fetchLegacyAccountVaultSecret();
    if (legacySecret) {
      try {
        const preview = await adapters.cloudSync.syncDelta({
          passphrase: legacySecret,
          useSessionCookie: true,
          pushApiKeys: false,
          vaultDryRun: true,
        });
        if (preview.vaultPreview) {
          return { mode: 'migrate', legacyPreview: preview.vaultPreview };
        }
      } catch {
        // Not a legacy envelope: it was encrypted with a passphrase the user must enter.
      }
    }
    return { mode: 'enter' };
  },

  async enableKeySync(passphrase, mode) {
    const adapters = requireAdapters(get());
    if (get().googleAuthStatus !== 'signed_in') {
      throw createAppError('LL-SYNC-801');
    }
    if (mode !== 'enter' && passphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
      // The UI blocks this earlier with a precise message; this is only the defensive floor.
      throw createAppError('LL-SYNC-804');
    }
    set({ syncBusy: true, lastAppError: null });
    try {
      // Keys that exist only on this device must survive joining a vault: remember them first, put
      // them back after the vault's keys are imported, then push the merged set.
      const localKeys = await adapters.keyStorage.exportRawKeys();
      const restoreLocalOnlyKeys = async (): Promise<boolean> => {
        const current = await adapters.keyStorage.exportRawKeys();
        const have = new Set(current.map((k) => k.id));
        const missing = localKeys.filter((k) => !have.has(k.id));
        if (missing.length === 0) {
          return false;
        }
        await adapters.keyStorage.importRawKeys([...current, ...missing]);
        return true;
      };

      let mergedLocalKeys = false;
      if (mode === 'enter') {
        // Prove the passphrase BEFORE anything is pushed: a wrong one throws `LL-SYNC-804` and leaves
        // the server vault untouched. If the saved cursor already passed the envelope, read it again.
        const base = { passphrase, useSessionCookie: true, pushApiKeys: false } as const;
        let verified = (await adapters.cloudSync.syncDelta(base)).vaultUnlocked === true;
        if (!verified) {
          verified =
            (await adapters.cloudSync.syncDelta({ ...base, fullPull: true })).vaultUnlocked ===
            true;
        }
        if (!verified) {
          // Nothing to unlock any more (removed elsewhere meanwhile): ask the learner to start over.
          throw createAppError('LL-SYNC-805');
        }
        mergedLocalKeys = await restoreLocalOnlyKeys();
      } else if (mode === 'migrate') {
        // Confirmed in the dialog: read the old server-keyed vault (merging with local keys), then
        // re-encrypt everything under the learner's own passphrase.
        const legacySecret = await fetchLegacyAccountVaultSecret();
        if (!legacySecret) {
          throw createAppError('LL-SYNC-802');
        }
        await adapters.cloudSync.syncDelta({
          passphrase: legacySecret,
          useSessionCookie: true,
          pushApiKeys: false,
        });
        mergedLocalKeys = await restoreLocalOnlyKeys();
      }

      await adapters.cloudSync.syncDelta({
        passphrase,
        useSessionCookie: true,
        pushApiKeys: true,
        forceVaultPush: mode !== 'enter' || mergedLocalKeys,
      });
      keySyncPassphrase = passphrase;
      set({ keySyncUnlocked: true });
      if (!get().settings.syncIncludeApiKeys) {
        await get().updateSettings({ syncIncludeApiKeys: true });
      }
      const snapshot = await loadDomainSnapshot(adapters);
      const keys = await adapters.keyStorage.listKeys();
      set({
        ...snapshot,
        apiKeys: keys,
        activeKeyId: keys.find((k) => k.isActive)?.id ?? get().activeKeyId,
      });
    } catch (err) {
      const appErr = toAppError(err, 'LL-SYNC-804');
      // A wrong passphrase is answered inside the dialog; only unexpected failures raise the global banner.
      if (appErr.code !== 'LL-SYNC-804') {
        set({ lastAppError: appErr });
      }
      throw appErr;
    } finally {
      set({ syncBusy: false });
    }
  },

  async disableKeySync(options) {
    const adapters = requireAdapters(get());
    const removeFromServer = options?.removeFromServer === true;
    if (removeFromServer) {
      if (!adapters.cloudSync.removeRemoteVault) {
        throw createAppError('LL-SYNC-802');
      }
      try {
        await adapters.cloudSync.removeRemoteVault({ useSessionCookie: true });
      } catch (err) {
        const appErr = toAppError(err, 'LL-SYNC-802');
        set({ lastAppError: appErr });
        throw appErr;
      }
    }
    keySyncPassphrase = null;
    set({ keySyncUnlocked: false });
    if (get().settings.syncIncludeApiKeys) {
      await get().updateSettings({ syncIncludeApiKeys: false });
    }
  },
}));

/** Resets `useAppStore` back to clean initial defaults between test runs. */
export function resetAppStoreForTesting(): void {
  pendingBootSettings = null;
  clearPendingRecoverySection();
  activeErrorSection = null;
  keySyncPassphrase = null;
  if (autoSyncTimerId !== null) {
    clearTimeout(autoSyncTimerId);
    autoSyncTimerId = null;
  }
  (
    globalThis as { __LINGO_CLEAR_WORD_LOOKUP_CACHE__?: () => void }
  ).__LINGO_CLEAR_WORD_LOOKUP_CACHE__?.();
  try {
    globalThis.localStorage?.removeItem?.('lingo.wordLookupCache.v1');
  } catch {
    // Ignore in environments without storage
  }
  useAppStore.setState(buildInitialDataState());
}
