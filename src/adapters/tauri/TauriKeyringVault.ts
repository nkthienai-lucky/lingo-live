import { KvSecretVault } from '../shared/KvSecretVault';

export type TauriInvokeFn = <T = unknown>(
  cmd: string,
  args?: Record<string, unknown>,
) => Promise<T>;

export interface TauriKeyringVaultOptions {
  invokeImpl?: TauriInvokeFn;
}

async function defaultTauriInvoke<T = unknown>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

/**
 * Tauri v2 OS Keyring implementation of `SecureKeyStorageAdapter` (`TC-46`) backed by
 * Rust `keyring` commands (`get_secret`, `set_secret`, `delete_secret`).
 */
export class TauriKeyringVault extends KvSecretVault {
  constructor(options: TauriKeyringVaultOptions = {}) {
    const invokeFn = options.invokeImpl ?? defaultTauriInvoke;
    super({
      async get(key) {
        const res = await invokeFn<string | null>('get_secret', { key });
        return res ?? null;
      },
      async set(key, value) {
        await invokeFn<void>('set_secret', { key, value });
      },
      async remove(key) {
        await invokeFn<void>('delete_secret', { key });
      },
    });
  }
}
