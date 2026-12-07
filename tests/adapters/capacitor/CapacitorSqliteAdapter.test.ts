import { describe, expect, it, vi } from 'vitest';
import { CapacitorKeyVault } from '../../../src/adapters/capacitor/CapacitorKeyVault';
import {
  CapacitorSqliteAdapter,
  sanitizeAudioFilename,
  type AudioFilesystemDriver,
  type SqliteDbDriver,
} from '../../../src/adapters/capacitor/CapacitorSqliteAdapter';
import type { LingoSecureStoragePluginInterface } from '../../../src/adapters/capacitor/LingoSecureStoragePlugin';
import { WebCloudSyncAdapter } from '../../../src/adapters/web/CloudSyncAdapter';
import { encodePcm16kToWav, wavBytesToBlob } from '../../../src/core/audio/wavEncoder';
import type {
  SessionRecord,
  SyncEntityEnvelope,
  TurnAudioBlob,
} from '../../../src/core/storage/types';

function createMemorySqliteAndFs() {
  const settings = new Map<string, { id: string; updated_at: number; json: string }>();
  const sessions = new Map<
    string,
    {
      id: string;
      created_at: number;
      language: string;
      updated_at: number;
      deleted_at: number | null;
      json: string;
    }
  >();
  const audioBlobs = new Map<
    string,
    {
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
  >();
  const mistakes = new Map<
    string,
    {
      id: string;
      language: string;
      status: string;
      last_seen_at: number;
      updated_at: number;
      deleted_at: number | null;
      json: string;
    }
  >();
  const phrasebook = new Map<
    string,
    {
      id: string;
      language: string;
      created_at: number;
      updated_at: number;
      deleted_at: number | null;
      json: string;
    }
  >();
  const customScenarios = new Map<
    string,
    { id: string; created_at: number; updated_at: number; deleted_at: number | null; json: string }
  >();
  const syncMeta = new Map<string, string>();
  const diskFiles = new Map<string, string>();

  const sqliteDriver: SqliteDbDriver = {
    async open() {
      return undefined;
    },
    async execute() {
      return undefined;
    },
    async run(statement: string, values: unknown[] = []) {
      if (statement.startsWith('INSERT OR REPLACE INTO settings')) {
        settings.set(String(values[0]), {
          id: String(values[0]),
          updated_at: Number(values[1]),
          json: String(values[2]),
        });
      } else if (statement.startsWith('INSERT OR REPLACE INTO sessions')) {
        sessions.set(String(values[0]), {
          id: String(values[0]),
          created_at: Number(values[1]),
          language: String(values[2]),
          updated_at: Number(values[3]),
          deleted_at: values[4] === null || values[4] === undefined ? null : Number(values[4]),
          json: String(values[5]),
        });
      } else if (statement.startsWith('INSERT OR REPLACE INTO audio_blobs')) {
        audioBlobs.set(String(values[0]), {
          id: String(values[0]),
          session_id: String(values[1]),
          turn_id: String(values[2]),
          file_name: String(values[3]),
          mime_type: String(values[4]),
          sample_rate: Number(values[5]),
          duration_sec: Number(values[6]),
          size_bytes: Number(values[7]),
          created_at: Number(values[8]),
        });
      } else if (statement.startsWith('DELETE FROM audio_blobs WHERE id = ?')) {
        audioBlobs.delete(String(values[0]));
      } else if (statement.startsWith('INSERT OR REPLACE INTO mistakes')) {
        mistakes.set(String(values[0]), {
          id: String(values[0]),
          language: String(values[1]),
          status: String(values[2]),
          last_seen_at: Number(values[3]),
          updated_at: Number(values[4]),
          deleted_at: values[5] === null || values[5] === undefined ? null : Number(values[5]),
          json: String(values[6]),
        });
      } else if (statement.startsWith('INSERT OR REPLACE INTO phrasebook')) {
        phrasebook.set(String(values[0]), {
          id: String(values[0]),
          language: String(values[1]),
          created_at: Number(values[2]),
          updated_at: Number(values[3]),
          deleted_at: values[4] === null || values[4] === undefined ? null : Number(values[4]),
          json: String(values[5]),
        });
      } else if (statement.startsWith('INSERT OR REPLACE INTO custom_scenarios')) {
        customScenarios.set(String(values[0]), {
          id: String(values[0]),
          created_at: Number(values[1]),
          updated_at: Number(values[2]),
          deleted_at: values[3] === null || values[3] === undefined ? null : Number(values[3]),
          json: String(values[4]),
        });
      } else if (statement.startsWith('INSERT OR REPLACE INTO sync_meta')) {
        syncMeta.set(String(values[0]), String(values[1]));
      }
    },
    async query<T extends Record<string, unknown>>(statement: string, values: unknown[] = []) {
      if (statement === 'SELECT key, value FROM sync_meta') {
        return Array.from(syncMeta.entries()).map(([key, value]) => ({
          key,
          value,
        })) as unknown as T[];
      }
      if (statement === 'SELECT json FROM settings WHERE id = ?') {
        const row = settings.get(String(values[0]));
        return (row ? [{ json: row.json }] : []) as unknown as T[];
      }
      if (statement === 'SELECT json FROM settings WHERE id = ? AND updated_at > ?') {
        const row = settings.get(String(values[0]));
        return (row && row.updated_at > Number(values[1])
          ? [{ json: row.json }]
          : []) as unknown as T[];
      }
      if (statement.startsWith('SELECT id, session_id, turn_id')) {
        return Array.from(audioBlobs.values()) as unknown as T[];
      }
      if (statement.includes('FROM sessions WHERE id = ?')) {
        const row = sessions.get(String(values[0]));
        return (row ? [{ json: row.json }] : []) as unknown as T[];
      }
      if (statement.includes('FROM mistakes WHERE id = ?')) {
        const row = mistakes.get(String(values[0]));
        return (row ? [{ json: row.json }] : []) as unknown as T[];
      }
      if (statement.includes('FROM phrasebook WHERE id = ?')) {
        const row = phrasebook.get(String(values[0]));
        return (row ? [{ json: row.json }] : []) as unknown as T[];
      }
      if (statement.includes('FROM custom_scenarios WHERE id = ?')) {
        const row = customScenarios.get(String(values[0]));
        return (row ? [{ json: row.json }] : []) as unknown as T[];
      }
      if (statement.includes('FROM sessions WHERE deleted_at IS NULL')) {
        const list = Array.from(sessions.values())
          .filter((r) => r.deleted_at == null)
          .sort((a, b) => b.created_at - a.created_at)
          .map((r) => ({ json: r.json }));
        const limit = values[0] !== undefined ? Number(values[0]) : undefined;
        return (limit !== undefined ? list.slice(0, limit) : list) as unknown as T[];
      }
      if (statement.includes('FROM sessions WHERE updated_at > ?')) {
        return Array.from(sessions.values())
          .filter((r) => r.updated_at > Number(values[0]))
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM mistakes WHERE updated_at > ?')) {
        return Array.from(mistakes.values())
          .filter((r) => r.updated_at > Number(values[0]))
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM phrasebook WHERE updated_at > ?')) {
        return Array.from(phrasebook.values())
          .filter((r) => r.updated_at > Number(values[0]))
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM custom_scenarios WHERE updated_at > ?')) {
        return Array.from(customScenarios.values())
          .filter((r) => r.updated_at > Number(values[0]))
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM mistakes WHERE deleted_at IS NULL')) {
        const lang = values[0] ? String(values[0]) : undefined;
        return Array.from(mistakes.values())
          .filter((r) => r.deleted_at == null && (!lang || r.language === lang))
          .sort((a, b) => b.last_seen_at - a.last_seen_at)
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM phrasebook WHERE deleted_at IS NULL')) {
        const lang = values[0] ? String(values[0]) : undefined;
        return Array.from(phrasebook.values())
          .filter((r) => r.deleted_at == null && (!lang || r.language === lang))
          .sort((a, b) => b.created_at - a.created_at)
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      if (statement.includes('FROM custom_scenarios WHERE deleted_at IS NULL')) {
        return Array.from(customScenarios.values())
          .filter((r) => r.deleted_at == null)
          .sort((a, b) => b.created_at - a.created_at)
          .map((r) => ({ json: r.json })) as unknown as T[];
      }
      return [];
    },
    async close() {
      return undefined;
    },
  };

  const fsDriver: AudioFilesystemDriver = {
    async ensureAudioDir() {
      return undefined;
    },
    async writeBase64File(fileName: string, base64Data: string) {
      diskFiles.set(fileName, base64Data);
    },
    async readBase64File(fileName: string) {
      return diskFiles.get(fileName) ?? null;
    },
    async deleteFile(fileName: string) {
      diskFiles.delete(fileName);
    },
    async listFiles() {
      return Array.from(diskFiles.keys()).sort();
    },
  };

  return { sqliteDriver, fsDriver, diskFiles, audioBlobs, syncMeta };
}

function makeSession(id: string, createdAt: number): SessionRecord {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    language: 'en',
    track: 'everyday',
    targetBand: 'B1',
    mode: 'roleplay',
    modelUsed: 'gemini-4-live',
    scenarioId: 'en-cafe',
    topicTitle: 'At the Cafe',
    activeSpeakingSec: 45,
    totalWordCount: 120,
    speedMetric: 120,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'turn-1',
        speaker: 'user',
        text: 'Hello there',
        durationSec: 1.2,
        hasAudioClip: true,
        timestampMs: createdAt,
      },
    ],
  };
}

function makeWavBlob(sessionId: string, createdAt: number, sampleCount = 1600): TurnAudioBlob {
  const wav = encodePcm16kToWav(new Int16Array(sampleCount), 16_000);
  const blob = wavBytesToBlob(wav);
  return {
    id: `${sessionId}:turn-1`,
    sessionId,
    turnId: 'turn-1',
    mimeType: 'audio/wav',
    sampleRate: 16_000,
    blob,
    durationSec: 1.0,
    sizeBytes: wav.byteLength,
    createdAt,
  };
}

describe('CapacitorSqliteAdapter + WebCloudSyncAdapter Parity (TC-44, FR-19)', () => {
  it('sanitizes session:turn WAV filenames, hydrates audio/wav Blobs, and deletes physical files + orphans on FIFO', async () => {
    const { sqliteDriver, fsDriver, diskFiles, audioBlobs } = createMemorySqliteAndFs();
    const adapter = new CapacitorSqliteAdapter({ sqliteDriver, fsDriver });
    await adapter.open();

    // Plant an orphan WAV file before saving
    await fsDriver.writeBase64File('orphan-stale.wav', 'AAAA');

    const safeName = sanitizeAudioFilename('sess-01:turn-1');
    expect(safeName).not.toContain(':');
    expect(safeName).toMatch(/\.wav$/);

    const defaults = await adapter.getSettings();
    await adapter.saveSettings({
      ...defaults,
      maxAudioSessions: 2,
      audioQuotaMb: 50,
      updatedAt: 10,
    });

    await adapter.saveSessionWithAudio(makeSession('sess-01', 100), [makeWavBlob('sess-01', 100)]);
    await adapter.saveSessionWithAudio(makeSession('sess-02', 200), [makeWavBlob('sess-02', 200)]);
    // Orphan should be swept already
    expect(diskFiles.has('orphan-stale.wav')).toBe(false);

    const eviction = await adapter.saveSessionWithAudio(makeSession('sess-03', 300), [
      makeWavBlob('sess-03', 300),
    ]);
    expect(eviction.evictedCount).toBe(1);
    expect(audioBlobs.has('sess-01:turn-1')).toBe(false);
    expect(diskFiles.has(safeName)).toBe(false);

    const fetched = await adapter.getAudioBlob('sess-02:turn-1');
    expect(fetched).not.toBeNull();
    expect(fetched?.mimeType).toBe('audio/wav');
    expect(fetched?.blob.type).toBe('audio/wav');
    expect(fetched?.sizeBytes).toBeGreaterThan(44);
  });

  it('preserves local syncEndpointUrl, unions studyPathProgress across devices, and syncs via SQLite sync_meta', async () => {
    const { sqliteDriver, fsDriver, syncMeta } = createMemorySqliteAndFs();
    const adapter = new CapacitorSqliteAdapter({ sqliteDriver, fsDriver });
    await adapter.open();

    const localSettings = await adapter.getSettings();
    await adapter.saveSettings({
      ...localSettings,
      syncEnabled: true,
      syncEndpointUrl: 'https://lingo-live-ea1.pages.dev/api/sync',
      studyPathProgress: {
        en: { completedLessonIds: ['en-sp-01'], updatedAt: 500 },
      },
      updatedAt: 500,
    });

    const secStore = new Map<string, string>();
    const securePlugin: LingoSecureStoragePluginInterface = {
      async set({ key, value }) {
        secStore.set(key, value);
      },
      async get({ key }) {
        return { value: secStore.get(key) ?? null };
      },
      async remove({ key }) {
        secStore.delete(key);
      },
      async keys() {
        return { keys: Array.from(secStore.keys()) };
      },
    };
    const keyVault = new CapacitorKeyVault({ plugin: securePlugin });
    await keyVault.saveLocalSecret('sync_token', 'mobile-sync-token');

    const incomingRemoteSettings: SyncEntityEnvelope = {
      entityType: 'settings',
      entityId: 'default',
      updatedAt: 900,
      payloadJson: JSON.stringify({
        ...(await adapter.getSettings()),
        preferredBand: 'B2',
        syncEndpointUrl: 'https://evil-override.example/sync',
        syncEnabled: false,
        studyPathProgress: {
          en: { completedLessonIds: ['en-sp-02'], updatedAt: 400 },
          ja: { completedLessonIds: ['ja-sp-01'], updatedAt: 900 },
        },
        updatedAt: 900,
      }),
    };

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          serverTime: 1000,
          changes: [incomingRemoteSettings],
          conflicts: [],
          appliedCount: 1,
          nextCursor: '1000',
          hasMore: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const cloudSync = new WebCloudSyncAdapter({
      localDb: adapter,
      keyVault,
      storage: adapter.createSyncMetaStorage(),
      allowRelativeEndpoint: false,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const res = await cloudSync.syncDelta();
    expect(res.pushed).toBeGreaterThanOrEqual(1);
    expect(res.pulled).toBe(1);

    const merged = await adapter.getSettings();
    expect(merged.preferredBand).toBe('B2');
    expect(merged.syncEndpointUrl).toBe('https://lingo-live-ea1.pages.dev/api/sync');
    expect(merged.syncEnabled).toBe(true);
    expect(merged.studyPathProgress?.en.completedLessonIds).toEqual(['en-sp-01', 'en-sp-02']);
    expect(merged.studyPathProgress?.ja.completedLessonIds).toEqual(['ja-sp-01']);
    expect(syncMeta.size).toBeGreaterThan(0);
  });

  it('supports list* filters, importBackupSnapshot preserving local syncEndpointUrl, and LWW tombstone tie-breaks', async () => {
    const { sqliteDriver, fsDriver } = createMemorySqliteAndFs();
    const adapter = new CapacitorSqliteAdapter({ sqliteDriver, fsDriver });
    await adapter.open();

    const baseSettings = await adapter.getSettings();
    await adapter.saveSettings({
      ...baseSettings,
      syncEnabled: true,
      syncEndpointUrl: 'https://lingo-live-ea1.pages.dev/api/sync',
      updatedAt: 100,
    });

    await adapter.upsertMistakes([
      {
        id: 'm1',
        language: 'en',
        category: 'grammar_tense',
        patternSummary: 'Past tense',
        userUtterance: 'I go yesterday',
        correctedUtterance: 'I went yesterday',
        explanationVi: 'Dùng quá khứ đơn',
        occurrences: 1,
        resolvedCount: 0,
        status: 'open',
        lastSeenAt: 100,
        updatedAt: 100,
      },
    ]);
    await adapter.savePhrase({
      id: 'p1',
      language: 'ja',
      phrase: '{会議|かいぎ}',
      meaningVi: 'Cuộc họp',
      targetBand: 'N3',
      createdAt: 100,
      updatedAt: 100,
    });
    await adapter.saveCustomScenario({
      id: 'cs1',
      createdAt: 100,
      updatedAt: 100,
      pack: {
        id: 'cs1',
        language: 'en',
        track: 'byo',
        minBand: 'A1',
        maxBand: 'C1',
        titleVi: 'BYO Custom',
        aiPersona: 'Partner',
        openingPrompt: 'Hi!',
        objectiveChecklist: ['Say hello'],
        warmupPhrases: [],
        templates: [],
        staticHints: [],
      },
    });

    expect(await adapter.listMistakes('en')).toHaveLength(1);
    expect(await adapter.listMistakes('zh')).toHaveLength(0);
    expect(await adapter.listPhrasebook('ja')).toHaveLength(1);
    expect(await adapter.listCustomScenarios()).toHaveLength(1);

    // Tombstone tie-break on equal updatedAt deletes phrasebook entry
    const [existingPhrase] = await adapter.listPhrasebook('ja');
    const tieRes = await adapter.applySyncBatch([
      {
        entityType: 'phrasebook',
        entityId: 'p1',
        updatedAt: existingPhrase.updatedAt,
        deletedAt: 500,
        payloadJson: JSON.stringify({ ...existingPhrase, deletedAt: 500 }),
      },
    ]);
    expect(tieRes).toEqual({ appliedCount: 1, lwwConflicts: 1 });
    expect(await adapter.listPhrasebook('ja')).toHaveLength(0);

    // importBackupSnapshot preserves syncEndpointUrl/syncEnabled while importing sessions
    await adapter.importBackupSnapshot({
      settings: { ...baseSettings, preferredBand: 'C1', syncEnabled: false, updatedAt: 200 },
      sessions: [makeSession('backup-sess-1', 200)],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });

    const restored = await adapter.getSettings();
    expect(restored.preferredBand).toBe('C1');
    expect(restored.syncEnabled).toBe(true);
    expect(restored.syncEndpointUrl).toBe('https://lingo-live-ea1.pages.dev/api/sync');
    expect((await adapter.listSessions(1)).map((s) => s.id)).toEqual(['backup-sess-1']);

    // Monotonic union for M4 completedSituationIds when incoming settings is older
    await adapter.saveSettings({
      ...restored,
      completedSituationIds: ['en-a1-001'],
      updatedAt: 500,
    });
    const m4Res = await adapter.applySyncBatch([
      {
        entityType: 'settings',
        entityId: 'default',
        updatedAt: 400,
        payloadJson: JSON.stringify({
          ...restored,
          completedSituationIds: ['en-a1-002'],
          updatedAt: 400,
        }),
      },
    ]);
    expect(m4Res.appliedCount).toBe(1);
    expect((await adapter.getSettings()).completedSituationIds).toEqual(['en-a1-001', 'en-a1-002']);

    await adapter.close();
  });

  it('throws LL-DB-606 when SQLite fails to open', async () => {
    const { fsDriver } = createMemorySqliteAndFs();
    const brokenDriver: SqliteDbDriver = {
      async open() {
        throw new Error('sqlite native missing');
      },
      async execute() {},
      async run() {},
      async query() {
        return [];
      },
      async close() {},
    };
    const adapter = new CapacitorSqliteAdapter({ sqliteDriver: brokenDriver, fsDriver });
    await expect(adapter.open()).rejects.toMatchObject({ code: 'LL-DB-606' });
  });
});
