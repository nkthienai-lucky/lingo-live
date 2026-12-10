import 'fake-indexeddb/auto';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  handleSyncRequest,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type SyncEnv,
} from '../../../functions/api/sync';
import { WebCloudSyncAdapter, chunkEnvelopes } from '../../../src/adapters/web/CloudSyncAdapter';
import { IndexedDbAdapter } from '../../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../../src/adapters/web/WebCryptoKeyVault';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { buildBackupPayload } from '../../../src/core/storage/BackupCrypto';
import { RingLogger } from '../../../src/core/storage/DiagnosticsScrubber';
import type {
  AppSettings,
  PhrasebookEntry,
  SessionRecord,
  SyncDeltaRequest,
  SyncDeltaResponse,
  SyncEntityEnvelope,
  SyncEntityType,
  TurnAudioBlob,
} from '../../../src/core/storage/types';

interface StoredSyncRow {
  entity_type: SyncEntityType;
  entity_id: string;
  payload_json: string;
  client_updated_at: number;
  server_updated_at: number;
  deleted_at: number | null;
}

class InMemoryD1Mock implements D1DatabaseLike {
  readonly rows = new Map<string, StoredSyncRow>();

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }>> {
    const results: Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }> = [];
    for (const stmt of statements) {
      const sql = (stmt as D1PreparedStatementLike & { __sql?: string }).__sql ?? '';
      if (sql.startsWith('SELECT')) {
        results.push(await stmt.all<T>());
      } else {
        results.push(await stmt.run<T>());
      }
    }
    return results;
  }

  prepare(query: string): D1PreparedStatementLike {
    const normalized = query.replace(/\s+/g, ' ').trim().toUpperCase();
    let boundValues: unknown[] = [];

    const stmt: D1PreparedStatementLike & { __sql?: string } = {
      __sql: normalized,
      bind: (...values: unknown[]) => {
        boundValues = values;
        return stmt;
      },
      first: async <T = Record<string, unknown>>() => {
        if (normalized.startsWith('SELECT MAX(SERVER_UPDATED_AT)')) {
          let maxTs: number | null = null;
          for (const row of this.rows.values()) {
            if (maxTs === null || row.server_updated_at > maxTs) {
              maxTs = row.server_updated_at;
            }
          }
          return { max_server_updated_at: maxTs } as T;
        }
        if (normalized.includes('WHERE ENTITY_TYPE = ?1 AND ENTITY_ID = ?2')) {
          const [entityType, entityId] = boundValues as [SyncEntityType, string];
          const found = this.rows.get(`${entityType}:${entityId}`);
          return (found ? { ...found } : null) as T | null;
        }
        return null;
      },
      run: async () => {
        if (normalized.startsWith('INSERT INTO SYNC_ITEMS')) {
          const [entityType, entityId, payloadJson, clientUpdatedAt, serverUpdatedAt, deletedAt] =
            boundValues as [SyncEntityType, string, string, number, number, number | null];
          const key = `${entityType}:${entityId}`;
          const existing = this.rows.get(key);
          const shouldWrite =
            !existing ||
            clientUpdatedAt > existing.client_updated_at ||
            (clientUpdatedAt === existing.client_updated_at &&
              deletedAt != null &&
              existing.deleted_at == null);
          if (!shouldWrite) {
            return { success: true, meta: { changes: 0 } };
          }
          this.rows.set(key, {
            entity_type: entityType,
            entity_id: entityId,
            payload_json: payloadJson,
            client_updated_at: clientUpdatedAt,
            server_updated_at: serverUpdatedAt,
            deleted_at: deletedAt ?? null,
          });
          return { success: true, meta: { changes: 1 } };
        }
        return { success: true, meta: { changes: 0 } };
      },
      all: async <T = Record<string, unknown>>() => {
        if (normalized.includes('WHERE ENTITY_TYPE = ?1 AND ENTITY_ID = ?2')) {
          const [entityType, entityId] = boundValues as [SyncEntityType, string];
          const found = this.rows.get(`${entityType}:${entityId}`);
          return {
            success: true,
            results: (found ? [{ ...found }] : []) as T[],
          };
        }

        const sorted = Array.from(this.rows.values()).sort((a, b) => {
          if (a.server_updated_at !== b.server_updated_at) {
            return a.server_updated_at - b.server_updated_at;
          }
          if (a.entity_type !== b.entity_type) {
            return a.entity_type < b.entity_type ? -1 : 1;
          }
          if (a.entity_id !== b.entity_id) {
            return a.entity_id < b.entity_id ? -1 : 1;
          }
          return 0;
        });

        if (normalized.includes('WHERE (SERVER_UPDATED_AT > ?1)')) {
          const [cursorTs, cursorType, cursorId, limit] = boundValues as [
            number,
            string,
            string,
            number,
          ];
          const filtered = sorted.filter(
            (row) =>
              row.server_updated_at > cursorTs ||
              (row.server_updated_at === cursorTs &&
                (row.entity_type > cursorType ||
                  (row.entity_type === cursorType && row.entity_id > cursorId))),
          );
          return {
            success: true,
            results: filtered.slice(0, limit).map((row) => ({ ...row })) as T[],
          };
        }

        const [limit] = boundValues as [number];
        return {
          success: true,
          results: sorted.slice(0, limit).map((row) => ({ ...row })) as T[],
        };
      },
    };
    return stmt;
  }
}

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'default',
    liveModelId: 'models/gemini-live-test',
    evaluatorModelId: 'models/gemini-flash-test',
    translateModelId: 'models/gemini-flash-test',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: '6.5',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    voiceByLanguage: { en: 'Aoede' },
    audioQuotaMb: 120,
    maxAudioSessions: 20,
    syncEnabled: true,
    syncIncludeApiKeys: false,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeSession(id: string, updatedAt: number): SessionRecord {
  return {
    id,
    createdAt: updatedAt,
    updatedAt,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: '6.5',
    modelUsed: 'models/gemini-live-test',
    scenarioId: 'sc-coffee',
    topicTitle: `Session ${id}`,
    activeSpeakingSec: 32,
    totalWordCount: 64,
    speedMetric: 120,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [],
  };
}

function makePhrase(id: string, updatedAt: number): PhrasebookEntry {
  return {
    id,
    language: 'en',
    phrase: `phrase ${id}`,
    meaningVi: `nghia ${id}`,
    targetBand: '7.0',
    createdAt: updatedAt,
    updatedAt,
  };
}

function makeWavBlob(sessionId: string, turnId: string): TurnAudioBlob {
  return {
    id: `${sessionId}:${turnId}`,
    sessionId,
    turnId,
    mimeType: 'audio/wav',
    sampleRate: 16000,
    sizeBytes: 64,
    durationSec: 0.1,
    blob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }),
    createdAt: 1500,
  };
}

describe('WebCloudSyncAdapter', () => {
  beforeEach(() => {
    globalThis.localStorage?.clear();
  });

  it('syncs delta entities between two devices, decrypts E2EE key vault, and rejects wrong passphrase with LL-SYNC-804 (TC-41)', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'sync-secret-device-pair' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    // Device A setup
    const dbA = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbA.open();
    const vaultA = new WebCryptoKeyVault(dbA);
    const mockRawKey = 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890';
    await vaultA.saveKey({
      id: 'k-1',
      label: 'Primary',
      apiKey: mockRawKey,
      isActive: true,
      discoveredLiveModels: ['live-1'],
      discoveredEvalModels: ['eval-1'],
      updatedAt: 2000,
    });
    await vaultA.saveLocalSecret('sync_token', 'sync-secret-device-pair');
    await dbA.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 2100 }));
    await dbA.saveSessionWithAudio(makeSession('s-1', 2200), [makeWavBlob('s-1', 't-1')]);
    await dbA.savePhrase(makePhrase('p-1', 2300));

    const syncA = new WebCloudSyncAdapter({
      localDb: dbA,
      keyVault: vaultA,
      fetchImpl: fetchViaHandler,
    });

    const pushResult = await syncA.syncDelta({ passphrase: 'correct-sync-passphrase' });
    expect(pushResult.pushed).toBe(4); // settings + session + phrase + encryptedKeyVault
    expect(pushResult.lwwConflicts).toBe(0);
    expect(d1.rows.has('encryptedKeyVault:default')).toBe(true);
    expect(JSON.stringify(Array.from(d1.rows.values()))).not.toContain(mockRawKey);
    expect(JSON.stringify(Array.from(d1.rows.values()))).not.toContain('audio/wav');

    // Device B setup
    const dbB = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbB.open();
    const vaultB = new WebCryptoKeyVault(dbB);
    await vaultB.saveLocalSecret('sync_token', 'sync-secret-device-pair');
    await dbB.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 500 }));

    const syncB = new WebCloudSyncAdapter({
      localDb: dbB,
      keyVault: vaultB,
      fetchImpl: fetchViaHandler,
    });

    // Wrong passphrase -> LL-SYNC-804 and must not advance cursor or import keys
    await expect(syncB.syncDelta({ passphrase: 'wrong-passphrase' })).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });
    expect(syncB.getLastStatus().lastErrorCode).toBe('LL-SYNC-804');
    expect((await dbB.getSettings()).syncCursor ?? null).toBeNull();
    expect(await vaultB.getActiveKey()).toBeNull();

    // Correct passphrase -> pulls session, phrase, settings, and imports encrypted key
    const pullResult = await syncB.syncDelta({ passphrase: 'correct-sync-passphrase' });
    expect(pullResult.pulled).toBeGreaterThanOrEqual(3);
    expect((await dbB.listSessions()).map((s) => s.id)).toEqual(['s-1']);
    expect((await dbB.listPhrasebook()).map((p) => p.id)).toEqual(['p-1']);
    const importedActive = await vaultB.getActiveKey();
    expect(importedActive?.rawApiKey).toBe(mockRawKey);
    expect(syncB.getLastStatus().lastSyncedAt).toBeTypeOf('number');
    expect(syncB.getLastStatus().lastErrorCode).toBeUndefined();

    dbA.close();
    dbB.close();
  });

  it('resetLocalState forgets in-memory push watermarks so a fresh account re-pushes everything (erase-all)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'sync-token-reset');
    await db.saveSettings(makeSettings({ updatedAt: 100 }));
    await db.savePhrase(makePhrase('p-1', 1000));

    const upsertCounts: number[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const req = JSON.parse(String(init?.body)) as SyncDeltaRequest;
      upsertCounts.push(req.upserts.length);
      const response: SyncDeltaResponse = {
        serverTime: 5000,
        changes: [],
        conflicts: [],
        appliedCount: req.upserts.length,
        nextCursor: '5000:phrasebook:p-1',
        hasMore: false,
      };
      return new Response(JSON.stringify(response), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const adapter = new WebCloudSyncAdapter({ localDb: db, keyVault: vault, fetchImpl: mockFetch });

    await adapter.syncDelta(); // pushes settings + phrase, watermark advances, cursor is stored
    await adapter.syncDelta();
    expect(upsertCounts).toEqual([2, 0]);

    // Erase-all wipes the persisted watermark; the adapter must not keep its in-memory copy.
    globalThis.localStorage.removeItem('lingo_live_last_pushed_at');
    adapter.resetLocalState();
    await adapter.syncDelta();
    expect(upsertCounts).toEqual([2, 0, 2]);
    db.close();
  });

  it('chunks >100 outgoing upserts and drains paginated hasMore cursors cleanly', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'sync-token-chunk');
    await db.saveSettings(makeSettings({ updatedAt: 100 }));

    for (let i = 0; i < 105; i += 1) {
      await db.savePhrase(makePhrase(`p-${i}`, 1000 + i));
    }

    const requestSizes: number[] = [];
    let pullPage = 0;
    const mockFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const req = JSON.parse(String(init?.body)) as SyncDeltaRequest;
      requestSizes.push(req.upserts.length);

      let response: SyncDeltaResponse;
      if (req.upserts.length > 0) {
        response = {
          serverTime: 5000,
          changes: [],
          conflicts: [],
          appliedCount: req.upserts.length,
          nextCursor: req.upserts.length === 100 ? '5000:phrasebook:p-99' : '5001:phrasebook:p-104',
          hasMore: req.upserts.length < 100, // trigger follow-up paginated pull on final push chunk
        };
      } else {
        pullPage += 1;
        const remotePhrase: SyncEntityEnvelope = {
          entityType: 'phrasebook',
          entityId: `remote-${pullPage}`,
          payloadJson: JSON.stringify(makePhrase(`remote-${pullPage}`, 6000 + pullPage)),
          updatedAt: 6000 + pullPage,
          serverUpdatedAt: 6000 + pullPage,
        };
        response = {
          serverTime: 6000 + pullPage,
          changes: [remotePhrase],
          conflicts: [],
          appliedCount: 0,
          nextCursor: `${6000 + pullPage}:phrasebook:remote-${pullPage}`,
          hasMore: pullPage < 2,
        };
      }

      return new Response(JSON.stringify(response), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const adapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: mockFetch,
    });

    const summary = await adapter.syncDelta();
    expect(requestSizes).toEqual([100, 6, 0, 0]); // 105 phrases + 1 settings = 106 -> 100 + 6, then 2 paginated pulls
    expect(summary.pushed).toBe(106);
    expect(summary.pulled).toBe(2);
    expect((await db.getSettings()).syncCursor).toBe('6002:phrasebook:remote-2');
    expect((await db.listPhrasebook()).some((p) => p.id === 'remote-2')).toBe(true);

    db.close();
  });

  it('gracefully degrades on 401/503/500/network/timeout without dropping dirty data or leaking secrets into settings/backup/diagnostics (TC-42 & Review Focus #3)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    const secretToken = 'super-secret-sync-token-do-not-leak';
    const secretPassphrase = 'super-secret-passphrase-do-not-leak';

    await db.saveSettings(makeSettings({ syncIncludeApiKeys: false, updatedAt: 1000 }));
    await db.saveSessionWithAudio(makeSession('s-dirty', 2000), []);

    // Missing sync_token -> LL-SYNC-801
    const noTokenAdapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: vi.fn(),
    });
    await expect(noTokenAdapter.syncDelta()).rejects.toMatchObject({ code: 'LL-SYNC-801' });

    await vault.saveLocalSecret('sync_token', secretToken);

    const assertErrorCode = async (
      fetchImpl: typeof fetch,
      expectedCode: string,
      timeoutMs = 10_000,
    ) => {
      const adapter = new WebCloudSyncAdapter({
        localDb: db,
        keyVault: vault,
        fetchImpl,
        timeoutMs,
      });
      await expect(adapter.syncDelta({ passphrase: secretPassphrase })).rejects.toMatchObject({
        code: expectedCode,
      });
      expect(adapter.getLastStatus().lastErrorCode).toBe(expectedCode);
      expect(adapter.getLastStatus().lastSyncedAt).toBeNull();
    };

    await assertErrorCode(async () => new Response('Unauthorized', { status: 401 }), 'LL-SYNC-801');
    await assertErrorCode(
      async () => new Response(JSON.stringify({ code: 'SYNC_NOT_CONFIGURED' }), { status: 503 }),
      'LL-SYNC-802',
    );
    await assertErrorCode(
      async () => new Response('Internal Error', { status: 500 }),
      'LL-SYNC-802',
    );
    await assertErrorCode(async () => {
      throw new TypeError('Failed to fetch');
    }, 'LL-SYNC-802');
    await assertErrorCode(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
      'LL-SYNC-802',
      20,
    );
    await assertErrorCode(
      async () => new Response('Payload Too Large', { status: 413 }),
      'LL-SYNC-805',
    );

    // Local dirty entities must remain completely intact
    expect((await db.getChangesSince(0)).map((c) => c.entityId)).toContain('s-dirty');

    // Settings, Backup JSON, and Diagnostic bundle must NEVER contain SYNC_TOKEN or passphrase
    const settingsAfter = await db.getSettings();
    const settingsJson = JSON.stringify(settingsAfter);
    expect(settingsJson).not.toContain(secretToken);
    expect(settingsJson).not.toContain(secretPassphrase);

    const backup = await buildBackupPayload({
      settings: settingsAfter,
      sessions: await db.listSessions(),
      mistakes: await db.listMistakes(),
      phrasebook: await db.listPhrasebook(),
      customScenarios: await db.listCustomScenarios(),
    });
    expect(JSON.stringify(backup)).not.toContain(secretToken);
    expect(JSON.stringify(backup)).not.toContain(secretPassphrase);

    const logger = new RingLogger();
    logger.push('ERROR', {
      errorCode: 'LL-SYNC-801',
      detail: `Authorization: Bearer ${secretToken}`,
    });
    const diag = logger.exportDiagnosticBundle({
      appVersion: '0.1.0',
      platform: 'web',
      userAgent: 'vitest',
      sampleRate: 16000,
      isSecureContext: true,
    });
    expect(diag).not.toContain(secretToken);
    expect(diag).not.toContain(secretPassphrase);

    // testConnection() reports ok: true / ok: false cleanly
    const okConn = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            serverTime: 987654,
            changes: [],
            conflicts: [],
            appliedCount: 0,
            nextCursor: null,
            hasMore: false,
          } satisfies SyncDeltaResponse),
          { status: 200 },
        ),
    });
    expect(await okConn.testConnection()).toEqual({ ok: true, serverTime: 987654 });

    const failConn = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
    });
    expect(await failConn.testConnection()).toEqual({ ok: false });
    expect(failConn.getLastStatus().lastErrorCode).toBe('LL-SYNC-801');

    // Confirm LingoAppError export works cleanly
    expect(new LingoAppError('LL-SYNC-802').code).toBe('LL-SYNC-802');

    db.close();
  });

  it('tracks client-push watermark in client-clock space across reloads even when device clock lags serverTime', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'lagging-clock-token' };
    const serverFutureTime = 2_000_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_010_000);

    try {
      const fetchWithFutureServerClock: typeof fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const res = await handleSyncRequest(
          new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
          env,
        );
        const body = (await res.json()) as SyncDeltaResponse;
        return new Response(
          JSON.stringify({
            ...body,
            serverTime: serverFutureTime,
          } satisfies SyncDeltaResponse),
          { status: res.status, headers: res.headers },
        );
      };

      const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
      await db.open();
      const vault = new WebCryptoKeyVault(db);
      await vault.saveLocalSecret('sync_token', 'lagging-clock-token');
      await db.saveSettings(
        makeSettings({
          syncEndpointUrl: 'https://sync-a.example/api/sync',
          updatedAt: 1_700_000_001_000,
        }),
      );
      await db.saveSessionWithAudio(makeSession('s-initial', 1_700_000_002_000), []);

      const adapterBeforeReload = new WebCloudSyncAdapter({
        localDb: db,
        keyVault: vault,
        fetchImpl: fetchWithFutureServerClock,
      });

      const firstSync = await adapterBeforeReload.syncDelta();
      expect(firstSync.pushed).toBe(2);
      expect((await db.getSettings()).lastSyncedAt).toBe(serverFutureTime);
      // Preserving settings.updatedAt keeps settings clean after syncCursor/lastSyncedAt update
      expect((await db.getSettings()).updatedAt).toBe(1_700_000_001_000);

      // Verify persisted watermark in localStorage is scoped by endpointUrl
      const rawWatermark = globalThis.localStorage.getItem('lingo_live_last_pushed_at');
      expect(rawWatermark).not.toBeNull();
      expect(JSON.parse(rawWatermark!)).toMatchObject({
        'https://sync-a.example/api/sync': {
          lastPushedClientAt: 1_700_000_002_000,
        },
      });

      // Offline edits happen while client clock (1_700_000_005_000) still lags serverTime (2_000_000_000_000)
      await db.saveSessionWithAudio(makeSession('s-offline-1', 1_700_000_005_000), []);
      await db.savePhrase(makePhrase('p-offline-2', 1_700_000_006_000));

      // Simulate page reload with a brand-new WebCloudSyncAdapter instance
      const adapterAfterReload = new WebCloudSyncAdapter({
        localDb: db,
        keyVault: vault,
        fetchImpl: fetchWithFutureServerClock,
      });

      const secondSync = await adapterAfterReload.syncDelta();
      expect(secondSync.pushed).toBe(2); // 0 skipped items despite lagging Date.now()
      expect(d1.rows.has('sessions:s-offline-1')).toBe(true);
      expect(d1.rows.has('phrasebook:p-offline-2')).toBe(true);

      db.close();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('skips re-encrypting and pushing unchanged encryptedKeyVault on back-to-back syncDelta({ passphrase }) calls', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'steady-state-vault-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'steady-state-vault-token');
    await vault.saveKey({
      id: 'k-steady',
      label: 'Primary',
      apiKey: 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890',
      isActive: true,
      discoveredLiveModels: ['live-1'],
      discoveredEvalModels: ['eval-1'],
      updatedAt: 2000,
    });
    await db.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 2100 }));

    const adapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: fetchViaHandler,
    });

    const first = await adapter.syncDelta({ passphrase: 'steady-passphrase' });
    expect(first.pushed).toBe(2); // settings + encryptedKeyVault
    expect(first.lwwConflicts).toBe(0);

    const second = await adapter.syncDelta({ passphrase: 'steady-passphrase' });
    expect(second.pushed).toBe(0);
    expect(second.pulled).toBe(0);
    expect(second.lwwConflicts).toBe(0);

    // Reloaded adapter instance also avoids spurious vault re-push
    const reloadedAdapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: fetchViaHandler,
    });
    const third = await reloadedAdapter.syncDelta({ passphrase: 'steady-passphrase' });
    expect(third.pushed).toBe(0);
    expect(third.lwwConflicts).toBe(0);

    db.close();
  });

  it('maintains separate watermarks per endpointUrl when settings.syncEndpointUrl switches dynamically without reload', async () => {
    const d1A = new InMemoryD1Mock();
    const d1B = new InMemoryD1Mock();
    const envA: SyncEnv = { DB: d1A, SYNC_TOKEN: 'multi-endpoint-token' };
    const envB: SyncEnv = { DB: d1B, SYNC_TOKEN: 'multi-endpoint-token' };

    const fetchRouter: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const targetEnv = url.includes('sync-b.example') ? envB : envA;
      return handleSyncRequest(new Request(url, init), targetEnv);
    };

    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'multi-endpoint-token');
    await db.saveSettings(
      makeSettings({ syncEndpointUrl: 'https://sync-a.example/api/sync', updatedAt: 1000 }),
    );
    await db.saveSessionWithAudio(makeSession('s-1', 2000), []);

    const adapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: fetchRouter,
    });

    const syncA = await adapter.syncDelta();
    expect(syncA.pushed).toBe(2);
    expect(d1A.rows.has('sessions:s-1')).toBe(true);
    expect(d1B.rows.has('sessions:s-1')).toBe(false);

    // Dynamically switch endpointUrl to endpoint B on the SAME adapter instance without reload
    const currentSettings = await db.getSettings();
    await db.saveSettings({
      ...currentSettings,
      syncEndpointUrl: 'https://sync-b.example/api/sync',
      syncCursor: null,
      updatedAt: 2500,
    });

    const syncB = await adapter.syncDelta();
    // Endpoint B watermark starts at 0, so s-1 (updatedAt=2000) AND updated settings (2500) are pushed!
    expect(syncB.pushed).toBe(2);
    expect(d1B.rows.has('sessions:s-1')).toBe(true);
    expect(d1B.rows.has('settings:default')).toBe(true);

    db.close();
  });

  it('skips self-echo encryptedKeyVault re-decryption and does not count self-echo toward pulled', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'self-echo-vault-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'self-echo-vault-token');
    await vault.saveKey({
      id: 'k-echo',
      label: 'Primary',
      apiKey: 'AIzaSyTEST_MOCK_KEY_ECHO_1234567890',
      isActive: true,
      discoveredLiveModels: ['live-1'],
      discoveredEvalModels: ['eval-1'],
      updatedAt: 2000,
    });
    await db.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 2100 }));

    const importSpy = vi.spyOn(vault, 'importRawKeys');
    const adapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: fetchViaHandler,
    });

    const pushSummary = await adapter.syncDelta({ passphrase: 'echo-passphrase' });
    expect(pushSummary.pushed).toBe(2); // settings + encryptedKeyVault
    expect(pushSummary.pulled).toBe(0); // self-echo must NOT inflate pulled
    expect(importSpy).not.toHaveBeenCalled();

    db.close();
  });

  it('handles SecurityError on globalThis.localStorage access and resolves globalThis.fetch lazily', async () => {
    const originalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const originalFetch = globalThis.fetch;

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked by sandbox', 'SecurityError');
      },
    });

    try {
      const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
      await db.open();
      const vault = new WebCryptoKeyVault(db);
      await vault.saveLocalSecret('sync_token', 'lazy-fetch-token');
      await db.saveSettings(makeSettings({ updatedAt: 1000 }));

      // Construct adapter BEFORE stubbing globalThis.fetch to prove lazy resolution
      const adapter = new WebCloudSyncAdapter({
        localDb: db,
        keyVault: vault,
      });

      const lazyFetchSpy = vi.fn<typeof fetch>(async () => {
        return new Response(
          JSON.stringify({
            serverTime: 12345,
            changes: [],
            conflicts: [],
            appliedCount: 1,
            nextCursor: '12345:settings:default',
            hasMore: false,
          } satisfies SyncDeltaResponse),
          { status: 200 },
        );
      });
      globalThis.fetch = lazyFetchSpy;

      const result = await adapter.syncDelta();
      expect(lazyFetchSpy).toHaveBeenCalledTimes(1);
      expect(result.pushed).toBe(1);

      db.close();
    } finally {
      globalThis.fetch = originalFetch;
      if (originalStorageDesc) {
        Object.defineProperty(globalThis, 'localStorage', originalStorageDesc);
      }
    }
  });

  it('syncs deletion of the last API key across peers by pushing encrypted [] and wiping peer keys', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'delete-key-sync-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    const dbA = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbA.open();
    const vaultA = new WebCryptoKeyVault(dbA);
    await vaultA.saveLocalSecret('sync_token', 'delete-key-sync-token');
    await vaultA.saveKey({
      id: 'k-last',
      label: 'Last Key',
      apiKey: 'AIzaSyTEST_MOCK_KEY_LAST_1234567890',
      isActive: true,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 2000,
    });
    await dbA.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 2100 }));

    const syncA = new WebCloudSyncAdapter({
      localDb: dbA,
      keyVault: vaultA,
      fetchImpl: fetchViaHandler,
    });
    await syncA.syncDelta({ passphrase: 'sync-vault-passphrase' });

    const dbB = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbB.open();
    const vaultB = new WebCryptoKeyVault(dbB);
    await vaultB.saveLocalSecret('sync_token', 'delete-key-sync-token');
    await dbB.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 500 }));
    const syncB = new WebCloudSyncAdapter({
      localDb: dbB,
      keyVault: vaultB,
      fetchImpl: fetchViaHandler,
    });
    await syncB.syncDelta({ passphrase: 'sync-vault-passphrase' });
    expect(await vaultB.listKeys()).toHaveLength(1);

    // Device A deletes its last key -> rawKeys.length === 0, yet vaultRevision increased!
    await vaultA.deleteKey('k-last');
    expect(await vaultA.listKeys()).toEqual([]);

    const deletePush = await syncA.syncDelta({ passphrase: 'sync-vault-passphrase' });
    expect(deletePush.pushed).toBe(1);

    // Device B pulls encrypted [] and wipes its local key vault!
    const deletePull = await syncB.syncDelta({ passphrase: 'sync-vault-passphrase' });
    expect(deletePull.pulled).toBe(1);
    expect(await vaultB.listKeys()).toEqual([]);
    expect(await vaultB.getActiveKey()).toBeNull();

    // Subsequent sync on Device B must NOT echo encrypted [] back
    const steadyB = await syncB.syncDelta({ passphrase: 'sync-vault-passphrase' });
    expect(steadyB.pushed).toBe(0);
    expect(steadyB.pulled).toBe(0);

    dbA.close();
    dbB.close();
  }, 15_000);

  it('applies non-vault dbChanges and advances cursor with vaultPendingPassphrase:true when passphrase is omitted, then imports on passphrase', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'passphraseless-sync-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    const dbA = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbA.open();
    const vaultA = new WebCryptoKeyVault(dbA);
    await vaultA.saveLocalSecret('sync_token', 'passphraseless-sync-token');
    await vaultA.saveKey({
      id: 'k-peer',
      label: 'Peer Key',
      apiKey: 'AIzaSyTEST_MOCK_KEY_PEER_1234567890',
      isActive: true,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 2000,
    });
    await dbA.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 2100 }));
    await dbA.savePhrase(makePhrase('p-shared', 2200));

    const syncA = new WebCloudSyncAdapter({
      localDb: dbA,
      keyVault: vaultA,
      fetchImpl: fetchViaHandler,
    });
    await syncA.syncDelta({ passphrase: 'vault-secret-passphrase' });

    const dbB = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbB.open();
    const vaultB = new WebCryptoKeyVault(dbB);
    await vaultB.saveLocalSecret('sync_token', 'passphraseless-sync-token');
    await dbB.saveSettings(makeSettings({ syncIncludeApiKeys: true, updatedAt: 500 }));
    const syncB = new WebCloudSyncAdapter({
      localDb: dbB,
      keyVault: vaultB,
      fetchImpl: fetchViaHandler,
    });

    // Background/passphrase-less sync must NOT throw LL-SYNC-804!
    const bgResult = await syncB.syncDelta();
    expect(bgResult.vaultPendingPassphrase).toBe(true);
    expect(bgResult.pulled).toBeGreaterThanOrEqual(2); // settings + phrase
    expect((await dbB.listPhrasebook()).map((p) => p.id)).toEqual(['p-shared']);
    expect((await dbB.getSettings()).syncCursor).not.toBeNull();
    expect(await vaultB.listKeys()).toEqual([]);

    // Explicit empty string or wrong passphrase MUST still throw LL-SYNC-804
    await expect(syncB.syncDelta({ passphrase: '' })).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });
    await expect(syncB.syncDelta({ passphrase: 'wrong' })).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });

    // Supplying the right passphrase decrypts and imports the pending vault cleanly
    const unlockResult = await syncB.syncDelta({ passphrase: 'vault-secret-passphrase' });
    expect(unlockResult.vaultPendingPassphrase).toBeUndefined();
    expect(unlockResult.pulled).toBe(1);
    expect((await vaultB.getActiveKey())?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_PEER_1234567890');

    dbA.close();
    dbB.close();
  }, 15_000);

  it('rejects invalid syncEndpointUrl with LL-SYNC-802, clamps future-skewed lastPushedClientAt, and deduplicates envelopes by (updatedAt, deletedAt)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);
    await vault.saveLocalSecret('sync_token', 'clamp-token');
    await db.saveSettings(
      makeSettings({
        syncEndpointUrl: 'http://remote-insecure.example/api/sync',
        updatedAt: 1000,
      }),
    );

    const badAdapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: vi.fn(),
    });
    await expect(badAdapter.syncDelta()).rejects.toMatchObject({
      code: 'LL-SYNC-802',
      safeContext: { reason: 'invalid_sync_endpoint' },
    });

    // Reset to valid endpoint and test future-skewed updatedAt clamping + deduplicateEnvelopes
    await db.saveSettings(makeSettings({ syncEndpointUrl: '/api/sync', updatedAt: 1000 }));
    await db.savePhrase(makePhrase('p-future-skew', 99_999));

    const serverNow = 5_000;
    const pushedIds: string[] = [];
    const mockFetch = vi.fn<typeof fetch>(async (_input, init) => {
      const req = JSON.parse(String(init?.body)) as SyncDeltaRequest;
      for (const u of req.upserts) {
        pushedIds.push(u.entityId);
      }
      const deletedTie: SyncEntityEnvelope = {
        entityType: 'phrasebook',
        entityId: 'p-dedup',
        payloadJson: JSON.stringify({ ...makePhrase('p-dedup', 3000), deletedAt: 3000 }),
        updatedAt: 3000,
        deletedAt: 3000,
      };
      const staleConflictRecord: SyncEntityEnvelope = {
        entityType: 'phrasebook',
        entityId: 'p-dedup',
        payloadJson: JSON.stringify(makePhrase('p-dedup', 3000)),
        updatedAt: 3000,
      };
      return new Response(
        JSON.stringify({
          serverTime: serverNow,
          changes: pushedIds.length === 2 ? [deletedTie] : [],
          conflicts:
            pushedIds.length === 2
              ? [
                  {
                    entityType: 'phrasebook',
                    entityId: 'p-dedup',
                    serverRecord: staleConflictRecord,
                  },
                ]
              : [],
          appliedCount: req.upserts.length,
          nextCursor: '5000:phrasebook:p-dedup',
          hasMore: false,
        } satisfies SyncDeltaResponse),
        { status: 200 },
      );
    });

    const adapter = new WebCloudSyncAdapter({
      localDb: db,
      keyVault: vault,
      fetchImpl: mockFetch,
    });

    await adapter.syncDelta();
    // Tombstone from deletedTie must win over staleConflictRecord despite appearing earlier!
    expect((await db.listPhrasebook()).some((p) => p.id === 'p-dedup')).toBe(false);

    // Watermark must be clamped to serverNow (5000), NOT pinned at 99_999
    const rawWm = JSON.parse(globalThis.localStorage.getItem('lingo_live_last_pushed_at') ?? '{}');
    expect(rawWm['/api/sync'].lastPushedClientAt).toBe(serverNow);

    // Real future edit at 6000 (> 5000, < 99_999) MUST be pushed!
    pushedIds.length = 0;
    await db.savePhrase(makePhrase('p-real-edit', 6000));
    await adapter.syncDelta();
    expect(pushedIds).toContain('p-real-edit');

    db.close();
  });

  it('chunks push envelopes by both item count (<= 100) and byte budget (<= 750_000 B)', () => {
    const bigPayload = JSON.stringify({ data: 'x'.repeat(200_000) });
    const bigEnvelopes: SyncEntityEnvelope[] = Array.from({ length: 6 }, (_, idx) => ({
      entityType: 'sessions',
      entityId: `s-big-${idx}`,
      payloadJson: bigPayload,
      updatedAt: 1000 + idx,
    }));

    const byteChunks = chunkEnvelopes(bigEnvelopes, 100, 750_000);
    expect(byteChunks.length).toBeGreaterThan(1);
    for (const chunk of byteChunks) {
      expect(chunk.length).toBeLessThanOrEqual(100);
      expect(new TextEncoder().encode(JSON.stringify(chunk)).byteLength).toBeLessThanOrEqual(
        750_000,
      );
    }

    const manySmall: SyncEntityEnvelope[] = Array.from({ length: 105 }, (_, idx) => ({
      entityType: 'phrasebook',
      entityId: `p-${idx}`,
      payloadJson: '{"id":"p"}',
      updatedAt: 2000 + idx,
    }));
    const countChunks = chunkEnvelopes(manySmall, 100, 750_000);
    expect(countChunks.map((c) => c.length)).toEqual([100, 5]);
  });

  it('syncs encryptedKeyVault when includeApiKeys:true even if settings.syncIncludeApiKeys is false, and resets watermarks on fresh sign-in', async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'account-key-sync-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };

    const dbA = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbA.open();
    const vaultA = new WebCryptoKeyVault(dbA);
    await vaultA.saveLocalSecret('sync_token', 'account-key-sync-token');
    await vaultA.saveKey({
      id: 'k-auto-1',
      label: 'Auto Account Key',
      apiKey: 'AIzaSyTEST_MOCK_AUTO_SYNC_9876543',
      isActive: true,
      discoveredLiveModels: ['gemini-4-live'],
      discoveredEvalModels: ['gemini-4-hydrogen'],
      updatedAt: 3000,
    });
    // Explicitly keep settings.updatedAt = 0 and syncIncludeApiKeys = false
    await dbA.saveSettings(makeSettings({ syncIncludeApiKeys: false, updatedAt: 0 }));

    const syncA = new WebCloudSyncAdapter({
      localDb: dbA,
      keyVault: vaultA,
      fetchImpl: fetchViaHandler,
    });

    const pushRes = await syncA.syncDelta({
      passphrase: 'derived-google-vault-secret-1234',
      includeApiKeys: true,
    });
    expect(pushRes.pushed).toBe(1);

    // Simulate a second device/account state where syncCursor & lastSyncedAt were reset on sign-out
    const dbB = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await dbB.open();
    const vaultB = new WebCryptoKeyVault(dbB);
    await vaultB.saveLocalSecret('sync_token', 'account-key-sync-token');
    await dbB.saveSettings(makeSettings({ syncCursor: null, lastSyncedAt: null, updatedAt: 0 }));

    const syncB = new WebCloudSyncAdapter({
      localDb: dbB,
      keyVault: vaultB,
      fetchImpl: fetchViaHandler,
    });
    const pullRes = await syncB.syncDelta({
      passphrase: 'derived-google-vault-secret-1234',
      includeApiKeys: true,
    });
    expect(pullRes.pulled).toBe(1);

    const imported = await vaultB.getActiveKey();
    expect(imported?.rawApiKey).toBe('AIzaSyTEST_MOCK_AUTO_SYNC_9876543');

    // Simulate sign-out clearing syncCursor/lastSyncedAt then re-signing in on same adapter instance
    const refreshedB = await dbB.getSettings();
    await dbB.saveSettings({ ...refreshedB, syncCursor: null, lastSyncedAt: null });
    await vaultB.deleteKey('k-auto-1');

    const resyncB = await syncB.syncDelta({
      passphrase: 'derived-google-vault-secret-1234',
      includeApiKeys: true,
    });
    expect(resyncB.pushed).toBeGreaterThanOrEqual(1);

    dbA.close();
    dbB.close();
  });

  it("migrates a legacy server-key envelope to the user's own passphrase, then removes it on opt-out (BR-35, ADR-005 §4.2)", async () => {
    const d1 = new InMemoryD1Mock();
    const env: SyncEnv = { DB: d1, SYNC_TOKEN: 'e2ee-migration-token' };
    const fetchViaHandler: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      return handleSyncRequest(
        new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, init),
        env,
      );
    };
    const RAW = 'AIzaSyTEST_MOCK_E2EE_MIGRATE_123456';
    const LEGACY = 'server-issued-legacy-vault-secret-0001';
    const OWN = 'my own long passphrase';
    async function device(withKey: boolean) {
      const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
      await db.open();
      const vault = new WebCryptoKeyVault(db);
      await vault.saveLocalSecret('sync_token', 'e2ee-migration-token');
      if (withKey) {
        await vault.saveKey({
          id: 'k-1',
          label: 'Primary',
          apiKey: RAW,
          isActive: true,
          discoveredLiveModels: ['live-1'],
          discoveredEvalModels: ['eval-1'],
          updatedAt: 2000,
        });
      }
      await db.saveSettings(makeSettings({ updatedAt: 0 }));
      const sync = new WebCloudSyncAdapter({
        localDb: db,
        keyVault: vault,
        fetchImpl: fetchViaHandler,
      });
      return { db, vault, sync };
    }

    // An older client pushed the envelope encrypted with the server-issued secret.
    const a = await device(true);
    await a.sync.syncDelta({ passphrase: LEGACY, includeApiKeys: true });
    const legacyRow = JSON.stringify(d1.rows.get('encryptedKeyVault:default'));

    // Device B: without a passphrase the envelope is reported as waiting; the legacy secret can read
    // it WITHOUT pushing anything back, then the user's own passphrase re-encrypts and wins LWW.
    const b = await device(false);
    const pending = await b.sync.syncDelta({});
    expect(pending.vaultPendingPassphrase).toBe(true);
    await b.sync.syncDelta({ passphrase: LEGACY, pushApiKeys: false });
    expect((await b.vault.getActiveKey())?.rawApiKey).toBe(RAW);
    expect(JSON.stringify(d1.rows.get('encryptedKeyVault:default'))).toBe(legacyRow);

    await b.sync.syncDelta({ passphrase: OWN, pushApiKeys: true, forceVaultPush: true });
    const migratedRow = JSON.stringify(d1.rows.get('encryptedKeyVault:default'));
    expect(migratedRow).not.toBe(legacyRow);
    expect(migratedRow).not.toContain(RAW);

    // Device C: the old server-issued secret no longer opens it; the user's passphrase does.
    const c = await device(false);
    await expect(
      c.sync.syncDelta({ passphrase: LEGACY, pushApiKeys: false }),
    ).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });
    await c.sync.syncDelta({ passphrase: OWN, pushApiKeys: false });
    expect((await c.vault.getActiveKey())?.rawApiKey).toBe(RAW);

    // Opt-out: the server copy is overwritten and deleted; a fresh device sees nothing waiting.
    await b.sync.removeRemoteVault();
    const rowAfter = JSON.stringify(d1.rows.get('encryptedKeyVault:default'));
    expect(rowAfter).not.toBe(migratedRow);
    const d = await device(false);
    const fresh = await d.sync.syncDelta({});
    expect(fresh.vaultPendingPassphrase).toBeUndefined();
    expect(await d.vault.getActiveKey()).toBeNull();

    for (const dev of [a, b, c, d]) {
      dev.db.close();
    }
  });
});
