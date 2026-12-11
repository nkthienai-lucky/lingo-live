import type { PlatformAdapters } from '../core/storage/ports';

/**
 * Browser-side keys owned by the app (not in IndexedDB/SQLite): backup stamp, warm-up cache, word
 * lookups, sync watermarks. Deliberately kept: `lingo.theme.v1` (a display preference the boot script
 * reads before React; it carries no learner data), `lingo.themeDefaultLight.v1` (the one-time UX-1.5
 * light-default migration flag, so its toast never repeats) and `sessionStorage` PWA-banner
 * postponement.
 */
const LOCAL_STORAGE_KEYS = [
  'lingo_live_last_backup_at',
  'lingo_live_catalog_warmup_v1',
  'lingo.wordLookupCache.v1',
  // Push watermarks and a vault envelope still waiting for its passphrase (`CloudSyncAdapter`).
  'lingo_live_last_pushed_at',
] as const;

/**
 * Deletes every API key, the local database contents and app-owned `localStorage` entries
 * ("Xóa toàn bộ dữ liệu", `UX-NAV-47`). Lazy-loaded; the caller enforces `BR-31` and signs out first.
 */
export async function wipeLocalData(adapters: PlatformAdapters): Promise<void> {
  const { keyStorage, localDb } = adapters;
  if (!localDb.eraseAllData) {
    // Checked first: nothing may be deleted when the wipe cannot complete.
    throw new Error('erase_all_unsupported');
  }
  for (const key of await keyStorage.listKeys()) {
    await keyStorage.deleteKey(key.id);
  }
  await keyStorage.deleteLocalSecret('sync_token');
  await localDb.eraseAllData();
  adapters.cloudSync.resetLocalState?.();
  for (const key of LOCAL_STORAGE_KEYS) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Storage may be unavailable (private mode); the database is already wiped.
    }
  }
}
