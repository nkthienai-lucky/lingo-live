import { describe, it, expect } from 'vitest';
import {
  buildSetCookie,
  getAuthenticatedGoogleSession,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signCookiePayload,
  type AuthEnv,
} from '../../functions/_lib/googleAuth';
import { handleAuthMeRequest } from '../../functions/api/auth/me';
import { handleAuthVaultKeyRequest } from '../../functions/api/auth/vault-key';
import { handleGoogleStartRequest } from '../../functions/api/auth/google/start';
import { handleGoogleCallbackRequest } from '../../functions/api/auth/google/callback';
import { handleLogoutRequest } from '../../functions/api/auth/logout';
import { decryptVaultPayload, encryptVaultPayload } from '../../src/core/storage/BackupCrypto';
import {
  handleSyncRequest,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type SyncEnv,
} from '../../functions/api/sync';
import type { SyncDeltaResponse, SyncEntityType } from '../../src/core/storage/types';

interface MultiUserRow {
  user_id: string | null;
  entity_type: SyncEntityType;
  entity_id: string;
  payload_json: string;
  client_updated_at: number;
  server_updated_at: number;
  deleted_at: number | null;
}

class MultiTenantMockD1 implements D1DatabaseLike {
  readonly rows = new Map<string, MultiUserRow>();

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }>> {
    const out: Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }> = [];
    for (const stmt of statements) {
      const sql = (stmt as D1PreparedStatementLike & { __sql?: string }).__sql ?? '';
      if (sql.startsWith('SELECT')) {
        out.push(await stmt.all<T>());
      } else {
        out.push(await stmt.run<T>());
      }
    }
    return out;
  }

  prepare(query: string): D1PreparedStatementLike {
    const normalized = query.replace(/\s+/g, ' ').trim().toUpperCase();
    let bound: unknown[] = [];

    const stmt: D1PreparedStatementLike & { __sql?: string } = {
      __sql: normalized,
      bind: (...values: unknown[]) => {
        bound = values;
        return stmt;
      },
      first: async <T = Record<string, unknown>>(): Promise<T | null> => {
        if (normalized.startsWith('SELECT MAX(SERVER_UPDATED_AT)')) {
          const isMulti = normalized.includes('FROM USER_SYNC_ITEMS');
          const targetUser = isMulti ? (bound[0] as string) : null;
          let maxTs: number | null = null;
          for (const row of this.rows.values()) {
            if ((isMulti && row.user_id === targetUser) || (!isMulti && row.user_id === null)) {
              if (maxTs === null || row.server_updated_at > maxTs) {
                maxTs = row.server_updated_at;
              }
            }
          }
          return { max_server_updated_at: maxTs } as T;
        }
        return null;
      },
      run: async () => {
        if (normalized.startsWith('INSERT INTO USER_SYNC_ITEMS')) {
          const [
            userId,
            entityType,
            entityId,
            payloadJson,
            clientUpdatedAt,
            serverUpdatedAt,
            deletedAt,
          ] = bound as [string, SyncEntityType, string, string, number, number, number | null];
          const key = `u:${userId}:${entityType}:${entityId}`;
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
            user_id: userId,
            entity_type: entityType,
            entity_id: entityId,
            payload_json: payloadJson,
            client_updated_at: clientUpdatedAt,
            server_updated_at: serverUpdatedAt,
            deleted_at: deletedAt ?? null,
          });
          return { success: true, meta: { changes: 1 } };
        }

        if (normalized.startsWith('INSERT INTO SYNC_ITEMS')) {
          const [entityType, entityId, payloadJson, clientUpdatedAt, serverUpdatedAt, deletedAt] =
            bound as [SyncEntityType, string, string, number, number, number | null];
          const key = `legacy:${entityType}:${entityId}`;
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
            user_id: null,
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
        if (normalized.includes('FROM USER_SYNC_ITEMS')) {
          if (normalized.includes('AND ENTITY_TYPE = ?2 AND ENTITY_ID = ?3')) {
            const [userId, entityType, entityId] = bound as [string, SyncEntityType, string];
            const found = this.rows.get(`u:${userId}:${entityType}:${entityId}`);
            return { success: true, results: (found ? [{ ...found }] : []) as T[] };
          }
          const userId = bound[0] as string;
          const allUserRows = Array.from(this.rows.values())
            .filter((r) => r.user_id === userId)
            .sort(
              (a, b) =>
                a.server_updated_at - b.server_updated_at ||
                a.entity_type.localeCompare(b.entity_type) ||
                a.entity_id.localeCompare(b.entity_id),
            );
          if (normalized.includes('AND ((SERVER_UPDATED_AT > ?2)')) {
            const [, cursorTs, cursorType, cursorId, limit] = bound as [
              string,
              number,
              SyncEntityType,
              string,
              number,
            ];
            const filtered = allUserRows.filter(
              (r) =>
                r.server_updated_at > cursorTs ||
                (r.server_updated_at === cursorTs &&
                  (r.entity_type > cursorType ||
                    (r.entity_type === cursorType && r.entity_id > cursorId))),
            );
            return { success: true, results: filtered.slice(0, limit) as T[] };
          }
          const limit = (bound[1] as number) ?? 200;
          return { success: true, results: allUserRows.slice(0, limit) as T[] };
        }

        const legacyRows = Array.from(this.rows.values())
          .filter((r) => r.user_id === null)
          .sort((a, b) => a.server_updated_at - b.server_updated_at);
        return { success: true, results: legacyRows as T[] };
      },
    };
    return stmt;
  }
}

const TEST_ENV: AuthEnv & SyncEnv = {
  GOOGLE_CLIENT_ID: '123456.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test_google_client_secret_xyz',
  SESSION_SECRET: 'test_hmac_session_secret_0123456789abcdef',
};

function extractCookieValue(setCookieHeader: string | null, name: string): string {
  if (!setCookieHeader) {
    return '';
  }
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]!) : '';
}

describe('Google OAuth 2.0 & Multi-User Cloudflare D1 Sync', () => {
  it('reports configured=false when Google OAuth env vars are absent', async () => {
    const res = await handleAuthMeRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/me'),
      { DB: new MultiTenantMockD1() },
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      configured: false,
      dbReady: true,
      authenticated: false,
      user: null,
    });
  });

  it('starts Google PKCE flow with signed HttpOnly state cookie and redirects to Google', async () => {
    const res = await handleGoogleStartRequest(
      new Request(
        'https://lingo-live-ea1.pages.dev/api/auth/google/start?returnTo=/?screen=settings',
      ),
      TEST_ENV,
    );
    expect(res.status).toBe(302);
    const location = res.headers.get('location') ?? '';
    expect(location.startsWith('https://accounts.google.com/o/oauth2/v2/auth?')).toBe(true);
    const parsed = new URL(location);
    expect(parsed.searchParams.get('client_id')).toBe('123456.apps.googleusercontent.com');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('scope')).toBe('openid email profile');

    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${OAUTH_STATE_COOKIE_NAME}=`);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
  });

  it('rejects callback state mismatch and verifies legitimate callback into HttpOnly session cookie', async () => {
    const startRes = await handleGoogleStartRequest(
      new Request(
        'https://lingo-live-ea1.pages.dev/api/auth/google/start?returnTo=/?screen=settings',
      ),
      TEST_ENV,
    );
    const redirectUrl = new URL(startRes.headers.get('location')!);
    const stateValue = redirectUrl.searchParams.get('state')!;
    const stateCookieToken = extractCookieValue(
      startRes.headers.get('set-cookie'),
      OAUTH_STATE_COOKIE_NAME,
    );

    const badRes = await handleGoogleCallbackRequest(
      new Request(
        `https://lingo-live-ea1.pages.dev/api/auth/google/callback?code=abc&state=wrong_state`,
        {
          headers: { cookie: `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(stateCookieToken)}` },
        },
      ),
      TEST_ENV,
    );
    expect(badRes.status).toBe(302);
    expect(badRes.headers.get('location')).toContain('auth_error=oauth_state_mismatch');

    const mockFetch: typeof fetch = async (input) => {
      const target = String(input);
      if (target === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'mock_google_at' }), { status: 200 });
      }
      if (target === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return new Response(
          JSON.stringify({
            sub: 'google-sub-alice',
            email: 'alice@example.com',
            name: 'Alice Nguyen',
          }),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const okRes = await handleGoogleCallbackRequest(
      new Request(
        `https://lingo-live-ea1.pages.dev/api/auth/google/callback?code=auth_code_1&state=${encodeURIComponent(stateValue)}`,
        {
          headers: { cookie: `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(stateCookieToken)}` },
        },
      ),
      TEST_ENV,
      mockFetch,
    );

    expect(okRes.status).toBe(302);
    expect(okRes.headers.get('location')).toBe(
      'https://lingo-live-ea1.pages.dev/?screen=settings&auth=connected',
    );
    const sessionCookieHeader = okRes.headers.get('set-cookie') ?? '';
    expect(sessionCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);

    const sessionToken = extractCookieValue(sessionCookieHeader, SESSION_COOKIE_NAME);
    const meRes = await handleAuthMeRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/me', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}` },
      }),
      { ...TEST_ENV, DB: new MultiTenantMockD1() },
    );
    await expect(meRes.json()).resolves.toEqual({
      configured: true,
      dbReady: true,
      authenticated: true,
      user: {
        id: 'google:google-sub-alice',
        email: 'alice@example.com',
        name: 'Alice Nguyen',
      },
    });
  });

  it('clears cookie on logout and rejects tampered/expired session tokens', async () => {
    const expiredToken = await signCookiePayload(
      {
        sub: 'user-1',
        email: 'u1@example.com',
        name: 'User 1',
        iat: 100,
        exp: 200,
      },
      TEST_ENV,
    );
    const session = await getAuthenticatedGoogleSession(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/me', {
        headers: {
          cookie: buildSetCookie(SESSION_COOKIE_NAME, `${expiredToken!}tamper`, {
            maxAge: 60,
            path: '/',
            secure: true,
          }),
        },
      }),
      TEST_ENV,
    );
    expect(session).toBeNull();

    const logoutRes = await handleLogoutRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/logout', { method: 'POST' }),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('strictly isolates D1 user_sync_items between different Google accounts and rejects cross-origin CSRF', async () => {
    const db = new MultiTenantMockD1();
    const env: SyncEnv = { ...TEST_ENV, DB: db };
    const nowSec = Math.floor(Date.now() / 1000);
    const aliceToken = await signCookiePayload(
      {
        sub: 'alice-1',
        email: 'alice@example.com',
        name: 'Alice',
        iat: nowSec,
        exp: nowSec + 3600,
      },
      TEST_ENV,
    );
    const bobToken = await signCookiePayload(
      { sub: 'bob-2', email: 'bob@example.com', name: 'Bob', iat: nowSec, exp: nowSec + 3600 },
      TEST_ENV,
    );

    const csrfRes = await handleSyncRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example.net',
          Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cursor: null, upserts: [] }),
      }),
      env,
    );
    expect(csrfRes.status).toBe(403);

    const alicePush = await handleSyncRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Origin: 'https://lingo-live-ea1.pages.dev',
          Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          cursor: null,
          upserts: [
            {
              entityType: 'phrasebook',
              entityId: 'p-alice-1',
              payloadJson: JSON.stringify({ id: 'p-alice-1', phrase: 'Good morning' }),
              updatedAt: 1000,
            },
          ],
        }),
      }),
      env,
    );
    expect(alicePush.status).toBe(200);
    const aliceBody = (await alicePush.json()) as SyncDeltaResponse;
    expect(aliceBody.appliedCount).toBe(1);
    expect(aliceBody.changes.map((c) => c.entityId)).toEqual(['p-alice-1']);

    const bobPull = await handleSyncRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Origin: 'https://lingo-live-ea1.pages.dev',
          Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(bobToken!)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cursor: null, upserts: [] }),
      }),
      env,
    );
    expect(bobPull.status).toBe(200);
    const bobBody = (await bobPull.json()) as SyncDeltaResponse;
    expect(bobBody.changes).toHaveLength(0);
  });

  it('derives deterministic per-user vaultKey on GET /api/auth/vault-key and enables 2-device encrypted Gemini key sync without storing raw keys in D1', async () => {
    const db = new MultiTenantMockD1();
    const env: SyncEnv = { ...TEST_ENV, DB: db };
    const nowSec = Math.floor(Date.now() / 1000);
    const aliceToken = await signCookiePayload(
      {
        sub: 'alice-vault-1',
        email: 'alice@example.com',
        name: 'Alice',
        iat: nowSec,
        exp: nowSec + 3600,
      },
      TEST_ENV,
    );
    const bobToken = await signCookiePayload(
      {
        sub: 'bob-vault-2',
        email: 'bob@example.com',
        name: 'Bob',
        iat: nowSec,
        exp: nowSec + 3600,
      },
      TEST_ENV,
    );

    const postRes = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key', { method: 'POST' }),
      env,
    );
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get('Allow')).toBe('GET');

    const unauthRes = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key'),
      env,
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get('Cache-Control')).toContain('no-store');

    const aliceKeyRes1 = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}` },
      }),
      env,
    );
    expect(aliceKeyRes1.status).toBe(200);
    expect(aliceKeyRes1.headers.get('Cache-Control')).toBe('no-store, private');
    const aliceVaultKey1 = ((await aliceKeyRes1.json()) as { vaultKey: string }).vaultKey;
    expect(aliceVaultKey1.length).toBeGreaterThanOrEqual(32);

    const aliceKeyRes2 = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}` },
      }),
      env,
    );
    expect(((await aliceKeyRes2.json()) as { vaultKey: string }).vaultKey).toBe(aliceVaultKey1);

    const bobKeyRes = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(bobToken!)}` },
      }),
      env,
    );
    const bobVaultKey = ((await bobKeyRes.json()) as { vaultKey: string }).vaultKey;
    expect(bobVaultKey).not.toBe(aliceVaultKey1);

    const overrideKeyRes = await handleAuthVaultKeyRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/auth/vault-key', {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}` },
      }),
      { ...env, KEY_VAULT_SECRET: 'custom-explicit-key-vault-secret' },
    );
    expect(((await overrideKeyRes.json()) as { vaultKey: string }).vaultKey).not.toBe(
      aliceVaultKey1,
    );

    // Device A encrypts Alice's Gemini API key and uploads to /api/sync
    const rawKeyValue = 'AIzaSyTEST_ACCOUNT_SYNC_KEY_001';
    const encrypted = await encryptVaultPayload(
      [
        {
          id: 'k-acc-1',
          label: 'Google Account Key',
          apiKey: rawKeyValue,
          isActive: true,
          discoveredLiveModels: ['gemini-4-live'],
          discoveredEvalModels: ['gemini-4-hydrogen'],
          updatedAt: 5000,
        },
      ],
      aliceVaultKey1,
    );
    const pushRes = await handleSyncRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Origin: 'https://lingo-live-ea1.pages.dev',
          Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          cursor: null,
          upserts: [
            {
              entityType: 'encryptedKeyVault',
              entityId: 'default',
              payloadJson: JSON.stringify(encrypted),
              updatedAt: 5000,
            },
          ],
        }),
      }),
      env,
    );
    expect(pushRes.status).toBe(200);

    // Ensure D1 stores only ciphertext (never raw AIza key)
    for (const row of db.rows.values()) {
      expect(row.payload_json).not.toContain('AIzaSy');
    }

    // Device B (fresh sign-in as Alice) pulls encryptedKeyVault and decrypts cleanly
    const pullRes = await handleSyncRequest(
      new Request('https://lingo-live-ea1.pages.dev/api/sync', {
        method: 'POST',
        headers: {
          Origin: 'https://lingo-live-ea1.pages.dev',
          Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(aliceToken!)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cursor: null, upserts: [] }),
      }),
      env,
    );
    const pullBody = (await pullRes.json()) as SyncDeltaResponse;
    const vaultRow = pullBody.changes.find((c) => c.entityType === 'encryptedKeyVault');
    expect(vaultRow).toBeDefined();

    const decrypted = await decryptVaultPayload(JSON.parse(vaultRow!.payloadJson), aliceVaultKey1);
    expect(decrypted).toHaveLength(1);
    expect(decrypted[0]?.apiKey).toBe(rawKeyValue);

    await expect(
      decryptVaultPayload(JSON.parse(vaultRow!.payloadJson), bobVaultKey, 'LL-SYNC-804'),
    ).rejects.toThrow();
  });
});
