import { lazy, type ComponentProps, type ComponentType, type LazyExoticComponent } from 'react';

const resetters = new Set<() => void>();

/**
 * Forgets every lazy screen whose chunk failed to load, so the next render fetches it again. The
 * error boundary calls this from "Thử lại" (`UX-XC-34`): a rejected `React.lazy` stays rejected, so
 * without it the retry would re-render the same failure. Screens that loaded fine are untouched.
 */
export function resetFailedLazyScreens(): void {
  resetters.forEach((reset) => reset());
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic over any screen's props
export type RetryableLazyComponent<C extends ComponentType<any>> = ComponentType<
  ComponentProps<C>
> & {
  /** Starts (or reuses) the chunk download; rejects on failure so a prefetch can try again later. */
  preload: () => Promise<void>;
  /** True once the chunk is in memory: the screen can then render in the same frame as the tap. */
  isLoaded: () => boolean;
};

/**
 * `React.lazy` whose failure can be cleared by `resetFailedLazyScreens()`. Until it is called a
 * failed screen stays failed (the boundary shows its recovery UI instead of looping on the network).
 *
 * Once the chunk has loaded (through a render or `preload()`), the screen renders directly without
 * a Suspense round-trip, so a prefetched tab opens on the first frame (`UX-PERF-01`).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic over any screen's props
export function lazyWithRetry<C extends ComponentType<any>>(
  loader: () => Promise<{ default: C }>,
): RetryableLazyComponent<C> {
  let current: LazyExoticComponent<C> | null = null;
  let loaded: C | null = null;
  let pending: Promise<{ default: C }> | null = null;
  let failed = false;
  resetters.add(() => {
    if (failed) {
      failed = false;
      current = null;
    }
  });
  const load = () => {
    pending ??= loader().then(
      (mod) => {
        loaded = mod.default;
        return mod;
      },
      (error: unknown) => {
        pending = null;
        throw error;
      },
    );
    return pending;
  };
  const get = () => {
    current ??= lazy(() =>
      load().catch((error: unknown) => {
        failed = true;
        throw error;
      }),
    );
    return current;
  };
  function LazyWithRetry(props: ComponentProps<C>) {
    const Component = (loaded ?? get()) as unknown as ComponentType<ComponentProps<C>>;
    return <Component {...props} />;
  }
  const component = LazyWithRetry as RetryableLazyComponent<C>;
  component.preload = () => load().then(() => undefined);
  component.isLoaded = () => loaded !== null;
  return component;
}
