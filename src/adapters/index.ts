import { createAppError } from '../core/errors/AppError';
import type { PlatformAdapters, PlatformTarget } from '../core/storage/ports';
import { WebCloudSyncAdapter } from './web/CloudSyncAdapter';
import { IndexedDbAdapter } from './web/IndexedDbAdapter';
import { WebAudioEngine } from './web/WebAudioEngine';
import { WebCryptoKeyVault } from './web/WebCryptoKeyVault';

function resolveDefaultTarget(): PlatformTarget {
  const envTarget = import.meta.env?.VITE_TARGET;
  if (typeof envTarget === 'string' && envTarget.trim().length > 0) {
    return envTarget.trim() as PlatformTarget;
  }
  return 'web';
}

/**
 * Instantiates platform-specific adapters (`web`, `capacitor`, `tauri`) behind `PlatformAdapters`
 * so `src/core/` and `src/ui/` remain decoupled from browser or native SDKs.
 */
export function createPlatformAdapters(target?: PlatformTarget): PlatformAdapters {
  const resolvedTarget = target ?? resolveDefaultTarget();

  if (resolvedTarget === 'web') {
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
