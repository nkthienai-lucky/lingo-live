import type { PlatformAdapters } from '../../core/storage/ports';
import { WebCloudSyncAdapter } from '../web/CloudSyncAdapter';
import { IndexedDbAdapter } from '../web/IndexedDbAdapter';
import { WebAudioEngine } from '../web/WebAudioEngine';
import { TauriHotkeyAdapter } from './TauriHotkeyAdapter';
import { TauriKeyringVault } from './TauriKeyringVault';

/**
 * Instantiates Tauri v2 Desktop adapters reusing `WebAudioEngine` & `IndexedDbAdapter`
 * alongside OS Keyring (`TauriKeyringVault`), `TauriHotkeyAdapter`, and `WebCloudSyncAdapter`.
 */
export function createTauriAdapters(): PlatformAdapters {
  const audio = new WebAudioEngine();
  const localDb = new IndexedDbAdapter();
  const keyStorage = new TauriKeyringVault();
  const cloudSync = new WebCloudSyncAdapter({
    localDb,
    keyVault: keyStorage,
    allowRelativeEndpoint: false,
  });
  const hotkey = new TauriHotkeyAdapter();

  return {
    target: 'tauri',
    audio,
    localDb,
    keyStorage,
    cloudSync,
    hotkey,
  };
}
