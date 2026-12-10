import '../../locales/lazy/components';
import '../../locales/lazy/onboarding';
import { formatNumber } from '../utils/format';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { tokensToSpeakingMinutes } from '../../core/config/speakingCost';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

const RING_RADIUS = 8;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Token-Per-Minute usage meter (`SPEC-UX-01` §4, `TC-06`) rendered in `.tabular-nums`
 * with an amber warning switch at `>= 75%` of the session TPM limit. Hidden until the session is
 * `Ready` (the pre-session limit is a placeholder); on phones it is a 20px ring that only changes
 * colour near the limit, and the warning carries "Kết thúc & chấm" / "Tiếp tục" actions (`UX-STG-22`).
 */
export function TpmGuardMeter() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const tpmTokens = useSessionStore((s) => s.tpmTokens);
  const tpmLimit = useSessionStore((s) => s.tpmLimit);
  const tpmWarning = useSessionStore((s) => s.tpmWarning);
  const endSession = useSessionStore((s) => s.endSession);
  const [warningDismissed, setWarningDismissed] = useState(false);

  const safeLimit = Math.max(1, tpmLimit);
  const ratio = tpmTokens / safeLimit;
  const pct = Math.min(100, Math.round(ratio * 100));
  const isExceeded = tpmTokens >= safeLimit;
  const isWarning = tpmWarning || ratio >= 0.75;
  // `UX-BM-07`: cost in speaking minutes, from the sourced constants in `speakingCost.ts`.
  const minutesLeft = tokensToSpeakingMinutes(Math.max(0, tpmLimit - tpmTokens));
  const minutesText = String(minutesLeft).replace('.', ',');

  useEffect(() => {
    if (!isWarning) {
      setWarningDismissed(false);
    }
  }, [isWarning]);

  if (sessionState !== 'Ready') {
    return null;
  }

  const level = isExceeded ? 'exceeded' : isWarning ? 'warning' : 'ok';
  const barColorClass = isExceeded
    ? 'bg-[var(--state-recording)]'
    : isWarning
      ? 'bg-[var(--state-waiting)]'
      : 'bg-[var(--state-success)]';
  const ringColorClass = isExceeded
    ? 'text-[var(--state-recording)]'
    : isWarning
      ? 'text-[var(--state-waiting)]'
      : 'text-[var(--state-success)]';

  return (
    <div
      className="flex flex-col gap-1 sm:min-w-[132px]"
      title={t('components.tpmGuardMeter.title')}
    >
      <svg
        data-testid="tpm-ring"
        data-level={level}
        role="img"
        aria-label={`${t('uxMic.tpm.ringLabel', { pct })}. ${t('uxOnboarding.tpm.minutesLeftLabel', { minutes: minutesText })}`}
        viewBox="0 0 20 20"
        className={`h-5 w-5 shrink-0 -rotate-90 sm:hidden ${ringColorClass}`}
      >
        <circle
          cx="10"
          cy="10"
          r={RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="3"
        />
        <circle
          cx="10"
          cy="10"
          r={RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - pct / 100)}
        />
      </svg>

      <div className="flex flex-col gap-1 max-sm:hidden">
        <div className="flex items-center justify-between gap-2 text-2xs leading-tight">
          <span className="text-[var(--text-secondary)]">
            {t('components.tpmGuardMeter.title')}
          </span>
          <span
            className={`tabular-nums whitespace-nowrap font-semibold ${
              isExceeded
                ? 'text-[var(--state-recording)]'
                : isWarning
                  ? 'text-[var(--state-waiting)]'
                  : 'text-[var(--text-primary)]'
            }`}
          >
            {t('components.tpmGuardMeter.usageLabel', {
              used: formatNumber(tpmTokens),
              limit: formatNumber(tpmLimit),
            })}
          </span>
        </div>

        <div
          role="progressbar"
          aria-label={t('components.tpmGuardMeter.title')}
          aria-valuenow={tpmTokens}
          aria-valuemin={0}
          aria-valuemax={tpmLimit}
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
        >
          <div
            style={{ width: `${pct}%` }}
            className={`h-full rounded-full transition-all duration-200 ${barColorClass}`}
          />
        </div>
        <span
          data-testid="tpm-minutes-left"
          title={t('uxOnboarding.tpm.minutesLeftLabel', { minutes: minutesText })}
          className="tabular-nums text-2xs leading-tight text-[var(--text-secondary)]"
        >
          {t('uxOnboarding.tpm.minutesLeft', { minutes: minutesText })}
        </span>
      </div>

      {isWarning && !warningDismissed && (
        <div className="flex flex-col gap-1.5">
          <p className="flex items-center gap-1 text-2xs font-medium text-[var(--state-waiting)]">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {isExceeded
                ? t('components.tpmGuardMeter.exceeded')
                : t('components.tpmGuardMeter.warning')}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                void endSession();
              }}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-lg border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3 text-xs font-semibold text-[var(--state-recording)]"
            >
              {t('uxMic.tpm.endAndGrade')}
            </button>
            <button
              type="button"
              onClick={() => setWarningDismissed(true)}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-control)] bg-[var(--surface-control)] px-3 text-xs font-medium text-[var(--text-primary)]"
            >
              {t('uxMic.tpm.continue')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
