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

/**
 * `React.lazy` whose failure can be cleared by `resetFailedLazyScreens()`. Until it is called a
 * failed screen stays failed (the boundary shows its recovery UI instead of looping on the network).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- generic over any screen's props
export function lazyWithRetry<C extends ComponentType<any>>(
  loader: () => Promise<{ default: C }>,
): ComponentType<ComponentProps<C>> {
  let current: LazyExoticComponent<C> | null = null;
  let failed = false;
  resetters.add(() => {
    if (failed) {
      failed = false;
      current = null;
    }
  });
  const get = () => {
    current ??= lazy(() =>
      loader().catch((error: unknown) => {
        failed = true;
        throw error;
      }),
    );
    return current;
  };
  function LazyWithRetry(props: ComponentProps<C>) {
    const Component = get() as unknown as ComponentType<ComponentProps<C>>;
    return <Component {...props} />;
  }
  return LazyWithRetry;
}
