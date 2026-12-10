import '../../../locales/lazy/components';
import { ArrowLeftRight, Languages } from 'lucide-react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Lazy-loaded header control bar for `Live Interpret` (`FR-17`, `TC-48`):
 * toggles `VI ↔ Target` translation direction via clean transport reset and states the one-line rule
 * for the current direction (the clean-rollover count only shows in the Debrief summary).
 */
export default function InterpretControls() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const interpretDirection = useSessionStore((s) => s.interpretDirection);
  const swapInterpretDirection = useSessionStore((s) => s.swapInterpretDirection);

  const langLabel = activeLanguage.toUpperCase();
  const directionText =
    interpretDirection === 'to_target' ? `VI ➜ ${langLabel}` : `${langLabel} ➜ VI`;
  const ruleText =
    interpretDirection === 'to_target'
      ? t('components.interpretControls.ruleToTarget', { lang: langLabel })
      : t('components.interpretControls.ruleToSource', { lang: langLabel });

  return (
    <section
      aria-label={t('components.interpretControls.title')}
      data-testid="interpret-controls"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex items-center gap-2.5">
        <Languages className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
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
          <span data-testid="interpret-rule" className="text-xs text-[var(--text-secondary)]">
            {ruleText}
          </span>
        </div>
      </div>

      <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
        <button
          type="button"
          data-testid="interpret-swap-direction-btn"
          disabled={sessionState !== 'Ready'}
          onClick={() => swapInterpretDirection()}
          className="min-h-11 inline-flex items-center gap-2 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] lingo-focusable disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowLeftRight className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span>{t('components.interpretControls.swapBtn')}</span>
        </button>
      </div>
    </section>
  );
}
