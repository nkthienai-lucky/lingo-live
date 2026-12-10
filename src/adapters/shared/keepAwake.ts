/** Result of asking the platform to keep the screen on (`UX-XC-41`). */
export type KeepAwakeResult =
  | {
      status: 'granted';
      release: () => Promise<void>;
      /** Calls `cb` when the platform drops the lock by itself (battery saver, OS). */
      onReleased?: (cb: () => void) => void;
    }
  | { status: 'denied' }
  | { status: 'unsupported' };

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/**
 * Keeps the screen awake while a session is live. Capacitor builds use the native keep-awake
 * plugin (dynamic import, never in the web entry); web/desktop use the Screen Wake Lock API.
 * `denied` means the platform refused (battery saver, permission policy); `unsupported` is silent.
 */
export async function acquireKeepAwake(): Promise<KeepAwakeResult> {
  if (import.meta.env?.VITE_TARGET === 'capacitor') {
    try {
      const { KeepAwake } = await import('@capacitor-community/keep-awake');
      await KeepAwake.keepAwake();
      return {
        status: 'granted',
        release: async () => {
          try {
            await KeepAwake.allowSleep();
          } catch {
            // Best effort: the OS releases the flag when the app is backgrounded.
          }
        },
      };
    } catch {
      return { status: 'denied' };
    }
  }
  const wakeLock =
    typeof navigator === 'undefined'
      ? undefined
      : (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<unknown> } })
          .wakeLock;
  if (!wakeLock || typeof wakeLock.request !== 'function') {
    return { status: 'unsupported' };
  }
  try {
    const sentinel = (await wakeLock.request('screen')) as WakeLockSentinelLike & {
      addEventListener?: (type: 'release', cb: () => void) => void;
    };
    return {
      status: 'granted',
      onReleased: (cb) => sentinel.addEventListener?.('release', cb),
      release: async () => {
        try {
          await sentinel.release();
        } catch {
          // Already released by the browser (tab hidden).
        }
      },
    };
  } catch {
    return { status: 'denied' };
  }
}
