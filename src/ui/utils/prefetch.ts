type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

const started = new Set<() => Promise<unknown>>();
let inFlight = 0;

/**
 * True while a background prefetch is loading. `vite:preloadError` is dispatched before the loader
 * promise rejects, so the app uses this to tell a silent prefetch miss from a failed navigation.
 */
export function isPrefetchInFlight(): boolean {
  return inFlight > 0;
}

function runPrefetch(load: () => Promise<unknown>): void {
  started.add(load);
  inFlight += 1;
  void load()
    .catch(() => started.delete(load))
    .finally(() => {
      inFlight -= 1;
    });
}

/**
 * Warms lazy chunks after first paint (`UX-XC-37`): runs each loader once, in idle time, and swallows
 * failures (a missed prefetch must never surface an error). Returns a canceller for unmount.
 */
export function prefetchOnIdle(loaders: ReadonlyArray<() => Promise<unknown>>): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const idleWindow = window as IdleWindow;
  let cancelled = false;
  const run = () => {
    for (const load of loaders) {
      if (cancelled || started.has(load)) {
        continue;
      }
      runPrefetch(load);
    }
  };
  if (typeof idleWindow.requestIdleCallback === 'function') {
    const id = idleWindow.requestIdleCallback(run, { timeout: 4_000 });
    return () => {
      cancelled = true;
      (window as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
    };
  }
  const timer = window.setTimeout(run, 1_500);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}

/** Handler for hover/focus on a trigger: starts the loader once (same dedupe as idle prefetch). */
export function prefetchNow(load: () => Promise<unknown>): void {
  if (started.has(load)) {
    return;
  }
  runPrefetch(load);
}
