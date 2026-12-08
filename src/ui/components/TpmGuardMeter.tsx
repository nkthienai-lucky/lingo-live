import { AlertTriangle } from 'lucide-react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

/**
 * Token-Per-Minute usage meter (`SPEC-UX-01` §4, `TC-06`) rendered in `.tabular-nums`
 * with an amber warning switch at `>= 75%` of the session TPM limit.
 */
export function TpmGuardMeter() {
  const tpmTokens = useSessionStore((s) => s.tpmTokens);
  const tpmLimit = useSessionStore((s) => s.tpmLimit);
  const tpmWarning = useSessionStore((s) => s.tpmWarning);

  const safeLimit = Math.max(1, tpmLimit);
  const ratio = tpmTokens / safeLimit;
  const pct = Math.min(100, Math.round(ratio * 100));
  const isExceeded = tpmTokens >= safeLimit;
  const isWarning = tpmWarning || ratio >= 0.75;

  const barColorClass = isExceeded
    ? 'bg-[var(--state-recording)]'
    : isWarning
      ? 'bg-[var(--state-waiting)]'
      : 'bg-[var(--state-success)]';

  return (
    <div className="flex min-w-[132px] flex-col gap-1" title={t('components.tpmGuardMeter.title')}>
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight">
        <span className="text-[var(--text-secondary)]">{t('components.tpmGuardMeter.title')}</span>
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
            used: tpmTokens.toLocaleString(),
            limit: tpmLimit.toLocaleString(),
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

      {isWarning && (
        <p className="flex items-center gap-1 text-[11px] font-medium text-[var(--state-waiting)]">
          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>
            {isExceeded
              ? t('components.tpmGuardMeter.exceeded')
              : t('components.tpmGuardMeter.warning')}
          </span>
        </p>
      )}
    </div>
  );
}
