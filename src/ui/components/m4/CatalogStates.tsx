import { AlertTriangle, SearchX, Sparkles } from 'lucide-react';
import '../../../locales/lazy/nav';
import { t } from '../../../locales';

export const CATALOG_SKELETON_CARDS = 6;

export function CatalogSkeleton() {
  return (
    <div
      role="status"
      data-testid="catalog-skeleton"
      className="grid grid-cols-1 gap-3 md:grid-cols-2"
    >
      <span className="sr-only">{t('uxNav.catalog.loading')}</span>
      {Array.from({ length: CATALOG_SKELETON_CARDS }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="lingo-shimmer h-[236px] rounded-2xl border-[length:var(--border-sticker)] border-[var(--border-subtle)]"
        />
      ))}
    </div>
  );
}

export function CatalogLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      data-testid="catalog-load-error"
      className="flex flex-col items-center gap-3 rounded-2xl border-[length:var(--border-sticker)] border-dashed border-[var(--border-control-strong)] bg-[var(--bg-surface)] p-6 text-center"
    >
      <span
        aria-hidden="true"
        className="flex h-12 w-12 rotate-[-6deg] items-center justify-center rounded-2xl bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]"
      >
        <AlertTriangle className="h-6 w-6" />
      </span>
      <p className="text-sm font-semibold text-[var(--text-primary)]">
        {t('uxNav.catalog.error.title')}
      </p>
      <p className="max-w-md text-xs text-[var(--text-secondary)]">
        {t(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'uxNav.catalog.error.offline'
            : 'uxNav.catalog.error.generic',
        )}
      </p>
      <button
        type="button"
        data-testid="catalog-retry-btn"
        onClick={onRetry}
        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-4 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-on-accent"
      >
        {t('uxNav.catalog.error.retry')}
      </button>
    </div>
  );
}

export interface CatalogEmptyProps {
  hasQuery: boolean;
  pinnedToLevel: boolean;
  query: string;
  generateDisabled: boolean;
  onClearFilters: () => void;
  onSearchAllLevels: () => void;
  onGenerate: () => void;
}

export function CatalogEmpty({
  hasQuery,
  pinnedToLevel,
  query,
  generateDisabled,
  onClearFilters,
  onSearchAllLevels,
  onGenerate,
}: CatalogEmptyProps) {
  return (
    <div
      data-testid="catalog-empty"
      className="flex flex-col items-center gap-3 rounded-2xl border-[length:var(--border-sticker)] border-dashed border-[var(--border-control-strong)] bg-[var(--bg-surface)] p-6 text-center"
    >
      <span
        aria-hidden="true"
        className="flex h-12 w-12 rotate-[-6deg] items-center justify-center rounded-2xl bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)]"
      >
        <SearchX className="h-6 w-6" />
      </span>
      <p className="text-sm font-semibold text-[var(--text-primary)]">
        {t('uxNav.catalog.empty.title')}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          data-testid="catalog-empty-clear"
          onClick={onClearFilters}
          className="lingo-press lingo-focusable min-h-11 inline-flex items-center rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]"
        >
          {t('uxNav.catalog.empty.clearFilters')}
        </button>
        {hasQuery && pinnedToLevel && (
          <button
            type="button"
            data-testid="catalog-empty-all-levels"
            onClick={onSearchAllLevels}
            className="lingo-press lingo-focusable min-h-11 inline-flex items-center rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]"
          >
            {t('uxNav.catalog.empty.searchAllLevels')}
          </button>
        )}
        {hasQuery && (
          <button
            type="button"
            data-testid="catalog-empty-generate"
            disabled={generateDisabled}
            onClick={onGenerate}
            className="ll-btn--sticker lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--highlight)] px-3.5 text-xs font-bold text-[var(--ink)] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxNav.catalog.empty.generateAi', { query })}</span>
          </button>
        )}
      </div>
    </div>
  );
}
