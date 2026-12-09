import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import type { DiscoveredModels, GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import type { CloudSyncAdapter, PlatformAdapters } from '../../src/core/storage/ports';
import type { PackManifest } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

const RAW_KEY = 'AIzaSyTEST_MOCK_KEY_SETTINGS_STORE_1';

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

describe('UX v2 Settings store contract (WP-2.4)', () => {
  const openDbs: IndexedDbAdapter[] = [];

  afterEach(() => {
    for (const db of openDbs.splice(0)) {
      db.close();
    }
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps form-handled key errors out of the global lastAppError (UX-NAV-13)', async () => {
    const { db } = await createHarness({
      discover: async () => {
        throw new Error('401');
      },
    });
    openDbs.push(db);

    await expect(useAppStore.getState().addAndTestApiKey('Bad', RAW_KEY)).rejects.toMatchObject({
      code: 'LL-AUTH-102',
    });
    await expect(useAppStore.getState().addAndTestApiKey('Empty', '   ')).rejects.toMatchObject({
      code: 'LL-AUTH-101',
    });

    expect(useAppStore.getState().lastAppError).toBeNull();
  });

  it('signOutGoogle keeps the API keys stored on this device', async () => {
    const { db, keyStorage } = await createHarness();
    openDbs.push(db);
    await useAppStore.getState().addAndTestApiKey('Main', RAW_KEY);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) })),
    );

    await useAppStore.getState().signOutGoogle();

    expect(await keyStorage.listKeys()).toHaveLength(1);
    expect(useAppStore.getState().apiKeys).toHaveLength(1);
    expect(useAppStore.getState().googleKeySyncActive).toBe(false);
  });

  it('eraseAllLocalData is blocked while a session is running (BR-31) and touches nothing', async () => {
    const { db, keyStorage } = await createHarness();
    openDbs.push(db);
    await useAppStore.getState().addAndTestApiKey('Main', RAW_KEY);
    const erase = vi.spyOn(db, 'eraseAllData');
    useSessionStore.setState({ sessionState: 'Ready' });

    await expect(useAppStore.getState().eraseAllLocalData()).resolves.toBe(false);

    expect(erase).not.toHaveBeenCalled();
    expect(await keyStorage.listKeys()).toHaveLength(1);
  });

  it.each(['Idle', 'Debrief'] as const)(
    'eraseAllLocalData wipes keys and data when SessionState is %s',
    async (state) => {
      const { db, keyStorage } = await createHarness();
      openDbs.push(db);
      await useAppStore.getState().addAndTestApiKey('Main', RAW_KEY);
      await db.savePhrase({
        id: 'p1',
        language: 'en',
        phrase: 'hello',
        meaningVi: 'xin chào',
        targetBand: 'B1',
        createdAt: 1,
        updatedAt: 1,
      });
      await useAppStore.getState().bootstrap(useAppStore.getState().adapters!);
      expect(useAppStore.getState().phrasebook).toHaveLength(1);
      useSessionStore.setState({ sessionState: state });
      localStorage.setItem('lingo_live_last_backup_at', '123');
      // Push watermark + a vault envelope still waiting for the passphrase (CloudSyncAdapter).
      localStorage.setItem(
        'lingo_live_last_pushed_at',
        JSON.stringify({
          '/api/sync': {
            lastPushedClientAt: 9,
            lastVaultPushedAt: 9,
            pendingVaultEnvelope: { payloadJson: '{"cipher":"x"}', updatedAt: 9 },
          },
        }),
      );
      const resetLocalState = vi.fn();
      useAppStore.getState().adapters!.cloudSync.resetLocalState = resetLocalState;

      await expect(useAppStore.getState().eraseAllLocalData()).resolves.toBe(true);

      expect(await keyStorage.listKeys()).toHaveLength(0);
      expect(await db.listPhrasebook()).toHaveLength(0);
      expect(useAppStore.getState().apiKeys).toHaveLength(0);
      expect(useAppStore.getState().phrasebook).toHaveLength(0);
      expect(useAppStore.getState().activeKeyId).toBeNull();
      expect(useSessionStore.getState().sessionState).toBe('Idle');
      expect(localStorage.getItem('lingo_live_last_backup_at')).toBeNull();
      expect(localStorage.getItem('lingo_live_last_pushed_at')).toBeNull();
      expect(resetLocalState).toHaveBeenCalledTimes(1);
    },
  );

  it('sets googleKeySyncActive only when the account vault key was actually obtained', async () => {
    const respond = (vaultOk: boolean) =>
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/me')) {
          return {
            ok: true,
            json: async () => ({
              configured: true,
              dbReady: true,
              authenticated: true,
              user: { id: 'g:1', email: 'a@b.c', name: 'A' },
            }),
          };
        }
        if (url.includes('/api/auth/vault-key')) {
          return vaultOk
            ? { ok: true, json: async () => ({ vaultKey: 'v'.repeat(32) }) }
            : { ok: false, json: async () => ({}) };
        }
        return { ok: true, json: async () => ({}) };
      });

    vi.stubGlobal('fetch', respond(false));
    const first = await createHarness();
    openDbs.push(first.db);
    await useAppStore.getState().refreshGoogleAuth();
    await vi.waitFor(() => expect(useAppStore.getState().googleAuthStatus).toBe('signed_in'));
    expect(useAppStore.getState().googleKeySyncActive).toBe(false);

    resetAppStoreForTesting();
    vi.stubGlobal('fetch', respond(true));
    const second = await createHarness();
    openDbs.push(second.db);
    await useAppStore.getState().refreshGoogleAuth();
    await vi.waitFor(() => expect(useAppStore.getState().googleKeySyncActive).toBe(true));
  });
});
