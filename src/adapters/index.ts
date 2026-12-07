import { createAppError } from '../core/errors/AppError';
import type { PlatformAdapters, PlatformTarget } from '../core/storage/ports';

function resolveDefaultTarget(): PlatformTarget {
  const envTarget = import.meta.env?.VITE_TARGET;
  if (typeof envTarget === 'string' && envTarget.trim().length > 0) {
    return envTarget.trim() as PlatformTarget;
  }
  return 'web';
}

/**
 * Dynamically instantiates platform-specific adapters (`web`, `capacitor`, `tauri`) behind
 * `PlatformAdapters` so `src/core/`, `src/ui/`, and the Web entry bundle contain 0 native bytes.
 */
export async function createPlatformAdapters(target?: PlatformTarget): Promise<PlatformAdapters> {
  const resolvedTarget = target ?? resolveDefaultTarget();

  if (resolvedTarget === 'web') {
    const [
      { WebAudioEngine },
      { IndexedDbAdapter },
      { WebCryptoKeyVault },
      { WebCloudSyncAdapter },
    ] = await Promise.all([
      import('./web/WebAudioEngine'),
      import('./web/IndexedDbAdapter'),
      import('./web/WebCryptoKeyVault'),
      import('./web/CloudSyncAdapter'),
    ]);

    const audio = new WebAudioEngine();
    const localDb = new IndexedDbAdapter();
    const keyStorage = new WebCryptoKeyVault(localDb);
    const cloudSync = new WebCloudSyncAdapter({ localDb, keyVault: keyStorage });

    return {
      target: 'web',
      audio,
      localDb,
      keyStorage,
      cloudSync,
    };
  }

  if (resolvedTarget === 'capacitor' || resolvedTarget === 'tauri') {
    throw createAppError('LL-DB-606', {
      userMessageVi: `Native adapters require M3 build (target: ${resolvedTarget}).`,
      safeContext: { target: resolvedTarget },
    });
  }

  throw createAppError('LL-DB-606', {
    userMessageVi: 'Unsupported platform target.',
    safeContext: { target: String(resolvedTarget) },
  });
}
