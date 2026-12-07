import { registerPlugin } from '@capacitor/core';

/**
 * Native Capacitor 7 secure key/secret vault bridge backed by Android KeyStore (AES-GCM)
 * and iOS Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`).
 */
export interface LingoSecureStoragePluginInterface {
  set(options: { key: string; value: string }): Promise<void>;
  get(options: { key: string }): Promise<{ value: string | null }>;
  remove(options: { key: string }): Promise<void>;
  keys(): Promise<{ keys: string[] }>;
}

let cachedPlugin: LingoSecureStoragePluginInterface | null = null;

/** Lazily retrieves the registered `LingoSecureStorage` Capacitor plugin proxy. */
export function getDefaultLingoSecureStoragePlugin(): LingoSecureStoragePluginInterface {
  if (!cachedPlugin) {
    cachedPlugin = registerPlugin<LingoSecureStoragePluginInterface>('LingoSecureStorage');
  }
  return cachedPlugin;
}
