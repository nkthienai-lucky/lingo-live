import { ArrowLeftRight, Languages } from 'lucide-react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Lazy-loaded header control bar for `Live Interpret` (`FR-17`, `TC-48`):
 * toggles `VI ↔ Target` translation direction via clean transport reset and displays TPM rollover status.
 */
export default function InterpretControls() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const interpretDirection = useSessionStore((s) => s.interpretDirection);
  const interpretRolloverCount = useSessionStore((s) => s.interpretRolloverCount);
  const tpmTokens = useSessionStore((s) => s.tpmTokens);
  const tpmLimit = useSessionStore((s) => s.tpmLimit);
  const swapInterpretDirection = useSessionStore((s) => s.swapInterpretDirection);

  const langLabel = activeLanguage.toUpperCase();
  const directionText =
    interpretDirection === 'to_target' ? `VI → ${langLabel}` : `${langLabel} → VI`;

  return (
    <section
      aria-label={t('components.interpretControls.title')}
      data-testid="interpret-controls"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex items-center gap-2.5">
        <Languages className="h-5 w-5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('components.interpretControls.directionLabel')}
          </span>
          <span
            data-testid="interpret-direction-label"
            className="text-sm font-bold text-[var(--text-primary)]"
          >
            {directionText}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <span className="tabular-nums rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
          {t('components.interpretControls.tpmStatus', {
            used: tpmTokens.toLocaleString('en-US'),
            limit: tpmLimit.toLocaleString('en-US'),
            rollovers: interpretRolloverCount,
          })}
        </span>

        <button
          type="button"
          data-testid="interpret-swap-direction-btn"
          disabled={sessionState !== 'Ready'}
          onClick={() => swapInterpretDirection()}
          className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowLeftRight className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <span>{t('components.interpretControls.swapBtn')}</span>
        </button>
      </div>
    </section>
  );
}
