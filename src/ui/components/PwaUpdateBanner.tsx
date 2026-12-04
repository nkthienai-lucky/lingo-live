import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

/**
 * Safe PWA Service Worker Update Banner (`BR-31`, `TC-36`).
 * Strictly renders ONLY when `pwaUpdateAvailable` is true AND `sessionState` is `'Idle'` or `'Debrief'`.
 */
export function PwaUpdateBanner() {
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const triggerPwaUpdate = useAppStore((s) => s.triggerPwaUpdate);
  const sessionState = useSessionStore((s) => s.sessionState);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!pwaUpdateAvailable || (sessionState !== 'Idle' && sessionState !== 'Debrief')) {
    return null;
  }

  const handleReload = async () => {
    setErrorMessage(null);
    try {
      await triggerPwaUpdate();
    } catch (err) {
      setErrorMessage(formatUiError(err));
    }
  };

  return (
    <aside
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm text-[var(--text-primary)]"
    >
      <div className="flex flex-col gap-1">
        <span className="font-medium text-[var(--state-ai-speaking)]">
          {t('components.pwaUpdateBanner.message')}
        </span>
        {errorMessage && (
          <span role="alert" className="text-xs text-[var(--state-recording)]">
            {errorMessage}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={() => {
          void handleReload();
        }}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('components.pwaUpdateBanner.reloadAction')}</span>
      </button>
    </aside>
  );
}
