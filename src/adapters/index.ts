import { createAppError } from '../core/errors/AppError';
import errCopy from '../locales/vi/err.json';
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
 * `PlatformAdapters` while constant-folding `import.meta.env.VITE_TARGET` so Web builds
 * contain 0 bytes of `@capacitor/*` or `@tauri-apps/*`.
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

  if (
    resolvedTarget === 'capacitor' &&
    import.meta.env?.VITE_TARGET !== 'web' &&
    import.meta.env?.VITE_TARGET !== 'tauri'
  ) {
    const { createCapacitorAdapters } = await import('./capacitor/createCapacitorAdapters');
    return createCapacitorAdapters();
  }

  if (
    resolvedTarget === 'tauri' &&
    import.meta.env?.VITE_TARGET !== 'web' &&
    import.meta.env?.VITE_TARGET !== 'capacitor'
  ) {
    const { createTauriAdapters } = await import('./tauri/createTauriAdapters');
    return createTauriAdapters();
  }

  throw createAppError('LL-DB-606', {
    messageKey: 'err.platform.unsupported_target',
    userMessageVi: errCopy.platform.unsupported_target,
    safeContext: { target: String(resolvedTarget) },
  });
}
