import { ArrowRight, CheckCircle2, Download, Flame, Play, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isMistakeDue } from '../../core/scoring/MistakeBankManager';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { isRubyAstLanguage } from '../utils/languageHelpers';
import { getMistakeCategoryLabel } from '../utils/mistakeLabels';
import { RubyText } from './RubyText';

type LanguageFilter = string;
type StatusFilter = 'all' | 'open' | 'resolved';

/**
 * Mistake Bank management panel (`SPEC-UX-01` §4).
 * Filters by language & resolution status, renders `resolvedCount/3` progress,
 * and deletes via accessible 2-step confirmation (zero native `window.confirm`).
 */
export function MistakeBankPanel() {
  const mistakes = useAppStore((s) => s.mistakes);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const deleteMistake = useAppStore((s) => s.deleteMistake);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();

  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (confirmDeleteId) {
      confirmCancelBtnRef.current?.focus();
    }
  }, [confirmDeleteId]);

  const activeMistakes = useMemo(() => mistakes.filter((m) => m.deletedAt == null), [mistakes]);

  const filteredMistakes = useMemo(
    () =>
      activeMistakes.filter((item) => {
        if (languageFilter !== 'all' && item.language !== languageFilter) {
          return false;
        }
        if (statusFilter !== 'all' && item.status !== statusFilter) {
          return false;
        }
        return true;
      }),
    [activeMistakes, languageFilter, statusFilter],
  );

  const handleConfirmDelete = async (id: string) => {
    if (deletingId !== null) {
      return;
    }
    setDeleteError(null);
    setDeletingId(id);
    try {
      await deleteMistake(id);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(formatUiError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportAnkiCsv = async () => {
    setDeleteError(null);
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
      setDeleteError(formatUiError(err));
    }
  };

  const handleGoHomeToPractice = () => {
    const sessionState = useSessionStore.getState().sessionState;
    if (sessionState === 'Debrief' || sessionState === 'ErrorFallback') {
      useSessionStore.getState().resetToIdle();
    }
    setActiveScreen('home');
  };

  const handleResetFilters = () => {
    setLanguageFilter('all');
    setStatusFilter('all');
  };

  return (
    <section
      aria-label={t('components.mistakeBankPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {t('components.mistakeBankPanel.title')}
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <span>{t('components.mistakeBankPanel.languageFilterLabel')}</span>
            <select
              aria-label={t('components.mistakeBankPanel.languageFilterLabel')}
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
              className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <option value="all">{t('components.mistakeBankPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  {profile.code.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <div className="inline-flex rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] p-0.5">
            {(
              [
                ['all', t('components.mistakeBankPanel.filterAll')],
                ['open', t('components.mistakeBankPanel.filterOpen')],
                ['resolved', t('components.mistakeBankPanel.filterResolved')],
              ] as const
            ).map(([value, label]) => {
              const active = statusFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(value)}
                  className={`min-h-11 rounded-lg px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="export-anki-mistakes-btn"
            disabled={filteredMistakes.length === 0}
            onClick={() => void handleExportAnkiCsv()}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.mistakeBankPanel.exportAnkiCsv')}</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <p role="status" className="text-xs font-medium text-[var(--state-success)]">
          {exportNotice}
        </p>
      )}

      {deleteError && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {deleteError}
        </p>
      )}

      {activeMistakes.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-8 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.mistakeBankPanel.empty')}
          </p>
          <button
            type="button"
            onClick={handleGoHomeToPractice}
            className="min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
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
            onClick={handleResetFilters}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredMistakes.map((mistake) => {
            const categoryLabel = getMistakeCategoryLabel(mistake.category);
            const isConfirming = confirmDeleteId === mistake.id;
            const isResolved = mistake.status === 'resolved';
            const isRubyAst = isRubyAstLanguage(languageRegistry, mistake.language);
            const clampedResolved = Math.max(0, Math.min(3, mistake.resolvedCount));

            return (
              <li
                key={mistake.id}
                className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--accent-text)]">
                      {mistake.language}
                    </span>
                    <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                      {categoryLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                        isResolved
                          ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {isResolved ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Flame className="h-3 w-3 text-[var(--state-waiting)]" aria-hidden="true" />
                      )}
                      <span>
                        {t('components.mistakeBankPanel.resolvedProgress', {
                          count: mistake.resolvedCount,
                        })}
                      </span>
                    </span>
                    <div
                      className="flex items-center gap-1"
                      aria-hidden="true"
                      title={`${clampedResolved}/3`}
                    >
                      {[0, 1, 2].map((seg) => (
                        <span
                          key={seg}
                          className={`h-1.5 w-4 rounded-full ${
                            seg < clampedResolved
                              ? 'bg-[var(--state-success)]'
                              : 'bg-[var(--bg-recessed)]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                      {t('components.mistakeBankPanel.occurrencesCount', {
                        count: mistake.occurrences,
                      })}
                    </span>
                    {(mistake.drillCount ?? 0) > 0 && (
                      <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
                        Đã drill {mistake.drillCount} lần
                      </span>
                    )}
                    {isMistakeDue(mistake) ? (
                      <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                        Đến hạn ôn
                      </span>
                    ) : mistake.dueAt ? (
                      <span className="rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--state-success)]">
                        Ôn lại sau{' '}
                        {Math.max(1, Math.ceil((mistake.dueAt - Date.now()) / 86_400_000))} ngày
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isResolved && (
                      <button
                        type="button"
                        data-testid={`mistake-retry-drill-${mistake.id}`}
                        onClick={() => {
                          const targetSentences = [mistake.correctedUtterance]
                            .map((s) => s.trim())
                            .filter(Boolean);
                          void useSessionStore.getState().startSession({
                            language: mistake.language,
                            mode: 'pronunciation',
                            targetMistakeIds: [mistake.id],
                            ...(targetSentences.length > 0 ? { targetSentences } : {}),
                          });
                          setActiveScreen('stage');
                        }}
                        className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Luyện nói sửa lỗi này</span>
                      </button>
                    )}

                    {!isConfirming && (
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(mistake.id);
                        }}
                        className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('components.mistakeBankPanel.deleteBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {isRubyAst ? (
                    <RubyText text={mistake.patternSummary} lang={mistake.language} />
                  ) : (
                    mistake.patternSummary
                  )}
                </h3>

                <div
                  lang={mistake.language}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                >
                  <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
                    {isRubyAst ? <RubyText text={mistake.userUtterance} /> : mistake.userUtterance}
                  </del>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[var(--state-success)]">
                    {isRubyAst ? (
                      <RubyText text={mistake.correctedUtterance} />
                    ) : (
                      mistake.correctedUtterance
                    )}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">{mistake.explanationVi}</p>

                {isConfirming && (
                  <div
                    role="alertdialog"
                    aria-label={t('components.mistakeBankPanel.deleteConfirm')}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-medium text-[var(--state-recording)]">
                      {t('components.mistakeBankPanel.deleteConfirm')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          void handleConfirmDelete(mistake.id);
                        }}
                        className="min-h-11 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.mistakeBankPanel.confirmDeleteBtn')}
                      </button>
                      <button
                        ref={confirmCancelBtnRef}
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.mistakeBankPanel.cancelDeleteBtn')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
