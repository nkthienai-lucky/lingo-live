import '../../../locales/lazy/components';
import { Check, LayoutGrid, Search, Sparkles, X } from 'lucide-react';
import '../../../locales/lazy/nav';
import type { SpeakingDomainId } from '../../../core/storage/types';
import { t } from '../../../locales';
import type { CatalogStatusFilter } from '../../../state/uiEphemeralStore';
import { ACCENT_EDGE } from '../ui/accentEdge';
import { SelectField } from '../ui/SelectField';
import { SPEAKING_DOMAINS } from './catalogDisplay';
import { formatDomainLabel } from './catalogLabels';
import { domainVisual, FAMILY_CLASSES } from './catalogVisuals';

/** Spoken / total situations of one level, drawn as the mini bar under each level tab. */
export interface LevelProgress {
  done: number;
  total: number;
}

export function CatalogLevelTabs({
  levelSpecs,
  selectedLevelKey,
  onSelect,
  progressByKey,
}: {
  levelSpecs: ReadonlyArray<{ key: string; label: string }>;
  selectedLevelKey: string;
  onSelect: (key: string) => void;
  /** Optional per-level progress; the bar is decorative (the hero states the selected level's count). */
  progressByKey?: Readonly<Record<string, LevelProgress>>;
}) {
  return (
    <div
      role="group"
      aria-label={t('uxNav.catalog.levelsLabel')}
      className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto px-0.5 pb-1 pt-0.5 md:flex-wrap md:overflow-visible"
    >
      {levelSpecs.map((spec) => {
        const active = selectedLevelKey === spec.key;
        const progress = progressByKey?.[spec.key];
        const pct =
          progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
        const complete = Boolean(progress && progress.total > 0 && progress.done >= progress.total);
        return (
          <button
            key={spec.key}
            type="button"
            data-testid={`catalog-level-tab-${spec.key}`}
            aria-pressed={active}
            onClick={() => onSelect(spec.key)}
            className={`lingo-press lingo-focusable relative flex min-h-11 shrink-0 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold sm:min-w-[64px] ${
              active
                ? `border-[var(--accent-solid-bg)] bg-accent-solid text-on-accent ${ACCENT_EDGE}`
                : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--sticker-border-color)]'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              {spec.label}
              {complete && <Check className="h-3 w-3" aria-hidden="true" />}
            </span>
            {progress && progress.total > 0 && (
              <span
                aria-hidden="true"
                data-testid={`catalog-level-bar-${spec.key}`}
                className={`block h-1 w-full min-w-8 overflow-hidden rounded-full ${
                  active ? 'bg-[var(--on-accent)]/25' : 'bg-[var(--bg-recessed)]'
                }`}
              >
                <span
                  className={`block h-full rounded-full ${
                    active ? 'bg-[var(--on-accent)]' : 'bg-[var(--state-success-solid)]'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </span>
            )}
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
        className="ll-btn--sticker lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--highlight)] px-3.5 py-1.5 text-sm font-bold text-[var(--ink)] disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:shadow-none lg:w-auto lg:justify-self-end"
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
  const allActive = selectedDomain === 'all';
  return (
    <div
      role="group"
      aria-label={t('uxNav.catalog.domainsLabel')}
      className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto px-0.5 pb-1 pt-0.5 md:flex-wrap md:overflow-visible"
    >
      <button
        type="button"
        data-testid="catalog-domain-all"
        aria-pressed={allActive}
        onClick={() => onSelect('all')}
        className={`lingo-press lingo-focusable inline-flex min-h-9 max-sm:min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[length:var(--border-sticker)] py-1 pl-1 pr-3 text-xs font-semibold ${
          allActive
            ? 'border-[var(--sticker-border-color)] bg-[var(--ink)] text-[var(--on-ink)] [box-shadow:var(--shadow-sticker-pressed)]'
            : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-6 w-6 items-center justify-center rounded-full ${
            allActive ? 'bg-[var(--highlight)] text-[var(--ink)]' : 'bg-[var(--bg-recessed)]'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
        </span>
        {t('components.catalogBrowser.filterAll')}
      </button>
      {SPEAKING_DOMAINS.map((domain) => {
        const active = selectedDomain === domain;
        const visual = domainVisual(domain);
        const family = FAMILY_CLASSES[visual.family];
        const Icon = visual.icon;
        return (
          <button
            key={domain}
            type="button"
            data-testid={`catalog-domain-${domain}`}
            data-family={visual.family}
            aria-pressed={active}
            onClick={() => onSelect(domain)}
            className={`lingo-press lingo-focusable inline-flex min-h-9 max-sm:min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[length:var(--border-sticker)] py-1 pl-1 pr-3 text-xs font-semibold ${
              active
                ? `border-[var(--sticker-border-color)] ${family.pair} [box-shadow:var(--shadow-sticker-pressed)]`
                : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 items-center justify-center rounded-full ${family.pair}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            {formatDomainLabel(domain)}
          </button>
        );
      })}
    </div>
  );
}
