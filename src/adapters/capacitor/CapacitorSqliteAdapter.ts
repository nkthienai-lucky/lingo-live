import { Directory } from '@capacitor/filesystem';
import { base64ToBytes, bytesToBase64 } from '../../core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../../core/errors/AppError';
import { planAudioFifoEviction } from '../../core/storage/FifoCleanup';
import type { LocalDbAdapter } from '../../core/storage/ports';
import {
  areRecordsEquivalent,
  cloneDefaultSettings,
  mergeLocalSyncFields,
  mergeStudyPathProgress,
  parseSyncPayload,
  stripLocalSyncFieldsFromSettings,
  toSyncEnvelope,
  type SyncableEntityType,
} from '../../core/storage/settingsSync';
import {
  AppSettingsSchema,
  CustomScenarioRecordSchema,
  MistakeEntrySchema,
  PhrasebookEntrySchema,
  SessionRecordSchema,
  parseWithSchema,
} from '../../core/storage/schemas';
import type {
  AppSettings,
  BackupExportPayload,
  CustomScenarioRecord,
  LanguageCode,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  SyncEntityEnvelope,
  TurnAudioBlob,
} from '../../core/storage/types';

export const SQLITE_DB_NAME = 'lingo_live';
const AUDIO_DIR = 'audio';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY NOT NULL,
  updated_at INTEGER NOT NULL,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  language TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audio_blobs (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  sample_rate INTEGER NOT NULL,
  duration_sec REAL NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mistakes (
  id TEXT PRIMARY KEY NOT NULL,
  language TEXT NOT NULL,
  status TEXT NOT NULL,
  last_seen_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS phrasebook (
  id TEXT PRIMARY KEY NOT NULL,
  language TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS custom_scenarios (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at);
CREATE INDEX IF NOT EXISTS idx_audio_blobs_session ON audio_blobs(session_id);
CREATE INDEX IF NOT EXISTS idx_mistakes_updated ON mistakes(updated_at);
CREATE INDEX IF NOT EXISTS idx_phrasebook_updated ON phrasebook(updated_at);
CREATE INDEX IF NOT EXISTS idx_custom_scenarios_updated ON custom_scenarios(updated_at);
`;

export interface SqliteDbDriver {
  open(): Promise<void>;
  execute(statements: string): Promise<void>;
  run(statement: string, values?: unknown[]): Promise<void>;
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    statement: string,
    values?: unknown[],
  ): Promise<T[]>;
  beginTransaction?(): Promise<void>;
  commitTransaction?(): Promise<void>;
  rollbackTransaction?(): Promise<void>;
  close(): Promise<void>;
}

export interface AudioFilesystemDriver {
  ensureAudioDir(): Promise<void>;
  writeBase64File(fileName: string, base64Data: string): Promise<void>;
  readBase64File(fileName: string): Promise<string | null>;
  deleteFile(fileName: string): Promise<void>;
  listFiles(): Promise<string[]>;
}

export interface CapacitorSqliteAdapterOptions {
  dbName?: string;
  sqliteDriver?: SqliteDbDriver;
  fsDriver?: AudioFilesystemDriver;
}

interface JsonRow extends Record<string, unknown> {
  json: string;
}

interface AudioBlobRow extends Record<string, unknown> {
  id: string;
  session_id: string;
  turn_id: string;
  file_name: string;
  mime_type: string;
  sample_rate: number;
  duration_sec: number;
  size_bytes: number;
  created_at: number;
}

/**
 * Sanitizes `${sessionId}:${turnId}` (or any `blobId`) into an injective, OS-safe
 * `.wav` filename without colons, slashes, or path-traversal characters.
 */
export function sanitizeAudioFilename(blobId: string): string {
  const safeBase = blobId.replace(/[^A-Za-z0-9_-]/g, (ch) => {
    const hex = ch.codePointAt(0)?.toString(16).padStart(2, '0') ?? '00';
    return `~${hex}`;
  });
  return `${safeBase || 'empty'}.wav`;
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob'));
      reader.readAsArrayBuffer(blob);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
}

function createDefaultSqliteDriver(dbName: string): SqliteDbDriver {
  let isOpen = false;
  let inTransaction = false;
  return {
    async open() {
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      if (isOpen) {
        return;
      }
      await CapacitorSQLite.closeConnection({ database: dbName }).catch(() => undefined);
      await CapacitorSQLite.createConnection({
        database: dbName,
        encrypted: false,
        mode: 'no-encryption',
        version: 1,
        readonly: false,
      });
      try {
        await CapacitorSQLite.open({ database: dbName });
        isOpen = true;
      } catch (err) {
        await CapacitorSQLite.closeConnection({ database: dbName }).catch(() => undefined);
        throw err;
      }
    },
    async execute(statements: string) {
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      await CapacitorSQLite.execute({
        database: dbName,
        statements,
        transaction: !inTransaction,
      });
    },
    async run(statement: string, values: unknown[] = []) {
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      await CapacitorSQLite.run({
        database: dbName,
        statement,
        values,
        transaction: !inTransaction,
      });
    },
    async beginTransaction() {
      if (inTransaction) {
        return;
      }
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      await CapacitorSQLite.beginTransaction({ database: dbName });
      inTransaction = true;
    },
    async commitTransaction() {
      if (!inTransaction) {
        return;
      }
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      try {
        await CapacitorSQLite.commitTransaction({ database: dbName });
      } finally {
        inTransaction = false;
      }
    },
    async rollbackTransaction() {
      if (!inTransaction) {
        return;
      }
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      try {
        await CapacitorSQLite.rollbackTransaction({ database: dbName });
      } finally {
        inTransaction = false;
      }
    },
    async query<T extends Record<string, unknown>>(statement: string, values: unknown[] = []) {
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      const res = await CapacitorSQLite.query({
        database: dbName,
        statement,
        values,
      });
      return (res.values ?? []) as T[];
    },
    async close() {
      if (!isOpen) {
        return;
      }
      const { CapacitorSQLite } = await import('@capacitor-community/sqlite');
      await CapacitorSQLite.closeConnection({ database: dbName });
      isOpen = false;
      inTransaction = false;
    },
  };
}

function createDefaultFsDriver(): AudioFilesystemDriver {
  return {
    async ensureAudioDir() {
      const { Filesystem } = await import('@capacitor/filesystem');
      try {
        await Filesystem.mkdir({
          path: AUDIO_DIR,
          directory: Directory.Data,
          recursive: true,
        });
      } catch {
        // Directory already exists.
      }
    },
    async writeBase64File(fileName: string, base64Data: string) {
      const { Filesystem } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: `${AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
        data: base64Data,
        recursive: true,
      });
    },
    async readBase64File(fileName: string) {
      const { Filesystem } = await import('@capacitor/filesystem');
      try {
        const res = await Filesystem.readFile({
          path: `${AUDIO_DIR}/${fileName}`,
          directory: Directory.Data,
        });
        if (typeof res.data === 'string') {
          return res.data;
        }
        const bytes = await blobToUint8Array(res.data);
        return bytesToBase64(bytes);
      } catch {
        return null;
      }
    },
    async deleteFile(fileName: string) {
      const { Filesystem } = await import('@capacitor/filesystem');
      try {
        await Filesystem.deleteFile({
          path: `${AUDIO_DIR}/${fileName}`,
          directory: Directory.Data,
        });
      } catch {
        // File already deleted or absent.
      }
    },
    async listFiles() {
      const { Filesystem } = await import('@capacitor/filesystem');
      try {
        const res = await Filesystem.readdir({
          path: AUDIO_DIR,
          directory: Directory.Data,
        });
        return res.files
          .filter((entry) => entry.type !== 'directory' && entry.name.endsWith('.wav'))
          .map((entry) => entry.name);
      } catch {
        return [];
      }
    },
  };
}

function mapTableForEntityType(entityType: Exclude<SyncableEntityType, 'settings'>): string {
  switch (entityType) {
    case 'sessions':
      return 'sessions';
    case 'mistakes':
      return 'mistakes';
    case 'phrasebook':
      return 'phrasebook';
    case 'customScenarios':
      return 'custom_scenarios';
  }
}

/**
 * Native Capacitor SQLite + `@capacitor/filesystem` implementation of `LocalDbAdapter`
 * (`FR-18`, `FR-19`, `TC-44`), providing 100% parity with `IndexedDbAdapter` (LWW, tombstones,
 * `studyPathProgress` set-union, `importBackupSnapshot`, FIFO physical WAV cleanup, and `sync_meta`).
 */
export class CapacitorSqliteAdapter implements LocalDbAdapter {
  private readonly driver: SqliteDbDriver;
  private readonly fsDriver: AudioFilesystemDriver;

  private opened = false;
  private openPromise: Promise<{ mode: 'normal' | 'versionless_fallback' }> | null = null;
  private writeLock: Promise<void> = Promise.resolve();
  private readonly syncMetaCache = new Map<string, string>();

  constructor(options: CapacitorSqliteAdapterOptions = {}) {
    const dbName = options.dbName ?? SQLITE_DB_NAME;
    this.driver = options.sqliteDriver ?? createDefaultSqliteDriver(dbName);
    this.fsDriver = options.fsDriver ?? createDefaultFsDriver();
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeLock.then(fn, fn);
    this.writeLock = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return this.runExclusive(async () => {
      if (this.driver.beginTransaction) {
        await this.driver.beginTransaction();
        try {
          const result = await fn();
          await this.driver.commitTransaction?.();
          return result;
        } catch (err) {
          await this.driver.rollbackTransaction?.().catch(() => undefined);
          throw err;
        }
      }
      return fn();
    });
  }

  private async ensureOpened(): Promise<void> {
    if (!this.opened) {
      await this.open();
    }
  }

  async open(): Promise<{ mode: 'normal' | 'versionless_fallback' }> {
    if (this.opened) {
      return { mode: 'normal' };
    }
    if (this.openPromise) {
      return this.openPromise;
    }

    this.openPromise = (async () => {
      try {
        await this.driver.open();
        try {
          await this.driver.execute(SCHEMA_SQL);
          await this.fsDriver.ensureAudioDir();
          for (const [key, value] of this.syncMetaCache.entries()) {
            await this.driver.run('INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)', [
              key,
              value,
            ]);
          }
          const metaRows = await this.driver.query<{ key: string; value: string }>(
            'SELECT key, value FROM sync_meta',
          );
          for (const row of metaRows) {
            if (!this.syncMetaCache.has(row.key)) {
              this.syncMetaCache.set(row.key, row.value);
            }
          }
          this.opened = true;
          return { mode: 'normal' as const };
        } catch (schemaErr) {
          await this.driver.close().catch(() => undefined);
          throw schemaErr;
        }
      } catch (err) {
        if (err instanceof LingoAppError) {
          throw err;
        }
        throw createAppError('LL-DB-606', {
          safeContext: { reason: 'sqlite_open_failed' },
        });
      }
    })();

    try {
      return await this.openPromise;
    } finally {
      this.openPromise = null;
    }
  }

  async close(): Promise<void> {
    if (!this.opened) {
      return;
    }
    this.opened = false;
    await this.driver.close();
  }

  /**
   * Synchronous `Storage`-compatible handle backed by `sync_meta` table in SQLite so
   * `WebCloudSyncAdapter` persists delta push watermarks identically to Web `localStorage`.
   */
  createSyncMetaStorage(): Pick<Storage, 'getItem' | 'setItem'> {
    return {
      getItem: (key: string) => this.syncMetaCache.get(key) ?? null,
      setItem: (key: string, value: string) => {
        this.syncMetaCache.set(key, value);
        if (!this.opened) {
          return;
        }
        void this.runExclusive(async () => {
          await this.driver.run('INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)', [
            key,
            value,
          ]);
        }).catch(() => undefined);
      },
    };
  }

  private async getSettingsInternal(): Promise<AppSettings> {
    const rows = await this.driver.query<JsonRow>('SELECT json FROM settings WHERE id = ?', [
      'default',
    ]);
    if (rows.length === 0) {
      return cloneDefaultSettings();
    }
    return JSON.parse(rows[0].json) as AppSettings;
  }

  async getSettings(): Promise<AppSettings> {
    await this.ensureOpened();
    return this.getSettingsInternal();
  }

  async saveSettings(next: AppSettings): Promise<void> {
    await this.ensureOpened();
    const normalized: AppSettings = { ...next, id: 'default' };
    await this.runExclusive(async () => {
      await this.driver.run(
        'INSERT OR REPLACE INTO settings (id, updated_at, json) VALUES (?, ?, ?)',
        ['default', normalized.updatedAt, JSON.stringify(normalized)],
      );
    });
  }

  private async upsertSessionRow(session: SessionRecord): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO sessions (id, created_at, language, updated_at, deleted_at, json) VALUES (?, ?, ?, ?, ?, ?)',
      [
        session.id,
        session.createdAt,
        session.language,
        session.updatedAt,
        session.deletedAt ?? null,
        JSON.stringify(session),
      ],
    );
  }

  private async upsertMistakeRow(entry: MistakeEntry): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO mistakes (id, language, status, last_seen_at, updated_at, deleted_at, json) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        entry.id,
        entry.language,
        entry.status,
        entry.lastSeenAt,
        entry.updatedAt,
        entry.deletedAt ?? null,
        JSON.stringify(entry),
      ],
    );
  }

  private async upsertPhraseRow(entry: PhrasebookEntry): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO phrasebook (id, language, created_at, updated_at, deleted_at, json) VALUES (?, ?, ?, ?, ?, ?)',
      [
        entry.id,
        entry.language,
        entry.createdAt,
        entry.updatedAt,
        entry.deletedAt ?? null,
        JSON.stringify(entry),
      ],
    );
  }

  private async upsertCustomScenarioRow(record: CustomScenarioRecord): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO custom_scenarios (id, created_at, updated_at, deleted_at, json) VALUES (?, ?, ?, ?, ?)',
      [
        record.id,
        record.createdAt,
        record.updatedAt,
        record.deletedAt ?? null,
        JSON.stringify(record),
      ],
    );
  }

  private async enforceAudioFifoInternal(): Promise<{ evictedCount: number; freedBytes: number }> {
    const settings = await this.getSettingsInternal();
    const rows = await this.driver.query<AudioBlobRow>(
      'SELECT id, session_id, turn_id, file_name, mime_type, sample_rate, duration_sec, size_bytes, created_at FROM audio_blobs',
    );

    const plan = planAudioFifoEviction(
      rows.map((row) => ({
        id: row.id,
        sessionId: row.session_id,
        sizeBytes: row.size_bytes,
        createdAt: row.created_at,
      })),
      settings.audioQuotaMb,
      settings.maxAudioSessions,
    );

    const byId = new Map(rows.map((row) => [row.id, row]));
    const evictSet = new Set(plan.evictIds);

    for (const id of plan.evictIds) {
      const row = byId.get(id);
      await this.driver.run('DELETE FROM audio_blobs WHERE id = ?', [id]);
      if (row) {
        await this.fsDriver.deleteFile(row.file_name);
      }
    }

    // Reclaim any orphan .wav files left behind by interrupted writes or manual deletion.
    const activeFiles = new Set(
      rows.filter((row) => !evictSet.has(row.id)).map((row) => row.file_name),
    );
    const filesOnDisk = await this.fsDriver.listFiles();
    for (const diskFile of filesOnDisk) {
      if (!activeFiles.has(diskFile)) {
        await this.fsDriver.deleteFile(diskFile);
      }
    }

    return {
      evictedCount: plan.evictIds.length,
      freedBytes: plan.freedBytes,
    };
  }

  async saveSessionWithAudio(
    session: SessionRecord,
    wavBlobs: TurnAudioBlob[],
  ): Promise<{ evictedCount: number; freedBytes: number }> {
    await this.ensureOpened();
    const writtenFiles: string[] = [];
    const prepared = await Promise.all(
      wavBlobs.map(async (item) => ({
        item,
        fileName: sanitizeAudioFilename(item.id),
        base64: bytesToBase64(await blobToUint8Array(item.blob)),
      })),
    );
    for (const entry of prepared) {
      await this.fsDriver.writeBase64File(entry.fileName, entry.base64);
      writtenFiles.push(entry.fileName);
    }

    try {
      return await this.runInTransaction(async () => {
        await this.upsertSessionRow(session);

        for (const { item, fileName } of prepared) {
          await this.driver.run(
            'INSERT OR REPLACE INTO audio_blobs (id, session_id, turn_id, file_name, mime_type, sample_rate, duration_sec, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              item.id,
              item.sessionId,
              item.turnId,
              fileName,
              item.mimeType,
              item.sampleRate,
              item.durationSec,
              item.sizeBytes,
              item.createdAt,
            ],
          );
        }

        return this.enforceAudioFifoInternal();
      });
    } catch (err) {
      await Promise.all(writtenFiles.map((fileName) => this.fsDriver.deleteFile(fileName)));
      throw err;
    }
  }

  async enforceAudioFifo(): Promise<{ evictedCount: number; freedBytes: number }> {
    await this.ensureOpened();
    return this.runExclusive(() => this.enforceAudioFifoInternal());
  }

  async listSessions(limit?: number): Promise<SessionRecord[]> {
    await this.ensureOpened();
    const sql =
      limit !== undefined && limit >= 0
        ? 'SELECT json FROM sessions WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT ?'
        : 'SELECT json FROM sessions WHERE deleted_at IS NULL ORDER BY created_at DESC';
    const rows = await this.driver.query<JsonRow>(
      sql,
      limit !== undefined && limit >= 0 ? [limit] : [],
    );
    return rows.map((row) => JSON.parse(row.json) as SessionRecord);
  }

  async getAudioBlob(blobId: string): Promise<TurnAudioBlob | null> {
    await this.ensureOpened();
    const rows = await this.driver.query<AudioBlobRow>(
      'SELECT id, session_id, turn_id, file_name, mime_type, sample_rate, duration_sec, size_bytes, created_at FROM audio_blobs WHERE id = ?',
      [blobId],
    );
    if (rows.length === 0) {
      return null;
    }
    const row = rows[0];
    const base64 = await this.fsDriver.readBase64File(row.file_name);
    if (base64 === null) {
      return null;
    }
    const bytes = base64ToBytes(base64);
    const wavBytes = new Uint8Array(new ArrayBuffer(bytes.byteLength));
    wavBytes.set(bytes);
    return {
      id: row.id,
      sessionId: row.session_id,
      turnId: row.turn_id,
      mimeType: 'audio/wav',
      sampleRate: 16_000,
      blob: new Blob([wavBytes], { type: row.mime_type || 'audio/wav' }),
      durationSec: row.duration_sec,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
    };
  }

  async listMistakes(language?: LanguageCode): Promise<MistakeEntry[]> {
    await this.ensureOpened();
    const sql = language
      ? 'SELECT json FROM mistakes WHERE deleted_at IS NULL AND language = ? ORDER BY last_seen_at DESC'
      : 'SELECT json FROM mistakes WHERE deleted_at IS NULL ORDER BY last_seen_at DESC';
    const rows = await this.driver.query<JsonRow>(sql, language ? [language] : []);
    return rows.map((row) => JSON.parse(row.json) as MistakeEntry);
  }

  async upsertMistakes(entries: MistakeEntry[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    await this.ensureOpened();
    await this.runExclusive(async () => {
      for (const entry of entries) {
        await this.upsertMistakeRow(entry);
      }
    });
  }

  async listPhrasebook(language?: LanguageCode): Promise<PhrasebookEntry[]> {
    await this.ensureOpened();
    const sql = language
      ? 'SELECT json FROM phrasebook WHERE deleted_at IS NULL AND language = ? ORDER BY created_at DESC'
      : 'SELECT json FROM phrasebook WHERE deleted_at IS NULL ORDER BY created_at DESC';
    const rows = await this.driver.query<JsonRow>(sql, language ? [language] : []);
    return rows.map((row) => JSON.parse(row.json) as PhrasebookEntry);
  }

  async savePhrase(entry: PhrasebookEntry): Promise<void> {
    await this.ensureOpened();
    await this.runExclusive(async () => {
      await this.upsertPhraseRow(entry);
    });
  }

  async listCustomScenarios(): Promise<CustomScenarioRecord[]> {
    await this.ensureOpened();
    const rows = await this.driver.query<JsonRow>(
      'SELECT json FROM custom_scenarios WHERE deleted_at IS NULL ORDER BY created_at DESC',
    );
    return rows.map((row) => JSON.parse(row.json) as CustomScenarioRecord);
  }

  async saveCustomScenario(record: CustomScenarioRecord): Promise<void> {
    await this.ensureOpened();
    await this.runExclusive(async () => {
      await this.upsertCustomScenarioRow(record);
    });
  }

  async importBackupSnapshot(
    payload: Pick<
      BackupExportPayload,
      'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios'
    >,
  ): Promise<void> {
    const settings = parseWithSchema(AppSettingsSchema, payload.settings, 'LL-DB-605');
    const sessions = payload.sessions.map((s) =>
      parseWithSchema(SessionRecordSchema, s, 'LL-DB-605'),
    );
    const mistakes = payload.mistakes.map((m) =>
      parseWithSchema(MistakeEntrySchema, m, 'LL-DB-605'),
    );
    const phrasebook = payload.phrasebook.map((p) =>
      parseWithSchema(PhrasebookEntrySchema, p, 'LL-DB-605'),
    );
    const customScenarios = payload.customScenarios.map((c) =>
      parseWithSchema(CustomScenarioRecordSchema, c, 'LL-DB-605'),
    );

    await this.ensureOpened();
    await this.runInTransaction(async () => {
      const existingSettings = await this.getSettingsInternal();
      const restoredSettings = mergeLocalSyncFields(settings, existingSettings, true);
      await this.driver.run(
        'INSERT OR REPLACE INTO settings (id, updated_at, json) VALUES (?, ?, ?)',
        ['default', restoredSettings.updatedAt, JSON.stringify(restoredSettings)],
      );
      for (const session of sessions) {
        await this.upsertSessionRow(session);
      }
      for (const mistake of mistakes) {
        await this.upsertMistakeRow(mistake);
      }
      for (const phrase of phrasebook) {
        await this.upsertPhraseRow(phrase);
      }
      for (const scenario of customScenarios) {
        await this.upsertCustomScenarioRow(scenario);
      }
    });
  }

  async getChangesSince(sinceUpdatedAt: number): Promise<SyncEntityEnvelope[]> {
    await this.ensureOpened();
    const [settingsRows, sessionRows, mistakeRows, phraseRows, scenarioRows] = await Promise.all([
      this.driver.query<JsonRow>('SELECT json FROM settings WHERE id = ? AND updated_at > ?', [
        'default',
        sinceUpdatedAt,
      ]),
      this.driver.query<JsonRow>('SELECT json FROM sessions WHERE updated_at > ?', [
        sinceUpdatedAt,
      ]),
      this.driver.query<JsonRow>('SELECT json FROM mistakes WHERE updated_at > ?', [
        sinceUpdatedAt,
      ]),
      this.driver.query<JsonRow>('SELECT json FROM phrasebook WHERE updated_at > ?', [
        sinceUpdatedAt,
      ]),
      this.driver.query<JsonRow>('SELECT json FROM custom_scenarios WHERE updated_at > ?', [
        sinceUpdatedAt,
      ]),
    ]);

    const changes: SyncEntityEnvelope[] = [];
    if (settingsRows.length > 0) {
      const settingsRecord = JSON.parse(settingsRows[0].json) as AppSettings;
      changes.push({
        entityType: 'settings',
        entityId: settingsRecord.id,
        payloadJson: JSON.stringify(stripLocalSyncFieldsFromSettings(settingsRecord)),
        updatedAt: settingsRecord.updatedAt,
      });
    }

    for (const row of sessionRows) {
      changes.push(toSyncEnvelope('sessions', JSON.parse(row.json) as SessionRecord));
    }
    for (const row of mistakeRows) {
      changes.push(toSyncEnvelope('mistakes', JSON.parse(row.json) as MistakeEntry));
    }
    for (const row of phraseRows) {
      changes.push(toSyncEnvelope('phrasebook', JSON.parse(row.json) as PhrasebookEntry));
    }
    for (const row of scenarioRows) {
      changes.push(toSyncEnvelope('customScenarios', JSON.parse(row.json) as CustomScenarioRecord));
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

  private async upsertEntityRow(entityType: SyncableEntityType, record: unknown): Promise<void> {
    switch (entityType) {
      case 'settings': {
        const s = record as AppSettings;
        await this.driver.run(
          'INSERT OR REPLACE INTO settings (id, updated_at, json) VALUES (?, ?, ?)',
          ['default', s.updatedAt, JSON.stringify(s)],
        );
        return;
      }
      case 'sessions':
        await this.upsertSessionRow(record as SessionRecord);
        return;
      case 'mistakes':
        await this.upsertMistakeRow(record as MistakeEntry);
        return;
      case 'phrasebook':
        await this.upsertPhraseRow(record as PhrasebookEntry);
        return;
      case 'customScenarios':
        await this.upsertCustomScenarioRow(record as CustomScenarioRecord);
    }
  }

  async applySyncBatch(
    envelopes: SyncEntityEnvelope[],
  ): Promise<{ appliedCount: number; lwwConflicts: number }> {
    const syncableEnvelopes = envelopes.filter(
      (env): env is SyncEntityEnvelope & { entityType: SyncableEntityType } =>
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

    await this.ensureOpened();
    return this.runInTransaction(async () => {
      let appliedCount = 0;
      let lwwConflicts = 0;

      for (const { envelope, record } of parsedItems) {
        if (!record) {
          continue;
        }
        const targetId = envelope.entityType === 'settings' ? 'default' : envelope.entityId;
        const table =
          envelope.entityType === 'settings'
            ? 'settings'
            : mapTableForEntityType(envelope.entityType);

        const rows = await this.driver.query<JsonRow>(`SELECT json FROM ${table} WHERE id = ?`, [
          targetId,
        ]);
        const existing =
          rows.length > 0
            ? (JSON.parse(rows[0].json) as Record<string, unknown> & {
                updatedAt: number;
                deletedAt?: number | null;
              })
            : undefined;

        const targetRecord =
          envelope.entityType === 'settings'
            ? mergeLocalSyncFields(
                record as AppSettings,
                (existing as AppSettings | undefined) ?? cloneDefaultSettings(),
                false,
              )
            : record;

        if (!existing || envelope.updatedAt > existing.updatedAt) {
          await this.upsertEntityRow(envelope.entityType, targetRecord);
          appliedCount += 1;
          continue;
        }

        if (envelope.updatedAt === existing.updatedAt) {
          const incomingDeleted = envelope.deletedAt != null;
          const existingDeleted = existing.deletedAt != null;
          if (incomingDeleted && !existingDeleted) {
            await this.upsertEntityRow(envelope.entityType, targetRecord);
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
              await this.upsertEntityRow('settings', {
                ...existingSettings,
                ...(unionProgress !== undefined ? { studyPathProgress: unionProgress } : {}),
              });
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
            await this.upsertEntityRow('settings', {
              ...existingSettings,
              ...(unionProgress !== undefined ? { studyPathProgress: unionProgress } : {}),
            });
            appliedCount += 1;
          }
        }
        lwwConflicts += 1;
      }

      return { appliedCount, lwwConflicts };
    });
  }
}
