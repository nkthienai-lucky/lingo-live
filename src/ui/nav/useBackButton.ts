import { useEffect, useRef } from 'react';
import type { NativeBack } from './capacitorBack';

export type NativeBackLoader = () => Promise<NativeBack> | null;

/**
 * The only place the native Back plugin is reached. `VITE_TARGET` is constant-folded by Vite, so a
 * web build drops the `import()` (and the native plugin chunk) entirely (`ADR-001`).
 */
export const loadNativeBack: NativeBackLoader = () =>
  import.meta.env?.VITE_TARGET === 'capacitor'
    ? import('./capacitorBack').then((mod) => mod.nativeBack)
    : null;

/**
 * Registers the Android hardware Back listener when running natively; a no-op on web/PWA, where
 * `popstate` (see `NavHistory`) covers Back. `loader` is injectable for tests.
 */
export function useBackButton(
  onBack: (canGoBack: boolean, exitApp: () => void) => void,
  loader: NativeBackLoader = loadNativeBack,
): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const pending = loader();
    if (!pending) {
      return;
    }
    let cancelled = false;
    let remove: (() => void) | null = null;
    void pending
      .then(async (native) => {
        const off = await native.listen((canGoBack) =>
          onBackRef.current(canGoBack, native.exitApp),
        );
        if (cancelled) {
          off();
        } else {
          remove = off;
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      remove?.();
    };
  }, [loader]);
}
