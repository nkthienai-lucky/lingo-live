import '../../../locales/lazy/components';
import { Bookmark, Search, X } from 'lucide-react';
import type { LanguageProfile } from '../../../core/storage/types';
import { t } from '../../../locales';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SelectField } from '../ui/SelectField';
import type { MasteryFilter } from './filterPhrases';

/** Small presentational pieces of the Phrasebook panel (filters and empty states). */

export function LanguageFilterSelect({
  className,
  value,
  profiles,
  onChange,
}: {
  className: string;
  value: string;
  profiles: LanguageProfile[];
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      aria-label={t('components.phrasebookPanel.languageFilterLabel')}
      wrapperClassName={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="all">{t('components.phrasebookPanel.languageAll')}</option>
      {profiles.map((profile) => (
        <option key={profile.code} value={profile.code}>
          {t('uxReview.bank.languageOption', { code: profile.code.toUpperCase() })}
        </option>
      ))}
    </SelectField>
  );
}

export function PhraseSearchField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative flex items-center">
      <Search
        className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-secondary)]"
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label={t('components.phrasebookPanel.searchPlaceholder')}
        placeholder={t('components.phrasebookPanel.searchPlaceholder')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="lingo-field h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-2 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
      />
      {value && (
        <button
          type="button"
          aria-label={t('uxReview.phrase.clearSearch')}
          onClick={() => onChange('')}
          className="lingo-press lingo-focusable absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function PhrasebookEmpty({ onGoHome }: { onGoHome: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[linear-gradient(165deg,var(--tint-success-bg)_0%,var(--bg-elevated)_48%,var(--bg-surface)_100%)] p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tint-success-bg)] text-[var(--state-success)] ring-1 ring-[var(--state-success)]/25">
        <Bookmark className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="flex max-w-md flex-col gap-1">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          {t('uxReview.phrase.emptyTitle')}
        </p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {t('components.phrasebookPanel.empty')}
        </p>
      </div>
      <button
        type="button"
        onClick={onGoHome}
        className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
      >
        {t('components.phrasebookPanel.emptyCta')}
      </button>
    </div>
  );
}

export function PhrasebookNoMatch({ onReset }: { onReset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
      <p className="text-sm text-[var(--text-secondary)]">
        {t('components.phrasebookPanel.noMatchFilter')}
      </p>
      <button
        type="button"
        onClick={onReset}
        className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
      >
        {t('uxReview.bank.resetFilters')}
      </button>
    </div>
  );
}

/** Status filter "Tất cả / Mới / Đang luyện / Dùng được" (`UX-BM-13`). */
export function MasteryFilterControl({
  value,
  onChange,
}: {
  value: MasteryFilter;
  onChange: (value: MasteryFilter) => void;
}) {
  return (
    <div className="sm:col-span-2">
      <SegmentedControl
        semantics="radio"
        size="sm"
        scrollable
        ariaLabel={t('uxReview.phrase.filterLabel')}
        testId="phrasebook-mastery-filter"
        value={value}
        onChange={onChange}
        options={[
          { value: 'all', label: t('uxReview.phrase.filterAll') },
          { value: 'new', label: t('uxReview.phrase.mastery.new') },
          { value: 'practicing', label: t('uxReview.phrase.mastery.practicing') },
          { value: 'usable', label: t('uxReview.phrase.mastery.usable') },
        ]}
      />
    </div>
  );
}
