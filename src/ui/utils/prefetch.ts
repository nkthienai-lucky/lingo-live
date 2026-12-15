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

function runPrefetch(load: () => Promise<unknown>): Promise<void> {
  started.add(load);
  inFlight += 1;
  return load()
    .then(
      () => undefined,
      () => {
        started.delete(load);
      },
    )
    .finally(() => {
      inFlight -= 1;
    });
}

/** Gap between background loads where the browser has no `requestIdleCallback` (Safari). */
const IDLE_FALLBACK_GAP_MS = 250;
/** A background load waits until no touch, scroll or key has happened for this long. */
const INTERACTION_QUIET_MS = 800;
let lastInteractionAt = 0;
let watchingInteraction = false;

function watchInteraction(): void {
  if (watchingInteraction) {
    return;
  }
  watchingInteraction = true;
  const mark = () => {
    lastInteractionAt = Date.now();
  };
  for (const type of ['pointerdown', 'touchmove', 'wheel', 'scroll', 'keydown']) {
    window.addEventListener(type, mark, { passive: true, capture: true });
  }
}

/** Quiet period after the `load` event before background prefetch starts. */
const PREFETCH_DELAY_MS = 3_000;

type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

/** Data-saver or 2g users never pay for speculative downloads. */
function isConstrainedConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
  return (
    connection?.saveData === true ||
    connection?.effectiveType === 'slow-2g' ||
    connection?.effectiveType === '2g'
  );
}

/**
 * Warms lazy chunks well after first paint (`UX-XC-37`): waits for the `load` event plus a quiet
 * delay so the speculative requests never compete with the first screen (Lighthouse mobile LCP),
 * then runs each loader once in idle time and swallows failures (a missed prefetch must never
 * surface an error). Skipped on data-saver/2g. Returns a canceller for unmount.
 */
export function prefetchOnIdle(loaders: ReadonlyArray<() => Promise<unknown>>): () => void {
  if (typeof window === 'undefined' || isConstrainedConnection()) {
    return () => undefined;
  }
  const idleWindow = window as IdleWindow;
  watchInteraction();
  let cancelled = false;
  let timer: number | undefined;
  let idleId: number | undefined;
  const pending = [...loaders];
  // One chunk per idle slot, never several at once: Safari has no `requestIdleCallback`, so a batch
  // used to start every import in one task and their evaluation landed as a burst of long tasks just
  // as the user began to scroll Home. A slot waits while a finger is on the screen (`UX-PERF-14`).
  const waitForIdle = (next: () => void) => {
    const quietFor = Date.now() - lastInteractionAt;
    if (quietFor < INTERACTION_QUIET_MS) {
      timer = window.setTimeout(() => waitForIdle(next), INTERACTION_QUIET_MS - quietFor);
      return;
    }
    if (typeof idleWindow.requestIdleCallback === 'function') {
      idleId = idleWindow.requestIdleCallback(next, { timeout: 4_000 });
    } else {
      timer = window.setTimeout(next, IDLE_FALLBACK_GAP_MS);
    }
  };
  const runNext = () => {
    if (cancelled) {
      return;
    }
    const load = pending.shift();
    if (!load) {
      return;
    }
    if (started.has(load)) {
      runNext();
      return;
    }
    void runPrefetch(load).finally(() => waitForIdle(runNext));
  };
  const schedule = () => {
    timer = window.setTimeout(() => waitForIdle(runNext), PREFETCH_DELAY_MS);
  };
  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
  }
  return () => {
    cancelled = true;
    window.removeEventListener('load', schedule);
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
    if (idleId !== undefined) {
      (window as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idleId);
    }
  };
}

/** Handler for hover/focus on a trigger: starts the loader once (same dedupe as idle prefetch). */
export function prefetchNow(load: () => Promise<unknown>): void {
  if (started.has(load)) {
    return;
  }
  void runPrefetch(load);
}
