import { lazy, type ComponentProps, type ComponentType } from 'react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic over any component's props
export type PreloadableComponent<C extends ComponentType<any>> = ComponentType<
  ComponentProps<C>
> & {
  /** Starts the chunk download once; later calls reuse the same promise. Never rejects. */
  preload: () => Promise<void>;
};

/**
 * `React.lazy` that can be warmed ahead of time (`UX-PERF-02`). Plain `lazy()` suspends on its first
 * render even when the chunk is already in the module cache, so a sub-tab that opens a lazy panel
 * always flashed its shimmer (and React held it ≥ 300 ms). Once `preload()` has resolved, this
 * renders the loaded component directly with no Suspense round-trip; before that it falls back to
 * `lazy()` and behaves exactly as before. A failed preload is forgotten so the next attempt retries.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic over any component's props
export function lazyPreload<C extends ComponentType<any>>(
  loader: () => Promise<{ default: C }>,
): PreloadableComponent<C> {
  let loaded: C | null = null;
  let pending: Promise<{ default: C }> | null = null;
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
  const LazyComponent = lazy(load);
  function Preloadable(props: ComponentProps<C>) {
    const Component = (loaded ?? LazyComponent) as unknown as ComponentType<ComponentProps<C>>;
    return <Component {...props} />;
  }
  const component = Preloadable as PreloadableComponent<C>;
  component.preload = () =>
    load().then(
      () => undefined,
      () => undefined,
    );
  return component;
}
