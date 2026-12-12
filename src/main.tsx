import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { t } from './locales';
import { prepareBootLocale } from './locales/uiLanguage';
import { useAppStore } from './state/appStore';
import { useToastStore } from './state/toastStore';
import './ui/styles/fonts.css';
import { captureInstallEvent } from './ui/components/pwa/installEvent';
import './ui/styles/tokens.css';

interface PwaNeedRefreshDetail {
  applyUpdate?: () => Promise<void>;
}

const target = import.meta.env.VITE_TARGET;
const isNativeTarget = target === 'capacitor' || target === 'tauri';

if (typeof document !== 'undefined') {
  const rootHtml = document.documentElement;
  const markPointer = () => {
    rootHtml.dataset.modality = 'pointer';
  };
  const markKeyboard = (event: KeyboardEvent) => {
    if (
      event.key === 'Shift' ||
      event.key === 'Control' ||
      event.key === 'Alt' ||
      event.key === 'Meta'
    ) {
      return;
    }
    rootHtml.dataset.modality = 'keyboard';
  };
  document.addEventListener('pointerdown', markPointer, { passive: true });
  document.addEventListener('keydown', markKeyboard, { passive: true });
}

if (!isNativeTarget && typeof window !== 'undefined') {
  // `UX-XC-45`: keep the browser's install event for the lazy install card (shown after 2 sessions).
  captureInstallEvent();

  // Optional hook for Playwright E2E BR-31 verification without modifying SW internals.
  window.addEventListener('lingo:pwa-need-refresh', (event) => {
    const customEvent = event as CustomEvent<PwaNeedRefreshDetail>;
    const applyUpdate = customEvent.detail?.applyUpdate ?? (async () => undefined);
    useAppStore.getState().setPwaUpdateReady(applyUpdate);
  });

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    // Registering installs the service worker, which precaches every asset: do it once the page has
    // loaded and the browser is idle so the precache never competes with the first view.
    const registerWhenIdle = (run: () => void) => {
      // A floor after `load` keeps the precache clear of the first view even on an idle fast device.
      const schedule = () =>
        window.setTimeout(() => {
          if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(run, { timeout: 4000 });
          } else {
            run();
          }
        }, 2000);
      if (document.readyState === 'complete') {
        schedule();
      } else {
        window.addEventListener('load', schedule, { once: true });
      }
    };
    registerWhenIdle(() => {
      void import('virtual:pwa-register')
        .then(({ registerSW }) => {
          const updateSW = registerSW({
            immediate: false,
            onOfflineReady() {
              // `UX-XC-45`: one polite toast the first time the app shell is cached for offline use.
              useToastStore
                .getState()
                .push({ tone: 'success', message: t('uxShell.pwa.offlineReady') });
            },
            onNeedRefresh() {
              // BR-31: Never auto-call updateSW(true) during active sessions; defer to PwaUpdateBanner.
              useAppStore.getState().setPwaUpdateReady(() => updateSW(true));
            },
          });
        })
        .catch(() => undefined);
    });
  }
}

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

const mountApp = () =>
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

// A saved non-default UI language is loaded before first paint so it never flashes `vi` (`WP-3.9`);
// the default (`vi`) mounts synchronously exactly as before.
const bootLocale = prepareBootLocale();
if (bootLocale === null) {
  mountApp();
} else {
  void bootLocale.then(mountApp);
}
