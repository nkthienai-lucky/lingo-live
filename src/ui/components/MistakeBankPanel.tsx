import '../../locales/lazy/components';
import { Download } from 'lucide-react';
import { InlineAlert } from './ui/InlineAlert';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isMistakeDue } from '../../core/scoring/MistakeBankManager';
import { compareMistakesForReview } from '../../core/scoring/mistakeReviewOrder';
import type { MistakeCategory } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { isRubyAstLanguage } from '../utils/languageHelpers';
import { getMistakeCategoryLabel } from '../utils/mistakeLabels';
import { BongSleep } from './mascot/BongSleep';
import { MistakeCard } from './mistakes/MistakeCard';
import { MistakeDueBar } from './mistakes/MistakeDueBar';
import { SrsLegend } from './mistakes/SrsLegend';
import { useMistakeActions } from './mistakes/useMistakeActions';
import { useMistakeDuePlan } from './mistakes/useMistakeDuePlan';
import { SelectField } from './ui/SelectField';
import '../../locales/lazy/uxReview';

const MISTAKE_PAGE_SIZE = 20;

type StatusFilter = 'all' | 'due' | 'open' | 'resolved' | 'dismissed';

const ALL_MISTAKE_CATEGORIES: ReadonlyArray<MistakeCategory> = [
  'ending_sound',
  'tone',
  'pitch_mora',
  'particle',
  'honorifics',
  'grammar_tense',
  'word_choice',
  'fluency_filler',
];

const CHIP =
  'lingo-press lingo-focusable min-h-9 max-sm:min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium';
const CHIP_ON = 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]';
const CHIP_OFF =
  'border-[var(--border-chip)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

export interface MistakeBankPanelProps {
  onOpenKeyVault?: () => void;
}

/**
 * Mistake Bank (`SPEC-UX-01` §4): due-first order, a "review now" bar, per-card errors, "not a
 * mistake" with 5 s undo, and a shared Retry Drill launcher that keeps the original level.
 */
export function MistakeBankPanel({ onOpenKeyVault }: MistakeBankPanelProps = {}) {
  const mistakes = useAppStore((s) => s.mistakes);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();

  const [languageFilter, setLanguageFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<MistakeCategory | 'all'>('all');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  // Cards come in pages of 20, like History: a long bank used to build every card on each Review
  // visit (`UX-PERF-15`). A new filter starts again from the first page.
  const filterKey = `${languageFilter}|${statusFilter}|${categoryFilter}`;
  const [page, setPage] = useState({ key: filterKey, count: MISTAKE_PAGE_SIZE });
  const visibleCount = page.key === filterKey ? page.count : MISTAKE_PAGE_SIZE;
  const cancelDeleteRef = useRef<HTMLButtonElement | null>(null);
  const plan = useMistakeDuePlan(languageFilter);
  const actions = useMistakeActions(mistakes, plan, onOpenKeyVault);
  const { confirmDeleteId, deletingId, itemError, panelError, setPanelError, undoId } = actions;

  useEffect(() => {
    if (confirmDeleteId) {
      cancelDeleteRef.current?.focus();
    }
  }, [confirmDeleteId]);

  const activeMistakes = useMemo(() => mistakes.filter((m) => m.deletedAt == null), [mistakes]);
  const dismissedCount = activeMistakes.filter((m) => m.dismissedAt != null).length;
  const reviewable = useMemo(
    () => activeMistakes.filter((m) => m.dismissedAt == null),
    [activeMistakes],
  );

  const availableCategories = useMemo(() => {
    const present = new Set<MistakeCategory>(reviewable.map((m) => m.category));
    return ALL_MISTAKE_CATEGORIES.filter((cat) => present.has(cat));
  }, [reviewable]);

  const now = Date.now();
  const filteredMistakes = useMemo(() => {
    const at = Date.now();
    const pool =
      statusFilter === 'dismissed'
        ? activeMistakes.filter((m) => m.dismissedAt != null)
        : reviewable;
    return pool
      .filter((item) => {
        if (languageFilter !== 'all' && item.language !== languageFilter) {
          return false;
        }
        if (statusFilter === 'due' && !isMistakeDue(item)) {
          return false;
        }
        if (
          (statusFilter === 'open' || statusFilter === 'resolved') &&
          item.status !== statusFilter
        ) {
          return false;
        }
        return categoryFilter === 'all' || item.category === categoryFilter;
      })
      .sort((a, b) => compareMistakesForReview(a, b, at));
  }, [activeMistakes, reviewable, languageFilter, statusFilter, categoryFilter]);

  const pageMistakes = useMemo(
    () => filteredMistakes.slice(0, visibleCount),
    [filteredMistakes, visibleCount],
  );

  const handleExportAnkiCsv = async () => {
    setPanelError(null);
    setExportNotice(null);
    try {
      const [{ exportMistakesToAnkiCsv }, { exportDownloadFile }] = await Promise.all([
        import('../../core/storage/AnkiCsvExporter'),
        import('../utils/exportFile'),
      ]);
      const csv = exportMistakesToAnkiCsv(filteredMistakes);
      const filename = `lingo-live-mistakes-${languageFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
      await exportDownloadFile(csv, filename, 'text/csv;charset=utf-8');
      setExportNotice(t('components.mistakeBankPanel.exportAnkiSuccess', { filename }));
    } catch (err) {
      setPanelError(formatUiError(err));
    }
  };

  const handleGoHomeToPractice = () => {
    const sessionState = useSessionStore.getState().sessionState;
    if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen('home');
  };

  const statusTabs: Array<[StatusFilter, string]> = [
    ['all', t('components.mistakeBankPanel.filterAll')],
    ['due', t('uxReview.bank.filterDue')],
    ['open', t('components.mistakeBankPanel.filterOpen')],
    ['resolved', t('components.mistakeBankPanel.filterResolved')],
    ...(dismissedCount > 0
      ? ([['dismissed', t('uxReview.bank.filterDismissed', { count: dismissedCount })]] as Array<
          [StatusFilter, string]
        >)
      : []),
  ];

  return (
    <section
      aria-label={t('components.mistakeBankPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('components.mistakeBankPanel.title')}
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
            <SelectField
              aria-label={t('components.mistakeBankPanel.languageFilterLabel')}
              wrapperClassName="w-full sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
            >
              <option value="all">{t('components.mistakeBankPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  {t('uxReview.bank.languageOption', { code: profile.code.toUpperCase() })}
                </option>
              ))}
            </SelectField>
            {activeMistakes.length > 0 && (
              <button
                type="button"
                data-testid="export-anki-mistakes-btn"
                disabled={filteredMistakes.length === 0}
                onClick={() => void handleExportAnkiCsv()}
                className="lingo-press lingo-focusable inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.mistakeBankPanel.exportAnkiCsv')}</span>
              </button>
            )}
          </div>
        </div>

        {plan && plan.dueCount > 0 && (
          <MistakeDueBar plan={plan} onStart={() => void actions.startDue()} />
        )}

        {activeMistakes.length > 0 && (
          <>
            <SrsLegend />
            <div className="no-scrollbar scroll-fade-x flex gap-1 overflow-x-auto rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] p-1 sm:inline-flex sm:self-start">
              {statusTabs.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                  className={`lingo-press lingo-focusable min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium sm:min-h-10 ${
                    statusFilter === value
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] ring-1 ring-[var(--border-subtle)] [box-shadow:var(--shadow-pill-active)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {availableCategories.length > 1 && (
        <div
          role="group"
          aria-label={t('uxReview.bank.categoryFilter')}
          className="no-scrollbar scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`${CHIP} ${categoryFilter === 'all' ? CHIP_ON : CHIP_OFF}`}
          >
            {t('uxReview.bank.allCategories')}
          </button>
          {availableCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={`${CHIP} ${categoryFilter === cat ? CHIP_ON : CHIP_OFF}`}
            >
              {getMistakeCategoryLabel(cat)}
            </button>
          ))}
        </div>
      )}

      {exportNotice && (
        <p role="status" className="text-xs font-medium text-[var(--state-success)]">
          {exportNotice}
        </p>
      )}
      {panelError && (
        <InlineAlert tone="danger" className="text-xs">
          {panelError}
        </InlineAlert>
      )}
      {undoId && (
        <div
          role="status"
          data-testid="mistake-undo-toast"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-primary)]"
        >
          <span>{t('uxReview.bank.dismissedToast')}</span>
          <button
            type="button"
            data-testid="mistake-undo-btn"
            onClick={() => void actions.restore(undoId)}
            className="lingo-press lingo-focusable min-h-11 rounded-lg px-3 font-semibold text-[var(--accent-text)]"
          >
            {t('uxReview.bank.undo')}
          </button>
        </div>
      )}

      {activeMistakes.length === 0 ? (
        <div className="flex flex-col items-center gap-3.5 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-8 text-center">
          <BongSleep size={88} />
          <div className="flex max-w-md flex-col gap-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {t('uxReview.bank.emptyTitle')}
            </p>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {t('uxReview.bank.emptyBody')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleGoHomeToPractice}
            className="lingo-press lingo-focusable min-h-11 rounded-xl bg-accent-solid px-4 py-2 text-xs font-semibold text-on-accent hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
          >
            {t('components.mistakeBankPanel.emptyCta')}
          </button>
        </div>
      ) : filteredMistakes.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.mistakeBankPanel.noMatchFilter')}
          </p>
          <button
            type="button"
            onClick={() => {
              setLanguageFilter('all');
              setStatusFilter('all');
              setCategoryFilter('all');
            }}
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            {t('uxReview.bank.resetFilters')}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {pageMistakes.map((mistake) => (
            <MistakeCard
              key={mistake.id}
              mistake={mistake}
              isRubyAst={isRubyAstLanguage(languageRegistry, mistake.language)}
              bcp47={languageRegistry.getProfile(mistake.language)?.bcp47 ?? mistake.language}
              now={now}
              actionError={itemError?.id === mistake.id ? itemError.message : null}
              isConfirmingDelete={confirmDeleteId === mistake.id}
              deleteBusy={deletingId !== null}
              cancelDeleteRef={cancelDeleteRef}
              onRetry={() => actions.retry(mistake.id)}
              onDismiss={() => void actions.dismiss(mistake.id)}
              onRestore={() => void actions.restore(mistake.id)}
              onAskDelete={() => actions.askDelete(mistake.id)}
              onConfirmDelete={() => void actions.confirmDelete(mistake.id)}
              onCancelDelete={actions.cancelDelete}
            />
          ))}
        </ul>
      )}
      {filteredMistakes.length > MISTAKE_PAGE_SIZE && (
        <div className="flex flex-col items-center gap-2">
          <p role="status" className="text-xs tabular-nums text-[var(--text-secondary)]">
            {t('uxReview.bank.shown', {
              shown: pageMistakes.length,
              total: filteredMistakes.length,
            })}
          </p>
          {pageMistakes.length < filteredMistakes.length && (
            <button
              type="button"
              data-testid="mistake-load-more"
              onClick={() => setPage({ key: filterKey, count: visibleCount + MISTAKE_PAGE_SIZE })}
              className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--surface-control-hover)]"
            >
              {t('uxReview.bank.loadMore')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
