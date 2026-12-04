import { createAppError, LingoAppError, type LingoErrorCode } from '../../core/errors/AppError';
import { decryptVaultPayload, encryptVaultPayload } from '../../core/storage/BackupCrypto';
import type {
  CloudSyncAdapter,
  LocalDbAdapter,
  SecureKeyStorageAdapter,
} from '../../core/storage/ports';
import { EncryptedVaultEnvelopeSchema, SyncDeltaResponseSchema } from '../../core/storage/schemas';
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
const PULL_PAGE_LIMIT = 200;
const LAST_PUSHED_STORAGE_KEY = 'lingo_live_last_pushed_at';

interface EndpointWatermark {
  lastPushedClientAt: number;
  lastVaultPushedAt: number;
}

export interface WebCloudSyncAdapterOptions {
  localDb: LocalDbAdapter;
  keyVault: SecureKeyStorageAdapter;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
}

function chunkEnvelopes(items: SyncEntityEnvelope[], chunkSize: number): SyncEntityEnvelope[][] {
  if (items.length === 0) {
    return [[]];
  }
  const chunks: SyncEntityEnvelope[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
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

function deduplicateEnvelopes(envelopes: SyncEntityEnvelope[]): SyncEntityEnvelope[] {
  const byKey = new Map<string, SyncEntityEnvelope>();
  for (const env of envelopes) {
    byKey.set(`${env.entityType}:${env.entityId}`, env);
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

  private lastSyncedAt: number | null = null;
  private lastErrorCode?: string;
  private readonly lastPushedByEndpoint = new Map<string, number>();
  private readonly lastVaultPushedByEndpoint = new Map<string, number>();

  constructor(options: WebCloudSyncAdapterOptions) {
    this.localDb = options.localDb;
    this.keyVault = options.keyVault;
    this.fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;
    this.storage = resolveDefaultStorage(options.storage);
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
    const custom = settings.syncEndpointUrl?.trim();
    return custom && custom.length > 0 ? custom : DEFAULT_SYNC_ENDPOINT;
  }

  private async postSyncRequest(
    endpointUrl: string,
    syncToken: string,
    payload: SyncDeltaRequest,
  ): Promise<SyncDeltaResponse> {
    const controller = new AbortController();
    const timerId = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchImpl(endpointUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${syncToken}`,
          'Content-Type': 'application/json',
        },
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
    passphrase: string | undefined,
    syncIncludeApiKeys: boolean,
    pushedVaultPayloadJson?: string,
  ): Promise<{ importedCount: number; importedUpdatedAt: number | null }> {
    const activeVaultEnvelopes = vaultEnvelopes.filter(
      (env) =>
        env.deletedAt == null &&
        (pushedVaultPayloadJson === undefined || env.payloadJson !== pushedVaultPayloadJson),
    );
    if (activeVaultEnvelopes.length === 0) {
      return { importedCount: 0, importedUpdatedAt: null };
    }

    const latestVaultEnvelope = activeVaultEnvelopes[activeVaultEnvelopes.length - 1];
    if (passphrase === undefined && !syncIncludeApiKeys) {
      return { importedCount: 0, importedUpdatedAt: null };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(latestVaultEnvelope.payloadJson);
    } catch {
      throw this.recordError('LL-SYNC-805');
    }

    const validatedVault = EncryptedVaultEnvelopeSchema.safeParse(parsedJson);
    if (!validatedVault.success) {
      throw this.recordError('LL-SYNC-805');
    }

    let decryptedProfiles: ApiKeyProfile[];
    try {
      decryptedProfiles = await decryptVaultPayload(
        validatedVault.data,
        passphrase ?? '',
        'LL-SYNC-804',
      );
    } catch (err) {
      if (err instanceof LingoAppError) {
        this.lastErrorCode = err.code;
        throw err;
      }
      throw this.recordError('LL-SYNC-804');
    }

    await this.keyVault.importRawKeys(
      decryptedProfiles.map((profile) => ({
        ...profile,
        rawApiKey: profile.apiKey,
      })),
    );
    return {
      importedCount: 1,
      importedUpdatedAt: latestVaultEnvelope.updatedAt,
    };
  }

  async syncDelta(options?: {
    passphrase?: string;
  }): Promise<{ pushed: number; pulled: number; lwwConflicts: number }> {
    const settings = await this.localDb.getSettings();
    this.lastSyncedAt = settings.lastSyncedAt ?? this.lastSyncedAt;

    const syncToken = await this.keyVault.getLocalSecret('sync_token');
    if (!syncToken?.trim()) {
      throw this.recordError('LL-SYNC-801');
    }

    const endpointUrl = this.resolveEndpoint(settings);
    const hasPriorSync = settings.syncCursor != null || settings.lastSyncedAt != null;
    if (
      !this.lastPushedByEndpoint.has(endpointUrl) ||
      !this.lastVaultPushedByEndpoint.has(endpointUrl)
    ) {
      const persisted = hasPriorSync
        ? this.readPersistedWatermark(endpointUrl)
        : { lastPushedClientAt: 0, lastVaultPushedAt: 0 };
      if (!this.lastPushedByEndpoint.has(endpointUrl)) {
        this.lastPushedByEndpoint.set(endpointUrl, persisted.lastPushedClientAt);
      }
      if (!this.lastVaultPushedByEndpoint.has(endpointUrl)) {
        this.lastVaultPushedByEndpoint.set(endpointUrl, persisted.lastVaultPushedAt);
      }
    }

    const sinceUpdatedAt = this.lastPushedByEndpoint.get(endpointUrl) ?? 0;
    const currentVaultWatermark = this.lastVaultPushedByEndpoint.get(endpointUrl) ?? 0;

    const dbUpserts = await this.localDb.getChangesSince(sinceUpdatedAt);
    const outgoingUpserts: SyncEntityEnvelope[] = [...dbUpserts];
    const passphrase = options?.passphrase;
    let pushedVaultUpdatedAt: number | null = null;
    let pushedVaultPayloadJson: string | undefined;

    if (settings.syncIncludeApiKeys && passphrase) {
      const rawKeys = await this.keyVault.exportRawKeys();
      if (rawKeys.length > 0) {
        const vaultUpdatedAt = Math.max(...rawKeys.map((key) => key.updatedAt));
        const vaultChanged =
          vaultUpdatedAt > currentVaultWatermark ||
          (settings.updatedAt > currentVaultWatermark && currentVaultWatermark === 0);

        if (vaultChanged) {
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
            updatedAt: vaultUpdatedAt,
          });
          pushedVaultUpdatedAt = vaultUpdatedAt;
        }
      }
    }

    const upsertChunks = chunkEnvelopes(outgoingUpserts, MAX_UPSERTS_PER_REQUEST);

    let cursor: string | null = settings.syncCursor ?? null;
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

    // Decrypt and import keys before advancing syncCursor so LL-SYNC-804 allows retry
    const latestRemoteSettingsChange = dbChanges.find((c) => c.entityType === 'settings');
    let remoteSyncIncludeApiKeys = settings.syncIncludeApiKeys;
    if (latestRemoteSettingsChange) {
      try {
        const parsedRemoteSettings = JSON.parse(
          latestRemoteSettingsChange.payloadJson,
        ) as Partial<AppSettings>;
        if (typeof parsedRemoteSettings.syncIncludeApiKeys === 'boolean') {
          remoteSyncIncludeApiKeys = parsedRemoteSettings.syncIncludeApiKeys;
        }
      } catch {
        // applySyncBatch will validate settings JSON and raise LL-SYNC-805
      }
    }

    const { importedCount: importedVaultCount, importedUpdatedAt: importedVaultUpdatedAt } =
      await this.importVaultIfPresent(
        vaultChanges,
        passphrase,
        settings.syncIncludeApiKeys || remoteSyncIncludeApiKeys,
        pushedVaultPayloadJson,
      );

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
      nextPushedClientAt = Math.max(sinceUpdatedAt, ...dbUpserts.map((item) => item.updatedAt));
    }
    this.lastPushedByEndpoint.set(endpointUrl, nextPushedClientAt);

    let nextVaultPushedAt = currentVaultWatermark;
    if (pushedVaultUpdatedAt !== null || importedVaultUpdatedAt !== null) {
      const candidateVaultAt = Math.max(
        currentVaultWatermark,
        pushedVaultUpdatedAt ?? 0,
        importedVaultUpdatedAt ?? 0,
      );
      nextVaultPushedAt =
        pushedVaultUpdatedAt !== null && candidateVaultAt === 0
          ? Math.max(1, settings.updatedAt)
          : candidateVaultAt;
    }
    this.lastVaultPushedByEndpoint.set(endpointUrl, nextVaultPushedAt);

    this.writePersistedWatermark(endpointUrl, {
      lastPushedClientAt: nextPushedClientAt,
      lastVaultPushedAt: nextVaultPushedAt,
    });

    this.lastSyncedAt = syncedAt;
    this.lastErrorCode = undefined;

    return {
      pushed: totalPushed,
      pulled: batchResult.appliedCount + importedVaultCount,
      lwwConflicts: serverLwwConflicts + batchResult.lwwConflicts,
    };
  }

  async testConnection(): Promise<{ ok: boolean; serverTime?: number }> {
    try {
      const settings = await this.localDb.getSettings();
      const syncToken = await this.keyVault.getLocalSecret('sync_token');
      if (!syncToken?.trim()) {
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
