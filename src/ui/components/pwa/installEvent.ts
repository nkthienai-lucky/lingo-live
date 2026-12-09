/** The non-standard `beforeinstallprompt` event (Chromium); kept minimal and typed locally. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

/**
 * Starts listening for the browser's install signal as early as possible (called from `main.tsx`),
 * because the event can fire before the lazy install card has loaded. Web/PWA builds only.
 */
export function captureInstallEvent(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    listeners.forEach((listener) => listener());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((listener) => listener());
  });
}

export function getInstallEvent(): BeforeInstallPromptEvent | null {
  return deferred;
}

export function clearInstallEvent(): void {
  deferred = null;
  listeners.forEach((listener) => listener());
}

export function subscribeInstallEvent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
