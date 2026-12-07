import { afterEach, describe, expect, it, vi } from 'vitest';
import { CapacitorKeyVault } from '../../src/adapters/capacitor/CapacitorKeyVault';
import { CapacitorSqliteAdapter } from '../../src/adapters/capacitor/CapacitorSqliteAdapter';
import { NativeCapacitorAudioEngine } from '../../src/adapters/capacitor/NativeCapacitorAudioEngine';
import { createPlatformAdapters } from '../../src/adapters/index';
import { TauriHotkeyAdapter } from '../../src/adapters/tauri/TauriHotkeyAdapter';
import { TauriKeyringVault } from '../../src/adapters/tauri/TauriKeyringVault';
import { WebCloudSyncAdapter } from '../../src/adapters/web/CloudSyncAdapter';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebAudioEngine } from '../../src/adapters/web/WebAudioEngine';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import { LingoAppError } from '../../src/core/errors/AppError';
import type { PlatformTarget } from '../../src/core/storage/ports';

describe('createPlatformAdapters', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('wires WebAudioEngine, IndexedDbAdapter, WebCryptoKeyVault, and WebCloudSyncAdapter for web target', async () => {
    const adapters = await createPlatformAdapters('web');

    expect(adapters.target).toBe('web');
    expect(adapters.audio).toBeInstanceOf(WebAudioEngine);
    expect(adapters.localDb).toBeInstanceOf(IndexedDbAdapter);
    expect(adapters.keyStorage).toBeInstanceOf(WebCryptoKeyVault);
    expect(adapters.cloudSync).toBeInstanceOf(WebCloudSyncAdapter);
    expect(adapters.hotkey).toBeUndefined();
  });

  it('defaults to web target when target and VITE_TARGET are omitted', async () => {
    vi.stubEnv('VITE_TARGET', '');
    const adapters = await createPlatformAdapters();

    expect(adapters.target).toBe('web');
    expect(adapters.audio).toBeInstanceOf(WebAudioEngine);
    expect(adapters.localDb).toBeInstanceOf(IndexedDbAdapter);
    expect(adapters.keyStorage).toBeInstanceOf(WebCryptoKeyVault);
    expect(adapters.cloudSync).toBeInstanceOf(WebCloudSyncAdapter);
  });

  it('reads VITE_TARGET when explicit target argument is omitted', async () => {
    vi.stubEnv('VITE_TARGET', 'web');
    const webAdapters = await createPlatformAdapters();
    expect(webAdapters.target).toBe('web');

    vi.stubEnv('VITE_TARGET', 'capacitor');
    const capAdapters = await createPlatformAdapters();
    expect(capAdapters.target).toBe('capacitor');

    vi.stubEnv('VITE_TARGET', 'tauri');
    const tauriAdapters = await createPlatformAdapters();
    expect(tauriAdapters.target).toBe('tauri');
  });

  it('wires NativeCapacitorAudioEngine, CapacitorSqliteAdapter, and CapacitorKeyVault for capacitor target', async () => {
    const adapters = await createPlatformAdapters('capacitor');

    expect(adapters.target).toBe('capacitor');
    expect(adapters.audio).toBeInstanceOf(NativeCapacitorAudioEngine);
    expect(adapters.localDb).toBeInstanceOf(CapacitorSqliteAdapter);
    expect(adapters.keyStorage).toBeInstanceOf(CapacitorKeyVault);
    expect(adapters.cloudSync).toBeInstanceOf(WebCloudSyncAdapter);
    expect(adapters.hotkey).toBeUndefined();
  });

  it('wires WebAudioEngine, IndexedDbAdapter, TauriKeyringVault, and TauriHotkeyAdapter for tauri target', async () => {
    const adapters = await createPlatformAdapters('tauri');

    expect(adapters.target).toBe('tauri');
    expect(adapters.audio).toBeInstanceOf(WebAudioEngine);
    expect(adapters.localDb).toBeInstanceOf(IndexedDbAdapter);
    expect(adapters.keyStorage).toBeInstanceOf(TauriKeyringVault);
    expect(adapters.cloudSync).toBeInstanceOf(WebCloudSyncAdapter);
    expect(adapters.hotkey).toBeInstanceOf(TauriHotkeyAdapter);
  });

  it('throws standardized LingoAppError for unsupported target values', async () => {
    await expect(createPlatformAdapters('desktop-legacy' as PlatformTarget)).rejects.toBeInstanceOf(
      LingoAppError,
    );
  });
});
