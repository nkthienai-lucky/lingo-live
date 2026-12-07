import { describe, it, expect } from 'vitest';
import {
  handleSyncRequest,
  onRequestOptions,
  onRequestPost,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type SyncEnv,
} from '../../functions/api/sync';
import { encryptVaultPayload } from '../../src/core/storage/BackupCrypto';
import type {
  SyncDeltaRequest,
  SyncDeltaResponse,
  SyncEntityEnvelope,
  SyncEntityType,
} from '../../src/core/storage/types';

interface StoredSyncRow {
  entity_type: SyncEntityType;
  entity_id: string;
  payload_json: string;
  client_updated_at: number;
  server_updated_at: number;
  deleted_at: number | null;
}

class MockD1Database implements D1DatabaseLike {
  readonly rows = new Map<string, StoredSyncRow>();
  batchCalls = 0;

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }>> {
    this.batchCalls += 1;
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

    const statement: D1PreparedStatementLike & { __sql?: string } = {
      __sql: normalized,
      bind: (...values: unknown[]) => {
        boundValues = values;
        return statement;
      },
      first: async <T = Record<string, unknown>>(): Promise<T | null> => {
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
          if (!existing) {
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

          const shouldUpdate =
            clientUpdatedAt > existing.client_updated_at ||
            (clientUpdatedAt === existing.client_updated_at &&
              deletedAt != null &&
              existing.deleted_at == null);

          if (!shouldUpdate) {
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

    return statement;
  }
}

function makeSyncRequest(
  body: unknown,
  options: {
    token?: string | null;
    method?: string;
    origin?: string;
    rawBody?: string;
    headers?: Record<string, string>;
  } = {},
): Request {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token !== null) {
    headers.set('Authorization', `Bearer ${options.token ?? 'secret-sync-token-123'}`);
  }
  if (options.origin) {
    headers.set('Origin', options.origin);
  }

  const method = options.method ?? 'POST';
  return new Request('https://lingo-live.pages.dev/api/sync', {
    method,
    headers,
    body: method === 'POST' ? (options.rawBody ?? JSON.stringify(body)) : undefined,
  });
}

function makeEnvelope(
  entityType: SyncEntityType,
  entityId: string,
  updatedAt: number,
  extra: Record<string, unknown> = {},
  deletedAt: number | null = null,
): SyncEntityEnvelope {
  return {
    entityType,
    entityId,
    payloadJson: JSON.stringify({ id: entityId, updatedAt, deletedAt, ...extra }),
    updatedAt,
    deletedAt,
  };
}

describe('functions/api/sync.ts', () => {
  it('fails closed with 503 when SYNC_TOKEN is unset and returns 401 on wrong or mismatched-length tokens', async () => {
    const db = new MockD1Database();
    const emptyReq = makeSyncRequest({ cursor: null, upserts: [] });

    const unsetRes = await handleSyncRequest(emptyReq, { DB: db });
    expect(unsetRes.status).toBe(503);
    expect(await unsetRes.json()).toMatchObject({ code: 'SYNC_NOT_CONFIGURED' });

    const whitespaceRes = await handleSyncRequest(emptyReq, { DB: db, SYNC_TOKEN: '   ' });
    expect(whitespaceRes.status).toBe(503);
    expect(await whitespaceRes.json()).toMatchObject({ code: 'SYNC_NOT_CONFIGURED' });

    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'correct-token-xyz-999' };

    const missingAuth = await handleSyncRequest(
      makeSyncRequest({ cursor: null, upserts: [] }, { token: null }),
      env,
    );
    expect(missingAuth.status).toBe(401);

    const shortWrong = await handleSyncRequest(
      makeSyncRequest({ cursor: null, upserts: [] }, { token: 'x' }),
      env,
    );
    expect(shortWrong.status).toBe(401);

    const longWrong = await handleSyncRequest(
      makeSyncRequest(
        { cursor: null, upserts: [] },
        { token: 'a-much-longer-invalid-bearer-token-that-differs-in-length' },
      ),
      env,
    );
    expect(longWrong.status).toBe(401);

    const ok = await onRequestPost({
      request: makeSyncRequest({ cursor: null, upserts: [] }, { token: 'correct-token-xyz-999' }),
      env,
    });
    expect(ok.status).toBe(200);
  });

  it('handles CORS preflight for native origins and rejects unsupported HTTP methods', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = {
      DB: db,
      SYNC_TOKEN: 'token-abc',
      ALLOWED_NATIVE_ORIGINS: 'true',
    };

    const preflight = await onRequestOptions({
      request: makeSyncRequest(null, { method: 'OPTIONS', origin: 'capacitor://localhost' }),
      env,
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('capacitor://localhost');

    for (const tauriOrigin of ['http://tauri.localhost', 'https://tauri.localhost']) {
      const tauriPreflight = await onRequestOptions({
        request: makeSyncRequest(null, { method: 'OPTIONS', origin: tauriOrigin }),
        env: { DB: db, SYNC_TOKEN: 'token-abc' },
      });
      expect(tauriPreflight.status).toBe(204);
      expect(tauriPreflight.headers.get('Access-Control-Allow-Origin')).toBe(tauriOrigin);

      const tauriPost = await handleSyncRequest(
        makeSyncRequest({ cursor: null, upserts: [] }, { token: 'token-abc', origin: tauriOrigin }),
        { DB: db, SYNC_TOKEN: 'token-abc' },
      );
      expect(tauriPost.status).toBe(200);
      expect(tauriPost.headers.get('Access-Control-Allow-Origin')).toBe(tauriOrigin);
    }

    const disallowedOrigin = await handleSyncRequest(
      makeSyncRequest(null, { method: 'OPTIONS', origin: 'https://evil.example' }),
      env,
    );
    expect(disallowedOrigin.status).toBe(204);
    expect(disallowedOrigin.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const getRes = await handleSyncRequest(makeSyncRequest(null, { method: 'GET' }), env);
    expect(getRes.status).toBe(405);
  });

  it('rejects >1MB bodies with 413 and invalid payloads, >100 upserts, audio markers, raw keys, or weak vault schemas with 400', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };

    const oversizedRaw = JSON.stringify({
      cursor: null,
      upserts: [
        {
          entityType: 'sessions',
          entityId: 'big',
          payloadJson: 'x'.repeat(1_050_000),
          updatedAt: 1000,
        },
      ],
    });
    const res413 = await handleSyncRequest(makeSyncRequest(null, { rawBody: oversizedRaw }), env);
    expect(res413.status).toBe(413);

    const res413Header = await handleSyncRequest(
      makeSyncRequest({ cursor: null, upserts: [] }, { headers: { 'Content-Length': '2000000' } }),
      env,
    );
    expect(res413Header.status).toBe(413);

    const tooManyUpserts: SyncDeltaRequest = {
      cursor: null,
      upserts: Array.from({ length: 101 }, (_, i) => makeEnvelope('phrasebook', `p-${i}`, 1000)),
    };
    expect((await handleSyncRequest(makeSyncRequest(tooManyUpserts), env)).status).toBe(400);

    const oversizedItemPayload: SyncDeltaRequest = {
      cursor: null,
      upserts: [
        {
          entityType: 'sessions',
          entityId: 's-utf8',
          payloadJson: JSON.stringify({ text: 'ă'.repeat(140_000) }), // > 262_144 UTF-8 bytes
          updatedAt: 1000,
        },
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(oversizedItemPayload), env)).status).toBe(400);

    const invalidType = {
      cursor: null,
      upserts: [
        {
          entityType: 'audioBlobs',
          entityId: 'a1',
          payloadJson: '{}',
          updatedAt: 1000,
        },
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(invalidType), env)).status).toBe(400);

    const dataAudioUri = {
      cursor: null,
      upserts: [
        makeEnvelope('sessions', 's-wav', 1000, { clip: 'data:audio/wav;base64,UklGRg==' }),
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(dataAudioUri), env)).status).toBe(400);

    const binaryRiff = {
      cursor: null,
      upserts: [makeEnvelope('sessions', 's-riff', 1000, { clip: 'RIFF\x24\x00\x00\x00WAVEfmt ' })],
    };
    expect((await handleSyncRequest(makeSyncRequest(binaryRiff), env)).status).toBe(400);

    const rawGoogleKey = {
      cursor: null,
      upserts: [
        makeEnvelope('settings', 'default', 1000, {
          leaked: 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890',
        }),
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(rawGoogleKey), env)).status).toBe(400);

    const rawAqKey = {
      cursor: null,
      upserts: [
        makeEnvelope('settings', 'default', 1000, {
          leaked: 'AQ.AbCdEfGhIjKlMnOpQrStUvWxYz12345',
        }),
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(rawAqKey), env)).status).toBe(400);

    const weakVault = {
      cursor: null,
      upserts: [
        {
          entityType: 'encryptedKeyVault',
          entityId: 'default',
          payloadJson: JSON.stringify({
            version: 1,
            algorithm: 'PBKDF2-AES-GCM',
            kdf: 'SHA-256',
            iterations: 1000,
            saltBase64: 'c2FsdA==',
            ivBase64: 'aXY=',
            ciphertextBase64: 'Y3Q=',
          }),
          updatedAt: 1000,
        },
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(weakVault), env)).status).toBe(400);

    const validEnvelope = await encryptVaultPayload(
      [
        {
          id: 'k1',
          label: 'Primary',
          apiKey: 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890',
          isActive: true,
          discoveredLiveModels: [],
          discoveredEvalModels: [],
          updatedAt: 1000,
        },
      ],
      'vault-passphrase',
    );
    const validVaultRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          {
            entityType: 'encryptedKeyVault',
            entityId: 'default',
            payloadJson: JSON.stringify(validEnvelope),
            updatedAt: 1000,
          },
        ],
      }),
      env,
    );
    expect(validVaultRes.status).toBe(200);
  });

  it('prevents clock-skew data loss with monotonic server_updated_at and resolves LWW conflicts atomically (Review Focus #1)', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };

    const baseNow = Date.now();

    // Device B pushes itemB and pulls cursor at serverNow
    const deviceBPushRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [makeEnvelope('sessions', 's-b', baseNow, { topicTitle: 'Device B Session' })],
      }),
      env,
    );
    expect(deviceBPushRes.status).toBe(200);
    const deviceBBody = (await deviceBPushRes.json()) as SyncDeltaResponse;
    expect(deviceBBody.appliedCount).toBe(1);
    const serverNow = deviceBBody.serverTime;
    const deviceBCursor = deviceBBody.nextCursor;
    expect(deviceBCursor).not.toBeNull();

    // Device A has clock skew (-120s behind serverNow) and pushes AFTER Device B pulled
    const skewedClientTime = serverNow - 120_000;
    const deviceAPushRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          makeEnvelope('mistakes', 'm-skewed-a', skewedClientTime, {
            patternSummary: 'Clock skewed mistake',
          }),
        ],
      }),
      env,
    );
    expect(deviceAPushRes.status).toBe(200);
    const deviceABody = (await deviceAPushRes.json()) as SyncDeltaResponse;
    expect(deviceABody.appliedCount).toBe(1);

    // Device B pulls using its cursor at serverNow -> MUST still receive Device A's skewed item!
    const deviceBPullRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: deviceBCursor,
        upserts: [],
      }),
      env,
    );
    expect(deviceBPullRes.status).toBe(200);
    const deviceBPullBody = (await deviceBPullRes.json()) as SyncDeltaResponse;
    expect(deviceBPullBody.changes.map((c) => c.entityId)).toEqual(['m-skewed-a']);
    expect(deviceBPullBody.changes[0].updatedAt).toBe(skewedClientTime);
    expect((deviceBPullBody.changes[0].serverUpdatedAt ?? 0) > serverNow).toBe(true);

    // Future clock-skew > +5 min (+300_000ms) is clamped to <= serverUpdatedAt + 300_000
    const farFutureRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [makeEnvelope('phrasebook', 'p-future', Date.now() + 3_600_000)],
      }),
      env,
    );
    expect(farFutureRes.status).toBe(200);
    const storedFuture = db.rows.get('phrasebook:p-future');
    expect(storedFuture).toBeDefined();
    expect(storedFuture!.client_updated_at).toBeLessThanOrEqual(
      storedFuture!.server_updated_at + 300_000,
    );

    // Stale push (older client_updated_at than stored D1 row) returns in conflicts[] and never overwrites
    const stalePushRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: deviceBCursor,
        upserts: [
          makeEnvelope('sessions', 's-b', baseNow - 5000, {
            topicTitle: 'Stale Overwrite Attempt',
          }),
        ],
      }),
      env,
    );
    expect(stalePushRes.status).toBe(200);
    const staleBody = (await stalePushRes.json()) as SyncDeltaResponse;
    expect(staleBody.appliedCount).toBe(0);
    expect(staleBody.conflicts).toHaveLength(1);
    expect(staleBody.conflicts[0]).toMatchObject({
      entityType: 'sessions',
      entityId: 's-b',
    });
    expect(JSON.parse(staleBody.conflicts[0].serverRecord.payloadJson).topicTitle).toBe(
      'Device B Session',
    );
    expect(JSON.parse(db.rows.get('sessions:s-b')!.payload_json).topicTitle).toBe(
      'Device B Session',
    );

    // Equal client_updated_at tie-breaker prefers soft-delete tombstone
    const tieDeleteRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: deviceBCursor,
        upserts: [makeEnvelope('sessions', 's-b', baseNow, { topicTitle: 'Deleted' }, baseNow)],
      }),
      env,
    );
    expect(tieDeleteRes.status).toBe(200);
    const tieDeleteBody = (await tieDeleteRes.json()) as SyncDeltaResponse;
    expect(tieDeleteBody.appliedCount).toBe(1);
    expect(db.rows.get('sessions:s-b')!.deleted_at).toBe(baseNow);
  });

  it('paginates composite cursors deterministically with limit: 2 across 5 items and assigns strictly monotonic per-row serverUpdatedAt', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };

    const pushRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          makeEnvelope('sessions', 's-2', 1002),
          makeEnvelope('mistakes', 'm-1', 1001),
          makeEnvelope('sessions', 's-1', 1000),
          makeEnvelope('phrasebook', 'p-2', 1004),
          makeEnvelope('phrasebook', 'p-1', 1003),
        ],
      }),
      env,
    );
    expect(pushRes.status).toBe(200);
    expect(db.batchCalls).toBeGreaterThan(0);

    const page1 = (await (
      await handleSyncRequest(makeSyncRequest({ cursor: null, limit: 2, upserts: [] }), env)
    ).json()) as SyncDeltaResponse;
    expect(page1.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual([
      'sessions:s-2',
      'mistakes:m-1',
    ]);
    expect((page1.changes[1].serverUpdatedAt ?? 0) > (page1.changes[0].serverUpdatedAt ?? 0)).toBe(
      true,
    );
    expect('deletedAt' in page1.changes[0]).toBe(false);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe(`${page1.changes[1].serverUpdatedAt}:mistakes:m-1`);

    const page2 = (await (
      await handleSyncRequest(
        makeSyncRequest({ cursor: page1.nextCursor, limit: 2, upserts: [] }),
        env,
      )
    ).json()) as SyncDeltaResponse;
    expect(page2.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual([
      'sessions:s-1',
      'phrasebook:p-2',
    ]);
    expect(page2.hasMore).toBe(true);
    expect(page2.nextCursor).toBe(`${page2.changes[1].serverUpdatedAt}:phrasebook:p-2`);

    const page3 = (await (
      await handleSyncRequest(
        makeSyncRequest({ cursor: page2.nextCursor, limit: 2, upserts: [] }),
        env,
      )
    ).json()) as SyncDeltaResponse;
    expect(page3.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual(['phrasebook:p-1']);
    expect(page3.hasMore).toBe(false);
    expect(page3.nextCursor).toBe(`${page3.changes[0].serverUpdatedAt}:phrasebook:p-1`);

    const page4 = (await (
      await handleSyncRequest(
        makeSyncRequest({ cursor: page3.nextCursor, limit: 2, upserts: [] }),
        env,
      )
    ).json()) as SyncDeltaResponse;
    expect(page4.changes).toEqual([]);
    expect(page4.hasMore).toBe(false);
    expect(page4.nextCursor).toBe(page3.nextCursor);
  });

  it('breaks ties deterministically by (server_updated_at, entity_type, entity_id) when rows share identical server_updated_at', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };
    const sharedServerTs = 5_000_000;
    for (const [type, id] of [
      ['sessions', 's-2'],
      ['mistakes', 'm-1'],
      ['sessions', 's-1'],
      ['phrasebook', 'p-2'],
      ['phrasebook', 'p-1'],
    ] as const) {
      db.rows.set(`${type}:${id}`, {
        entity_type: type,
        entity_id: id,
        payload_json: JSON.stringify({ id }),
        client_updated_at: 1000,
        server_updated_at: sharedServerTs,
        deleted_at: null,
      });
    }

    const p1 = (await (
      await handleSyncRequest(makeSyncRequest({ cursor: null, limit: 2, upserts: [] }), env)
    ).json()) as SyncDeltaResponse;
    expect(p1.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual([
      'mistakes:m-1',
      'phrasebook:p-1',
    ]);

    const p2 = (await (
      await handleSyncRequest(
        makeSyncRequest({ cursor: p1.nextCursor, limit: 2, upserts: [] }),
        env,
      )
    ).json()) as SyncDeltaResponse;
    expect(p2.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual([
      'phrasebook:p-2',
      'sessions:s-1',
    ]);

    const p3 = (await (
      await handleSyncRequest(
        makeSyncRequest({ cursor: p2.nextCursor, limit: 2, upserts: [] }),
        env,
      )
    ).json()) as SyncDeltaResponse;
    expect(p3.changes.map((c) => `${c.entityType}:${c.entityId}`)).toEqual(['sessions:s-2']);
  });

  it('allows encryptedKeyVault ciphertext containing AIzaSy/RIFF substrings (200 OK) while rejecting non-vault raw keys (400)', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };

    const vaultEnvelopeWithSubstring = {
      version: 1,
      algorithm: 'PBKDF2-AES-GCM',
      kdf: 'SHA-256',
      iterations: 600_000,
      saltBase64: 'c2FsdDEyMzQ1Njc4',
      ivBase64: 'aXYxMjM0NTY3ODkw',
      ciphertextBase64: 'AAAAAIzaSyFakeRandomBase64Ciphertext1234567890RIFF1234WAVE==',
    };

    const okRes = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          {
            entityType: 'encryptedKeyVault',
            entityId: 'default',
            payloadJson: JSON.stringify(vaultEnvelopeWithSubstring),
            updatedAt: 2000,
          },
        ],
      }),
      env,
    );
    expect(okRes.status).toBe(200);

    const badSettings = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          makeEnvelope('settings', 'default', 2001, {
            apiKey: 'AIzaSyTEST_MOCK_KEY_NON_VAULT_1234567890',
          }),
        ],
      }),
      env,
    );
    expect(badSettings.status).toBe(400);

    const badAqSession = await handleSyncRequest(
      makeSyncRequest({
        cursor: null,
        upserts: [
          makeEnvelope('sessions', 's-bad', 2002, {
            token: 'AQ.AbCdEfGhIjKlMnOpQrStUvWxYz12345',
          }),
        ],
      }),
      env,
    );
    expect(badAqSession.status).toBe(400);
  });

  it('blocks JSON unicode-escaped raw keys, escaped base64 WAV, NUL bytes via post-parse inspection, and extra keys on encryptedKeyVault', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'secret-sync-token-123' };

    // \u0041Iza... bypasses raw regex on payloadJson string unless post-JSON.parse inspection runs
    const escapedGoogleKey = {
      cursor: null,
      upserts: [
        {
          entityType: 'sessions',
          entityId: 's-escaped-key',
          payloadJson:
            '{"id":"s-escaped-key","nested":{"secret":"\\u0041IzaSyTEST_ESCAPED_1234567890"}}',
          updatedAt: 2000,
        },
      ],
    };
    const resEscapedKey = await handleSyncRequest(makeSyncRequest(escapedGoogleKey), env);
    expect(resEscapedKey.status).toBe(400);
    expect(await resEscapedKey.json()).toMatchObject({ code: 'FORBIDDEN_PAYLOAD_CONTENT' });

    const escapedWav = {
      cursor: null,
      upserts: [
        {
          entityType: 'sessions',
          entityId: 's-escaped-wav',
          payloadJson: '{"id":"s-escaped-wav","clip":"\\u0055klGRgAAAAAAAAAAAAAAAA=="}',
          updatedAt: 2001,
        },
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(escapedWav), env)).status).toBe(400);

    const nulByte = {
      cursor: null,
      upserts: [
        {
          entityType: 'sessions',
          entityId: 's-nul',
          payloadJson: '{"id":"s-nul","text":"abc\\u0000def"}',
          updatedAt: 2002,
        },
      ],
    };
    expect((await handleSyncRequest(makeSyncRequest(nulByte), env)).status).toBe(400);

    const extraVaultProp = {
      cursor: null,
      upserts: [
        {
          entityType: 'encryptedKeyVault',
          entityId: 'default',
          payloadJson: JSON.stringify({
            version: 1,
            algorithm: 'PBKDF2-AES-GCM',
            kdf: 'SHA-256',
            iterations: 600_000,
            saltBase64: 'c2FsdA==',
            ivBase64: 'aXY=',
            ciphertextBase64: 'Y3Q=',
            extraSmuggledField: 'should-be-rejected',
          }),
          updatedAt: 2003,
        },
      ],
    };
    const resExtraProp = await handleSyncRequest(makeSyncRequest(extraVaultProp), env);
    expect(resExtraProp.status).toBe(400);
    expect(await resExtraProp.json()).toMatchObject({ code: 'INVALID_KEY_VAULT_ENVELOPE' });
  });

  it('rejects FORBIDDEN_RECORD_KEYS (__proto__, constructor, prototype) in outer and inner payloads', async () => {
    const db = new MockD1Database();
    const env: SyncEnv = { DB: db, SYNC_TOKEN: 'sync-secret-token' };

    for (const badKey of ['__proto__', 'constructor', 'prototype']) {
      const innerBad = `{"id":"s-bad","${badKey}":{"polluted":true}}`;
      const req = new Request('https://example.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer sync-secret-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          cursor: null,
          upserts: [
            {
              entityType: 'sessions',
              entityId: 's-bad',
              payloadJson: innerBad,
              updatedAt: 2005,
            },
          ],
        }),
      });
      const res = await handleSyncRequest(req, env);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN_RECORD_KEY' });
    }
  });
});
