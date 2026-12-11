/**
 * UX-1.5 (`WP-1.5a1`, `SPEC-UX-VIS-01` §5.1 D9): light is the default theme. A `'system'` value
 * stored by an older build is almost always the old default, so it moves to `'light'` exactly once
 * (flag in localStorage) with a single toast; an explicit `'dark'` and a later `'system'` choice stay.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import { cloneDefaultSettings } from '../../src/core/storage/settingsSync';
import type { CloudSyncAdapter, PlatformAdapters } from '../../src/core/storage/ports';
import type { AppTheme } from '../../src/state/appStore';
import {
  THEME_DEFAULT_MIGRATION_KEY,
  resetAppStoreForTesting,
  useAppStore,
} from '../../src/state/appStore';
import { resetToastStoreForTesting, useToastStore } from '../../src/state/toastStore';
import { t } from '../../src/locales';

function makeAdapters(db: IndexedDbAdapter): PlatformAdapters {
  const cloudSync: CloudSyncAdapter = {
    syncDelta: vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 })),
    testConnection: vi.fn(async () => ({ ok: true })),
    getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
  };
  return {
    target: 'web',
    audio: new Proxy({} as AudioEngineAdapter, { get: () => vi.fn(async () => undefined) }),
    localDb: db,
    keyStorage: new WebCryptoKeyVault(db),
    cloudSync,
  };
}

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

/** Waits for the fire-and-forget settings write `setTheme` starts. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function boot(db: IndexedDbAdapter): Promise<void> {
  await useAppStore.getState().bootstrap(makeAdapters(db), { packLoader, restClient });
  await flush();
}

/** A database written by an older build, with `theme` already saved. */
async function seededDb(theme: AppTheme): Promise<IndexedDbAdapter> {
  const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
  await db.open();
  await db.saveSettings({ ...cloneDefaultSettings(), theme, updatedAt: 1 });
  return db;
}

const themeToasts = () =>
  useToastStore
    .getState()
    .toasts.filter((toast) => toast.message === t('uxShell.themeDefaultLight'));

describe('UX-1.5 light default theme and one-time system → light migration', () => {
  const openDbs: IndexedDbAdapter[] = [];

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    for (const db of openDbs.splice(0)) db.close();
    resetAppStoreForTesting();
    resetToastStoreForTesting();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('defaults new installs to light', async () => {
    expect(useAppStore.getState().settings.theme).toBe('light');
    expect(useAppStore.getState().theme).toBe('light');
    expect(cloneDefaultSettings().theme).toBe('light');

    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    openDbs.push(db);
    await boot(db);
    expect(useAppStore.getState().theme).toBe('light');
    expect(useAppStore.getState().settings.theme).toBe('light');
    expect(themeToasts()).toHaveLength(0);
  });

  it('migrates a stored system theme to light exactly once and enqueues one toast', async () => {
    const db = await seededDb('system');
    openDbs.push(db);

    await boot(db);
    expect(useAppStore.getState().theme).toBe('light');
    expect(useAppStore.getState().settings.theme).toBe('light');
    expect((await db.getSettings()).theme).toBe('light');
    expect(window.localStorage.getItem(THEME_DEFAULT_MIGRATION_KEY)).toBe('1');
    expect(themeToasts()).toHaveLength(1);
    expect(t('uxShell.themeDefaultLight')).toBe(
      'Giao diện mới mặc định sáng — đổi trong Cài đặt › Giao diện',
    );

    await boot(db);
    expect(themeToasts()).toHaveLength(1);
  });

  it('keeps an explicit dark theme', async () => {
    const db = await seededDb('dark');
    openDbs.push(db);

    await boot(db);
    expect(useAppStore.getState().theme).toBe('dark');
    expect((await db.getSettings()).theme).toBe('dark');
    expect(themeToasts()).toHaveLength(0);
  });

  it('respects system chosen again after migration', async () => {
    window.localStorage.setItem(THEME_DEFAULT_MIGRATION_KEY, '1');
    const db = await seededDb('system');
    openDbs.push(db);

    await boot(db);
    expect(useAppStore.getState().theme).toBe('system');
    expect(themeToasts()).toHaveLength(0);
  });

  it('marks a fresh install as migrated so a later system choice is kept', async () => {
    const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    openDbs.push(db);
    await boot(db);
    expect(window.localStorage.getItem(THEME_DEFAULT_MIGRATION_KEY)).toBe('1');

    useAppStore.getState().setTheme('system');
    await flush();
    resetAppStoreForTesting();
    await boot(db);
    expect(useAppStore.getState().theme).toBe('system');
    expect(themeToasts()).toHaveLength(0);
  });

  it('skips the migration when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const db = await seededDb('system');
    openDbs.push(db);

    await expect(boot(db)).resolves.toBeUndefined();
    expect(useAppStore.getState().theme).toBe('system');
    expect(themeToasts()).toHaveLength(0);
  });
});
