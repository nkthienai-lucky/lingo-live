import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import { createAppError } from '../../src/core/errors/AppError';
import type { DiscoveredModels, GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import type { CloudSyncAdapter, PlatformAdapters } from '../../src/core/storage/ports';
import type { PackManifest } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

const RAW_KEY = 'AIzaSyTEST_MOCK_KEY_SYNC_E2EE_1';

const MANIFEST: PackManifest = { version: 1, scenarios: [], exams: [] };

function makeDiscovered(): DiscoveredModels {
  return {
    liveModels: ['test-live'],
    evalModels: ['test-eval'],
    translateModels: ['test-translate'],
    recommendedLiveModel: 'test-live',
    recommendedEvalModel: 'test-eval',
    recommendedTranslateModel: 'test-translate',
  };
}

function makeAudio(): AudioEngineAdapter {
  return new Proxy({} as AudioEngineAdapter, {
    get: () => vi.fn(async () => undefined),
  });
}

async function createHarness(opts: { discover?: GeminiRestClient['discoverModels'] } = {}) {
  const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
  const keyStorage = new WebCryptoKeyVault(db);
  const cloudSync: CloudSyncAdapter = {
    syncDelta: vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 })),
    testConnection: vi.fn(async () => ({ ok: true })),
    getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
  };
  const adapters: PlatformAdapters = {
    target: 'web',
    audio: makeAudio(),
    localDb: db,
    keyStorage,
    cloudSync,
  };
  const packLoader = {
    loadManifest: vi.fn(async () => MANIFEST),
    loadScenarioPackFile: vi.fn(async () => []),
    loadExamPack: vi.fn(),
    loadImageAsBase64: vi.fn(),
    clearCache: vi.fn(),
  } as unknown as PackLoader;
  const restClient = {
    discoverModels: vi.fn(opts.discover ?? (async () => makeDiscovered())),
    evaluateJson: vi.fn(),
  } as unknown as GeminiRestClient;
  await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
  return { db, keyStorage, adapters };
}

function signInState() {
  useAppStore.setState({
    googleAuthStatus: 'signed_in',
    googleDbReady: true,
    googleUser: { id: 'g:1', email: 'a@b.c', name: 'A' },
  });
}

describe("E2EE API-key sync with the learner's own passphrase (BR-35, ADR-005 §4.2)", () => {
  const openDbs: IndexedDbAdapter[] = [];

  afterEach(() => {
    for (const db of openDbs.splice(0)) {
      db.close();
    }
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    useSessionStore.setState({ sessionState: 'Idle' });
  });

  it('is off by default and needs a signed-in session', async () => {
    const { db } = await createHarness();
    openDbs.push(db);
    expect(useAppStore.getState().settings.syncIncludeApiKeys).toBe(false);
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
    await expect(useAppStore.getState().startKeySync()).rejects.toMatchObject({
      code: 'LL-SYNC-801',
    });
  });

  it('offers "create" when the server holds no key envelope, then pushes a forced re-encryption', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    const sync = vi.mocked(adapters.cloudSync.syncDelta);

    await expect(useAppStore.getState().startKeySync()).resolves.toEqual({ mode: 'create' });

    sync.mockClear();
    await useAppStore.getState().enableKeySync('correct horse battery', 'create');
    expect(sync).toHaveBeenCalledWith({
      passphrase: 'correct horse battery',
      useSessionCookie: true,
      pushApiKeys: true,
      forceVaultPush: true,
    });
    expect(useAppStore.getState().keySyncUnlocked).toBe(true);
    expect(useAppStore.getState().settings.syncIncludeApiKeys).toBe(true);
  });

  it('rejects a short passphrase for create/migrate before touching the server', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    const sync = vi.mocked(adapters.cloudSync.syncDelta);
    sync.mockClear();
    await expect(useAppStore.getState().enableKeySync('short', 'create')).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });
    expect(sync).not.toHaveBeenCalled();
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
  });

  it('offers "enter" when an envelope exists that the old server key cannot open', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ vaultKey: 'v'.repeat(32) }) })),
    );
    const sync = vi.mocked(adapters.cloudSync.syncDelta);
    sync.mockImplementation(async (opts) => {
      if (opts?.passphrase !== undefined) {
        throw createAppError('LL-SYNC-804');
      }
      return { pushed: 0, pulled: 0, lwwConflicts: 0, vaultPendingPassphrase: true };
    });

    await expect(useAppStore.getState().startKeySync()).resolves.toEqual({ mode: 'enter' });
  });

  it('offers "migrate" when the old server-issued key still opens the envelope', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    const legacy = 'v'.repeat(32);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ vaultKey: legacy }) })),
    );
    const sync = vi.mocked(adapters.cloudSync.syncDelta);
    sync.mockImplementation(async (opts) =>
      opts?.passphrase === undefined
        ? { pushed: 0, pulled: 0, lwwConflicts: 0, vaultPendingPassphrase: true }
        : {
            pushed: 0,
            pulled: 0,
            lwwConflicts: 0,
            vaultPendingPassphrase: true,
            vaultPreview: [{ id: 'k1', label: 'Old main key' }],
          },
    );

    await expect(useAppStore.getState().startKeySync()).resolves.toEqual({
      mode: 'migrate',
      legacyPreview: [{ id: 'k1', label: 'Old main key' }],
    });
    // The old secret only PREVIEWS the envelope (dry run, no push): nothing is imported before the
    // learner confirms.
    expect(sync).toHaveBeenCalledWith({
      passphrase: legacy,
      useSessionCookie: true,
      pushApiKeys: false,
      vaultDryRun: true,
    });
  });

  it('a wrong passphrase stays locked, writes nothing and does not raise the global error banner', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    vi.mocked(adapters.cloudSync.syncDelta).mockRejectedValue(createAppError('LL-SYNC-804'));

    await expect(
      useAppStore.getState().enableKeySync('not the one i set', 'enter'),
    ).rejects.toMatchObject({ code: 'LL-SYNC-804' });
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
    expect(useAppStore.getState().settings.syncIncludeApiKeys).toBe(false);
    expect(useAppStore.getState().lastAppError).toBeNull();
  });

  it('uses the passphrase for later syncs and never persists it', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    await useAppStore.getState().enableKeySync('correct horse battery', 'create');
    const sync = vi.mocked(adapters.cloudSync.syncDelta);
    sync.mockClear();

    await useAppStore.getState().runCloudSync();
    expect(sync).toHaveBeenCalledWith({
      passphrase: 'correct horse battery',
      useSessionCookie: true,
      lenientVault: true,
    });

    const stored = JSON.stringify(await db.getSettings()) + JSON.stringify({ ...localStorage });
    expect(stored).not.toContain('correct horse battery');
    expect(JSON.stringify(useAppStore.getState().settings)).not.toContain('correct horse');
  });

  it('forgets the passphrase on sign-out and keeps the local keys', async () => {
    const { db, keyStorage } = await createHarness();
    openDbs.push(db);
    signInState();
    await useAppStore.getState().addAndTestApiKey('Main', RAW_KEY);
    await useAppStore.getState().enableKeySync('correct horse battery', 'create');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) })),
    );

    await useAppStore.getState().signOutGoogle();

    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
    expect(await keyStorage.listKeys()).toHaveLength(1);
  });

  it('disabling can overwrite the server copy and keeps the local keys', async () => {
    const { db, adapters, keyStorage } = await createHarness();
    openDbs.push(db);
    signInState();
    const remove = vi.fn(async () => undefined);
    adapters.cloudSync.removeRemoteVault = remove;
    await useAppStore.getState().addAndTestApiKey('Main', RAW_KEY);
    await useAppStore.getState().enableKeySync('correct horse battery', 'create');

    await useAppStore.getState().disableKeySync({ removeFromServer: true });

    expect(remove).toHaveBeenCalledWith({ useSessionCookie: true });
    expect(useAppStore.getState().keySyncUnlocked).toBe(false);
    expect(useAppStore.getState().settings.syncIncludeApiKeys).toBe(false);
    expect(await keyStorage.listKeys()).toHaveLength(1);
  });

  it('does not turn key sync off when the server copy could not be removed', async () => {
    const { db, adapters } = await createHarness();
    openDbs.push(db);
    signInState();
    adapters.cloudSync.removeRemoteVault = vi.fn(async () => {
      throw createAppError('LL-SYNC-802');
    });
    await useAppStore.getState().enableKeySync('correct horse battery', 'create');

    await expect(
      useAppStore.getState().disableKeySync({ removeFromServer: true }),
    ).rejects.toMatchObject({ code: 'LL-SYNC-802' });
    expect(useAppStore.getState().keySyncUnlocked).toBe(true);
    expect(useAppStore.getState().settings.syncIncludeApiKeys).toBe(true);
  });
});
