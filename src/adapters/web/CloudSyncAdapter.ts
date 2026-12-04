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

export interface WebCloudSyncAdapterOptions {
  localDb: LocalDbAdapter;
  keyVault: SecureKeyStorageAdapter;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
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

/**
 * Web/PWA optional Cloudflare D1 delta-JSON sync adapter (`SPEC-API-01` §2.3 & §4.1, `ADR-005`).
 * Keeps all audio blobs strictly local and isolates `SYNC_TOKEN` and `passphrase` from `AppSettings`.
 */
export class WebCloudSyncAdapter implements CloudSyncAdapter {
  private readonly localDb: LocalDbAdapter;
  private readonly keyVault: SecureKeyStorageAdapter;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  private lastSyncedAt: number | null = null;
  private lastErrorCode?: string;
  private lastPushTimestamp: number | null = null;

  constructor(options: WebCloudSyncAdapterOptions) {
    this.localDb = options.localDb;
    this.keyVault = options.keyVault;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_SYNC_TIMEOUT_MS;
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
  ): Promise<number> {
    const activeVaultEnvelopes = vaultEnvelopes.filter((env) => env.deletedAt == null);
    if (activeVaultEnvelopes.length === 0) {
      return 0;
    }

    const latestVaultEnvelope = activeVaultEnvelopes[activeVaultEnvelopes.length - 1];
    if (passphrase === undefined && !syncIncludeApiKeys) {
      return 0;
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
    return 1;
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
    const sinceUpdatedAt =
      this.lastPushTimestamp ??
      (settings.lastSyncedAt != null ? Math.min(settings.lastSyncedAt, Date.now()) : 0);

    const outgoingUpserts = await this.localDb.getChangesSince(sinceUpdatedAt);
    const passphrase = options?.passphrase;

    if (settings.syncIncludeApiKeys && passphrase) {
      const rawKeys = await this.keyVault.exportRawKeys();
      if (rawKeys.length > 0) {
        const encryptedEnvelope = await encryptVaultPayload(
          rawKeys.map(({ rawApiKey, ...profile }) => ({
            ...profile,
            apiKey: rawApiKey,
          })),
          passphrase,
        );
        const vaultUpdatedAt = Math.max(...rawKeys.map((key) => key.updatedAt));
        outgoingUpserts.push({
          entityType: 'encryptedKeyVault',
          entityId: 'default',
          payloadJson: JSON.stringify(encryptedEnvelope),
          updatedAt: vaultUpdatedAt,
        });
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

    const importedVaultCount = await this.importVaultIfPresent(
      vaultChanges,
      passphrase,
      settings.syncIncludeApiKeys || remoteSyncIncludeApiKeys,
    );

    const batchResult = await this.localDb.applySyncBatch(dbChanges);
    const refreshedSettings = await this.localDb.getSettings();
    const syncedAt = latestServerTime ?? Date.now();

    await this.localDb.saveSettings({
      ...refreshedSettings,
      syncCursor: cursor,
      lastSyncedAt: syncedAt,
    });

    if (outgoingUpserts.length > 0) {
      this.lastPushTimestamp = Math.max(...outgoingUpserts.map((item) => item.updatedAt));
    }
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
