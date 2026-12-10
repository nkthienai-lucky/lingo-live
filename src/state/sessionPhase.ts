import { create } from 'zustand';
import type { SessionState } from './sessionTypes';

type EvaluatingOrigin = 'stage' | 'debrief' | null;

interface SessionPhaseState {
  sessionState: SessionState;
  evaluatingOrigin: EvaluatingOrigin;
}

/** The slice of `useSessionStore` the always-loaded shell needs (registered once the store loads). */
interface LiveSessionStore {
  getState(): SessionPhaseState & {
    endSession: () => Promise<void>;
    resetToIdle: () => void;
    suspendMicGate: (reason: string) => () => void;
  };
  subscribe(listener: (state: SessionPhaseState) => void): () => void;
}

/**
 * Tiny always-loaded mirror of `sessionState` / `evaluatingOrigin`, so the app shell (nav, banners,
 * error surface, `BR-31` reload guard) never has to import the large `sessionStore` (initial-JS budget,
 * `ADR-001`). Until `sessionStore` loads no session can exist, so the defaults (`Idle`) are exact.
 */
export const useSessionPhase = create<SessionPhaseState>(() => ({
  sessionState: 'Idle',
  evaluatingOrigin: null,
}));

let live: LiveSessionStore | null = null;

/** Called once by `sessionStore` at module load: mirrors its phase and exposes its shell actions. */
export function registerSessionStore(store: LiveSessionStore): void {
  live = store;
  const sync = (s: SessionPhaseState) => {
    const cur = useSessionPhase.getState();
    if (cur.sessionState !== s.sessionState || cur.evaluatingOrigin !== s.evaluatingOrigin) {
      useSessionPhase.setState({
        sessionState: s.sessionState,
        evaluatingOrigin: s.evaluatingOrigin,
      });
    }
  };
  sync(store.getState());
  store.subscribe(sync);
}

/** Shell-side actions; harmless no-ops while no session exists (`sessionStore` not loaded yet). */
export const sessionShellActions = {
  endSession(): Promise<void> {
    return live ? live.getState().endSession() : Promise.resolve();
  },
  resetToIdle(): void {
    live?.getState().resetToIdle();
  },
  suspendMicGate(reason: string): (() => void) | null {
    return live ? live.getState().suspendMicGate(reason) : null;
  },
};
