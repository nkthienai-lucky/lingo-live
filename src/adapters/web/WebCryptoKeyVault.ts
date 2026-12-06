import { bytesToBase64 } from '../../core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../../core/errors/AppError';
import type { SecureKeyStorageAdapter } from '../../core/storage/ports';
import type { ApiKeyProfile, LocalCipherEnvelope } from '../../core/storage/types';
import type { IndexedDbAdapter } from './IndexedDbAdapter';

const IV_BYTES = 12;

export interface WebCryptoKeyVaultOptions {
  cryptoProvider?: Crypto;
}

function utf8ToBufferBytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}

function base64ToBufferBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function cloneApiKeyProfile(profile: ApiKeyProfile): ApiKeyProfile {
  const cloned: ApiKeyProfile = {
    id: profile.id,
    label: profile.label,
    apiKey: profile.apiKey,
    isActive: profile.isActive,
    discoveredLiveModels: [...profile.discoveredLiveModels],
    discoveredEvalModels: [...profile.discoveredEvalModels],
    ...(Array.isArray(profile.discoveredTranslateModels)
      ? { discoveredTranslateModels: [...profile.discoveredTranslateModels] }
      : {}),
    updatedAt: profile.updatedAt,
  };
  if (profile.lastError !== undefined) {
    cloned.lastError = profile.lastError;
  }
  return cloned;
}

function parseCipherEnvelope(envelopeJson: string): LocalCipherEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(envelopeJson);
  } catch {
    throw createAppError('LL-AUTH-105');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw createAppError('LL-AUTH-105');
  }

  const candidate = parsed as Partial<LocalCipherEnvelope>;
  if (
    candidate.v !== 1 ||
    candidate.alg !== 'AES-GCM' ||
    typeof candidate.ivBase64 !== 'string' ||
    candidate.ivBase64.length === 0 ||
    typeof candidate.ctBase64 !== 'string' ||
    candidate.ctBase64.length === 0
  ) {
    throw createAppError('LL-AUTH-105');
  }

  return {
    v: 1,
    alg: 'AES-GCM',
    ivBase64: candidate.ivBase64,
    ctBase64: candidate.ctBase64,
  };
}

/**
 * Web/PWA secure key and local secret vault using a non-extractable WebCrypto
 * AES-GCM 256-bit wrapping key stored in IndexedDB `vaultMeta` (`SPEC-API-01` §4.1).
 */
export class WebCryptoKeyVault implements SecureKeyStorageAdapter {
  private readonly db: IndexedDbAdapter;
  private readonly options: WebCryptoKeyVaultOptions;
  private wrappingKeyPromise: Promise<CryptoKey> | null = null;

  constructor(db: IndexedDbAdapter, options: WebCryptoKeyVaultOptions = {}) {
    this.db = db;
    this.options = options;
  }

  private getCrypto(): Crypto {
    const cryptoApi = this.options.cryptoProvider ?? globalThis.crypto;
    if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
      throw createAppError('LL-AUTH-103');
    }
    return cryptoApi;
  }

  private mapStorageError(err: unknown): never {
    if (err instanceof LingoAppError) {
      throw err;
    }
    throw createAppError('LL-AUTH-103');
  }

  private async getOrCreateWrappingKey(): Promise<CryptoKey> {
    if (!this.wrappingKeyPromise) {
      const pending = (async () => {
        try {
          const cryptoApi = this.getCrypto();
          const existing = await this.db.getVaultMeta('wrappingKey');
          if (existing?.key) {
            return existing.key;
          }

          const key = await cryptoApi.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
            'encrypt',
            'decrypt',
          ]);
          await this.db.putVaultMeta({
            id: 'wrappingKey',
            key,
            updatedAt: Date.now(),
          });
          return key;
        } catch (err) {
          this.mapStorageError(err);
        }
      })();
      this.wrappingKeyPromise = pending;
      try {
        return await pending;
      } catch (err) {
        if (this.wrappingKeyPromise === pending) {
          this.wrappingKeyPromise = null;
        }
        throw err;
      }
    }

    return this.wrappingKeyPromise;
  }

  private async encryptString(plaintext: string): Promise<string> {
    const cryptoApi = this.getCrypto();
    const wrappingKey = await this.getOrCreateWrappingKey();
    const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
    cryptoApi.getRandomValues(iv);

    try {
      const ciphertextBuffer = await cryptoApi.subtle.encrypt(
        { name: 'AES-GCM', iv },
        wrappingKey,
        utf8ToBufferBytes(plaintext),
      );
      const envelope: LocalCipherEnvelope = {
        v: 1,
        alg: 'AES-GCM',
        ivBase64: bytesToBase64(iv),
        ctBase64: bytesToBase64(new Uint8Array(ciphertextBuffer)),
      };
      return JSON.stringify(envelope);
    } catch (err) {
      if (err instanceof LingoAppError) {
        throw err;
      }
      throw createAppError('LL-AUTH-103');
    }
  }

  private async decryptString(envelopeJson: string): Promise<string> {
    const cryptoApi = this.getCrypto();
    const envelope = parseCipherEnvelope(envelopeJson);
    const wrappingKey = await this.getOrCreateWrappingKey();

    try {
      const iv = base64ToBufferBytes(envelope.ivBase64);
      const ciphertext = base64ToBufferBytes(envelope.ctBase64);
      const plaintextBuffer = await cryptoApi.subtle.decrypt(
        { name: 'AES-GCM', iv },
        wrappingKey,
        ciphertext,
      );
      return new TextDecoder().decode(plaintextBuffer);
    } catch (err) {
      if (err instanceof LingoAppError) {
        throw err;
      }
      throw createAppError('LL-AUTH-105');
    }
  }

  async getVaultRevision(): Promise<number> {
    try {
      return await this.db.getVaultRevision();
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async saveKey(profile: ApiKeyProfile): Promise<void> {
    const encryptedEnvelopeJson = await this.encryptString(profile.apiKey);
    const storedRecord: ApiKeyProfile = {
      ...cloneApiKeyProfile(profile),
      apiKey: encryptedEnvelopeJson,
    };

    try {
      await this.db.putApiKeyRecord(storedRecord);
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async listKeys(): Promise<ApiKeyProfile[]> {
    try {
      const records = await this.db.listRawApiKeyRecords();
      return records.map(cloneApiKeyProfile);
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async getActiveKey(): Promise<{ profile: ApiKeyProfile; rawApiKey: string } | null> {
    let records: ApiKeyProfile[];
    try {
      records = await this.db.listRawApiKeyRecords();
    } catch (err) {
      this.mapStorageError(err);
    }

    const activeRecord = records.find((record) => record.isActive);
    if (!activeRecord) {
      return null;
    }

    const rawApiKey = await this.decryptString(activeRecord.apiKey);
    return {
      profile: cloneApiKeyProfile(activeRecord),
      rawApiKey,
    };
  }

  async setActiveKey(id: string): Promise<void> {
    let found = false;
    try {
      found = await this.db.setActiveApiKeyRecord(id);
    } catch (err) {
      this.mapStorageError(err);
    }
    if (!found) {
      throw createAppError('LL-AUTH-101');
    }
  }

  async deleteKey(id: string): Promise<void> {
    try {
      await this.db.deleteApiKeyRecord(id);
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async exportRawKeys(): Promise<Array<ApiKeyProfile & { rawApiKey: string }>> {
    let records: ApiKeyProfile[];
    try {
      records = await this.db.listRawApiKeyRecords();
    } catch (err) {
      this.mapStorageError(err);
    }

    const exported: Array<ApiKeyProfile & { rawApiKey: string }> = [];
    for (const record of records) {
      const rawApiKey = await this.decryptString(record.apiKey);
      exported.push({
        ...cloneApiKeyProfile(record),
        rawApiKey,
      });
    }
    return exported;
  }

  async importRawKeys(items: Array<ApiKeyProfile & { rawApiKey: string }>): Promise<void> {
    let lastActiveIndex = -1;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].isActive) {
        lastActiveIndex = i;
      }
    }

    const recordsToStore: ApiKeyProfile[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const plaintextKey = item.rawApiKey ?? item.apiKey;
      const encryptedEnvelopeJson = await this.encryptString(plaintextKey);
      const baseProfile = cloneApiKeyProfile(item);
      recordsToStore.push({
        ...baseProfile,
        isActive: lastActiveIndex === -1 ? false : i === lastActiveIndex,
        apiKey: encryptedEnvelopeJson,
      });
    }

    try {
      await this.db.replaceAllApiKeyRecords(recordsToStore);
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async saveLocalSecret(slot: 'sync_token', plaintext: string): Promise<void> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-103');
    }
    const envelopeJson = await this.encryptString(plaintext);
    try {
      await this.db.putVaultMeta({
        id: 'syncToken',
        envelopeJson,
        updatedAt: Date.now(),
      });
    } catch (err) {
      this.mapStorageError(err);
    }
  }

  async getLocalSecret(slot: 'sync_token'): Promise<string | null> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-103');
    }
    let record: { id: 'syncToken'; envelopeJson: string; updatedAt: number } | null;
    try {
      record = await this.db.getVaultMeta('syncToken');
    } catch (err) {
      this.mapStorageError(err);
    }
    if (!record) {
      return null;
    }
    return this.decryptString(record.envelopeJson);
  }

  async deleteLocalSecret(slot: 'sync_token'): Promise<void> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-103');
    }
    try {
      await this.db.deleteVaultMeta('syncToken');
    } catch (err) {
      this.mapStorageError(err);
    }
  }
}
