import { create } from 'zustand';

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastInput {
  tone?: ToastTone;
  /** Already-localized sentence. Must never contain keys, tokens, transcripts or response bodies. */
  message: string;
  /** Auto-dismiss delay in ms; `0` keeps the toast until the user closes it. Default 5 000. */
  ttlMs?: number;
}

export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  ttlMs: number;
}

export const TOAST_DEFAULT_TTL_MS = 5_000;
export const TOAST_MAX_VISIBLE = 3;

interface ToastStoreState {
  toasts: ToastItem[];
  push: (toast: ToastInput) => number;
  dismiss: (id: number) => void;
  clear: () => void;
}

let nextToastId = 1;

/** Tiny store feeding the single global `<ToastRegion />` live region (`UX-DS-22`). */
export const useToastStore = create<ToastStoreState>()((set) => ({
  toasts: [],
  push(toast) {
    const id = nextToastId++;
    const item: ToastItem = {
      id,
      tone: toast.tone ?? 'info',
      message: toast.message,
      ttlMs: toast.ttlMs ?? TOAST_DEFAULT_TTL_MS,
    };
    set((state) => ({ toasts: [...state.toasts, item].slice(-TOAST_MAX_VISIBLE) }));
    return id;
  },
  dismiss(id) {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },
  clear() {
    set({ toasts: [] });
  },
}));

export function resetToastStoreForTesting(): void {
  useToastStore.setState({ toasts: [] });
}
