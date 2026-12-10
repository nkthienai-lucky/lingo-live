import { createAppError, LingoAppError, type LingoErrorCode } from '../../core/errors/AppError';
import {
  createTombstoneVaultEnvelope,
  decryptVaultPayload,
  encryptVaultPayload,
} from '../../core/storage/BackupCrypto';
import type {
  CloudSyncAdapter,
  LocalDbAdapter,
  SecureKeyStorageAdapter,
} from '../../core/storage/ports';
import {
  EncryptedVaultEnvelopeSchema,
  SyncDeltaResponseSchema,
  isValidSyncEndpointUrl,
} from '../../core/storage/schemas';
import type {
  ApiKeyProfile,
  AppSettings,
  SyncDeltaRequest,
  SyncDeltaResponse,
  SyncEntityEnvelope,
} from '../../core/storage/types';

const DEFAULT_SYNC_ENDPOINT = '/api/sync';
const DEFAULT_SYNC_TIMEOUT_MS = 10_000;
const MAX_UPSERTS_PER_REQUEST = 100;
const MAX_UPSERT_CHUNK_BYTES = 750_000;
const PULL_PAGE_LIMIT = 200;
const LAST_PUSHED_STORAGE_KEY = 'lingo_live_last_pushed_at';
const textEncoder = new TextEncoder();

interface EndpointWatermark {
  lastPushedClientAt: number;
  lastVaultPushedAt: number;
  pendingVaultEnvelope?: SyncEntityEnvelope;
}

export interface WebCloudSyncAdapterOptions {
  localDb: LocalDbAdapter;
  keyVault: SecureKeyStorageAdapter;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  allowRelativeEndpoint?: boolean;
}

export function chunkEnvelopes(
  items: SyncEntityEnvelope[],
  maxCount: number = MAX_UPSERTS_PER_REQUEST,
  maxBytes: number = MAX_UPSERT_CHUNK_BYTES,
): SyncEntityEnvelope[][] {
  if (items.length === 0) {
    return [[]];
  }
  const chunks: SyncEntityEnvelope[][] = [];
  const baseEnvelopeBytes = 64;
  let current: SyncEntityEnvelope[] = [];
  let currentBytes = baseEnvelopeBytes;

  for (const item of items) {
    const itemBytes = textEncoder.encode(JSON.stringify(item)).byteLength + 1;
    if (current.length > 0 && (current.length >= maxCount || currentBytes + itemBytes > maxBytes)) {
      chunks.push(current);
      current = [];
      currentBytes = baseEnvelopeBytes;
    }
    current.push(item);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function mapHttpStatusToErrorCode(status: number): LingoErrorCode {
  if (status === 401 || status === 403) {
    return 'LL-SYNC-801';
  }
  if (status === 400 || status === 413) {
    return 'LL-SYNC-805';
  }
  return 'LL-SYNC-802';
}

function isEnvelopeNewerOrTombstone(
  candidate: SyncEntityEnvelope,
  current: SyncEntityEnvelope,
): boolean {
  if (candidate.updatedAt !== current.updatedAt) {
    return candidate.updatedAt > current.updatedAt;
  }
  const candidateDeleted = candidate.deletedAt != null;
  const currentDeleted = current.deletedAt != null;
  if (candidateDeleted !== currentDeleted) {
    return candidateDeleted;
  }
  return (candidate.serverUpdatedAt ?? 0) >= (current.serverUpdatedAt ?? 0);
}

function deduplicateEnvelopes(envelopes: SyncEntityEnvelope[]): SyncEntityEnvelope[] {
  const byKey = new Map<string, SyncEntityEnvelope>();
  for (const env of envelopes) {
    const key = `${env.entityType}:${env.entityId}`;
    const existing = byKey.get(key);
    if (!existing || isEnvelopeNewerOrTombstone(env, existing)) {
      byKey.set(key, env);
    }
  }
  return Array.from(byKey.values());
}

function resolveDefaultStorage(
  explicit?: Pick<Storage, 'getItem' | 'setItem'> | null,
): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (explicit !== undefined) {
    return explicit;
  }
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Web/PWA optional Cloudflare D1 delta-JSON sync adapter (`SPEC-API-01` §2.3 & §4.1, `ADR-005`).
 * Keeps all audio blobs strictly local and isolates `SYNC_TOKEN` and `passphrase` from `AppSettings`.
 */
export class WebCloudSyncAdapter implements CloudSyncAdapter {
  private readonly localDb: LocalDbAdapter;
  private readonly keyVault: SecureKeyStorageAdapter;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly allowRelativeEndpoint?: boolean;

  private lastSyncedAt: number | null = null;
  private lastErrorCode?: string;
  private readonly lastPushedByEndpoint = new Map<string, number>();
  private readonly lastVaultPushedByEndpoint = new Map<string, number>();
  private readonly pendingVaultByEndpoint = new Map<string, SyncEntityEnvelope | undefined>();

  constructor(options: WebCloudSyncAdapterOptions) {
    this.localDb = options.localDb;
    this.keyVault = options.keyVault;
    this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;
    this.storage = resolveDefaultStorage(options.storage);
    this.allowRelativeEndpoint = options.allowRelativeEndpoint;
  }

  private readPersistedWatermark(endpointUrl: string): EndpointWatermark {
    if (!this.storage) {
      return { lastPushedClientAt: 0, lastVaultPushedAt: 0 };
    }
    try {
      const raw = this.storage.getItem(LAST_PUSHED_STORAGE_KEY);
      if (!raw) {
        return { lastPushedClientAt: 0, lastVaultPushedAt: 0 };
      }
      const parsed = JSON.parse(raw) as Record<string, Partial<EndpointWatermark>>;
      const entry = parsed?.[endpointUrl];
      return {
        lastPushedClientAt:
          typeof entry?.lastPushedClientAt === 'number' && Number.isFinite(entry.lastPushedClientAt)
            ? entry.lastPushedClientAt
            : 0,
        lastVaultPushedAt:
          typeof entry?.lastVaultPushedAt === 'number' && Number.isFinite(entry.lastVaultPushedAt)
            ? entry.lastVaultPushedAt
            : 0,
        ...(entry?.pendingVaultEnvelope &&
        typeof entry.pendingVaultEnvelope.payloadJson === 'string' &&
        typeof entry.pendingVaultEnvelope.updatedAt === 'number'
          ? { pendingVaultEnvelope: entry.pendingVaultEnvelope }
          : {}),
      };
    } catch {
      return { lastPushedClientAt: 0, lastVaultPushedAt: 0 };
    }
  }

  private writePersistedWatermark(endpointUrl: string, watermark: EndpointWatermark): void {
    if (!this.storage) {
      return;
    }
    try {
      const raw = this.storage.getItem(LAST_PUSHED_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Record<string, EndpointWatermark>) : {};
      const nextMap: Record<string, EndpointWatermark> =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
      nextMap[endpointUrl] = watermark;
      this.storage.setItem(LAST_PUSHED_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Ignore storage quota/security errors; in-memory watermarks still hold for this session.
    }
  }

  /** Drops in-memory watermarks and the pending vault envelope ("Xóa toàn bộ dữ liệu"); storage is wiped by the caller. */
  resetLocalState(): void {
    this.lastPushedByEndpoint.clear();
    this.lastVaultPushedByEndpoint.clear();
    this.pendingVaultByEndpoint.clear();
    this.lastSyncedAt = null;
    this.lastErrorCode = undefined;
  }

  getLastStatus(): { lastSyncedAt: number | null; lastErrorCode?: string } {
    return this.lastErrorCode !== undefined
      ? { lastSyncedAt: this.lastSyncedAt, lastErrorCode: this.lastErrorCode }
      : { lastSyncedAt: this.lastSyncedAt };
  }

  private recordError(code: LingoErrorCode): LingoAppError {
    this.lastErrorCode = code;
    return createAppError(code);
  }

  private resolveEndpoint(settings: AppSettings): string {
    const allowRelative =
      this.allowRelativeEndpoint ??
      (typeof window === 'undefined' ||
        ((window.location?.protocol === 'http:' || window.location?.protocol === 'https:') &&
          window.location?.hostname !== 'tauri.localhost'));
    if (settings.syncEndpointUrl === undefined) {
      if (!allowRelative) {
        this.lastErrorCode = 'LL-SYNC-802';
        throw createAppError('LL-SYNC-802', {
          safeContext: { reason: 'native_relative_endpoint_rejected' },
        });
      }
      return DEFAULT_SYNC_ENDPOINT;
    }
    const custom = settings.syncEndpointUrl.trim();
    if (!allowRelative && (custom.length === 0 || custom.startsWith('/'))) {
      this.lastErrorCode = 'LL-SYNC-802';
      throw createAppError('LL-SYNC-802', {
        safeContext: { reason: 'native_relative_endpoint_rejected' },
      });
    }
    if (!isValidSyncEndpointUrl(custom)) {
      this.lastErrorCode = 'LL-SYNC-802';
      throw createAppError('LL-SYNC-802', {
        safeContext: { reason: 'invalid_sync_endpoint' },
      });
    }
    return custom;
  }

  private async postSyncRequest(
    endpointUrl: string,
    syncToken: string | null,
    payload: SyncDeltaRequest,
  ): Promise<SyncDeltaResponse> {
    const controller = new AbortController();
    const timerId = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (syncToken?.trim()) {
      headers.Authorization = `Bearer ${syncToken.trim()}`;
    }

    let response: Response;
    try {
      response = await this.fetchImpl(endpointUrl, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      throw this.recordError('LL-SYNC-802');
    } finally {
      clearTimeout(timerId);
    }

    if (!response.ok) {
      throw this.recordError(mapHttpStatusToErrorCode(response.status));
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw this.recordError('LL-SYNC-805');
    }

    const parsed = SyncDeltaResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw this.recordError('LL-SYNC-805');
    }

    return parsed.data;
  }

  private async importVaultIfPresent(
    vaultEnvelopes: SyncEntityEnvelope[],
    pendingVaultEnvelope: SyncEntityEnvelope | undefined,
    passphrase: string | undefined,
    pushedVaultPayloadJson?: string,
    mode: { lenient?: boolean; dryRun?: boolean } = {},
  ): Promise<{
    importedCount: number;
    importedUpdatedAt: number | null;
    vaultPendingPassphrase: boolean;
    nextPendingVaultEnvelope: SyncEntityEnvelope | undefined;
    vaultRemoved: boolean;
    vaultDecryptFailed: boolean;
    vaultPreview?: Array<{ id: string; label: string }>;
  }> {
    const activeVaultEnvelopes = vaultEnvelopes.filter(
      (env) =>
        env.deletedAt == null &&
        (pushedVaultPayloadJson === undefined || env.payloadJson !== pushedVaultPayloadJson),
    );
    // A tombstone means the user removed their synced keys: drop any envelope still waiting for a passphrase.
    const vaultWasRemoved =
      activeVaultEnvelopes.length === 0 && vaultEnvelopes.some((env) => env.deletedAt != null);
    const candidateEnvelope =
      activeVaultEnvelopes.length > 0
        ? activeVaultEnvelopes[activeVaultEnvelopes.length - 1]
        : pushedVaultPayloadJson !== undefined || vaultWasRemoved
          ? undefined
          : pendingVaultEnvelope;

    if (!candidateEnvelope) {
      return {
        importedCount: 0,
        importedUpdatedAt: null,
        vaultPendingPassphrase: false,
        nextPendingVaultEnvelope: undefined,
        vaultRemoved: vaultWasRemoved,
        vaultDecryptFailed: false,
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(candidateEnvelope.payloadJson);
    } catch {
      throw this.recordError('LL-SYNC-805');
    }

    const validatedVault = EncryptedVaultEnvelopeSchema.safeParse(parsedJson);
    if (!validatedVault.success) {
      throw this.recordError('LL-SYNC-805');
    }

    if (passphrase === undefined) {
      return {
        importedCount: 0,
        importedUpdatedAt: null,
        vaultPendingPassphrase: true,
        nextPendingVaultEnvelope: candidateEnvelope,
        vaultRemoved: false,
        vaultDecryptFailed: false,
      };
    }

    let decryptedProfiles: ApiKeyProfile[];
    try {
      decryptedProfiles = await decryptVaultPayload(validatedVault.data, passphrase, 'LL-SYNC-804');
    } catch (err) {
      const appErr = err instanceof LingoAppError ? err : createAppError('LL-SYNC-804');
      if (mode.lenient) {
        // Background sync must not stall all data because the vault no longer opens with this
        // passphrase (another device re-keyed it): keep the envelope pending and report it.
        return {
          importedCount: 0,
          importedUpdatedAt: null,
          vaultPendingPassphrase: true,
          nextPendingVaultEnvelope: candidateEnvelope,
          vaultRemoved: false,
          vaultDecryptFailed: true,
        };
      }
      this.lastErrorCode = appErr.code;
      throw appErr;
    }

    if (mode.dryRun) {
      // Show what an envelope contains (ids + labels only, never raw keys) without importing it, and
      // keep it pending so a later confirmed run can import it.
      return {
        importedCount: 0,
        importedUpdatedAt: null,
        vaultPendingPassphrase: true,
        nextPendingVaultEnvelope: candidateEnvelope,
        vaultRemoved: false,
        vaultDecryptFailed: false,
        vaultPreview: decryptedProfiles.map((profile) => ({
          id: profile.id,
          label: profile.label,
        })),
      };
    }

    await this.keyVault.importRawKeys(
      decryptedProfiles.map((profile) => ({
        ...profile,
        rawApiKey: profile.apiKey,
      })),
    );
    return {
      importedCount: 1,
      importedUpdatedAt: candidateEnvelope.updatedAt,
      vaultPendingPassphrase: false,
      nextPendingVaultEnvelope: undefined,
      vaultRemoved: false,
      vaultDecryptFailed: false,
    };
  }

  async syncDelta(options?: {
    passphrase?: string;
    useSessionCookie?: boolean;
    includeApiKeys?: boolean;
    pushApiKeys?: boolean;
    forceVaultPush?: boolean;
    lenientVault?: boolean;
    vaultDryRun?: boolean;
    fullPull?: boolean;
  }): Promise<{
    pushed: number;
    pulled: number;
    lwwConflicts: number;
    vaultPendingPassphrase?: boolean;
    vaultUnlocked?: boolean;
    vaultDecryptFailed?: boolean;
    vaultRemoved?: boolean;
    vaultPreview?: Array<{ id: string; label: string }>;
  }> {
    const settings = await this.localDb.getSettings();
    this.lastSyncedAt = settings.lastSyncedAt ?? this.lastSyncedAt;

    const rawSyncToken = await this.keyVault.getLocalSecret('sync_token');
    const syncToken = rawSyncToken?.trim() ? rawSyncToken.trim() : null;
    if (!syncToken && !options?.useSessionCookie) {
      throw this.recordError('LL-SYNC-801');
    }

    const endpointUrl = this.resolveEndpoint(settings);
    const hasPriorSync = settings.syncCursor != null || settings.lastSyncedAt != null;
    if (!hasPriorSync) {
      this.lastPushedByEndpoint.set(endpointUrl, 0);
      this.lastVaultPushedByEndpoint.set(endpointUrl, 0);
      this.pendingVaultByEndpoint.set(endpointUrl, undefined);
    } else if (
      !this.lastPushedByEndpoint.has(endpointUrl) ||
      !this.lastVaultPushedByEndpoint.has(endpointUrl) ||
      !this.pendingVaultByEndpoint.has(endpointUrl)
    ) {
      const persisted = this.readPersistedWatermark(endpointUrl);
      if (!this.lastPushedByEndpoint.has(endpointUrl)) {
        this.lastPushedByEndpoint.set(endpointUrl, persisted.lastPushedClientAt);
      }
      if (!this.lastVaultPushedByEndpoint.has(endpointUrl)) {
        this.lastVaultPushedByEndpoint.set(endpointUrl, persisted.lastVaultPushedAt);
      }
      if (!this.pendingVaultByEndpoint.has(endpointUrl)) {
        this.pendingVaultByEndpoint.set(endpointUrl, persisted.pendingVaultEnvelope);
      }
    }

    const sinceUpdatedAt = this.lastPushedByEndpoint.get(endpointUrl) ?? 0;
    const currentVaultWatermark = this.lastVaultPushedByEndpoint.get(endpointUrl) ?? 0;
    const existingPendingVault = this.pendingVaultByEndpoint.get(endpointUrl);

    const dbUpserts = await this.localDb.getChangesSince(sinceUpdatedAt);
    const outgoingUpserts: SyncEntityEnvelope[] = [...dbUpserts];
    const passphrase = options?.passphrase;
    let pushedVaultUpdatedAt: number | null = null;
    let pushedVaultPayloadJson: string | undefined;

    const wantsVaultPush =
      options?.pushApiKeys ?? Boolean(settings.syncIncludeApiKeys || options?.includeApiKeys);
    if (passphrase && wantsVaultPush) {
      const [rawKeys, vaultRevision] = await Promise.all([
        this.keyVault.exportRawKeys(),
        this.keyVault.getVaultRevision ? this.keyVault.getVaultRevision() : Promise.resolve(0),
      ]);

      const maxKeyUpdatedAt =
        rawKeys.length > 0 ? Math.max(...rawKeys.map((key) => key.updatedAt)) : 0;
      const effectiveVaultRevision = Math.max(vaultRevision, maxKeyUpdatedAt);
      const vaultChanged =
        options?.forceVaultPush === true ||
        effectiveVaultRevision > currentVaultWatermark ||
        (rawKeys.length > 0 && currentVaultWatermark === 0);

      if (vaultChanged) {
        // A forced re-encryption must win the server's LWW against the envelope it replaces.
        const envelopeUpdatedAt =
          options?.forceVaultPush === true
            ? Math.max(effectiveVaultRevision, Date.now())
            : Math.max(effectiveVaultRevision, 1);
        const encryptedEnvelope = await encryptVaultPayload(
          rawKeys.map(({ rawApiKey, ...profile }) => ({
            ...profile,
            apiKey: rawApiKey,
          })),
          passphrase,
        );
        pushedVaultPayloadJson = JSON.stringify(encryptedEnvelope);
        outgoingUpserts.push({
          entityType: 'encryptedKeyVault',
          entityId: 'default',
          payloadJson: pushedVaultPayloadJson,
          updatedAt: envelopeUpdatedAt,
        });
        pushedVaultUpdatedAt = envelopeUpdatedAt;
      }
    }

    const upsertChunks = chunkEnvelopes(
      outgoingUpserts,
      MAX_UPSERTS_PER_REQUEST,
      MAX_UPSERT_CHUNK_BYTES,
    );

    // `fullPull` re-reads from the beginning so a vault the saved cursor already passed is found.
    let cursor: string | null = options?.fullPull ? null : (settings.syncCursor ?? null);
    let totalPushed = 0;
    let serverLwwConflicts = 0;
    let latestServerTime: number | null = null;
    let hasMore = false;
    const collectedChanges: SyncEntityEnvelope[] = [];

    for (const chunk of upsertChunks) {
      const res = await this.postSyncRequest(endpointUrl, syncToken, {
        cursor,
        limit: PULL_PAGE_LIMIT,
        upserts: chunk,
      });

      latestServerTime = res.serverTime;
      totalPushed += res.appliedCount;
      serverLwwConflicts += res.conflicts.length;
      collectedChanges.push(...res.changes);
      for (const conflict of res.conflicts) {
        collectedChanges.push(conflict.serverRecord);
      }
      if (res.nextCursor !== null) {
        cursor = res.nextCursor;
      }
      hasMore = res.hasMore;
    }

    while (hasMore) {
      const previousCursor = cursor;
      const res = await this.postSyncRequest(endpointUrl, syncToken, {
        cursor,
        limit: PULL_PAGE_LIMIT,
        upserts: [],
      });

      latestServerTime = res.serverTime;
      serverLwwConflicts += res.conflicts.length;
      collectedChanges.push(...res.changes);
      for (const conflict of res.conflicts) {
        collectedChanges.push(conflict.serverRecord);
      }

      if (
        res.changes.length === 0 ||
        (res.nextCursor !== null && res.nextCursor === previousCursor)
      ) {
        break;
      }

      if (res.nextCursor !== null) {
        cursor = res.nextCursor;
      }
      hasMore = res.hasMore;
    }

    const deduplicatedChanges = deduplicateEnvelopes(collectedChanges);
    const vaultChanges = deduplicatedChanges.filter(
      (change) => change.entityType === 'encryptedKeyVault',
    );
    const dbChanges = deduplicatedChanges.filter(
      (change) => change.entityType !== 'encryptedKeyVault',
    );

    const {
      importedCount: importedVaultCount,
      importedUpdatedAt: importedVaultUpdatedAt,
      vaultPendingPassphrase,
      nextPendingVaultEnvelope,
      vaultRemoved,
      vaultDecryptFailed,
      vaultPreview,
    } = await this.importVaultIfPresent(
      vaultChanges,
      existingPendingVault,
      passphrase,
      pushedVaultPayloadJson,
      { lenient: options?.lenientVault === true, dryRun: options?.vaultDryRun === true },
    );

    const postImportVaultRevision =
      importedVaultCount > 0 && this.keyVault.getVaultRevision
        ? await this.keyVault.getVaultRevision()
        : 0;

    const batchResult = await this.localDb.applySyncBatch(dbChanges);
    const refreshedSettings = await this.localDb.getSettings();
    const syncedAt = latestServerTime ?? Date.now();

    // Preserve refreshedSettings.updatedAt so cursor/lastSyncedAt metadata updates do not make settings dirty again
    await this.localDb.saveSettings({
      ...refreshedSettings,
      syncCursor: cursor,
      lastSyncedAt: syncedAt,
      updatedAt: refreshedSettings.updatedAt,
    });

    let nextPushedClientAt = sinceUpdatedAt;
    if (dbUpserts.length > 0) {
      const maxUpdatedAt = Math.max(sinceUpdatedAt, ...dbUpserts.map((item) => item.updatedAt));
      nextPushedClientAt =
        latestServerTime !== null ? Math.min(maxUpdatedAt, latestServerTime) : maxUpdatedAt;
    }
    this.lastPushedByEndpoint.set(endpointUrl, nextPushedClientAt);

    let nextVaultPushedAt = currentVaultWatermark;
    if (pushedVaultUpdatedAt !== null || importedVaultUpdatedAt !== null) {
      const candidateVaultAt = Math.max(
        currentVaultWatermark,
        pushedVaultUpdatedAt ?? 0,
        importedVaultUpdatedAt ?? 0,
        postImportVaultRevision,
      );
      nextVaultPushedAt =
        pushedVaultUpdatedAt !== null && candidateVaultAt === 0
          ? Math.max(1, settings.updatedAt)
          : candidateVaultAt;
    }
    this.lastVaultPushedByEndpoint.set(endpointUrl, nextVaultPushedAt);
    this.pendingVaultByEndpoint.set(endpointUrl, nextPendingVaultEnvelope);

    this.writePersistedWatermark(endpointUrl, {
      lastPushedClientAt: nextPushedClientAt,
      lastVaultPushedAt: nextVaultPushedAt,
      ...(nextPendingVaultEnvelope ? { pendingVaultEnvelope: nextPendingVaultEnvelope } : {}),
    });

    this.lastSyncedAt = syncedAt;
    this.lastErrorCode = undefined;

    return {
      pushed: totalPushed,
      pulled: batchResult.appliedCount + importedVaultCount,
      lwwConflicts: serverLwwConflicts + batchResult.lwwConflicts,
      ...(vaultPendingPassphrase ? { vaultPendingPassphrase: true } : {}),
      ...(importedVaultCount > 0 ? { vaultUnlocked: true } : {}),
      ...(vaultDecryptFailed ? { vaultDecryptFailed: true } : {}),
      ...(vaultRemoved ? { vaultRemoved: true } : {}),
      ...(vaultPreview ? { vaultPreview } : {}),
    };
  }

  async removeRemoteVault(options?: { useSessionCookie?: boolean }): Promise<void> {
    const settings = await this.localDb.getSettings();
    const rawSyncToken = await this.keyVault.getLocalSecret('sync_token');
    const syncToken = rawSyncToken?.trim() ? rawSyncToken.trim() : null;
    if (!syncToken && !options?.useSessionCookie) {
      throw this.recordError('LL-SYNC-801');
    }
    const endpointUrl = this.resolveEndpoint(settings);
    // The tombstone must WIN the server's last-write-wins against the envelope it removes; a lost
    // write would answer 200 yet leave the real ciphertext on the server, so check the outcome and
    // retry once just past whatever the server holds.
    let updatedAt = Date.now();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const res = await this.postSyncRequest(endpointUrl, syncToken, {
        cursor: null,
        limit: 1,
        upserts: [
          {
            entityType: 'encryptedKeyVault',
            entityId: 'default',
            payloadJson: JSON.stringify(createTombstoneVaultEnvelope()),
            updatedAt,
            deletedAt: updatedAt,
          },
        ],
      });
      if (res.appliedCount > 0 && res.conflicts.length === 0) {
        break;
      }
      const serverAt = Math.max(
        0,
        ...res.conflicts
          .filter((c) => c.entityType === 'encryptedKeyVault')
          .map((c) => c.serverRecord.updatedAt),
      );
      if (attempt === 1) {
        throw this.recordError('LL-SYNC-802');
      }
      updatedAt = Math.max(updatedAt, serverAt) + 1;
    }
    // Forget any pending/pushed vault state so a later opt-in starts clean.
    this.lastVaultPushedByEndpoint.set(endpointUrl, 0);
    this.pendingVaultByEndpoint.set(endpointUrl, undefined);
    this.writePersistedWatermark(endpointUrl, {
      lastPushedClientAt: this.lastPushedByEndpoint.get(endpointUrl) ?? 0,
      lastVaultPushedAt: 0,
    });
    this.lastErrorCode = undefined;
  }

  async testConnection(options?: { useSessionCookie?: boolean }): Promise<{
    ok: boolean;
    serverTime?: number;
  }> {
    try {
      const settings = await this.localDb.getSettings();
      const rawSyncToken = await this.keyVault.getLocalSecret('sync_token');
      const syncToken = rawSyncToken?.trim() ? rawSyncToken.trim() : null;
      if (!syncToken && !options?.useSessionCookie) {
        this.recordError('LL-SYNC-801');
        return { ok: false };
      }

      const res = await this.postSyncRequest(this.resolveEndpoint(settings), syncToken, {
        cursor: settings.syncCursor ?? null,
        limit: 1,
        upserts: [],
      });
      this.lastErrorCode = undefined;
      return { ok: true, serverTime: res.serverTime };
    } catch (err) {
      if (err instanceof LingoAppError) {
        this.lastErrorCode = err.code;
      } else {
        this.lastErrorCode = 'LL-SYNC-802';
      }
      return { ok: false };
    }
  }
}
