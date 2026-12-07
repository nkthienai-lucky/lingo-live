import {
  wrap,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
  type IDBPTransaction,
  type StoreNames,
} from 'idb';
import { createAppError, LingoAppError } from '../../core/errors/AppError';
import { planAudioFifoEviction } from '../../core/storage/FifoCleanup';
import type { LocalDbAdapter } from '../../core/storage/ports';
import { mergeStudyPathProgress } from '../../core/storage/settingsSync';
import {
  AppSettingsSchema,
  CustomScenarioRecordSchema,
  MistakeEntrySchema,
  PhrasebookEntrySchema,
  SessionRecordSchema,
  parseWithSchema,
} from '../../core/storage/schemas';
import type {
  ApiKeyProfile,
  AppSettings,
  BackupExportPayload,
  CustomScenarioRecord,
  LanguageCode,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  SyncEntityEnvelope,
  TurnAudioBlob,
  VaultMetaRecord,
} from '../../core/storage/types';

export const DB_NAME = 'lingo_live_db';
export const DB_VERSION = 1;

export const CORE_STORE_NAMES = [
  'apiKeys',
  'settings',
  'sessions',
  'audioBlobs',
  'mistakes',
  'phrasebook',
  'customScenarios',
  'vaultMeta',
] as const;

export type CoreStoreName = (typeof CORE_STORE_NAMES)[number];

/** Typed `idb` schema covering all 8 IndexedDB object stores (`SPEC-API-01`, `DOC-05`). */
export interface LingoLiveDbSchema extends DBSchema {
  apiKeys: {
    key: string;
    value: ApiKeyProfile;
    indexes: {
      isActive: number;
      updatedAt: number;
    };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  sessions: {
    key: string;
    value: SessionRecord;
    indexes: {
      createdAt: number;
      language_createdAt: [string, number];
      updatedAt: number;
    };
  };
  audioBlobs: {
    key: string;
    value: TurnAudioBlob;
    indexes: {
      sessionId: string;
      createdAt: number;
    };
  };
  mistakes: {
    key: string;
    value: MistakeEntry;
    indexes: {
      language_status: [string, string];
      lastSeenAt: number;
      updatedAt: number;
    };
  };
  phrasebook: {
    key: string;
    value: PhrasebookEntry;
    indexes: {
      language: string;
      createdAt: number;
      updatedAt: number;
    };
  };
  customScenarios: {
    key: string;
    value: CustomScenarioRecord;
    indexes: {
      createdAt: number;
      updatedAt: number;
    };
  };
  vaultMeta: {
    key: VaultMetaRecord['id'];
    value: VaultMetaRecord;
  };
}

/** Non-sensitive pre-upgrade JSON snapshot passed to `onUpgradeSnapshot` before DB migration. */
export interface PreUpgradeSnapshot {
  fromVersion: number;
  toVersion: number;
  capturedAt: number;
  settings: AppSettings | null;
  sessions: SessionRecord[];
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
}

export interface IndexedDbAdapterOptions {
  dbName?: string;
  targetVersion?: number;
  idbFactory?: IDBFactory;
  onUpgradeSnapshot?: (snapshot: PreUpgradeSnapshot) => Promise<void> | void;
  onBlocked?: (error: LingoAppError) => void;
  onVersionChange?: () => void;
}

const DEFAULT_SETTINGS: AppSettings = {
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

type SyncableDbStore = 'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios';

interface IndexSpec {
  name: string;
  keyPath: string | string[];
}

const STORE_INDEXES: Record<CoreStoreName, IndexSpec[]> = {
  apiKeys: [
    { name: 'isActive', keyPath: 'isActive' },
    { name: 'updatedAt', keyPath: 'updatedAt' },
  ],
  settings: [],
  sessions: [
    { name: 'createdAt', keyPath: 'createdAt' },
    { name: 'language_createdAt', keyPath: ['language', 'createdAt'] },
    { name: 'updatedAt', keyPath: 'updatedAt' },
  ],
  audioBlobs: [
    { name: 'sessionId', keyPath: 'sessionId' },
    { name: 'createdAt', keyPath: 'createdAt' },
  ],
  mistakes: [
    { name: 'language_status', keyPath: ['language', 'status'] },
    { name: 'lastSeenAt', keyPath: 'lastSeenAt' },
    { name: 'updatedAt', keyPath: 'updatedAt' },
  ],
  phrasebook: [
    { name: 'language', keyPath: 'language' },
    { name: 'createdAt', keyPath: 'createdAt' },
    { name: 'updatedAt', keyPath: 'updatedAt' },
  ],
  customScenarios: [
    { name: 'createdAt', keyPath: 'createdAt' },
    { name: 'updatedAt', keyPath: 'updatedAt' },
  ],
  vaultMeta: [],
};

function isErrorWithName(err: unknown, expectedName: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === expectedName
  );
}

function mapWriteError(err: unknown): never {
  if (err instanceof LingoAppError) {
    throw err;
  }
  if (isErrorWithName(err, 'QuotaExceededError')) {
    throw createAppError('LL-DB-603');
  }
  throw err;
}

function cloneDefaultSettings(): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    voiceByLanguage: {},
  };
}

function ensureSchema(rawDb: IDBDatabase, tx: IDBTransaction | null): void {
  for (const storeName of CORE_STORE_NAMES) {
    let store: IDBObjectStore;
    if (!rawDb.objectStoreNames.contains(storeName)) {
      store = rawDb.createObjectStore(storeName, { keyPath: 'id' });
    } else if (tx) {
      store = tx.objectStore(storeName);
    } else {
      continue;
    }

    for (const indexSpec of STORE_INDEXES[storeName]) {
      if (!store.indexNames.contains(indexSpec.name)) {
        store.createIndex(indexSpec.name, indexSpec.keyPath, { unique: false });
      }
    }
  }
}

function readRawStoreAll<T>(db: IDBDatabase, storeName: CoreStoreName): Promise<T[]> {
  if (!db.objectStoreNames.contains(storeName)) {
    return Promise.resolve([]);
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

function omitNullDeletedAt<T extends { deletedAt?: number | null }>(record: T): T {
  if (record.deletedAt == null) {
    const copy = { ...record };
    delete copy.deletedAt;
    return copy;
  }
  return record;
}

function stripLocalSyncFieldsFromSettings(settings: AppSettings): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...settings };
  delete copy.syncEndpointUrl;
  delete copy.syncCursor;
  delete copy.lastSyncedAt;
  delete copy.syncEnabled;
  return copy;
}

function mergeLocalSyncFields(
  incoming: AppSettings,
  localBase: AppSettings,
  resetCursorAndLastSynced = false,
): AppSettings {
  const mergedStudyPath = mergeStudyPathProgress(
    localBase.studyPathProgress,
    incoming.studyPathProgress,
  );
  const merged: AppSettings = {
    ...incoming,
    id: 'default',
    syncEnabled: localBase.syncEnabled,
    ...(mergedStudyPath !== undefined ? { studyPathProgress: mergedStudyPath } : {}),
  };
  if (resetCursorAndLastSynced) {
    merged.syncCursor = null;
    merged.lastSyncedAt = null;
  } else {
    if (localBase.syncCursor !== undefined) {
      merged.syncCursor = localBase.syncCursor;
    } else {
      delete merged.syncCursor;
    }
    if (localBase.lastSyncedAt !== undefined) {
      merged.lastSyncedAt = localBase.lastSyncedAt;
    } else {
      delete merged.lastSyncedAt;
    }
  }
  if (localBase.syncEndpointUrl !== undefined) {
    merged.syncEndpointUrl = localBase.syncEndpointUrl;
  } else {
    delete merged.syncEndpointUrl;
  }
  return merged;
}

function canonicalizeForComparison(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeForComparison);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const entry = record[key];
      if (entry === undefined || (key === 'deletedAt' && entry === null)) {
        continue;
      }
      normalized[key] = canonicalizeForComparison(entry);
    }
    return normalized;
  }
  return value;
}

function areRecordsEquivalent(a: unknown, b: unknown): boolean {
  return (
    JSON.stringify(canonicalizeForComparison(a)) === JSON.stringify(canonicalizeForComparison(b))
  );
}

function parseSyncPayload(envelope: SyncEntityEnvelope): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(envelope.payloadJson);
  } catch {
    throw createAppError('LL-SYNC-805', {
      safeContext: { entityType: envelope.entityType, reason: 'invalid_json' },
    });
  }

  switch (envelope.entityType) {
    case 'settings': {
      const candidate =
        typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
          ? { syncEnabled: false, ...(parsed as Record<string, unknown>) }
          : parsed;
      const settings = parseWithSchema(AppSettingsSchema, candidate, 'LL-SYNC-805');
      return { ...settings, id: 'default' as const, updatedAt: envelope.updatedAt };
    }
    case 'sessions': {
      const session = parseWithSchema(SessionRecordSchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...session,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'mistakes': {
      const mistake = parseWithSchema(MistakeEntrySchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...mistake,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'phrasebook': {
      const phrase = parseWithSchema(PhrasebookEntrySchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...phrase,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    case 'customScenarios': {
      const scenario = parseWithSchema(CustomScenarioRecordSchema, parsed, 'LL-SYNC-805');
      return omitNullDeletedAt({
        ...scenario,
        id: envelope.entityId,
        updatedAt: envelope.updatedAt,
        ...(envelope.deletedAt != null ? { deletedAt: envelope.deletedAt } : {}),
      });
    }
    default:
      return null;
  }
}

function toSyncEnvelope<T extends { id: string; updatedAt: number; deletedAt?: number | null }>(
  entityType: Exclude<SyncableDbStore, 'settings'>,
  record: T,
): SyncEntityEnvelope {
  return {
    entityType,
    entityId: record.id,
    payloadJson: JSON.stringify(record),
    updatedAt: record.updatedAt,
    ...(record.deletedAt != null ? { deletedAt: record.deletedAt } : {}),
  };
}

/**
 * Web/PWA local persistence adapter backed by IndexedDB (`idb`) with 8 stores,
 * pre-upgrade snapshots, `onversionchange`/`onblocked` handling, FIFO WAV eviction,
 * and `VersionError` versionless fallback (`LL-DB-601`/`602`/`607`).
 */
export class IndexedDbAdapter implements LocalDbAdapter {
  private readonly dbName: string;
  private readonly targetVersion: number;
  private readonly options: IndexedDbAdapterOptions;

  private db: IDBPDatabase<LingoLiveDbSchema> | null = null;
  private openMode: 'normal' | 'versionless_fallback' = 'normal';
  private openPromise: Promise<{ mode: 'normal' | 'versionless_fallback' }> | null = null;

  constructor(options: IndexedDbAdapterOptions = {}) {
    this.dbName = options.dbName ?? DB_NAME;
    this.targetVersion = options.targetVersion ?? DB_VERSION;
    this.options = options;
  }

  private getFactory(): IDBFactory {
    const factory = this.options.idbFactory ?? globalThis.indexedDB;
    if (!factory) {
      throw createAppError('LL-DB-607', {
        safeContext: { reason: 'indexeddb_unavailable' },
      });
    }
    return factory;
  }

  private openRawDatabase(
    factory: IDBFactory,
    version?: number,
    onUpgradeNeeded?: (db: IDBDatabase, oldVersion: number, tx: IDBTransaction | null) => void,
    abortIfNew?: boolean,
  ): Promise<IDBDatabase | null> {
    return new Promise((resolve, reject) => {
      const request =
        version === undefined ? factory.open(this.dbName) : factory.open(this.dbName, version);
      let settled = false;
      let abortedNewDb = false;

      request.addEventListener('upgradeneeded', (event) => {
        const versionEvent = event as IDBVersionChangeEvent;
        if (abortIfNew && versionEvent.oldVersion === 0) {
          abortedNewDb = true;
          request.transaction?.abort();
          return;
        }
        onUpgradeNeeded?.(request.result, versionEvent.oldVersion, request.transaction);
      });

      request.addEventListener('blocked', () => {
        const err = createAppError('LL-DB-602');
        this.options.onBlocked?.(err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      request.addEventListener('success', () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        resolve(request.result);
      });

      request.addEventListener('error', () => {
        if (settled) {
          return;
        }
        settled = true;
        if (abortedNewDb && isErrorWithName(request.error, 'AbortError')) {
          resolve(null);
          return;
        }
        reject(request.error);
      });
    });
  }

  private async runPreUpgradeProbe(factory: IDBFactory): Promise<void> {
    let probeDb: IDBDatabase | null;
    try {
      probeDb = await this.openRawDatabase(factory, undefined, undefined, true);
    } catch (err) {
      if (err instanceof LingoAppError) {
        throw err;
      }
      if (isErrorWithName(err, 'QuotaExceededError')) {
        throw createAppError('LL-DB-603');
      }
      throw createAppError('LL-DB-601', {
        safeContext: { reason: 'pre_upgrade_probe_failed' },
      });
    }
    if (!probeDb) {
      return;
    }

    try {
      const existingVersion = probeDb.version;
      if (
        existingVersion > 0 &&
        existingVersion < this.targetVersion &&
        this.options.onUpgradeSnapshot
      ) {
        const [settingsList, sessions, mistakes, phrasebook, customScenarios] = await Promise.all([
          readRawStoreAll<AppSettings>(probeDb, 'settings'),
          readRawStoreAll<SessionRecord>(probeDb, 'sessions'),
          readRawStoreAll<MistakeEntry>(probeDb, 'mistakes'),
          readRawStoreAll<PhrasebookEntry>(probeDb, 'phrasebook'),
          readRawStoreAll<CustomScenarioRecord>(probeDb, 'customScenarios'),
        ]);
        const settings = settingsList.find((item) => item.id === 'default') ?? null;

        await this.options.onUpgradeSnapshot({
          fromVersion: existingVersion,
          toVersion: this.targetVersion,
          capturedAt: Date.now(),
          settings,
          sessions,
          mistakes,
          phrasebook,
          customScenarios,
        });
      }
    } catch (err) {
      if (err instanceof LingoAppError) {
        throw err;
      }
      throw createAppError('LL-DB-601', {
        safeContext: { reason: 'pre_upgrade_snapshot_failed' },
      });
    } finally {
      probeDb.close();
    }
  }

  private attachConnectionHandlers(rawDb: IDBDatabase): IDBPDatabase<LingoLiveDbSchema> {
    const wrapped = wrap(rawDb) as unknown as IDBPDatabase<LingoLiveDbSchema>;
    wrapped.onversionchange = () => {
      wrapped.close();
      if (this.db === wrapped) {
        this.db = null;
      }
      this.options.onVersionChange?.();
    };
    return wrapped;
  }

  private async requestPersistentStorage(): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.storage?.persist === 'function') {
        await navigator.storage.persist();
      }
    } catch {
      // Optional best-effort storage persistence hint; ignore unsupported environments.
    }
  }

  async open(): Promise<{ mode: 'normal' | 'versionless_fallback' }> {
    if (this.db) {
      return { mode: this.openMode };
    }
    if (this.openPromise) {
      return this.openPromise;
    }

    this.openPromise = (async () => {
      const factory = this.getFactory();
      await this.runPreUpgradeProbe(factory);

      let rawDb: IDBDatabase | null = null;
      let mode: 'normal' | 'versionless_fallback' = 'normal';

      try {
        rawDb = await this.openRawDatabase(factory, this.targetVersion, (db, _oldVersion, tx) => {
          ensureSchema(db, tx);
        });
      } catch (err) {
        if (!isErrorWithName(err, 'VersionError')) {
          if (err instanceof LingoAppError) {
            throw err;
          }
          if (isErrorWithName(err, 'QuotaExceededError')) {
            throw createAppError('LL-DB-603');
          }
          throw createAppError('LL-DB-601', {
            safeContext: { reason: 'open_database_failed' },
          });
        }

        let fallbackDb: IDBDatabase | null;
        try {
          fallbackDb = await this.openRawDatabase(factory);
        } catch (fallbackErr) {
          if (fallbackErr instanceof LingoAppError) {
            throw fallbackErr;
          }
          throw createAppError('LL-DB-601', {
            safeContext: { reason: 'versionless_open_failed' },
          });
        }
        if (!fallbackDb) {
          throw createAppError('LL-DB-607');
        }

        const missingStores = CORE_STORE_NAMES.filter(
          (storeName) => !fallbackDb.objectStoreNames.contains(storeName),
        );
        if (missingStores.length > 0) {
          fallbackDb.close();
          throw createAppError('LL-DB-607', {
            safeContext: { missingStoreCount: missingStores.length },
          });
        }

        rawDb = fallbackDb;
        mode = 'versionless_fallback';
      }

      if (!rawDb) {
        throw createAppError('LL-DB-607');
      }

      this.db = this.attachConnectionHandlers(rawDb);
      this.openMode = mode;
      await this.requestPersistentStorage();
      return { mode };
    })();

    try {
      return await this.openPromise;
    } finally {
      this.openPromise = null;
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  private async ensureDb(): Promise<IDBPDatabase<LingoLiveDbSchema>> {
    if (!this.db) {
      await this.open();
    }
    if (!this.db) {
      throw createAppError('LL-DB-607');
    }
    return this.db;
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.ensureDb();
    const record = await db.get('settings', 'default');
    return record ?? cloneDefaultSettings();
  }

  async saveSettings(next: AppSettings): Promise<void> {
    const db = await this.ensureDb();
    try {
      await db.put('settings', { ...next, id: 'default' });
    } catch (err) {
      mapWriteError(err);
    }
  }

  private async runAudioFifoInTransaction(
    tx: IDBPTransaction<
      LingoLiveDbSchema,
      ('settings' | 'audioBlobs')[] | ('settings' | 'sessions' | 'audioBlobs')[],
      'readwrite'
    >,
  ): Promise<{ evictedCount: number; freedBytes: number }> {
    const settingsRecord = await tx.objectStore('settings').get('default');
    const settings = settingsRecord ?? cloneDefaultSettings();
    const audioStore = tx.objectStore('audioBlobs');
    const allBlobs = await audioStore.getAll();

    const plan = planAudioFifoEviction(
      allBlobs.map((blob) => ({
        id: blob.id,
        sessionId: blob.sessionId,
        sizeBytes: blob.sizeBytes,
        createdAt: blob.createdAt,
      })),
      settings.audioQuotaMb,
      settings.maxAudioSessions,
    );

    await Promise.all(plan.evictIds.map((id) => audioStore.delete(id)));
    return {
      evictedCount: plan.evictIds.length,
      freedBytes: plan.freedBytes,
    };
  }

  async saveSessionWithAudio(
    session: SessionRecord,
    wavBlobs: TurnAudioBlob[],
  ): Promise<{ evictedCount: number; freedBytes: number }> {
    const db = await this.ensureDb();
    const tx = db.transaction(['settings', 'sessions', 'audioBlobs'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      await tx.objectStore('sessions').put(session);
      const audioStore = tx.objectStore('audioBlobs');
      await Promise.all(wavBlobs.map((blob) => audioStore.put(blob)));
      const eviction = await this.runAudioFifoInTransaction(tx);
      await txDone;
      return eviction;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async enforceAudioFifo(): Promise<{ evictedCount: number; freedBytes: number }> {
    const db = await this.ensureDb();
    const tx = db.transaction(['settings', 'audioBlobs'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const eviction = await this.runAudioFifoInTransaction(tx);
      await txDone;
      return eviction;
    } catch (err) {
      mapWriteError(err);
    }
  }

  async listSessions(limit?: number): Promise<SessionRecord[]> {
    const db = await this.ensureDb();
    const all = await db.getAll('sessions');
    const active = all
      .filter((item) => item.deletedAt == null)
      .sort((a, b) => b.createdAt - a.createdAt);

    if (limit !== undefined && limit >= 0) {
      return active.slice(0, limit);
    }
    return active;
  }

  async getAudioBlob(blobId: string): Promise<TurnAudioBlob | null> {
    const db = await this.ensureDb();
    const blob = await db.get('audioBlobs', blobId);
    return blob ?? null;
  }

  async listMistakes(language?: LanguageCode): Promise<MistakeEntry[]> {
    const db = await this.ensureDb();
    const all = await db.getAll('mistakes');
    return all
      .filter((item) => item.deletedAt == null && (!language || item.language === language))
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }

  async upsertMistakes(entries: MistakeEntry[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    const db = await this.ensureDb();
    try {
      const tx = db.transaction('mistakes', 'readwrite');
      await Promise.all(entries.map((entry) => tx.store.put(entry)));
      await tx.done;
    } catch (err) {
      mapWriteError(err);
    }
  }

  async listPhrasebook(language?: LanguageCode): Promise<PhrasebookEntry[]> {
    const db = await this.ensureDb();
    const all =
      language !== undefined
        ? await db.getAllFromIndex('phrasebook', 'language', language)
        : await db.getAll('phrasebook');
    return all.filter((item) => item.deletedAt == null).sort((a, b) => b.createdAt - a.createdAt);
  }

  async savePhrase(entry: PhrasebookEntry): Promise<void> {
    const db = await this.ensureDb();
    try {
      await db.put('phrasebook', entry);
    } catch (err) {
      mapWriteError(err);
    }
  }

  async listCustomScenarios(): Promise<CustomScenarioRecord[]> {
    const db = await this.ensureDb();
    const all = await db.getAll('customScenarios');
    return all.filter((item) => item.deletedAt == null).sort((a, b) => b.createdAt - a.createdAt);
  }

  async saveCustomScenario(record: CustomScenarioRecord): Promise<void> {
    const db = await this.ensureDb();
    try {
      await db.put('customScenarios', record);
    } catch (err) {
      mapWriteError(err);
    }
  }

  async importBackupSnapshot(
    payload: Pick<
      BackupExportPayload,
      'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios'
    >,
  ): Promise<void> {
    const settings = parseWithSchema(AppSettingsSchema, payload.settings, 'LL-DB-605');
    const sessions = payload.sessions.map((session) =>
      parseWithSchema(SessionRecordSchema, session, 'LL-DB-605'),
    );
    const mistakes = payload.mistakes.map((mistake) =>
      parseWithSchema(MistakeEntrySchema, mistake, 'LL-DB-605'),
    );
    const phrasebook = payload.phrasebook.map((phrase) =>
      parseWithSchema(PhrasebookEntrySchema, phrase, 'LL-DB-605'),
    );
    const customScenarios = payload.customScenarios.map((scenario) =>
      parseWithSchema(CustomScenarioRecordSchema, scenario, 'LL-DB-605'),
    );

    const db = await this.ensureDb();
    const tx = db.transaction(
      ['settings', 'sessions', 'mistakes', 'phrasebook', 'customScenarios'],
      'readwrite',
    );
    const txDone = tx.done;
    txDone.catch(() => undefined);

    try {
      const settingsStore = tx.objectStore('settings');
      const sessionsStore = tx.objectStore('sessions');
      const mistakesStore = tx.objectStore('mistakes');
      const phrasebookStore = tx.objectStore('phrasebook');
      const customScenariosStore = tx.objectStore('customScenarios');

      const existingSettings = await settingsStore.get('default');
      const restoredSettings = mergeLocalSyncFields(
        settings,
        existingSettings ?? cloneDefaultSettings(),
        true,
      );

      await Promise.all([
        settingsStore.put(restoredSettings),
        ...sessions.map((session) => sessionsStore.put(session)),
        ...mistakes.map((mistake) => mistakesStore.put(mistake)),
        ...phrasebook.map((phrase) => phrasebookStore.put(phrase)),
        ...customScenarios.map((scenario) => customScenariosStore.put(scenario)),
      ]);
      await txDone;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async getChangesSince(sinceUpdatedAt: number): Promise<SyncEntityEnvelope[]> {
    const db = await this.ensureDb();
    const tx = db.transaction(
      ['settings', 'sessions', 'mistakes', 'phrasebook', 'customScenarios'],
      'readonly',
    );

    const [settingsRecord, sessions, mistakes, phrasebook, customScenarios] = await Promise.all([
      tx.objectStore('settings').get('default'),
      tx.objectStore('sessions').getAll(),
      tx.objectStore('mistakes').getAll(),
      tx.objectStore('phrasebook').getAll(),
      tx.objectStore('customScenarios').getAll(),
    ]);
    await tx.done;

    const changes: SyncEntityEnvelope[] = [];
    if (settingsRecord && settingsRecord.updatedAt > sinceUpdatedAt) {
      changes.push({
        entityType: 'settings',
        entityId: settingsRecord.id,
        payloadJson: JSON.stringify(stripLocalSyncFieldsFromSettings(settingsRecord)),
        updatedAt: settingsRecord.updatedAt,
      });
    }

    for (const row of sessions) {
      if (row.updatedAt > sinceUpdatedAt) {
        changes.push(toSyncEnvelope('sessions', row));
      }
    }
    for (const row of mistakes) {
      if (row.updatedAt > sinceUpdatedAt) {
        changes.push(toSyncEnvelope('mistakes', row));
      }
    }
    for (const row of phrasebook) {
      if (row.updatedAt > sinceUpdatedAt) {
        changes.push(toSyncEnvelope('phrasebook', row));
      }
    }
    for (const row of customScenarios) {
      if (row.updatedAt > sinceUpdatedAt) {
        changes.push(toSyncEnvelope('customScenarios', row));
      }
    }

    changes.sort((a, b) => {
      if (a.updatedAt !== b.updatedAt) {
        return a.updatedAt - b.updatedAt;
      }
      if (a.entityType !== b.entityType) {
        return a.entityType.localeCompare(b.entityType);
      }
      return a.entityId.localeCompare(b.entityId);
    });
    return changes;
  }

  async applySyncBatch(
    envelopes: SyncEntityEnvelope[],
  ): Promise<{ appliedCount: number; lwwConflicts: number }> {
    const syncableEnvelopes = envelopes.filter(
      (env): env is SyncEntityEnvelope & { entityType: SyncableDbStore } =>
        env.entityType === 'settings' ||
        env.entityType === 'sessions' ||
        env.entityType === 'mistakes' ||
        env.entityType === 'phrasebook' ||
        env.entityType === 'customScenarios',
    );

    if (syncableEnvelopes.length === 0) {
      return { appliedCount: 0, lwwConflicts: 0 };
    }

    const parsedItems = syncableEnvelopes.map((envelope) => ({
      envelope,
      record: parseSyncPayload(envelope),
    }));

    const db = await this.ensureDb();
    const tx = db.transaction(
      ['settings', 'sessions', 'mistakes', 'phrasebook', 'customScenarios'],
      'readwrite',
    );
    const txDone = tx.done;
    txDone.catch(() => undefined);

    try {
      let appliedCount = 0;
      let lwwConflicts = 0;

      for (const { envelope, record } of parsedItems) {
        if (!record) {
          continue;
        }
        const store = tx.objectStore(envelope.entityType) as unknown as IDBPObjectStore<
          LingoLiveDbSchema,
          StoreNames<LingoLiveDbSchema>[],
          SyncableDbStore,
          'readwrite'
        >;
        const targetId = envelope.entityType === 'settings' ? 'default' : envelope.entityId;
        const existing = (await store.get(targetId)) as
          (Record<string, unknown> & { updatedAt: number; deletedAt?: number | null }) | undefined;

        const targetRecord =
          envelope.entityType === 'settings'
            ? mergeLocalSyncFields(
                record as AppSettings,
                (existing as AppSettings | undefined) ?? cloneDefaultSettings(),
                false,
              )
            : record;

        if (!existing) {
          await store.put(targetRecord as never);
          appliedCount += 1;
          continue;
        }

        if (envelope.updatedAt > existing.updatedAt) {
          await store.put(targetRecord as never);
          appliedCount += 1;
          continue;
        }

        if (envelope.updatedAt === existing.updatedAt) {
          const incomingDeleted = envelope.deletedAt != null;
          const existingDeleted = existing.deletedAt != null;
          if (incomingDeleted && !existingDeleted) {
            await store.put(targetRecord as never);
            appliedCount += 1;
            lwwConflicts += 1;
            continue;
          }
          if (envelope.entityType === 'settings') {
            const existingSettings = existing as unknown as AppSettings;
            const incomingSettings = record as AppSettings;
            const unionProgress = mergeStudyPathProgress(
              existingSettings.studyPathProgress,
              incomingSettings.studyPathProgress,
            );
            if (!areRecordsEquivalent(existingSettings.studyPathProgress, unionProgress)) {
              await store.put({
                ...existingSettings,
                ...(unionProgress !== undefined ? { studyPathProgress: unionProgress } : {}),
              } as never);
              appliedCount += 1;
            }
          }
          if (
            existingDeleted !== incomingDeleted ||
            !areRecordsEquivalent(existing, targetRecord)
          ) {
            lwwConflicts += 1;
          }
          continue;
        }

        if (envelope.entityType === 'settings') {
          const existingSettings = existing as unknown as AppSettings;
          const incomingSettings = record as AppSettings;
          const unionProgress = mergeStudyPathProgress(
            existingSettings.studyPathProgress,
            incomingSettings.studyPathProgress,
          );
          if (!areRecordsEquivalent(existingSettings.studyPathProgress, unionProgress)) {
            await store.put({
              ...existingSettings,
              ...(unionProgress !== undefined ? { studyPathProgress: unionProgress } : {}),
            } as never);
            appliedCount += 1;
          }
        }
        lwwConflicts += 1;
      }

      await txDone;
      return { appliedCount, lwwConflicts };
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  // --- Key Vault & VaultMeta helpers sharing this single IndexedDB connection ---

  private async bumpVaultRevisionInTx(
    vaultMetaStore: IDBPObjectStore<
      LingoLiveDbSchema,
      ('apiKeys' | 'vaultMeta')[] | 'vaultMeta'[],
      'vaultMeta',
      'readwrite'
    >,
  ): Promise<number> {
    const prev = await vaultMetaStore.get('vaultRevision');
    const prevTs = prev && 'updatedAt' in prev ? prev.updatedAt : 0;
    const nextRevision = Math.max(Date.now(), prevTs + 1);
    await vaultMetaStore.put({ id: 'vaultRevision', updatedAt: nextRevision });
    return nextRevision;
  }

  async getVaultRevision(): Promise<number> {
    const db = await this.ensureDb();
    const record = await db.get('vaultMeta', 'vaultRevision');
    return record && 'updatedAt' in record ? record.updatedAt : 0;
  }

  async touchVaultRevision(): Promise<number> {
    const db = await this.ensureDb();
    const tx = db.transaction('vaultMeta', 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const next = await this.bumpVaultRevisionInTx(
        tx.store as unknown as IDBPObjectStore<
          LingoLiveDbSchema,
          'vaultMeta'[],
          'vaultMeta',
          'readwrite'
        >,
      );
      await txDone;
      return next;
    } catch (err) {
      mapWriteError(err);
    }
  }

  async getVaultMeta<K extends VaultMetaRecord['id']>(
    id: K,
  ): Promise<Extract<VaultMetaRecord, { id: K }> | null> {
    const db = await this.ensureDb();
    const record = await db.get('vaultMeta', id);
    return (record as Extract<VaultMetaRecord, { id: K }> | undefined) ?? null;
  }

  async putVaultMeta(record: VaultMetaRecord): Promise<void> {
    const db = await this.ensureDb();
    try {
      await db.put('vaultMeta', record);
    } catch (err) {
      mapWriteError(err);
    }
  }

  async deleteVaultMeta(id: VaultMetaRecord['id']): Promise<void> {
    const db = await this.ensureDb();
    await db.delete('vaultMeta', id);
  }

  async listRawApiKeyRecords(): Promise<ApiKeyProfile[]> {
    const db = await this.ensureDb();
    const all = await db.getAll('apiKeys');
    return all.sort((a, b) => a.updatedAt - b.updatedAt);
  }

  async putApiKeyRecord(record: ApiKeyProfile): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(['apiKeys', 'vaultMeta'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const apiKeysStore = tx.objectStore('apiKeys');
      if (record.isActive) {
        const now = Date.now();
        const existing = await apiKeysStore.getAll();
        await Promise.all(
          existing
            .filter((item) => item.id !== record.id && item.isActive)
            .map((item) => apiKeysStore.put({ ...item, isActive: false, updatedAt: now })),
        );
      }
      await apiKeysStore.put(record);
      await this.bumpVaultRevisionInTx(tx.objectStore('vaultMeta'));
      await txDone;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async putApiKeyRecordsBatch(records: ApiKeyProfile[]): Promise<void> {
    if (records.length === 0) {
      return;
    }
    const db = await this.ensureDb();
    const tx = db.transaction(['apiKeys', 'vaultMeta'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const apiKeysStore = tx.objectStore('apiKeys');
      const hasIncomingActive = records.some((item) => item.isActive);
      const incomingIds = new Set(records.map((item) => item.id));
      if (hasIncomingActive) {
        const now = Date.now();
        const existing = await apiKeysStore.getAll();
        await Promise.all(
          existing
            .filter((item) => !incomingIds.has(item.id) && item.isActive)
            .map((item) => apiKeysStore.put({ ...item, isActive: false, updatedAt: now })),
        );
      }
      await Promise.all(records.map((record) => apiKeysStore.put(record)));
      await this.bumpVaultRevisionInTx(tx.objectStore('vaultMeta'));
      await txDone;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async replaceAllApiKeyRecords(records: ApiKeyProfile[]): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(['apiKeys', 'vaultMeta'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const apiKeysStore = tx.objectStore('apiKeys');
      await apiKeysStore.clear();
      if (records.length > 0) {
        await Promise.all(records.map((record) => apiKeysStore.put(record)));
      }
      await this.bumpVaultRevisionInTx(tx.objectStore('vaultMeta'));
      await txDone;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async setActiveApiKeyRecord(id: string): Promise<boolean> {
    const db = await this.ensureDb();
    const tx = db.transaction(['apiKeys', 'vaultMeta'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const apiKeysStore = tx.objectStore('apiKeys');
      const all = await apiKeysStore.getAll();
      const targetExists = all.some((item) => item.id === id);
      if (!targetExists) {
        await txDone;
        return false;
      }

      const now = Date.now();
      await Promise.all(
        all.map((item) => {
          const nextIsActive = item.id === id;
          if (item.isActive === nextIsActive) {
            return Promise.resolve();
          }
          return apiKeysStore.put({
            ...item,
            isActive: nextIsActive,
            updatedAt: now,
          });
        }),
      );
      await this.bumpVaultRevisionInTx(tx.objectStore('vaultMeta'));
      await txDone;
      return true;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }

  async deleteApiKeyRecord(id: string): Promise<void> {
    const db = await this.ensureDb();
    const tx = db.transaction(['apiKeys', 'vaultMeta'], 'readwrite');
    const txDone = tx.done;
    txDone.catch(() => undefined);
    try {
      const apiKeysStore = tx.objectStore('apiKeys');
      const existing = await apiKeysStore.get(id);
      if (existing) {
        await apiKeysStore.delete(id);
        if (existing.isActive) {
          const remaining = await apiKeysStore.getAll();
          if (remaining.length > 0 && !remaining.some((item) => item.isActive)) {
            const [newest] = [...remaining].sort((a, b) => b.updatedAt - a.updatedAt);
            await apiKeysStore.put({
              ...newest,
              isActive: true,
              updatedAt: Date.now(),
            });
          }
        }
        await this.bumpVaultRevisionInTx(tx.objectStore('vaultMeta'));
      }
      await txDone;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Transaction may already be aborted or finished.
      }
      mapWriteError(err);
    }
  }
}
