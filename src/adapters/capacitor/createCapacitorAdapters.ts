import type { PlatformAdapters } from '../../core/storage/ports';
import { WebCloudSyncAdapter } from '../web/CloudSyncAdapter';
import { CapacitorKeyVault } from './CapacitorKeyVault';
import { CapacitorSqliteAdapter } from './CapacitorSqliteAdapter';
import { NativeCapacitorAudioEngine } from './NativeCapacitorAudioEngine';

/**
 * Instantiates native Android/iOS Capacitor adapters reusing `WebCloudSyncAdapter`
 * backed by SQLite `sync_meta` storage (`allowRelativeEndpoint: false`).
 */
export function createCapacitorAdapters(): PlatformAdapters {
  const audio = new NativeCapacitorAudioEngine();
  const localDb = new CapacitorSqliteAdapter();
  const keyStorage = new CapacitorKeyVault();
  const cloudSync = new WebCloudSyncAdapter({
    localDb,
    keyVault: keyStorage,
    storage: localDb.createSyncMetaStorage(),
    allowRelativeEndpoint: false,
  });

  return {
    target: 'capacitor',
    audio,
    localDb,
    keyStorage,
    cloudSync,
  };
}
