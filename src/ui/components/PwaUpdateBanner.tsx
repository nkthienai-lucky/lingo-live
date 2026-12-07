import { RefreshCw, Sparkles } from 'lucide-react';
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--state-ai-speaking)]/60 bg-[var(--tint-ai-bg)] px-4 py-2.5 text-sm text-[var(--text-primary)] shadow-sm"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)]/80 text-[var(--state-ai-speaking)]">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-[var(--state-ai-speaking)]">
            {t('components.pwaUpdateBanner.message')}
          </span>
          {errorMessage && (
            <span role="alert" className="text-xs text-[var(--state-recording)]">
              {errorMessage}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          void handleReload();
        }}
        className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('components.pwaUpdateBanner.reloadAction')}</span>
      </button>
    </aside>
  );
}
