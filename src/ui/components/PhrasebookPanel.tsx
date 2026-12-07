import { Bookmark, Download, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { getPhoneticsLangAttr, isRubyAstLanguage } from '../utils/languageHelpers';
import { RubyText } from './RubyText';

type LanguageFilter = string;

/**
 * Phrasebook management panel (`SPEC-UX-01` §4).
 * Filters by language and search text, formats ZH items with `lang="zh"`,
 * and deletes via accessible 2-step confirmation (zero native `window.confirm`).
 */
export function PhrasebookPanel() {
  const phrasebook = useAppStore((s) => s.phrasebook);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const deletePhrase = useAppStore((s) => s.deletePhrase);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();

  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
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

  const activePhrases = useMemo(() => phrasebook.filter((p) => p.deletedAt == null), [phrasebook]);

  const filteredPhrases = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return activePhrases.filter((entry) => {
      if (languageFilter !== 'all' && entry.language !== languageFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        entry.phrase.toLowerCase().includes(query) ||
        entry.meaningVi.toLowerCase().includes(query) ||
        (entry.phonetics?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [activePhrases, languageFilter, searchQuery]);

  const handleConfirmDelete = async (id: string) => {
    if (deletingId !== null) {
      return;
    }
    setDeleteError(null);
    setDeletingId(id);
    try {
      await deletePhrase(id);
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
      const [{ exportPhrasebookToAnkiCsv }, { exportDownloadFile }] = await Promise.all([
        import('../../core/storage/AnkiCsvExporter'),
        import('../utils/exportFile'),
      ]);
      const csv = exportPhrasebookToAnkiCsv(filteredPhrases);
      const filename = `lingo-live-phrasebook-${languageFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
      await exportDownloadFile(csv, filename, 'text/csv;charset=utf-8');
      setExportNotice(t('components.phrasebookPanel.exportAnkiSuccess', { filename }));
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

  return (
    <section
      aria-label={t('components.phrasebookPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bookmark className="h-5 w-5 text-[var(--state-success)]" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {t('components.phrasebookPanel.title')}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label={t('components.phrasebookPanel.searchPlaceholder')}
            placeholder={t('components.phrasebookPanel.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          />

          <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <span>{t('components.phrasebookPanel.languageFilterLabel')}</span>
            <select
              aria-label={t('components.phrasebookPanel.languageFilterLabel')}
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <option value="all">{t('components.phrasebookPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  {profile.code.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            data-testid="export-anki-phrasebook-btn"
            disabled={filteredPhrases.length === 0}
            onClick={() => void handleExportAnkiCsv()}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.phrasebookPanel.exportAnkiCsv')}</span>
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

      {activePhrases.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.phrasebookPanel.empty')}
          </p>
          <button
            type="button"
            onClick={handleGoHomeToPractice}
            className="min-h-11 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            {t('components.phrasebookPanel.emptyCta')}
          </button>
        </div>
      ) : filteredPhrases.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-secondary)]">
          {t('components.phrasebookPanel.noMatchFilter')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPhrases.map((entry) => {
            const isConfirming = confirmDeleteId === entry.id;
            const isRubyAst = isRubyAstLanguage(languageRegistry, entry.language);
            return (
              <li
                key={entry.id}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--state-ai-speaking)]">
                      {entry.language}
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                      {t('components.phrasebookPanel.targetBandBadge', {
                        band: entry.targetBand,
                      })}
                    </span>
                  </div>

                  {!isConfirming && (
                    <button
                      type="button"
                      disabled={deletingId !== null}
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDeleteId(entry.id);
                      }}
                      className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('components.phrasebookPanel.deleteBtn')}</span>
                    </button>
                  )}
                </div>

                <p
                  lang={entry.language}
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  {isRubyAst ? <RubyText text={entry.phrase} /> : entry.phrase}
                </p>

                {entry.phonetics && (
                  <p
                    lang={getPhoneticsLangAttr(languageRegistry, entry.language)}
                    className="text-xs text-[var(--text-secondary)]"
                  >
                    {entry.phonetics}
                  </p>
                )}

                <p className="text-sm text-[var(--text-primary)]">{entry.meaningVi}</p>

                {entry.contextNote && (
                  <p lang={entry.language} className="text-xs text-[var(--text-secondary)]">
                    {isRubyAst ? <RubyText text={entry.contextNote} /> : entry.contextNote}
                  </p>
                )}

                {isConfirming && (
                  <div
                    role="alertdialog"
                    aria-label={t('components.phrasebookPanel.deleteConfirm')}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--state-recording)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[var(--state-recording)]">
                      {t('components.phrasebookPanel.deleteConfirm')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          void handleConfirmDelete(entry.id);
                        }}
                        className="min-h-11 rounded-md bg-[var(--state-recording-btn)] px-2.5 py-1 font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.phrasebookPanel.confirmDeleteBtn')}
                      </button>
                      <button
                        ref={confirmCancelBtnRef}
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-11 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('components.phrasebookPanel.cancelDeleteBtn')}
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
