import { CheckCircle2, Mic } from 'lucide-react';
import '../../../locales/lazy/onboarding';
import { t } from '../../../locales';
import type { MicCheckStatus } from './useMicCheck';

export interface WarmupMicCheckBarProps {
  status: MicCheckStatus;
  rms: number;
  message: string | null;
  onToggle: () => void;
}

/** One-tap mic level check shown before the live session (`UX-STG-31`). */
export function WarmupMicCheckBar({
  status: micCheckStatus,
  rms: micCheckRms,
  message: micCheckMessage,
  onToggle,
}: WarmupMicCheckBarProps) {
  const micHaloScale = Number((1 + Math.min(0.28, micCheckRms * 1.4)).toFixed(3));
  const micHaloOpacity = Number((0.35 + Math.min(0.55, micCheckRms * 2.5)).toFixed(3));
  return (
    <div
      data-testid="warmup-mic-check-bar"
      className={`relative flex flex-col gap-2 overflow-hidden rounded-2xl border px-3.5 py-2 transition-[border-color,background-color] duration-200 sm:flex-row sm:items-center sm:justify-between ${
        micCheckStatus === 'checking'
          ? 'border-[var(--state-recording)]/55 bg-[var(--tint-rec-bg)]/55'
          : micCheckStatus === 'ready'
            ? 'border-[var(--state-success)]/45 bg-[var(--tint-success-bg)]/45'
            : 'border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)]/85'
      }`}
    >
      <div className="relative z-10 flex flex-wrap items-center gap-2.5">
        <div className="relative inline-flex items-center justify-center">
          {micCheckStatus === 'checking' && (
            <span
              aria-hidden="true"
              style={{
                transform: `scale(${micHaloScale})`,
                opacity: micHaloOpacity,
              }}
              className="pointer-events-none absolute -inset-1.5 rounded-full border border-[var(--state-recording)]/60 bg-[var(--state-recording)]/15 transition-transform duration-100 motion-reduce:hidden"
            />
          )}
          <button
            type="button"
            data-testid="warmup-mic-check-btn"
            onClick={() => {
              onToggle();
            }}
            className={`lingo-press lingo-focusable relative min-h-10 max-sm:min-h-11 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              micCheckStatus === 'checking'
                ? 'border-[var(--state-recording)] bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
                : micCheckStatus === 'ready'
                  ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
            }`}
          >
            {micCheckStatus === 'ready' ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {micCheckStatus === 'checking'
                ? t('uxOnboarding.warmup.micCheck.buttonChecking')
                : t('uxOnboarding.warmup.micCheck.button')}
            </span>
          </button>
        </div>

        {micCheckMessage && (
          <span
            role="status"
            data-testid="warmup-mic-check-status"
            className={`text-xs font-medium ${
              micCheckStatus === 'denied' || micCheckStatus === 'error'
                ? 'text-[var(--state-recording)]'
                : micCheckStatus === 'quiet'
                  ? 'text-[var(--state-waiting)]'
                  : micCheckStatus === 'ready'
                    ? 'text-[var(--state-success)]'
                    : 'text-[var(--text-secondary)]'
            }`}
          >
            {micCheckMessage}
          </span>
        )}
      </div>

      {micCheckStatus === 'checking' && (
        <div
          aria-hidden="true"
          className="relative z-10 h-2 w-24 overflow-hidden rounded-full bg-[var(--bg-recessed)]"
        >
          <div
            style={{
              transform: `scaleX(${Math.min(1, Math.max(0.08, Math.round(micCheckRms * 300) / 100))})`,
            }}
            className="h-full w-full origin-left rounded-full bg-[var(--state-success)] transition-transform duration-150 ease-out"
          />
        </div>
      )}
    </div>
  );
}
