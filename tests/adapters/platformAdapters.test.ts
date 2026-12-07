import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlatformAdapters } from '../../src/adapters/index';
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
    const adapters = await createPlatformAdapters();
    expect(adapters.target).toBe('web');

    vi.stubEnv('VITE_TARGET', 'capacitor');
    await expect(createPlatformAdapters()).rejects.toBeInstanceOf(LingoAppError);
  });

  it.each(['capacitor', 'tauri'] as const)(
    'throws standardized LingoAppError stub for %s until M3-B native build',
    async (nativeTarget) => {
      try {
        await createPlatformAdapters(nativeTarget);
        expect.unreachable(`Expected ${nativeTarget} target to throw`);
      } catch (err) {
        expect(err).toBeInstanceOf(LingoAppError);
        const appError = err as LingoAppError;
        expect(['LL-AUD-303', 'LL-DB-606']).toContain(appError.code);
        expect(appError.userMessageVi).toContain('Native adapters require M3 build');
        expect(appError.safeContext).toEqual({ target: nativeTarget });
      }
    },
  );

  it('throws standardized LingoAppError for unsupported target values', async () => {
    await expect(createPlatformAdapters('desktop-legacy' as PlatformTarget)).rejects.toBeInstanceOf(
      LingoAppError,
    );
  });
});
