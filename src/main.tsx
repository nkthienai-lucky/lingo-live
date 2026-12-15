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
    // Only on a change: rewriting the attribute on every tap restyles the whole page.
    if (rootHtml.dataset.modality !== 'pointer') {
      rootHtml.dataset.modality = 'pointer';
    }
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
    if (rootHtml.dataset.modality !== 'keyboard') {
      rootHtml.dataset.modality = 'keyboard';
    }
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
