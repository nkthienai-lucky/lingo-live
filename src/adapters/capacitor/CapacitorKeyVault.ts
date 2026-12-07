import { KvSecretVault } from '../shared/KvSecretVault';
import {
  getDefaultLingoSecureStoragePlugin,
  type LingoSecureStoragePluginInterface,
} from './LingoSecureStoragePlugin';

export interface CapacitorKeyVaultOptions {
  plugin?: LingoSecureStoragePluginInterface;
}

/**
 * Native Android KeyStore / iOS Keychain implementation of `SecureKeyStorageAdapter`
 * (`FR-01`, `FR-19`, `TC-44`), isolating raw API keys & `SYNC_TOKEN` from SQLite.
 */
export class CapacitorKeyVault extends KvSecretVault {
  constructor(options: CapacitorKeyVaultOptions = {}) {
    const plugin = options.plugin ?? getDefaultLingoSecureStoragePlugin();
    super({
      async get(key) {
        const res = await plugin.get({ key });
        return res?.value ?? null;
      },
      async set(key, value) {
        await plugin.set({ key, value });
      },
      async remove(key) {
        await plugin.remove({ key });
      },
    });
  }
}
