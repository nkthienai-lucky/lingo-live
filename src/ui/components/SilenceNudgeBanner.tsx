import { AlertCircle, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

/**
 * Non-blocking inline banner displayed ONLY when `sessionState === 'Ready'` and
 * `readySubState === 'SilenceNudge'` (`> 4.5s`, `TC-08`).
 */
export function SilenceNudgeBanner() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const sendSilenceNudge = useSessionStore((s) => s.sendSilenceNudge);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const visible = sessionState === 'Ready' && readySubState === 'SilenceNudge';

  useEffect(() => {
    if (!visible) {
      setErrorMessage(null);
    }
  }, [visible]);

  if (!visible) {
    return null;
  }

  const handleNudge = () => {
    setErrorMessage(null);
    try {
      sendSilenceNudge();
    } catch (err) {
      setErrorMessage(formatUiError(err));
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium text-[var(--state-waiting)]">
          {t('components.silenceNudgeBanner.prompt')}
        </p>
        <button
          type="button"
          onClick={handleNudge}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--state-waiting)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
        >
          <Send className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>{t('components.silenceNudgeBanner.nudgeAi')}</span>
        </button>
      </div>

      {errorMessage && (
        <p className="flex items-center gap-1.5 text-xs text-[var(--state-recording)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}
    </div>
  );
}
