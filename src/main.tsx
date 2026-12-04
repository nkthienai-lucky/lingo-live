import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useAppStore } from './state/appStore';
import './ui/styles/tokens.css';

interface PwaNeedRefreshDetail {
  applyUpdate?: () => Promise<void>;
}

const target = import.meta.env.VITE_TARGET;
const isNativeTarget = target === 'capacitor' || target === 'tauri';

if (!isNativeTarget && typeof window !== 'undefined') {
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

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
