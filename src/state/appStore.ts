import { create } from 'zustand';
import { createAppError, LingoAppError, type LingoErrorCode } from '../core/errors/AppError';
import type { ByoAiAttitude } from '../core/gemini/ByoGenerator';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  GeminiRestClient,
  isFallbackEligibleModelError,
  isGemini4Model,
  resolveModelFallbackCandidates,
  type DiscoveredModels,
} from '../core/gemini/RestClient';
import { getAllowedBandsForTrack, LanguageRegistry } from '../core/languages/LanguageRegistry';
import { createPackLoader, type PackLoader } from '../core/packs/PackLoader';
import {
  buildRedactedDiagnostics,
  type DiagnosticEvent,
} from '../core/storage/DiagnosticsScrubber';
import { isValidSyncEndpointUrl } from '../core/storage/schemas';
import type { PlatformAdapters } from '../core/storage/ports';
import type {
  ApiKeyProfile,
  AppSettings,
  BackupExportPayload,
  CustomScenarioRecord,
  DebateSessionConfig,
  ExamPack,
  LanguageCode,
  LanguageProfile,
  MistakeEntry,
  PackManifest,
  PhrasebookEntry,
  ScenarioPack,
  SessionRecord,
  TrackId,
} from '../core/storage/types';

export type AppScreen = 'home' | 'warmup' | 'stage' | 'debrief' | 'library';
export type AppTheme = 'system' | 'dark' | 'light';
export type M1PracticeMode =
  'roleplay' | 'coach' | 'exam_sim' | 'shadowing' | 'diary' | 'drill_432' | 'debate' | 'interpret';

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
}

export interface AppStoreState {
  adapters: PlatformAdapters | null;
  bootstrapped: boolean;
  dbMode: 'normal' | 'versionless_fallback';
  isSecureContext: boolean;
  activeScreen: AppScreen;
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
  lastAppError: LingoAppError | null;

  packLoader: PackLoader;
  restClient: GeminiRestClient;
  languageRegistry: LanguageRegistry;

  bootstrap: (adapters: PlatformAdapters, options?: BootstrapOptions) => Promise<void>;
  setActiveScreen: (screen: AppScreen) => void;
  setTheme: (theme: AppTheme) => void;
  clearLastError: () => void;
  setPwaUpdateReady: (applyFn: () => Promise<void>) => void;
  triggerPwaUpdate: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  selectSetupAxis: (patch: SetupAxisPatch) => Promise<void>;
  addAndTestApiKey: (
    label: string,
    rawKey: string,
    customLiveModelId?: string,
  ) => Promise<{ profile: ApiKeyProfile; discovered: DiscoveredModels }>;
  switchActiveKey: (id: string) => Promise<void>;
  deleteApiKey: (id: string) => Promise<void>;
  pinPhrase: (input: PinPhraseInput) => Promise<PhrasebookEntry>;
  deletePhrase: (id: string) => Promise<void>;
  deleteMistake: (id: string) => Promise<void>;
  registerCustomLanguageProfile: (rawJson: string) => Promise<LanguageProfile>;
  removeCustomLanguageProfile: (code: LanguageCode) => Promise<void>;
  createByoScenario: (
    rawText: string,
    options?: CreateByoScenarioOptions,
  ) => Promise<CreateByoScenarioResult>;
  deleteCustomScenario: (id: string) => Promise<void>;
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
  testCloudSync: () => Promise<{ ok: boolean; serverTime?: number; errorCode?: LingoErrorCode }>;
  runCloudSync: (passphrase?: string) => Promise<CloudSyncResult>;
}

const DEFAULT_EXAM_ID = 'toeic-speaking-01';
let axisSelectionSeq = 0;

function createDefaultSettings(): AppSettings {
  return {
    id: 'default',
    liveModelId: '',
    evaluatorModelId: '',
    translateModelId: '',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    theme: 'system',
    voiceByLanguage: {},
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    syncCursor: null,
    lastSyncedAt: null,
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
): { language: LanguageCode; track: TrackId; band: string } {
  const profile = registry.getProfile(candidateLanguage) ?? registry.requireProfile('en');
  const language = profile.code;

  const hasExamsForLang =
    manifest === null || manifest.exams.some((exam) => exam.language === language);
  const trackAllowed =
    (candidateTrack === 'byo' || profile.availableTracks.includes(candidateTrack)) &&
    (candidateTrack !== 'exam' || hasExamsForLang);
  const track = trackAllowed
    ? candidateTrack
    : (profile.availableTracks.find((tr) => tr !== 'exam' || hasExamsForLang) ??
      profile.availableTracks[0]);

  const matchingExam =
    track === 'exam' && manifest
      ? (manifest.exams.find((e) => e.language === language && e.id === examId) ??
        manifest.exams.find((e) => e.language === language))
      : undefined;
  const allowedBands = getAllowedBandsForTrack(profile, track, matchingExam?.examType);

  let band = candidateBand;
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
  selectedScenarioId: string | null;
  selectedExamId: string;
  selectedMode: M1PracticeMode;
}) {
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
  let examPacksById = params.examPacksById;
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
    language,
    track,
    requestedScenarioId,
    explicitNullScenario = false,
    requestedExamId,
  } = params;

  if (track === 'exam') {
    const matchingExams = manifest.exams.filter((e) => e.language === language);
    const examEntry = matchingExams.find((e) => e.id === requestedExamId) ?? matchingExams[0];

    if (!examEntry) {
      return {
        scenariosByKey,
        examPacksById,
        selectedScenarioId: requestedScenarioId ?? null,
        selectedExamId: requestedExamId,
      };
    }

    let nextExamPacks = examPacksById;
    if (!examPacksById[examEntry.id]) {
      const loadedExam = await packLoader.loadExamPack(examEntry.path);
      nextExamPacks = { ...examPacksById, [examEntry.id]: loadedExam };
    }

    return {
      scenariosByKey,
      examPacksById: nextExamPacks,
      selectedScenarioId: requestedScenarioId ?? null,
      selectedExamId: examEntry.id,
    };
  }

  if (track === 'byo') {
    const byoPacks = customScenarios
      .filter((c) => !c.deletedAt && c.pack.language === language)
      .map((c) => c.pack);
    const matchingRequested =
      requestedScenarioId && byoPacks.some((s) => s.id === requestedScenarioId)
        ? requestedScenarioId
        : (byoPacks[0]?.id ?? null);

    return {
      scenariosByKey,
      examPacksById,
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

  let nextScenarioId: string | null;
  if (explicitNullScenario) {
    nextScenarioId = null;
  } else if (requestedScenarioId && trackScenarios.some((s) => s.id === requestedScenarioId)) {
    nextScenarioId = requestedScenarioId;
  } else {
    nextScenarioId = trackScenarios[0]?.id ?? null;
  }

  return {
    scenariosByKey: nextScenariosByKey,
    examPacksById,
    selectedScenarioId: nextScenarioId,
    selectedExamId: requestedExamId,
  };
}

function buildInitialDataState() {
  return {
    adapters: null as PlatformAdapters | null,
    bootstrapped: false,
    dbMode: 'normal' as const,
    isSecureContext: detectIsSecureContext(),
    activeScreen: 'home' as AppScreen,
    theme: 'system' as AppTheme,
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
    lastAppError: null as LingoAppError | null,

    packLoader: createPackLoader(),
    restClient: new GeminiRestClient(),
    languageRegistry: new LanguageRegistry(),
  };
}

/**
 * Root application, Key Vault, Library, Pack, PWA, and Cloud Sync Zustand store (`SPEC-P1-M1`).
 * Receives platform adapters via `bootstrap()` and depends strictly on `src/core/`.
 */
export const useAppStore = create<AppStoreState>()((set, get) => ({
  ...buildInitialDataState(),

  async bootstrap(adapters, options = {}) {
    const packLoader = options.packLoader ?? get().packLoader;
    const restClient = options.restClient ?? get().restClient;
    const languageRegistry = options.languageRegistry ?? get().languageRegistry;
    const isSecureContext =
      options.isSecureContext ?? (adapters.target === 'capacitor' ? true : detectIsSecureContext());
    const appVersion = options.appVersion ?? get().appVersion;

    const { mode } = await adapters.localDb.open();
    try {
      await globalThis.navigator?.storage?.persist?.();
    } catch {
      // Optional persistent storage hint; safe to ignore when unavailable.
    }

    const snapshot = await loadDomainSnapshot(adapters);
    let manifest = get().manifest;
    let lastAppError: LingoAppError | null =
      mode === 'versionless_fallback' ? createAppError('LL-DB-601') : null;

    try {
      manifest = await packLoader.loadManifest();
    } catch (err) {
      lastAppError = toAppError(err, 'LL-CNT-701');
    }

    const reconciled = await reconcileSnapshotState({
      snapshot,
      languageRegistry,
      packLoader,
      manifest,
      scenariosByKey: get().scenariosByKey,
      examPacksById: get().examPacksById,
      selectedScenarioId: get().selectedScenarioId,
      selectedExamId: get().selectedExamId,
      selectedMode: get().selectedMode,
    });
    if (reconciled.packError) {
      lastAppError = reconciled.packError;
    }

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
      theme: reconciled.settings.theme ?? 'system',
      settings: reconciled.settings,
      selectedMode: reconciled.selectedMode,
      manifest,
      scenariosByKey: reconciled.scenariosByKey,
      examPacksById: reconciled.examPacksById,
      selectedScenarioId: reconciled.selectedScenarioId,
      selectedExamId: reconciled.selectedExamId,
      lastAppError,
    });
  },

  setActiveScreen(screen) {
    set({ activeScreen: screen });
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

  async updateSettings(patch) {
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
    if (adapters) {
      try {
        await adapters.localDb.saveSettings(next);
      } catch (err) {
        const appErr = toAppError(err, 'LL-DB-603');
        set({ lastAppError: appErr });
        throw appErr;
      }
    }
    set((state) => ({
      settings: next,
      theme: next.theme ?? state.theme,
    }));
  },

  async selectSetupAxis(patch) {
    const requestSeq = ++axisSelectionSeq;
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
        language: clamped.language,
        track: clamped.track,
        requestedScenarioId:
          patch.scenarioId !== undefined ? patch.scenarioId : latestBeforeLoad.selectedScenarioId,
        explicitNullScenario: patch.scenarioId === null,
        requestedExamId: patch.examId ?? latestBeforeLoad.selectedExamId,
      });
      if (requestSeq !== axisSelectionSeq) {
        return;
      }

      const latest = get();
      const axisChanged =
        clamped.language !== latest.settings.preferredLanguage ||
        clamped.track !== latest.settings.preferredTrack ||
        clamped.band !== latest.settings.preferredBand;

      const nextSettings: AppSettings = axisChanged
        ? {
            ...latest.settings,
            preferredLanguage: clamped.language,
            preferredTrack: clamped.track,
            preferredBand: clamped.band,
            updatedAt: Date.now(),
          }
        : latest.settings;

      if (axisChanged && latest.adapters) {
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
        selectedExamId: loaded.selectedExamId,
        examPartFilter: nextExamPartFilter,
        lastAppError: null,
      });
    } catch (err) {
      if (requestSeq !== axisSelectionSeq) {
        return;
      }
      const appErr = toAppError(err, 'LL-CNT-701');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async addAndTestApiKey(label, rawKey, customLiveModelId) {
    const adapters = requireAdapters(get());
    const trimmedKey = rawKey.trim();
    if (!trimmedKey) {
      const err = createAppError('LL-AUTH-101');
      set({ lastAppError: err });
      throw err;
    }

    const customModel = customLiveModelId?.trim();
    let discovered: DiscoveredModels;
    try {
      discovered = await get().restClient.discoverModels(
        trimmedKey,
        customModel ? { customLiveModelId: customModel } : undefined,
      );
    } catch (err) {
      const appErr = toAppError(err, 'LL-AUTH-102');
      set({ lastAppError: appErr });
      throw appErr;
    }

    const profile: ApiKeyProfile = {
      id: generateId('key'),
      label: label.trim() || 'Gemini Key',
      apiKey: trimmedKey,
      isActive: true,
      discoveredLiveModels: discovered.liveModels,
      discoveredEvalModels: discovered.evalModels,
      discoveredTranslateModels: discovered.translateModels,
      updatedAt: Date.now(),
    };

    try {
      await adapters.keyStorage.saveKey(profile);
      const keys = await adapters.keyStorage.listKeys();
      const currentSettings = get().settings;
      const nextSettings: AppSettings = {
        ...currentSettings,
        liveModelId: customModel || discovered.recommendedLiveModel || currentSettings.liveModelId,
        evaluatorModelId: discovered.recommendedEvalModel || currentSettings.evaluatorModelId,
        translateModelId:
          discovered.recommendedTranslateModel ||
          discovered.translateModels[0] ||
          currentSettings.translateModelId,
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
      return { profile: savedRecord, discovered };
    } catch (err) {
      const appErr = toAppError(err, 'LL-AUTH-103');
      set({ lastAppError: appErr });
      throw appErr;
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
        if (
          nextLive !== nextSettings.liveModelId ||
          nextEval !== nextSettings.evaluatorModelId ||
          nextTranslate !== nextSettings.translateModelId
        ) {
          nextSettings = {
            ...nextSettings,
            liveModelId: nextLive,
            evaluatorModelId: nextEval,
            translateModelId: nextTranslate,
            updatedAt: Date.now(),
          };
          await adapters.localDb.saveSettings(nextSettings);
        }
      }

      set({ apiKeys: keys, activeKeyId: activeId, settings: nextSettings, lastAppError: null });
    } catch (err) {
      const appErr = toAppError(err, 'LL-AUTH-101');
      set({ lastAppError: appErr });
      throw appErr;
    }
  },

  async deleteApiKey(id) {
    const adapters = requireAdapters(get());
    try {
      await adapters.keyStorage.deleteKey(id);
      const keys = await adapters.keyStorage.listKeys();
      const activeId = keys.find((k) => k.isActive)?.id ?? null;
      set({ apiKeys: keys, activeKeyId: activeId, lastAppError: null });
    } catch (err) {
      const appErr = toAppError(err, 'LL-AUTH-103');
      set({ lastAppError: appErr });
      throw appErr;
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
    return entry;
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
      const nextSelected =
        state.selectedScenarioId === id
          ? (remaining.find((c) => c.pack.language === state.settings.preferredLanguage)?.pack.id ??
            null)
          : state.selectedScenarioId;
      return {
        customScenarios: remaining,
        selectedScenarioId: nextSelected,
      };
    });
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
    const hasSpokenTurn = session.turns.some((t) => t.speaker === 'user');
    set((state) => {
      const remaining = state.sessions.filter((item) => item.id !== session.id);
      const mergedMistakesById = new Map(state.mistakes.map((item) => [item.id, item]));
      for (const updated of updatedMistakes) {
        mergedMistakesById.set(updated.id, updated);
      }

      let nextSettings = state.settings;
      if (activeLessonId && hasSpokenTurn && !session.deletedAt) {
        const currentProgress = state.settings.studyPathProgress ?? {};
        const prevLangEntry = currentProgress[session.language];
        const prevIds = prevLangEntry?.completedLessonIds ?? [];
        const nextIds = prevIds.includes(activeLessonId) ? prevIds : [...prevIds, activeLessonId];
        const now = Date.now();
        nextSettings = {
          ...state.settings,
          studyPathProgress: {
            ...currentProgress,
            [session.language]: {
              completedLessonIds: nextIds,
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
        void state.adapters?.localDb.saveSettings(nextSettings).catch(() => undefined);
      }

      return {
        sessions: sortSessionsNewestFirst([session, ...remaining]),
        mistakes: sortMistakesActive(Array.from(mergedMistakesById.values())),
        settings: nextSettings,
        activeStudyPathLessonId: null,
      };
    });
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

  async testCloudSync() {
    const adapters = requireAdapters(get());
    try {
      const result = await adapters.cloudSync.testConnection();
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
    set({ syncBusy: true, lastAppError: null });
    try {
      const result = await adapters.cloudSync.syncDelta(
        passphrase !== undefined ? { passphrase } : undefined,
      );
      const snapshot = await loadDomainSnapshot(adapters);
      const curState = get();
      const reconciled = await reconcileSnapshotState({
        snapshot,
        languageRegistry: curState.languageRegistry,
        packLoader: curState.packLoader,
        manifest: curState.manifest,
        scenariosByKey: curState.scenariosByKey,
        examPacksById: curState.examPacksById,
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
}));

/** Resets `useAppStore` back to clean initial defaults between test runs. */
export function resetAppStoreForTesting(): void {
  useAppStore.setState(buildInitialDataState());
}
