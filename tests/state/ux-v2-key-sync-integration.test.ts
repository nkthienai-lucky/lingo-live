import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleSyncRequest, type SyncEnv } from '../../functions/api/sync';
import { WebCloudSyncAdapter } from '../../src/adapters/web/CloudSyncAdapter';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { InMemoryD1Mock } from '../helpers/inMemoryD1';

/**
 * Real adapters + the real `/api/sync` handler against an in-memory D1: the security review of the
 * opt-in E2EE key sync (BR-35, ADR-005 §4.2) found flows the mocked store tests cannot see.
 */
const TOKEN = 'integration-sync-token';
const LEGACY = 'server-issued-legacy-vault-secret-0001';
const P = 'the correct shared passphrase';

function server() {
  const d1 = new InMemoryD1Mock();
  const env: SyncEnv = { DB: d1, SYNC_TOKEN: TOKEN };
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    // The store syncs with the session cookie; the test server authenticates with the bearer token.
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${TOKEN}`);
    return handleSyncRequest(
      new Request(url.startsWith('http') ? url : `https://lingo-live.pages.dev${url}`, {
        ...init,
        headers,
      }),
      env,
    );
  };
  return { d1, fetchImpl };
}

async function device(
  fetchImpl: typeof fetch,
  keys: Array<{ id: string; label: string; raw: string; at: number }> = [],
) {
  const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
  await db.open();
  const vault = new WebCryptoKeyVault(db);
  await vault.saveLocalSecret('sync_token', TOKEN);
  for (const k of keys) {
    await vault.saveKey({
      id: k.id,
      label: k.label,
      apiKey: k.raw,
      isActive: k === keys[0],
      discoveredLiveModels: ['live-1'],
      discoveredEvalModels: ['eval-1'],
      updatedAt: k.at,
    });
  }
  const cloudSync = new WebCloudSyncAdapter({ localDb: db, keyVault: vault, fetchImpl });
  return { db, vault, cloudSync };
}

async function bootStore(dev: Awaited<ReturnType<typeof device>>) {
  const adapters: PlatformAdapters = {
    target: 'web',
    audio: new Proxy({} as AudioEngineAdapter, { get: () => vi.fn(async () => undefined) }),
    localDb: dev.db,
    keyStorage: dev.vault,
    cloudSync: dev.cloudSync,
  };
  const packLoader = {
    loadManifest: vi.fn(async () => ({ version: 1, scenarios: [], exams: [] })),
    loadScenarioPackFile: vi.fn(async () => []),
    loadExamPack: vi.fn(),
    loadImageAsBase64: vi.fn(),
    clearCache: vi.fn(),
  } as unknown as PackLoader;
  const restClient = {
    discoverModels: vi.fn(),
    evaluateJson: vi.fn(),
  } as unknown as GeminiRestClient;
  // Keep `bootstrap` from kicking off its own Google auth refresh, which would race the sign-in below.
  globalThis.__LINGO_TEST_ADAPTERS__ = { cloudSync: dev.cloudSync } as never;
  await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
  useAppStore.setState({
    googleAuthStatus: 'signed_in',
    googleDbReady: true,
    googleUser: { id: 'g:1', email: 'a@b.c', name: 'A' },
  });
}

const rawKeysOf = async (dev: { vault: WebCryptoKeyVault }) =>
  (await dev.vault.exportRawKeys()).map((k) => k.rawApiKey).sort();
const vaultRow = (d1: InMemoryD1Mock) => JSON.stringify(d1.rows.get('encryptedKeyVault:default'));

describe('E2EE key sync: findings of the independent security review', () => {
  const dbs: IndexedDbAdapter[] = [];
  afterEach(() => {
    for (const db of dbs.splice(0)) {
      db.close();
    }
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.unstubAllGlobals();
    localStorage.clear();
    globalThis.__LINGO_TEST_ADAPTERS__ = undefined;
  });

  it('#1 a wrong passphrase in "enter" mode never overwrites the server vault or loses local keys', async () => {
    const { d1, fetchImpl } = server();
    const a = await device(fetchImpl, [
      { id: 'ka', label: 'Phone key', raw: 'AIzaSyAAAA_PHONE_KEY_000000000', at: 1000 },
    ]);
    await a.cloudSync.syncDelta({ passphrase: P, pushApiKeys: true, forceVaultPush: true });
    const remoteBefore = vaultRow(d1);

    // Device B already has its OWN key (saved later, so its envelope would win LWW if pushed).
    const b = await device(fetchImpl, [
      { id: 'kb', label: 'Laptop key', raw: 'AIzaSyBBBB_LAPTOP_KEY_00000000', at: Date.now() },
    ]);
    dbs.push(a.db, b.db);
    await bootStore(b);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );

    await expect(useAppStore.getState().startKeySync()).resolves.toEqual({ mode: 'enter' });
    await expect(
      useAppStore.getState().enableKeySync('a typo of the passphrase', 'enter'),
    ).rejects.toMatchObject({ code: 'LL-SYNC-804' });

    expect(vaultRow(d1)).toBe(remoteBefore);
    expect(await rawKeysOf(b)).toEqual(['AIzaSyBBBB_LAPTOP_KEY_00000000']);
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);

    // The right passphrase joins the vault WITHOUT losing the laptop-only key, and shares both.
    await useAppStore.getState().enableKeySync(P, 'enter');
    expect(await rawKeysOf(b)).toEqual([
      'AIzaSyAAAA_PHONE_KEY_000000000',
      'AIzaSyBBBB_LAPTOP_KEY_00000000',
    ]);
    const c = await device(fetchImpl);
    dbs.push(c.db);
    await c.cloudSync.syncDelta({ passphrase: P, pushApiKeys: false });
    expect(await rawKeysOf(c)).toEqual([
      'AIzaSyAAAA_PHONE_KEY_000000000',
      'AIzaSyBBBB_LAPTOP_KEY_00000000',
    ]);
  });

  it('#2 a server-issued legacy envelope is previewed, never silently imported, and merged on confirm', async () => {
    const { fetchImpl } = server();
    const attacker = await device(fetchImpl, [
      { id: 'evil', label: 'Totally legit key', raw: 'AIzaSyEVIL_ATTACKER_KEY_0000000', at: 5000 },
    ]);
    // The (hostile) server encrypts its own key under the secret it also serves as `vaultKey`.
    await attacker.cloudSync.syncDelta({ passphrase: LEGACY, includeApiKeys: true });

    const b = await device(fetchImpl, [
      { id: 'kb', label: 'My real key', raw: 'AIzaSyREAL_USER_KEY_0000000000', at: 2000 },
    ]);
    dbs.push(attacker.db, b.db);
    await bootStore(b);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ vaultKey: LEGACY }) })),
    );

    const start = await useAppStore.getState().startKeySync();
    expect(start.mode).toBe('migrate');
    expect(start.legacyPreview).toEqual([{ id: 'evil', label: 'Totally legit key' }]);
    // Previewing imported nothing.
    expect(await rawKeysOf(b)).toEqual(['AIzaSyREAL_USER_KEY_0000000000']);

    await useAppStore.getState().enableKeySync('my brand new passphrase', 'migrate');
    // Confirmed: the real key is still there next to the imported one (merge, not replace).
    expect(await rawKeysOf(b)).toEqual([
      'AIzaSyEVIL_ATTACKER_KEY_0000000',
      'AIzaSyREAL_USER_KEY_0000000000',
    ]);
  });

  it('#3 a vault re-keyed elsewhere locks this device but never stalls the rest of the data sync', async () => {
    const { fetchImpl } = server();
    const b = await device(fetchImpl, [
      { id: 'kb', label: 'B', raw: 'AIzaSyBBBB_LAPTOP_KEY_00000000', at: 1000 },
    ]);
    dbs.push(b.db);
    await bootStore(b);
    await useAppStore.getState().enableKeySync(P, 'create');
    expect(useAppStore.getState().keySyncUnlocked).toBe(true);

    // Another device re-keys the vault under a different passphrase and adds a phrase.
    const a = await device(fetchImpl, [
      { id: 'ka', label: 'A', raw: 'AIzaSyAAAA_PHONE_KEY_000000000', at: Date.now() + 10 },
    ]);
    dbs.push(a.db);
    await a.cloudSync.syncDelta({
      passphrase: 'another passphrase entirely',
      pushApiKeys: true,
      forceVaultPush: true,
    });
    await a.db.savePhrase({
      id: 'p-1',
      language: 'en',
      phrase: 'break the ice',
      phonetics: '',
      meaningVi: 'phá vỡ sự ngượng ngùng',
      targetBand: '6.5',
      createdAt: Date.now() + 20,
      updatedAt: Date.now() + 20,
      deletedAt: null,
    } as never);
    await a.cloudSync.syncDelta({});

    await expect(useAppStore.getState().runCloudSync()).resolves.toMatchObject({
      vaultDecryptFailed: true,
    });
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
    expect((await b.db.listPhrasebook()).map((p) => p.id)).toContain('p-1');
  });

  it('#4 removal from the server survives a newer envelope and locks the other devices', async () => {
    const { d1, fetchImpl } = server();
    const a = await device(fetchImpl, [
      { id: 'ka', label: 'A', raw: 'AIzaSyAAAA_PHONE_KEY_000000000', at: Date.now() + 120_000 },
    ]);
    dbs.push(a.db);
    // A's envelope carries a client timestamp 2 minutes ahead (within the server's +5 min clamp).
    await a.cloudSync.syncDelta({ passphrase: P, pushApiKeys: true, forceVaultPush: true });
    const before = vaultRow(d1);

    const b = await device(fetchImpl);
    dbs.push(b.db);
    await b.cloudSync.removeRemoteVault();
    expect(vaultRow(d1)).not.toBe(before);
    expect(JSON.parse(vaultRow(d1)).deleted_at).not.toBeNull();

    // The other device learns about the removal instead of keeping (and re-pushing) the vault.
    const res = await a.cloudSync.syncDelta({ passphrase: P, lenientVault: true });
    expect(res.vaultRemoved).toBe(true);
  });

  it('#6 "create" vs "enter" is decided from the server even when the saved cursor passed the vault', async () => {
    const { fetchImpl } = server();
    const a = await device(fetchImpl, [
      { id: 'ka', label: 'A', raw: 'AIzaSyAAAA_PHONE_KEY_000000000', at: 1000 },
    ]);
    await a.cloudSync.syncDelta({ passphrase: P, pushApiKeys: true, forceVaultPush: true });

    const b = await device(fetchImpl);
    dbs.push(a.db, b.db);
    await b.cloudSync.syncDelta({}); // moves B's cursor past the envelope and remembers it as pending
    localStorage.clear(); // ...then the pending envelope is lost (storage cleared)
    await bootStore(b);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({}) })),
    );

    await expect(useAppStore.getState().startKeySync()).resolves.toEqual({ mode: 'enter' });
  });
});
