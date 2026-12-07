import { beforeEach, describe, expect, it } from 'vitest';
import { CapacitorKeyVault } from '../../../src/adapters/capacitor/CapacitorKeyVault';
import type { LingoSecureStoragePluginInterface } from '../../../src/adapters/capacitor/LingoSecureStoragePlugin';
import type { ApiKeyProfile } from '../../../src/core/storage/types';

function createMemorySecureStoragePlugin(options?: { failOnWrite?: boolean }) {
  const store = new Map<string, string>();
  const plugin: LingoSecureStoragePluginInterface = {
    async set({ key, value }) {
      if (options?.failOnWrite) {
        throw new Error('keystore write denied');
      }
      store.set(key, value);
    },
    async get({ key }) {
      return { value: store.get(key) ?? null };
    },
    async remove({ key }) {
      store.delete(key);
    },
    async keys() {
      return { keys: Array.from(store.keys()).sort() };
    },
  };
  return { plugin, store };
}

function makeProfile(
  id: string,
  apiKey: string,
  isActive: boolean,
  updatedAt = 100,
): ApiKeyProfile {
  return {
    id,
    label: `Key ${id}`,
    apiKey,
    isActive,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-hydrogen'],
    discoveredTranslateModels: ['gemini-4-live-translate'],
    updatedAt,
  };
}

describe('CapacitorKeyVault (TC-44)', () => {
  beforeEach(() => {
    // fresh state per test
  });

  it('stores raw API keys outside SQLite, lists masked profiles, switches active key, and bumps vaultRevision', async () => {
    const { plugin, store } = createMemorySecureStoragePlugin();
    const vault = new CapacitorKeyVault({ plugin });

    expect(await vault.getVaultRevision()).toBe(0);

    await vault.saveKey(makeProfile('k1', 'AIzaSyTEST_MOCK_KEY_111111', true, 100));
    const rev1 = await vault.getVaultRevision();
    expect(rev1).toBeGreaterThan(0);

    await vault.saveKey(makeProfile('k2', 'AIzaSyTEST_MOCK_KEY_222222', true, 200));
    const rev2 = await vault.getVaultRevision();
    expect(rev2).toBeGreaterThan(rev1);

    const listed = await vault.listKeys();
    expect(listed).toHaveLength(2);
    expect(listed.every((p) => !p.apiKey.includes('AIzaSyTEST_MOCK_KEY'))).toBe(true);
    expect(listed.find((p) => p.id === 'k1')?.isActive).toBe(false);
    expect(listed.find((p) => p.id === 'k2')?.isActive).toBe(true);

    const active = await vault.getActiveKey();
    expect(active?.profile.id).toBe('k2');
    expect(active?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_222222');

    await vault.setActiveKey('k1');
    expect((await vault.getActiveKey())?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_111111');
    await expect(vault.setActiveKey('missing')).rejects.toMatchObject({ code: 'LL-AUTH-101' });

    await vault.deleteKey('k1');
    expect((await vault.getActiveKey())?.profile.id).toBe('k2');
    expect(store.has('lingo_live:key_secret:k1')).toBe(false);
  });

  it('supports exportRawKeys, importRawKeys, and sync_token local secret lifecycle', async () => {
    const { plugin } = createMemorySecureStoragePlugin();
    const vault = new CapacitorKeyVault({ plugin });

    await vault.importRawKeys([
      {
        ...makeProfile('a', 'AIzaSyTEST_MOCK_KEY_AAA', true, 10),
        rawApiKey: 'AIzaSyTEST_MOCK_KEY_AAA',
      },
      {
        ...makeProfile('b', 'AIzaSyTEST_MOCK_KEY_BBB', true, 20),
        rawApiKey: 'AIzaSyTEST_MOCK_KEY_BBB',
      },
    ]);

    const exported = await vault.exportRawKeys();
    expect(exported.map((e) => [e.id, e.isActive, e.rawApiKey])).toEqual([
      ['a', false, 'AIzaSyTEST_MOCK_KEY_AAA'],
      ['b', true, 'AIzaSyTEST_MOCK_KEY_BBB'],
    ]);

    await vault.saveLocalSecret('sync_token', 'sync-secret-123');
    expect(await vault.getLocalSecret('sync_token')).toBe('sync-secret-123');
    await vault.deleteLocalSecret('sync_token');
    expect(await vault.getLocalSecret('sync_token')).toBeNull();
  });

  it('maps native Keychain/Keystore errors to LL-AUTH-104', async () => {
    const { plugin } = createMemorySecureStoragePlugin({ failOnWrite: true });
    const vault = new CapacitorKeyVault({ plugin });

    await expect(
      vault.saveKey(makeProfile('k1', 'AIzaSyTEST_MOCK_KEY_1', true)),
    ).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
    await expect(vault.saveLocalSecret('sync_token', 'tok')).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
  });
});
