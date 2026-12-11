import '../../../locales/lazy/components';
import { Search, Sparkles, X } from 'lucide-react';
import '../../../locales/lazy/nav';
import type { SpeakingDomainId } from '../../../core/storage/types';
import { t } from '../../../locales';
import type { CatalogStatusFilter } from '../../../state/uiEphemeralStore';
import { ACCENT_EDGE } from '../ui/accentEdge';
import { SelectField } from '../ui/SelectField';
import { SPEAKING_DOMAINS } from './catalogDisplay';
import { formatDomainLabel } from './catalogLabels';

export function CatalogLevelTabs({
  levelSpecs,
  selectedLevelKey,
  onSelect,
}: {
  levelSpecs: ReadonlyArray<{ key: string; label: string }>;
  selectedLevelKey: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={t('uxNav.catalog.levelsLabel')}
      className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
    >
      {levelSpecs.map((spec) => {
        const active = selectedLevelKey === spec.key;
        return (
          <button
            key={spec.key}
            type="button"
            data-testid={`catalog-level-tab-${spec.key}`}
            aria-pressed={active}
            onClick={() => onSelect(spec.key)}
            className={`lingo-press lingo-focusable h-9 max-sm:h-11 shrink-0 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold sm:px-3 ${
              active
                ? `border-[var(--accent-solid-bg)] bg-accent-solid text-on-accent ${ACCENT_EDGE}`
                : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-recessed)]'
            }`}
          >
            {spec.label}
          </button>
        );
      })}
    </div>
  );
}

export interface CatalogSearchRowProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  statusFilter: CatalogStatusFilter;
  onStatusChange: (status: CatalogStatusFilter) => void;
  isSessionLocked: boolean;
  onOpenAi: () => void;
}

/** Search box, completion filter and the "Tạo thêm bằng AI" entry point. */
export function CatalogSearchRow({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  isSessionLocked,
  onOpenAi,
}: CatalogSearchRowProps) {
  return (
    <div className="grid grid-cols-1 gap-2 lg:grid-cols-[1.15fr_1fr] lg:items-center">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_minmax(148px,auto)] sm:items-center">
        <div className="relative w-full min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={t('uxNav.catalog.searchLabel')}
            data-testid="catalog-search-input"
            placeholder={t('uxNav.catalog.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="lingo-field h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-1.5 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={t('uxNav.catalog.clearSearch')}
              onClick={() => onSearchChange('')}
              className="lingo-press lingo-focusable absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <SelectField
          aria-label={t('uxNav.catalog.statusLabel')}
          data-testid="catalog-status-filter"
          value={statusFilter}
          selectClassName="h-11 min-w-[144px]"
          onChange={(e) => onStatusChange(e.target.value as CatalogStatusFilter)}
        >
          <option value="all">{t('components.catalogBrowser.filterAll')}</option>
          <option value="uncompleted">{t('components.catalogBrowser.filterUncompleted')}</option>
          <option value="completed">{t('components.catalogBrowser.filterCompleted')}</option>
          <option value="favorite">{t('components.catalogBrowser.filterFavorite')}</option>
        </SelectField>
      </div>

      <button
        type="button"
        data-testid="catalog-ai-open-btn"
        aria-haspopup="dialog"
        disabled={isSessionLocked}
        onClick={onOpenAi}
        className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--accent-text)]/40 bg-[var(--tint-brand-bg)] px-3 py-1.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-solid-bg)] hover:text-on-accent disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] lg:w-auto lg:justify-self-end"
      >
        <Sparkles className="h-4 w-4" aria-hidden="true" />
        <span>{t('uxNav.catalog.ai.open')}</span>
      </button>
    </div>
  );
}

export interface CatalogScopeRowProps {
  searchScope: 'level' | 'all';
  levelBadge: string;
  onToggle: () => void;
}

/** "Chỉ cấp B1" chip shown while a keyword is typed (`UX-NAV-27`). */
export function CatalogScopeRow({ searchScope, levelBadge, onToggle }: CatalogScopeRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="catalog-scope-row">
      <button
        type="button"
        data-testid="catalog-scope-chip"
        aria-pressed={searchScope === 'level'}
        aria-label={t(
          searchScope === 'level'
            ? 'uxNav.catalog.scopeChipActiveHint'
            : 'uxNav.catalog.scopeChipHint',
          { level: levelBadge },
        )}
        onClick={onToggle}
        className={`lingo-press lingo-focusable inline-flex min-h-9 max-sm:min-h-11 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${
          searchScope === 'level'
            ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
            : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <span>{t('uxNav.catalog.scopeChip', { level: levelBadge })}</span>
        {searchScope === 'level' && <X className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {searchScope === 'all' && (
        <span className="text-xs text-[var(--text-secondary)]">
          {t('uxNav.catalog.searchAllLevelsNote')}
        </span>
      )}
    </div>
  );
}

export function CatalogDomainChips({
  selectedDomain,
  onSelect,
}: {
  selectedDomain: SpeakingDomainId | 'all';
  onSelect: (domain: SpeakingDomainId | 'all') => void;
}) {
  return (
    <div
      role="group"
      aria-label={t('uxNav.catalog.domainsLabel')}
      className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
    >
      <button
        type="button"
        data-testid="catalog-domain-all"
        aria-pressed={selectedDomain === 'all'}
        onClick={() => onSelect('all')}
        className={`lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
          selectedDomain === 'all'
            ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
            : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        {t('components.catalogBrowser.filterAll')}
      </button>
      {SPEAKING_DOMAINS.map((domain) => {
        const active = selectedDomain === domain;
        return (
          <button
            key={domain}
            type="button"
            data-testid={`catalog-domain-${domain}`}
            aria-pressed={active}
            onClick={() => onSelect(domain)}
            className={`lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
              active
                ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                : 'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {formatDomainLabel(domain)}
          </button>
        );
      })}
    </div>
  );
}
