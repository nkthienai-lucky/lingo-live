import '../../../locales/lazy/components';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import '../../../locales/lazy/nav';
import { t } from '../../../locales';

export interface CatalogPagerProps {
  safePage: number;
  totalPages: number;
  count: number;
  onGoTo: (page: number) => void;
}

/** Page info + previous/next buttons under the catalog grid. */
export function CatalogPager({ safePage, totalPages, count, onGoTo }: CatalogPagerProps) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
      <span data-testid="catalog-pagination-info" className="tabular-nums">
        {t('uxNav.catalog.pageInfo', {
          page: safePage,
          total: totalPages,
          count: count,
        })}
      </span>
      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
        <button
          type="button"
          data-testid="catalog-prev-page"
          disabled={safePage <= 1}
          onClick={() => onGoTo(Math.max(1, safePage - 1))}
          className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.catalogBrowser.prevPage')}</span>
        </button>
        <button
          type="button"
          data-testid="catalog-next-page"
          disabled={safePage >= totalPages}
          onClick={() => onGoTo(Math.min(totalPages, safePage + 1))}
          className="lingo-press lingo-focusable min-h-11 inline-flex w-full justify-center sm:w-auto items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:opacity-40"
        >
          <span>{t('uxNav.catalog.nextPage')}</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
