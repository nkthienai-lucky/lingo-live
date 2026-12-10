import { create } from 'zustand';

const DISMISS_STORAGE_KEY = 'lingo_live_onboarding_dismissed_v1';
const LEVEL_STORAGE_KEY = 'lingo_live_onboarding_level_v1';

/**
 * An action the learner asked for before a Gemini key existed (e.g. "Nói ngay" on Home). Saving a
 * key never runs it by itself: the key vault turns it into a "Tiếp tục: {label}" button and the
 * learner's NEW tap runs it, so `AudioContext` is unlocked inside that click (`ADR-002`).
 */
export interface PendingIntent {
  /** Short lesson label shown in the continue button. */
  label: string;
  /** Starts the session. Runs synchronously inside the continue-button click. */
  run: () => void;
}

export interface OnboardingState {
  pendingIntent: PendingIntent | null;
  /** Learner chose "Để sau" on the first-run card; persisted so it does not nag. */
  firstRunDismissed: boolean;
  /** Learner picked a level in the wizard or finished a placement (checklist step 2). */
  levelConfirmed: boolean;
  /** Counters bumped by the checklist so Home (owner of the modals) opens them. */
  keyVaultRequest: number;
  placementRequest: number;
  setPendingIntent: (intent: PendingIntent | null) => void;
  dismissFirstRun: () => void;
  confirmLevel: () => void;
  requestKeyVault: () => void;
  requestPlacement: () => void;
}

function readFlag(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) === '1';
  } catch {
    return false;
  }
}

export const useOnboardingStore = create<OnboardingState>((set) => ({
  pendingIntent: null,
  firstRunDismissed: readFlag(DISMISS_STORAGE_KEY),
  levelConfirmed: readFlag(LEVEL_STORAGE_KEY),
  keyVaultRequest: 0,
  placementRequest: 0,
  setPendingIntent: (intent) => set({ pendingIntent: intent }),
  dismissFirstRun: () => {
    try {
      globalThis.localStorage?.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // Private mode: the dismissal then lasts for this page load only.
    }
    set({ firstRunDismissed: true });
  },
  confirmLevel: () => {
    try {
      globalThis.localStorage?.setItem(LEVEL_STORAGE_KEY, '1');
    } catch {
      // Same as above: in-memory only.
    }
    set({ levelConfirmed: true });
  },
  requestKeyVault: () => set((s) => ({ keyVaultRequest: s.keyVaultRequest + 1 })),
  requestPlacement: () => set((s) => ({ placementRequest: s.placementRequest + 1 })),
}));
