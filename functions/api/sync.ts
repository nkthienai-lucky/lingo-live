import {
  getAuthenticatedGoogleSession,
  isGoogleOAuthConfigured,
  type AuthEnv,
} from '../_lib/googleAuth';
import type {
  EncryptedVaultEnvelope,
  SyncDeltaRequest,
  SyncDeltaResponse,
  SyncEntityEnvelope,
  SyncEntityType,
} from '../../src/core/storage/types';

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<{
    success: boolean;
    meta?: { changes?: number };
    results?: T[];
  }>;
  all<T = Record<string, unknown>>(): Promise<{ success: boolean; results: T[] }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = Record<string, unknown>>(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ success: boolean; meta?: { changes?: number }; results?: T[] }>>;
}

export interface SyncEnv extends AuthEnv {
  DB?: D1DatabaseLike;
  SYNC_TOKEN?: string;
  ALLOWED_NATIVE_ORIGINS?: string;
}

export interface PagesContextLike {
  request: Request;
  env: SyncEnv;
}

interface SyncItemRow {
  entity_type: SyncEntityType;
  entity_id: string;
  payload_json: string;
  client_updated_at: number;
  server_updated_at: number;
  deleted_at: number | null;
}

interface ParsedCursor {
  serverUpdatedAt: number;
  entityType: SyncEntityType;
  entityId: string;
}

const MAX_BODY_BYTES = 1_048_576;
const MAX_UPSERTS_PER_REQUEST = 100;
const MAX_PAYLOAD_JSON_BYTES = 262_144;
const DEFAULT_PULL_LIMIT = 200;
const MAX_PULL_LIMIT = 200;
const MAX_FUTURE_CLOCK_SKEW_MS = 300_000;
const PBKDF2_REQUIRED_ITERATIONS = 600_000;

const ALLOWED_ENTITY_TYPES = new Set<SyncEntityType>([
  'settings',
  'sessions',
  'mistakes',
  'phrasebook',
  'customScenarios',
  'encryptedKeyVault',
]);

const DEFAULT_NATIVE_ORIGINS = new Set<string>([
  'capacitor://localhost',
  'https://localhost',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
]);

const RAW_GOOGLE_KEY_RE = /(?:AIza[0-9A-Za-z\-_]{20,}|AQ\.[0-9A-Za-z\-_.]{20,})/;
const DATA_AUDIO_URI_RE = /data:audio\//i;
const RIFF_WAVE_RE = /RIFF[\s\S]{0,8}WAVE/;
const ESCAPED_RIFF_WAVE_RE = /RIFF(?:\\u00[0-9a-fA-F]{2}|[\s\S]){4,24}WAVE/;
const BASE64_WAV_PREFIX_RE = /(?:^|[^A-Za-z0-9+/])UklGR[A-Za-z0-9+/=]{16,}/;
const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const textEncoder = new TextEncoder();

function resolveAllowedOrigin(request: Request, env: SyncEnv): string | null {
  const origin = request.headers.get('origin');
  if (!origin) {
    return null;
  }

  const config = env.ALLOWED_NATIVE_ORIGINS?.trim();
  if (config && (config.toLowerCase() === 'false' || config === '0')) {
    return null;
  }

  if (DEFAULT_NATIVE_ORIGINS.has(origin)) {
    return origin;
  }

  if (config && config.toLowerCase() !== 'true' && config !== '1') {
    const extraOrigins = config
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (extraOrigins.includes(origin)) {
      return origin;
    }
  }

  return null;
}

function buildHeaders(request: Request, env: SyncEnv, extra: Record<string, string> = {}): Headers {
  const headers = new Headers(extra);
  const allowedOrigin = resolveAllowedOrigin(request, env);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
    headers.set('Vary', 'Origin');
  }
  return headers;
}

function jsonResponse(
  request: Request,
  env: SyncEnv,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = buildHeaders(request, env, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(body), { status, headers });
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (!auth) {
    return null;
  }
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match || match[1].length === 0) {
    return null;
  }
  return match[1];
}

async function verifyBearerToken(provided: string, expected: string): Promise<boolean> {
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', textEncoder.encode(provided)),
    crypto.subtle.digest('SHA-256', textEncoder.encode(expected)),
  ]);
  const a = new Uint8Array(providedDigest);
  const b = new Uint8Array(expectedDigest);

  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (
      left: ArrayBufferView | ArrayBuffer,
      right: ArrayBufferView | ArrayBuffer,
    ) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(a, b);
  }

  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidEntityType(value: unknown): value is SyncEntityType {
  return typeof value === 'string' && ALLOWED_ENTITY_TYPES.has(value as SyncEntityType);
}

const ALLOWED_VAULT_KEYS = new Set([
  'version',
  'algorithm',
  'kdf',
  'iterations',
  'saltBase64',
  'ivBase64',
  'ciphertextBase64',
]);

function isValidEncryptedVaultEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  if (!isPlainObject(value)) {
    return false;
  }
  const keys = Object.keys(value);
  if (
    keys.length !== ALLOWED_VAULT_KEYS.size ||
    !keys.every((key) => ALLOWED_VAULT_KEYS.has(key))
  ) {
    return false;
  }
  return (
    value.version === 1 &&
    value.algorithm === 'PBKDF2-AES-GCM' &&
    value.kdf === 'SHA-256' &&
    value.iterations === PBKDF2_REQUIRED_ITERATIONS &&
    typeof value.saltBase64 === 'string' &&
    value.saltBase64.length > 0 &&
    typeof value.ivBase64 === 'string' &&
    value.ivBase64.length > 0 &&
    typeof value.ciphertextBase64 === 'string' &&
    value.ciphertextBase64.length > 0
  );
}

function containsRawForbiddenContent(text: string): boolean {
  return (
    DATA_AUDIO_URI_RE.test(text) ||
    RIFF_WAVE_RE.test(text) ||
    ESCAPED_RIFF_WAVE_RE.test(text) ||
    RAW_GOOGLE_KEY_RE.test(text) ||
    BASE64_WAV_PREFIX_RE.test(text) ||
    text.includes('\u0000')
  );
}

function containsForbiddenRecordKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i += 1) {
        stack.push(current[i]);
      }
    } else if (isPlainObject(current)) {
      for (const key of Object.getOwnPropertyNames(current)) {
        if (FORBIDDEN_RECORD_KEYS.has(key)) {
          return true;
        }
        stack.push(current[key]);
      }
    }
  }
  return false;
}

function collectStrings(root: unknown): string[] {
  const strings: string[] = [];
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current === 'string') {
      strings.push(current);
    } else if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i += 1) {
        stack.push(current[i]);
      }
    } else if (isPlainObject(current)) {
      for (const [key, value] of Object.entries(current)) {
        strings.push(key);
        stack.push(value);
      }
    }
  }
  return strings;
}

function parseCompositeCursor(cursor: string): ParsedCursor | null {
  const firstColon = cursor.indexOf(':');
  if (firstColon <= 0) {
    return null;
  }
  const secondColon = cursor.indexOf(':', firstColon + 1);
  if (secondColon <= firstColon + 1) {
    return null;
  }
  const tsText = cursor.slice(0, firstColon);
  const entityType = cursor.slice(firstColon + 1, secondColon);
  const entityId = cursor.slice(secondColon + 1);

  if (!/^\d+$/.test(tsText) || !isValidEntityType(entityType) || entityId.length === 0) {
    return null;
  }
  const serverUpdatedAt = Number(tsText);
  if (!Number.isSafeInteger(serverUpdatedAt) || serverUpdatedAt < 0) {
    return null;
  }
  return { serverUpdatedAt, entityType, entityId };
}

function validateRequestPayload(parsed: unknown):
  | {
      ok: true;
      data: SyncDeltaRequest;
      parsedCursor: ParsedCursor | null;
      limit: number;
    }
  | {
      ok: false;
      code: string;
    } {
  if (!isPlainObject(parsed)) {
    return { ok: false, code: 'INVALID_PAYLOAD' };
  }
  if (containsForbiddenRecordKey(parsed)) {
    return { ok: false, code: 'FORBIDDEN_RECORD_KEY' };
  }

  let parsedCursor: ParsedCursor | null = null;
  if (parsed.cursor !== null) {
    if (typeof parsed.cursor !== 'string') {
      return { ok: false, code: 'INVALID_CURSOR' };
    }
    parsedCursor = parseCompositeCursor(parsed.cursor);
    if (!parsedCursor) {
      return { ok: false, code: 'INVALID_CURSOR' };
    }
  }

  let limit = DEFAULT_PULL_LIMIT;
  if (parsed.limit !== undefined) {
    if (typeof parsed.limit !== 'number' || !Number.isInteger(parsed.limit) || parsed.limit < 1) {
      return { ok: false, code: 'INVALID_LIMIT' };
    }
    limit = Math.min(parsed.limit, MAX_PULL_LIMIT);
  }

  if (!Array.isArray(parsed.upserts) || parsed.upserts.length > MAX_UPSERTS_PER_REQUEST) {
    return { ok: false, code: 'INVALID_UPSERTS' };
  }

  const validatedUpserts: SyncEntityEnvelope[] = [];
  for (const rawItem of parsed.upserts) {
    if (!isPlainObject(rawItem)) {
      return { ok: false, code: 'INVALID_UPSERT_ITEM' };
    }
    if (!isValidEntityType(rawItem.entityType)) {
      return { ok: false, code: 'INVALID_ENTITY_TYPE' };
    }
    if (typeof rawItem.entityId !== 'string' || rawItem.entityId.length === 0) {
      return { ok: false, code: 'INVALID_ENTITY_ID' };
    }
    if (
      typeof rawItem.payloadJson !== 'string' ||
      rawItem.payloadJson.length === 0 ||
      textEncoder.encode(rawItem.payloadJson).byteLength > MAX_PAYLOAD_JSON_BYTES
    ) {
      return { ok: false, code: 'INVALID_PAYLOAD_JSON' };
    }
    if (typeof rawItem.updatedAt !== 'number' || !Number.isFinite(rawItem.updatedAt)) {
      return { ok: false, code: 'INVALID_UPDATED_AT' };
    }
    if (
      rawItem.deletedAt !== undefined &&
      rawItem.deletedAt !== null &&
      (typeof rawItem.deletedAt !== 'number' || !Number.isFinite(rawItem.deletedAt))
    ) {
      return { ok: false, code: 'INVALID_DELETED_AT' };
    }

    if (
      rawItem.entityType !== 'encryptedKeyVault' &&
      containsRawForbiddenContent(rawItem.payloadJson)
    ) {
      return { ok: false, code: 'FORBIDDEN_PAYLOAD_CONTENT' };
    }

    let parsedInner: unknown;
    try {
      parsedInner = JSON.parse(rawItem.payloadJson);
    } catch {
      return { ok: false, code: 'INVALID_PAYLOAD_JSON' };
    }

    if (containsForbiddenRecordKey(parsedInner)) {
      return { ok: false, code: 'FORBIDDEN_RECORD_KEY' };
    }

    if (rawItem.entityType !== 'encryptedKeyVault') {
      for (const str of collectStrings(parsedInner)) {
        if (containsRawForbiddenContent(str)) {
          return { ok: false, code: 'FORBIDDEN_PAYLOAD_CONTENT' };
        }
      }
    }

    if (rawItem.entityType === 'encryptedKeyVault' && !isValidEncryptedVaultEnvelope(parsedInner)) {
      return { ok: false, code: 'INVALID_KEY_VAULT_ENVELOPE' };
    }

    validatedUpserts.push({
      entityType: rawItem.entityType,
      entityId: rawItem.entityId,
      payloadJson: rawItem.payloadJson,
      updatedAt: rawItem.updatedAt,
      ...(rawItem.deletedAt != null ? { deletedAt: rawItem.deletedAt } : {}),
    });
  }

  return {
    ok: true,
    data: {
      cursor: parsed.cursor as string | null,
      limit,
      upserts: validatedUpserts,
    },
    parsedCursor,
    limit,
  };
}

function rowToEnvelope(row: SyncItemRow): SyncEntityEnvelope {
  return {
    entityType: row.entity_type,
    entityId: row.entity_id,
    payloadJson: row.payload_json,
    updatedAt: row.client_updated_at,
    serverUpdatedAt: row.server_updated_at,
    ...(row.deleted_at != null ? { deletedAt: row.deleted_at } : {}),
  };
}

/**
 * Handles CORS preflight requests for optional native Capacitor/Tauri origins (`SPEC-API-01` §2.3).
 */
export function handleOptionsRequest(request: Request, env: SyncEnv): Response {
  return new Response(null, {
    status: 204,
    headers: buildHeaders(request, env),
  });
}

function isSameOriginHeader(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    return true;
  }
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Pure D1 delta-sync request handler exported for direct Vitest execution and Cloudflare Pages Functions.
 * Supports multi-tenant Google OAuth session cookies (`user_sync_items`) and legacy single-tenant
 * `SYNC_TOKEN` bearer authentication (`sync_items`).
 */
export async function handleSyncRequest(request: Request, env: SyncEnv): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return handleOptionsRequest(request, env);
  }
  if (method !== 'POST') {
    return jsonResponse(
      request,
      env,
      405,
      { code: 'METHOD_NOT_ALLOWED' },
      { Allow: 'POST, OPTIONS' },
    );
  }

  if (!env.DB) {
    return jsonResponse(request, env, 503, { code: 'SYNC_NOT_CONFIGURED' });
  }

  const configuredToken = env.SYNC_TOKEN?.trim();
  const googleSession = await getAuthenticatedGoogleSession(request, env);
  let tenantUserId: string | null = null;

  if (googleSession) {
    if (!isSameOriginHeader(request)) {
      return jsonResponse(request, env, 403, { code: 'FORBIDDEN_ORIGIN' });
    }
    tenantUserId = `google:${googleSession.sub}`;
  } else {
    const providedToken = extractBearerToken(request);
    if (
      configuredToken &&
      providedToken &&
      (await verifyBearerToken(providedToken, configuredToken))
    ) {
      tenantUserId = null;
    } else if (!configuredToken && !isGoogleOAuthConfigured(env)) {
      return jsonResponse(request, env, 503, { code: 'SYNC_NOT_CONFIGURED' });
    } else {
      return jsonResponse(request, env, 401, { code: 'UNAUTHORIZED' });
    }
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonResponse(request, env, 413, { code: 'PAYLOAD_TOO_LARGE' });
    }
  }

  const rawBody = await request.text();
  if (textEncoder.encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return jsonResponse(request, env, 413, { code: 'PAYLOAD_TOO_LARGE' });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    return jsonResponse(request, env, 400, { code: 'INVALID_JSON' });
  }

  const validation = validateRequestPayload(parsedBody);
  if (!validation.ok) {
    return jsonResponse(request, env, 400, { code: validation.code });
  }

  const db = env.DB;
  const maxRow =
    tenantUserId !== null
      ? await db
          .prepare(
            'SELECT MAX(server_updated_at) AS max_server_updated_at FROM user_sync_items WHERE user_id = ?1',
          )
          .bind(tenantUserId)
          .first<{ max_server_updated_at: number | null }>()
      : await db
          .prepare('SELECT MAX(server_updated_at) AS max_server_updated_at FROM sync_items')
          .first<{ max_server_updated_at: number | null }>();
  let nextServerAt = Math.max(Date.now(), (maxRow?.max_server_updated_at ?? 0) + 1);

  let appliedCount = 0;
  const conflicts: SyncDeltaResponse['conflicts'] = [];
  const upserts = validation.data.upserts;

  if (upserts.length > 0) {
    const preparedUpserts = upserts.map((item) => {
      const rowServerAt = nextServerAt++;
      const clampedClientUpdatedAt = Math.min(
        item.updatedAt,
        rowServerAt + MAX_FUTURE_CLOCK_SKEW_MS,
      );
      const deletedAt = item.deletedAt ?? null;
      const statement =
        tenantUserId !== null
          ? db
              .prepare(
                `INSERT INTO user_sync_items (
                  user_id, entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                ON CONFLICT(user_id, entity_type, entity_id) DO UPDATE SET
                  payload_json = excluded.payload_json,
                  client_updated_at = excluded.client_updated_at,
                  server_updated_at = excluded.server_updated_at,
                  deleted_at = excluded.deleted_at
                WHERE excluded.client_updated_at > user_sync_items.client_updated_at
                   OR (
                     excluded.client_updated_at = user_sync_items.client_updated_at
                     AND excluded.deleted_at IS NOT NULL
                     AND user_sync_items.deleted_at IS NULL
                   )`,
              )
              .bind(
                tenantUserId,
                item.entityType,
                item.entityId,
                item.payloadJson,
                clampedClientUpdatedAt,
                rowServerAt,
                deletedAt,
              )
          : db
              .prepare(
                `INSERT INTO sync_items (
                  entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                ON CONFLICT(entity_type, entity_id) DO UPDATE SET
                  payload_json = excluded.payload_json,
                  client_updated_at = excluded.client_updated_at,
                  server_updated_at = excluded.server_updated_at,
                  deleted_at = excluded.deleted_at
                WHERE excluded.client_updated_at > sync_items.client_updated_at
                   OR (
                     excluded.client_updated_at = sync_items.client_updated_at
                     AND excluded.deleted_at IS NOT NULL
                     AND sync_items.deleted_at IS NULL
                   )`,
              )
              .bind(
                item.entityType,
                item.entityId,
                item.payloadJson,
                clampedClientUpdatedAt,
                rowServerAt,
                deletedAt,
              );
      return {
        item,
        clampedClientUpdatedAt,
        deletedAt,
        statement,
      };
    });

    const writeResults = await db.batch(preparedUpserts.map((entry) => entry.statement));
    const conflictCandidates: typeof preparedUpserts = [];

    for (let i = 0; i < preparedUpserts.length; i += 1) {
      const changes = Number(writeResults[i]?.meta?.changes ?? 0);
      if (changes > 0) {
        appliedCount += 1;
      } else {
        conflictCandidates.push(preparedUpserts[i]);
      }
    }

    if (conflictCandidates.length > 0) {
      const lookupResults = await db.batch<SyncItemRow>(
        conflictCandidates.map(({ item }) =>
          tenantUserId !== null
            ? db
                .prepare(
                  `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
                   FROM user_sync_items
                   WHERE user_id = ?1 AND entity_type = ?2 AND entity_id = ?3`,
                )
                .bind(tenantUserId, item.entityType, item.entityId)
            : db
                .prepare(
                  `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
                   FROM sync_items
                   WHERE entity_type = ?1 AND entity_id = ?2`,
                )
                .bind(item.entityType, item.entityId),
        ),
      );

      for (let i = 0; i < conflictCandidates.length; i += 1) {
        const { item, clampedClientUpdatedAt, deletedAt } = conflictCandidates[i];
        const existing = lookupResults[i]?.results?.[0] ?? null;
        if (
          existing &&
          (existing.client_updated_at > clampedClientUpdatedAt ||
            existing.payload_json !== item.payloadJson ||
            (existing.deleted_at ?? null) !== deletedAt)
        ) {
          conflicts.push({
            entityType: item.entityType,
            entityId: item.entityId,
            serverRecord: rowToEnvelope(existing),
          });
        }
      }
    }
  }

  const batchServerNow = upserts.length > 0 ? nextServerAt - 1 : nextServerAt;

  const fetchLimit = validation.limit + 1;
  const queryResult =
    tenantUserId !== null
      ? validation.parsedCursor
        ? await db
            .prepare(
              `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
               FROM user_sync_items
               WHERE user_id = ?1
                 AND ((server_updated_at > ?2)
                  OR (server_updated_at = ?2 AND (entity_type > ?3 OR (entity_type = ?3 AND entity_id > ?4))))
               ORDER BY server_updated_at ASC, entity_type ASC, entity_id ASC
               LIMIT ?5`,
            )
            .bind(
              tenantUserId,
              validation.parsedCursor.serverUpdatedAt,
              validation.parsedCursor.entityType,
              validation.parsedCursor.entityId,
              fetchLimit,
            )
            .all<SyncItemRow>()
        : await db
            .prepare(
              `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
               FROM user_sync_items
               WHERE user_id = ?1
               ORDER BY server_updated_at ASC, entity_type ASC, entity_id ASC
               LIMIT ?2`,
            )
            .bind(tenantUserId, fetchLimit)
            .all<SyncItemRow>()
      : validation.parsedCursor
        ? await db
            .prepare(
              `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
               FROM sync_items
               WHERE (server_updated_at > ?1)
                  OR (server_updated_at = ?1 AND (entity_type > ?2 OR (entity_type = ?2 AND entity_id > ?3)))
               ORDER BY server_updated_at ASC, entity_type ASC, entity_id ASC
               LIMIT ?4`,
            )
            .bind(
              validation.parsedCursor.serverUpdatedAt,
              validation.parsedCursor.entityType,
              validation.parsedCursor.entityId,
              fetchLimit,
            )
            .all<SyncItemRow>()
        : await db
            .prepare(
              `SELECT entity_type, entity_id, payload_json, client_updated_at, server_updated_at, deleted_at
               FROM sync_items
               ORDER BY server_updated_at ASC, entity_type ASC, entity_id ASC
               LIMIT ?1`,
            )
            .bind(fetchLimit)
            .all<SyncItemRow>();

  const rows = queryResult.results ?? [];
  const hasMore = rows.length > validation.limit;
  const pageRows = hasMore ? rows.slice(0, validation.limit) : rows;
  const changes = pageRows.map(rowToEnvelope);

  const lastRow = pageRows.length > 0 ? pageRows[pageRows.length - 1] : null;
  const nextCursor = lastRow
    ? `${lastRow.server_updated_at}:${lastRow.entity_type}:${lastRow.entity_id}`
    : validation.data.cursor;

  const responsePayload: SyncDeltaResponse = {
    serverTime: batchServerNow,
    changes,
    conflicts,
    appliedCount,
    nextCursor,
    hasMore,
  };

  return jsonResponse(request, env, 200, responsePayload);
}

/** Cloudflare Pages Functions POST handler for `/api/sync`. */
export const onRequestPost = (context: PagesContextLike): Promise<Response> =>
  handleSyncRequest(context.request, context.env);

/** Cloudflare Pages Functions OPTIONS preflight handler for `/api/sync`. */
export const onRequestOptions = (context: PagesContextLike): Response =>
  handleOptionsRequest(context.request, context.env);
