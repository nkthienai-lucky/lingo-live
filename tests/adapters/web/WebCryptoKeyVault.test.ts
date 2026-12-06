import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbAdapter } from '../../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../../src/adapters/web/WebCryptoKeyVault';
import { LingoAppError } from '../../../src/core/errors/AppError';
import type { ApiKeyProfile, LocalCipherEnvelope } from '../../../src/core/storage/types';

function makeProfile(id: string, apiKey: string, isActive: boolean): ApiKeyProfile {
  return {
    id,
    label: `Profile ${id}`,
    apiKey,
    isActive,
    discoveredLiveModels: ['mock-live'],
    discoveredEvalModels: ['mock-eval'],
    updatedAt: 1_700_000_000_000,
  };
}

describe('WebCryptoKeyVault', () => {
  it('encrypts API keys at rest with non-extractable AES-GCM wrappingKey and never stores plaintext keys (TC-04)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    const mockSecret = 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890';
    await vault.saveKey(makeProfile('k1', mockSecret, true));

    // Raw IndexedDB record must contain LocalCipherEnvelope JSON, NEVER raw apiKey
    const rawRecords = await db.listRawApiKeyRecords();
    expect(rawRecords).toHaveLength(1);
    expect(rawRecords[0].apiKey).not.toContain(mockSecret);

    const envelope = JSON.parse(rawRecords[0].apiKey) as LocalCipherEnvelope;
    expect(envelope.v).toBe(1);
    expect(envelope.alg).toBe('AES-GCM');
    expect(typeof envelope.ivBase64).toBe('string');
    expect(envelope.ivBase64.length).toBeGreaterThan(0);
    expect(typeof envelope.ctBase64).toBe('string');
    expect(envelope.ctBase64.length).toBeGreaterThan(0);

    // wrappingKey in vaultMeta must be non-extractable AES-GCM 256-bit CryptoKey
    const wrappingMeta = await db.getVaultMeta('wrappingKey');
    expect(wrappingMeta).not.toBeNull();
    expect(wrappingMeta?.key.extractable).toBe(false);
    expect(wrappingMeta?.key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });

    const active = await vault.getActiveKey();
    expect(active).not.toBeNull();
    expect(active?.profile.id).toBe('k1');
    expect(active?.rawApiKey).toBe(mockSecret);
    db.close();
  });

  it('switches active key atomically, lists metadata safely, and deletes keys (TC-04)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    expect(await vault.getActiveKey()).toBeNull();

    const secret1 = 'AIzaSyTEST_MOCK_KEY_FIRST_1111111111';
    const secret2 = 'AIzaSyTEST_MOCK_KEY_SECOND_2222222222';
    await vault.saveKey(makeProfile('k1', secret1, true));
    await vault.saveKey(makeProfile('k2', secret2, false));

    const listed = await vault.listKeys();
    expect(listed).toHaveLength(2);
    expect(listed.every((k) => !k.apiKey.includes('AIzaSyTEST_MOCK_KEY'))).toBe(true);

    await vault.setActiveKey('k2');
    const active = await vault.getActiveKey();
    expect(active?.profile.id).toBe('k2');
    expect(active?.profile.isActive).toBe(true);
    expect(active?.rawApiKey).toBe(secret2);

    const afterSwitch = await vault.listKeys();
    expect(afterSwitch.find((k) => k.id === 'k1')?.isActive).toBe(false);
    expect(afterSwitch.find((k) => k.id === 'k2')?.isActive).toBe(true);

    await expect(vault.setActiveKey('missing-id')).rejects.toMatchObject({
      code: 'LL-AUTH-101',
    });

    await vault.deleteKey('k1');
    expect(await vault.listKeys()).toHaveLength(1);
    db.close();
  });

  it('exports raw keys and imports them into a fresh vault re-wrapped without rawApiKey in IndexedDB', async () => {
    const db1 = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db1.open();
    const vault1 = new WebCryptoKeyVault(db1);

    const secret1 = 'AIzaSyTEST_MOCK_KEY_EXPORT_11111111';
    const secret2 = 'AIzaSyTEST_MOCK_KEY_EXPORT_22222222';
    await vault1.saveKey(makeProfile('k1', secret1, true));
    await vault1.saveKey(makeProfile('k2', secret2, false));

    const exported = await vault1.exportRawKeys();
    expect(exported).toHaveLength(2);
    expect(exported.find((k) => k.id === 'k1')?.rawApiKey).toBe(secret1);
    expect(exported.find((k) => k.id === 'k2')?.rawApiKey).toBe(secret2);

    const db2 = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db2.open();
    const vault2 = new WebCryptoKeyVault(db2);
    await vault2.importRawKeys(exported);

    const rawInDb2 = await db2.listRawApiKeyRecords();
    expect(rawInDb2).toHaveLength(2);
    for (const rec of rawInDb2) {
      expect(Object.hasOwn(rec, 'rawApiKey')).toBe(false);
      expect(rec.apiKey).not.toContain('AIzaSyTEST_MOCK_KEY');
    }

    const active2 = await vault2.getActiveKey();
    expect(active2?.profile.id).toBe('k1');
    expect(active2?.rawApiKey).toBe(secret1);

    db1.close();
    db2.close();
  });

  it('stores, reads, and deletes sync_token encrypted inside vaultMeta (TC-42)', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    expect(await vault.getLocalSecret('sync_token')).toBeNull();

    const mockSyncToken = 'mock-sync-token-secret-xyz';
    await vault.saveLocalSecret('sync_token', mockSyncToken);

    const rawMeta = await db.getVaultMeta('syncToken');
    expect(rawMeta).not.toBeNull();
    expect(rawMeta?.envelopeJson).not.toContain(mockSyncToken);
    const parsedEnvelope = JSON.parse(rawMeta!.envelopeJson) as LocalCipherEnvelope;
    expect(parsedEnvelope).toMatchObject({ v: 1, alg: 'AES-GCM' });

    expect(await vault.getLocalSecret('sync_token')).toBe(mockSyncToken);

    await vault.deleteLocalSecret('sync_token');
    expect(await db.getVaultMeta('syncToken')).toBeNull();
    expect(await vault.getLocalSecret('sync_token')).toBeNull();
    db.close();
  });

  it('maps WebCrypto decrypt/tamper failures to LL-AUTH-105 and storage/crypto unavailability to LL-AUTH-103', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    await vault.saveKey(makeProfile('k1', 'AIzaSyTEST_MOCK_KEY_TAMPER_123', true));
    const [raw] = await db.listRawApiKeyRecords();
    const tampered = JSON.parse(raw.apiKey) as LocalCipherEnvelope;
    tampered.ctBase64 = 'AAAA' + tampered.ctBase64.slice(4);
    await db.putApiKeyRecord({ ...raw, apiKey: JSON.stringify(tampered) });

    await expect(vault.getActiveKey()).rejects.toMatchObject({
      code: 'LL-AUTH-105',
    });

    await db.putVaultMeta({
      id: 'syncToken',
      envelopeJson: 'not-valid-envelope-json',
      updatedAt: Date.now(),
    });
    await expect(vault.getLocalSecret('sync_token')).rejects.toMatchObject({
      code: 'LL-AUTH-105',
    });

    // Unavailable WebCrypto maps to LL-AUTH-103
    const brokenCryptoVault = new WebCryptoKeyVault(db, {
      cryptoProvider: {} as Crypto,
    });
    await expect(
      brokenCryptoVault.saveKey(makeProfile('k2', 'AIzaSyTEST_MOCK_KEY_BROKEN', false)),
    ).rejects.toMatchObject({
      code: 'LL-AUTH-103',
    });

    // Storage failure when reading vaultMeta maps to LL-AUTH-103
    const failingDb = {
      getVaultMeta: vi.fn().mockRejectedValue(new Error('IDB unavailable')),
      listRawApiKeyRecords: vi.fn().mockRejectedValue(new Error('IDB unavailable')),
    } as unknown as IndexedDbAdapter;
    const storageFailVault = new WebCryptoKeyVault(failingDb);
    try {
      await storageFailVault.saveLocalSecret('sync_token', 'secret');
      expect.unreachable('Expected LL-AUTH-103');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-AUTH-103');
    }

    db.close();
  });

  it('deactivates prior active key when saving a new active key, preserves lastError, and handles empty import', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    await vault.importRawKeys([]);
    await vault.saveKey({
      ...makeProfile('k1', 'AIzaSyTEST_MOCK_KEY_ONE', true),
      lastError: 'LL-NET-205',
    });
    await vault.saveKey(makeProfile('k2', 'AIzaSyTEST_MOCK_KEY_TWO', true));

    const keys = await vault.listKeys();
    expect(keys.find((k) => k.id === 'k1')?.isActive).toBe(false);
    expect(keys.find((k) => k.id === 'k1')?.lastError).toBe('LL-NET-205');
    expect(keys.find((k) => k.id === 'k2')?.isActive).toBe(true);

    const active = await vault.getActiveKey();
    expect(active?.profile.id).toBe('k2');
    expect(active?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_TWO');

    db.close();
  });

  it('resets wrappingKeyPromise cleanly when getCrypto() fails inside getOrCreateWrappingKey()', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const originalCrypto = globalThis.crypto;

    let getCount = 0;
    const vault = new WebCryptoKeyVault(db, {
      get cryptoProvider() {
        getCount += 1;
        // 1st access in encryptString() succeeds; 2nd access inside getOrCreateWrappingKey() fails; 3rd+ succeed
        return getCount === 2 ? ({} as Crypto) : originalCrypto;
      },
    });

    await expect(
      vault.saveKey(makeProfile('k-retry', 'AIzaSyTEST_MOCK_KEY_RETRY', true)),
    ).rejects.toMatchObject({ code: 'LL-AUTH-103' });

    // Subsequent call on the SAME WebCryptoKeyVault instance must retry and succeed
    await vault.saveKey(makeProfile('k-retry', 'AIzaSyTEST_MOCK_KEY_RETRY', true));
    const active = await vault.getActiveKey();
    expect(active?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_RETRY');

    db.close();
  });

  it('tracks monotonic vaultRevision across saveKey/setActiveKey/deleteKey/importRawKeys and replaces all keys on importRawKeys([])', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db.open();
    const vault = new WebCryptoKeyVault(db);

    expect(await vault.getVaultRevision()).toBe(0);

    await vault.saveKey(makeProfile('k1', 'AIzaSyTEST_MOCK_KEY_REV_111111111', true));
    const rev1 = await vault.getVaultRevision();
    expect(rev1).toBeGreaterThan(0);

    await vault.saveKey(makeProfile('k2', 'AIzaSyTEST_MOCK_KEY_REV_222222222', false));
    const rev2 = await vault.getVaultRevision();
    expect(rev2).toBeGreaterThan(rev1);

    await vault.setActiveKey('k2');
    const rev3 = await vault.getVaultRevision();
    expect(rev3).toBeGreaterThan(rev2);

    await vault.deleteKey('k1');
    const rev4 = await vault.getVaultRevision();
    expect(rev4).toBeGreaterThan(rev3);

    // Non-empty import replaces existing keys atomically (does not keep stale k2 when only k3 imported)
    await vault.importRawKeys([
      {
        ...makeProfile('k3', 'AIzaSyTEST_MOCK_KEY_REV_333333333', true),
        rawApiKey: 'AIzaSyTEST_MOCK_KEY_REV_333333333',
      },
    ]);
    const rev5 = await vault.getVaultRevision();
    expect(rev5).toBeGreaterThan(rev4);
    expect((await vault.listKeys()).map((k) => k.id)).toEqual(['k3']);

    // Empty import wipes all existing keys and bumps vaultRevision
    await vault.importRawKeys([]);
    const rev6 = await vault.getVaultRevision();
    expect(rev6).toBeGreaterThan(rev5);
    expect(await vault.listKeys()).toEqual([]);

    db.close();
  });
});
