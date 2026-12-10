import { RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionPhase } from '../../state/sessionPhase';
import { formatUiError } from '../utils/formatUiError';

const POSTPONE_KEY = 'lingo.pwaUpdatePostponed.v1';

function readPostponed(): boolean {
  try {
    return window.sessionStorage.getItem(POSTPONE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Safe PWA Service Worker Update Banner (`BR-31`, `TC-36`).
 * Strictly renders ONLY when `pwaUpdateAvailable` is true AND `sessionState` is `'Idle'` or `'Debrief'`.
 * "Để sau" hides it for the rest of the browser session (`UX-XC-45`).
 */
export function PwaUpdateBanner() {
  const pwaUpdateAvailable = useAppStore((s) => s.pwaUpdateAvailable);
  const triggerPwaUpdate = useAppStore((s) => s.triggerPwaUpdate);
  const sessionState = useSessionPhase((s) => s.sessionState);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [postponed, setPostponed] = useState(readPostponed);

  if (!pwaUpdateAvailable || postponed || (sessionState !== 'Idle' && sessionState !== 'Debrief')) {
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

  const handlePostpone = () => {
    try {
      window.sessionStorage.setItem(POSTPONE_KEY, '1');
    } catch {
      // Remembering is best effort; the in-memory flag still hides it for this mount.
    }
    setPostponed(true);
  };

  return (
    <aside className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-[var(--state-ai-speaking)]/45 bg-[var(--tint-ai-bg)]/85 px-3 py-2 text-sm text-[var(--text-primary)] shadow-sm sm:px-3.5">
      <div className="flex min-w-0 flex-1 basis-56 items-start gap-2">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)]/80 text-[var(--state-ai-speaking)]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            role="status"
            aria-live="polite"
            className="font-semibold text-[var(--state-ai-speaking)]"
          >
            {t('components.pwaUpdateBanner.message')}
          </span>
          {errorMessage && (
            <span role="alert" className="text-xs text-[var(--state-recording)]">
              {errorMessage}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={handlePostpone}
          className="lingo-press lingo-focusable inline-flex min-h-11 items-center rounded-lg px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          {t('uxShell.pwa.later')}
        </button>
        <button
          type="button"
          onClick={() => {
            void handleReload();
          }}
          className="lingo-press lingo-focusable inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent-solid-bg)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.pwaUpdateBanner.reloadAction')}</span>
        </button>
      </div>
    </aside>
  );
}
