import { AlertCircle, Lightbulb, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { selectMicUiState } from '../../state/selectMicUiState';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';

export interface SilenceNudgeBannerProps {
  onOpenHint?: () => void;
}

const STUCK_LISTENING_DELAY_MS = 8_000;

/**
 * Non-blocking inline banner displayed in `Ready:SilenceNudge` (`> 4.5s`, `TC-08`)
 * plus a calm stuck-learner rescue chip when silent in `Ready:Listening` for `>= 8s`.
 */
export function SilenceNudgeBanner({ onOpenHint }: SilenceNudgeBannerProps = {}) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const readySubState = useSessionStore((s) => s.readySubState);
  const activeMode = useSessionStore((s) => s.activeMode);
  const sendSilenceNudge = useSessionStore((s) => s.sendSilenceNudge);
  // The rescue chip is only for a learner whose mic is really open (`UX-STG-27`); a paused or
  // push-to-talk-idle mic means they chose not to speak yet, not that they are stuck.
  const micGateOpen = useSessionStore((s) => selectMicUiState(s).micGateOpen);
  const hintKey = useAppStore((s) => (s.settings.singleKeyShortcuts === false ? 'Alt+H' : 'H'));

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stuckRescueVisible, setStuckRescueVisible] = useState(false);

  const isSilenceNudge = sessionState === 'Ready' && readySubState === 'SilenceNudge';
  const isListeningStuckEligible =
    sessionState === 'Ready' &&
    readySubState === 'Listening' &&
    activeMode !== 'exam_sim' &&
    micGateOpen;

  useEffect(() => {
    if (!isSilenceNudge) {
      setErrorMessage(null);
    }
  }, [isSilenceNudge]);

  useEffect(() => {
    if (!isListeningStuckEligible) {
      setStuckRescueVisible(false);
      return;
    }
    const timer = setTimeout(() => {
      setStuckRescueVisible(true);
    }, STUCK_LISTENING_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isListeningStuckEligible]);

  if (!isSilenceNudge && !stuckRescueVisible) {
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

  if (!isSilenceNudge && stuckRescueVisible) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="stuck-learner-rescue-chip"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)]/60 px-3.5 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <Lightbulb className="h-4 w-4 shrink-0 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>{t('uxMic.nudge.stuck', { key: hintKey })}</span>
        </div>
        {onOpenHint && (
          <button
            type="button"
            onClick={onOpenHint}
            className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] sm:w-auto"
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxMic.nudge.openHint', { key: hintKey })}</span>
          </button>
        )}
      </div>
    );
  }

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
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          {onOpenHint && (
            <button
              type="button"
              onClick={onOpenHint}
              className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] sm:w-auto"
            >
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxMic.nudge.openHint', { key: hintKey })}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleNudge}
            className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--state-waiting)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] sm:w-auto ${
              onOpenHint ? '' : 'col-span-2 sm:col-span-1'
            }`}
          >
            <Send className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
            <span>{t('components.silenceNudgeBanner.nudgeAi')}</span>
          </button>
        </div>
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
