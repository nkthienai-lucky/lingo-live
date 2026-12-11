import { AlertTriangle, KeyRound } from 'lucide-react';
import '../../../locales/lazy/onboarding';
import type { CatalogSituation } from '../../../core/storage/types';
import { t } from '../../../locales';

export interface WarmupNoticesProps {
  isSecureContext: boolean;
  hasActiveKey: boolean;
  onOpenKeyVault?: () => void;
  errorMessage: string | null;
  matchedCatalogSituation: CatalogSituation | null | undefined;
  selectedSituationTwistIndex: number | null;
  isHydratingWarmup: boolean;
  phraseCount: number;
  hasFallbackWarmup: boolean;
}

/** Banners above the phrase list: insecure context, missing key, errors, twist, loading, fallback. */
export function WarmupNotices({
  isSecureContext,
  hasActiveKey,
  onOpenKeyVault,
  errorMessage,
  matchedCatalogSituation,
  selectedSituationTwistIndex,
  isHydratingWarmup,
  phraseCount,
  hasFallbackWarmup,
}: WarmupNoticesProps) {
  return (
    <>
      {!isSecureContext && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="font-medium">{t('components.quickSetupBar.insecureContextBanner')}</p>
        </div>
      )}

      {!hasActiveKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3.5">
          <div className="flex items-center gap-2.5 text-sm text-[var(--state-waiting)]">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('components.quickSetupBar.addKeyPrompt')}</span>
          </div>
          {onOpenKeyVault && (
            <button
              type="button"
              data-testid="warmup-empty-key-vault-cta"
              onClick={onOpenKeyVault}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
            >
              {t('components.quickSetupBar.openKeyVault')}
            </button>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] p-3 text-sm text-[var(--state-recording)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {matchedCatalogSituation && selectedSituationTwistIndex !== null && (
        <div
          data-testid="warmup-twist-badge"
          className="rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-3 py-2 text-xs font-medium text-[var(--state-waiting)]"
        >
          {t('uxOnboarding.warmup.twist', {
            twist: matchedCatalogSituation.twists[selectedSituationTwistIndex] ?? '',
          })}
        </div>
      )}

      {isHydratingWarmup && (
        <div className="flex flex-col gap-3" aria-live="polite">
          <p className="text-xs text-[var(--text-secondary)]">
            {t('uxOnboarding.warmup.hydrating')}
          </p>
          {phraseCount === 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] p-4"
                >
                  <div className="h-5 w-2/3 rounded lingo-shimmer" />
                  <div className="h-3 w-1/3 rounded lingo-shimmer" />
                  <div className="h-4 w-1/2 rounded lingo-shimmer" />
                  <div className="mt-1 flex gap-2">
                    <div className="h-10 w-24 rounded-lg lingo-shimmer" />
                    <div className="h-10 w-28 rounded-lg lingo-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {hasFallbackWarmup && (
        <p
          data-testid="warmup-static-fallback-notice"
          className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          {t('uxOnboarding.warmup.staticFallback', {
            level: matchedCatalogSituation?.level ?? '',
          })}
        </p>
      )}
    </>
  );
}
