import { beforeEach, describe, expect, it } from 'vitest';
import {
  KvSecretVault,
  type AsyncKvSecretDriver,
} from '../../../src/adapters/shared/KvSecretVault';
import type { ApiKeyProfile } from '../../../src/core/storage/types';

const META = 'lingo_live:key_profiles_v1';
const REVISION = 'lingo_live:vault_revision_v1';
const secretKey = (id: string) => `lingo_live:key_secret:${id}`;

function memoryDriver() {
  const store = new Map<string, string>();
  const failing = new Set<'get' | 'set' | 'remove'>();
  const guard = (op: 'get' | 'set' | 'remove') => {
    if (failing.has(op)) {
      throw new Error(`OS keystore said no (${op}) AIzaSyTEST_LEAK`);
    }
  };
  const driver: AsyncKvSecretDriver = {
    async get(key) {
      guard('get');
      return store.get(key) ?? null;
    },
    async set(key, value) {
      guard('set');
      store.set(key, value);
    },
    async remove(key) {
      guard('remove');
      store.delete(key);
    },
  };
  return { driver, store, failing };
}

function profile(id: string, over: Partial<ApiKeyProfile> = {}): ApiKeyProfile {
  return {
    id,
    label: `Key ${id}`,
    apiKey: `AIzaSyTEST_${id}`,
    isActive: false,
    discoveredLiveModels: [],
    discoveredEvalModels: [],
    updatedAt: 1000,
    ...over,
  };
}

describe('KvSecretVault (LL-AUTH-104, BR-22)', () => {
  let mem: ReturnType<typeof memoryDriver>;
  let vault: KvSecretVault;

  beforeEach(() => {
    mem = memoryDriver();
    vault = new KvSecretVault(mem.driver);
  });

  it('keeps the raw key only in its own secret slot, never in the profile metadata', async () => {
    await vault.saveKey(
      profile('a', {
        isActive: true,
        discoveredTranslateModels: ['gemini-4-flash'],
        lastError: 'LL-AUTH-102',
      }),
    );

    expect(mem.store.get(secretKey('a'))).toBe('AIzaSyTEST_a');
    expect(mem.store.get(META)).not.toContain('AIzaSyTEST_a');
    const [listed] = await vault.listKeys();
    expect(listed).toMatchObject({
      apiKey: '[NATIVE_KEYSTORE]',
      discoveredTranslateModels: ['gemini-4-flash'],
      lastError: 'LL-AUTH-102',
    });
    await expect(vault.getActiveKey()).resolves.toMatchObject({ rawApiKey: 'AIzaSyTEST_a' });
  });

  it('leaves exactly one profile active when a new active key is saved', async () => {
    await vault.saveKey(profile('a', { isActive: true }));
    await vault.saveKey(profile('b', { isActive: true, updatedAt: 2000 }));

    const active = (await vault.listKeys()).filter((item) => item.isActive);
    expect(active.map((item) => item.id)).toEqual(['b']);
  });

  it('switches the active key and bumps the revision monotonically', async () => {
    await vault.saveKey(profile('a', { isActive: true }));
    await vault.saveKey(profile('b'));
    const before = await vault.getVaultRevision();

    await vault.setActiveKey('b');

    expect((await vault.getActiveKey())?.profile.id).toBe('b');
    expect(await vault.getVaultRevision()).toBeGreaterThan(before);
    await expect(vault.setActiveKey('missing')).rejects.toMatchObject({ code: 'LL-AUTH-101' });
  });

  it('promotes the most recently updated key when the active one is deleted', async () => {
    await vault.saveKey(profile('old', { updatedAt: 1000 }));
    await vault.saveKey(profile('newer', { updatedAt: 3000 }));
    await vault.saveKey(profile('current', { isActive: true, updatedAt: 2000 }));

    await vault.deleteKey('current');

    expect(mem.store.has(secretKey('current'))).toBe(false);
    expect((await vault.getActiveKey())?.profile.id).toBe('newer');
  });

  it('does nothing when deleting an unknown key', async () => {
    await vault.saveKey(profile('a', { isActive: true }));
    const before = await vault.getVaultRevision();

    await vault.deleteKey('missing');

    expect(await vault.getVaultRevision()).toBe(before);
    expect(await vault.listKeys()).toHaveLength(1);
  });

  it('import replaces the vault, drops stale secrets and keeps only the last active flag', async () => {
    await vault.saveKey(profile('stale', { isActive: true }));

    await vault.importRawKeys([
      { ...profile('x', { isActive: true }), rawApiKey: 'raw-x' },
      { ...profile('y', { isActive: true, updatedAt: 2000 }), rawApiKey: 'raw-y' },
    ]);

    expect(mem.store.has(secretKey('stale'))).toBe(false);
    const exported = await vault.exportRawKeys();
    expect(exported.map((item) => [item.id, item.rawApiKey, item.isActive])).toEqual([
      ['x', 'raw-x', false],
      ['y', 'raw-y', true],
    ]);
  });

  it('activates nothing when no imported key is flagged active', async () => {
    await vault.importRawKeys([{ ...profile('x'), rawApiKey: 'raw-x' }]);

    await expect(vault.getActiveKey()).resolves.toBeNull();
  });

  it.each([
    ['no metadata', undefined],
    ['non-array metadata', '{"id":"a"}'],
  ])('treats %s as an empty vault', async (_name, raw) => {
    if (raw !== undefined) {
      mem.store.set(META, raw);
    }
    await expect(vault.listKeys()).resolves.toEqual([]);
  });

  it('maps unreadable metadata to LL-AUTH-104', async () => {
    mem.store.set(META, '{not json');
    await expect(vault.listKeys()).rejects.toMatchObject({ code: 'LL-AUTH-104' });
  });

  it.each(['garbage', '-5'])('reads a corrupt revision "%s" as 0', async (raw) => {
    mem.store.set(REVISION, raw);
    await expect(vault.getVaultRevision()).resolves.toBe(0);
  });

  it('reports a profile whose secret vanished from the OS store as LL-AUTH-104', async () => {
    await vault.saveKey(profile('a', { isActive: true }));
    mem.store.delete(secretKey('a'));

    await expect(vault.getActiveKey()).rejects.toMatchObject({ code: 'LL-AUTH-104' });
    await expect(vault.exportRawKeys()).rejects.toMatchObject({ code: 'LL-AUTH-104' });
  });

  it('never surfaces the driver error text, which may quote the key', async () => {
    mem.failing.add('set');
    const failure = await vault.saveKey(profile('a')).catch((err: unknown) => err);

    expect(failure).toMatchObject({ code: 'LL-AUTH-104' });
    expect(JSON.stringify(failure)).not.toContain('AIzaSyTEST_LEAK');
  });

  it('keeps serving writes after one of them failed', async () => {
    mem.failing.add('set');
    await expect(vault.saveKey(profile('a'))).rejects.toMatchObject({ code: 'LL-AUTH-104' });

    mem.failing.clear();
    await vault.saveKey(profile('b'));

    expect((await vault.listKeys()).map((item) => item.id)).toEqual(['b']);
  });

  it('round-trips the local sync token and rejects any other slot', async () => {
    await vault.saveLocalSecret('sync_token', 'tok');
    await expect(vault.getLocalSecret('sync_token')).resolves.toBe('tok');
    await vault.deleteLocalSecret('sync_token');
    await expect(vault.getLocalSecret('sync_token')).resolves.toBeNull();

    const other = 'other' as 'sync_token';
    await expect(vault.saveLocalSecret(other, 'x')).rejects.toMatchObject({ code: 'LL-AUTH-104' });
    await expect(vault.getLocalSecret(other)).rejects.toMatchObject({ code: 'LL-AUTH-104' });
    await expect(vault.deleteLocalSecret(other)).rejects.toMatchObject({ code: 'LL-AUTH-104' });
  });

  it('maps sync-token driver failures to LL-AUTH-104', async () => {
    mem.failing.add('get').add('set').add('remove');

    await expect(vault.saveLocalSecret('sync_token', 'x')).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
    await expect(vault.getLocalSecret('sync_token')).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
    await expect(vault.deleteLocalSecret('sync_token')).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
    await expect(vault.getVaultRevision()).rejects.toMatchObject({ code: 'LL-AUTH-104' });
  });
});
