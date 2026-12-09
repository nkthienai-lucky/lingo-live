import {
  Bookmark,
  Check,
  Download,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { InlineAlert } from './ui/InlineAlert';
import { useEffect, useMemo, useRef, useState } from 'react';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import { isPhraseDue, selectDuePhrasesForPractice } from '../../core/scoring/MistakeBankManager';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import {
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../utils/languageHelpers';
import { useKeyGuard } from '../hooks/useKeyGuard';
import { PhraseMasteryControl } from './mistakes/PhraseMasteryControl';
import { RubyText } from './RubyText';
import { SelectField } from './ui/SelectField';
import '../../locales/lazy/uxReview';

type LanguageFilter = string;

export interface PhrasebookPanelProps {
  onOpenKeyVault?: () => void;
}

/**
 * Phrasebook management panel (`SPEC-UX-01` §4).
 * Filters by language and search text, formats ZH items with `lang="zh"`,
 * supports active-recall blur/SRS grading, 1-tap TTS playback, and accessible 2-step delete.
 */
export function PhrasebookPanel({ onOpenKeyVault }: PhrasebookPanelProps = {}) {
  const phrasebook = useAppStore((s) => s.phrasebook);
  const preferredLanguage = useAppStore((s) => s.settings.preferredLanguage);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const deletePhrase = useAppStore((s) => s.deletePhrase);
  const markPhrasesPracticed = useAppStore((s) => s.markPhrasesPracticed);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  void customLanguageProfiles.length;
  const languageProfiles = languageRegistry.listProfiles();
  const { requireKey } = useKeyGuard(onOpenKeyVault);

  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRecallHidden, setIsRecallHidden] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [gradingId, setGradingId] = useState<string | null>(null);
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

  const duePracticeTarget = useMemo(() => {
    const candidateLang = languageFilter !== 'all' ? languageFilter : preferredLanguage;
    const forPreferred = selectDuePhrasesForPractice(activePhrases, candidateLang, 3);
    if (forPreferred.length > 0) {
      return { language: candidateLang, entries: forPreferred };
    }
    if (languageFilter === 'all') {
      const anyDue = activePhrases.find((entry) => isPhraseDue(entry));
      if (anyDue) {
        return {
          language: anyDue.language,
          entries: selectDuePhrasesForPractice(activePhrases, anyDue.language, 3),
        };
      }
    }
    return { language: candidateLang, entries: [] };
  }, [activePhrases, languageFilter, preferredLanguage]);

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

  const handleResetFilters = () => {
    setLanguageFilter('all');
    setSearchQuery('');
  };

  const handleRecallGrade = async (phraseId: string, remembered: boolean) => {
    if (gradingId !== null) {
      return;
    }
    setDeleteError(null);
    setGradingId(phraseId);
    try {
      await markPhrasesPracticed([phraseId], remembered ? undefined : { regressedIds: [phraseId] });
    } catch (err) {
      setDeleteError(formatUiError(err));
    } finally {
      setGradingId(null);
    }
  };

  return (
    <section
      aria-label={t('components.phrasebookPanel.title')}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-[var(--state-success)]" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {t('components.phrasebookPanel.title')}
            </h2>
          </div>

          {activePhrases.length > 0 ? (
            <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:w-auto lg:flex-nowrap lg:items-center">
              <button
                type="button"
                data-testid="phrasebook-recall-toggle-btn"
                aria-pressed={isRecallHidden}
                onClick={() => {
                  setIsRecallHidden((prev) => !prev);
                  setRevealedIds({});
                }}
                className={`lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-medium ${
                  isRecallHidden
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                    : 'border-[var(--border-chip)] bg-[var(--surface-control)] text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]'
                }`}
              >
                {isRecallHidden ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{t('uxReview.phrase.recallToggle')}</span>
              </button>

              <button
                type="button"
                data-testid="export-anki-phrasebook-btn"
                disabled={filteredPhrases.length === 0}
                onClick={() => void handleExportAnkiCsv()}
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-chip)] bg-[var(--surface-control)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.phrasebookPanel.exportAnkiCsv')}</span>
              </button>

              <button
                type="button"
                data-testid="phrasebook-practice-due-btn"
                disabled={duePracticeTarget.entries.length === 0}
                onClick={() => {
                  if (duePracticeTarget.entries.length === 0) {
                    return;
                  }
                  if (!requireKey(setDeleteError)) {
                    return;
                  }
                  const currentState = useSessionStore.getState().sessionState;
                  if (currentState === 'Debrief' || currentState === 'ErrorFallback') {
                    useSessionStore.getState().resetToIdle();
                  }
                  void useSessionStore.getState().startSession({
                    language: duePracticeTarget.language,
                    mode: 'coach',
                    targetPhrases: duePracticeTarget.entries,
                    targetSentences: duePracticeTarget.entries.map((p) => p.phrase),
                  });
                  setActiveScreen('stage');
                }}
                className="lingo-press lingo-focusable col-span-2 sm:col-span-1 min-h-11 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:opacity-60 disabled:shadow-none"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {t('uxReview.phrase.practiceDue')}
                  {duePracticeTarget.entries.length > 0
                    ? ` (${duePracticeTarget.entries.length})`
                    : ''}
                </span>
              </button>
            </div>
          ) : (
            <SelectField
              aria-label={t('components.phrasebookPanel.languageFilterLabel')}
              wrapperClassName="w-full sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
            >
              <option value="all">{t('components.phrasebookPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  {t('uxReview.bank.languageOption', { code: profile.code.toUpperCase() })}
                </option>
              ))}
            </SelectField>
          )}
        </div>

        {activePhrases.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_minmax(184px,auto)] sm:items-center">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={t('components.phrasebookPanel.searchPlaceholder')}
                placeholder={t('components.phrasebookPanel.searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="lingo-field h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-2 pl-9 pr-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={t('uxReview.phrase.clearSearch')}
                  onClick={() => setSearchQuery('')}
                  className="lingo-press lingo-focusable absolute right-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <SelectField
              aria-label={t('components.phrasebookPanel.languageFilterLabel')}
              wrapperClassName="sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
            >
              <option value="all">{t('components.phrasebookPanel.languageAll')}</option>
              {languageProfiles.map((profile) => (
                <option key={profile.code} value={profile.code}>
                  {t('uxReview.bank.languageOption', { code: profile.code.toUpperCase() })}
                </option>
              ))}
            </SelectField>
          </div>
        )}
      </div>

      {exportNotice && (
        <p role="status" className="text-xs font-medium text-[var(--state-success)]">
          {exportNotice}
        </p>
      )}

      {deleteError && (
        <InlineAlert tone="danger" className="text-xs">
          {deleteError}
        </InlineAlert>
      )}

      {activePhrases.length === 0 ? (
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
            onClick={handleGoHomeToPractice}
            className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
          >
            {t('components.phrasebookPanel.emptyCta')}
          </button>
        </div>
      ) : filteredPhrases.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.phrasebookPanel.noMatchFilter')}
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
          >
            {t('uxReview.bank.resetFilters')}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPhrases.map((entry) => {
            const isConfirming = confirmDeleteId === entry.id;
            const isEntryHidden = isRecallHidden && !revealedIds[entry.id];
            const isRubyAst = isRubyAstLanguage(languageRegistry, entry.language);
            const bcp47 = languageRegistry.getProfile(entry.language)?.bcp47 ?? entry.language;
            const spokenText = isRubyAst ? stripJaRubyAnnotations(entry.phrase) : entry.phrase;

            return (
              <li
                key={entry.id}
                className="lingo-card-hover flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--accent-text)]">
                      {entry.language}
                    </span>
                    <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                      {t('components.phrasebookPanel.targetBandBadge', {
                        band: entry.targetBand,
                      })}
                    </span>
                    {isPhraseDue(entry) ? (
                      <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                        {t('uxReview.bank.dueBadge')}
                      </span>
                    ) : entry.dueAt ? (
                      <span className="rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--state-success)]">
                        {t('uxReview.bank.dueIn', {
                          days: Math.max(1, Math.ceil((entry.dueAt - Date.now()) / 86_400_000)),
                        })}
                      </span>
                    ) : null}
                    {(entry.practiceCount ?? 0) > 0 && (
                      <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
                        {t('uxReview.phrase.practiced', { count: entry.practiceCount ?? 0 })}
                      </span>
                    )}
                  </div>

                  <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
                    <button
                      type="button"
                      onClick={() => speakSampleWithBrowserTts(spokenText, bcp47)}
                      className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-canvas)]"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('components.warmupCard.listenSample')}</span>
                    </button>

                    {!isConfirming && (
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteId(entry.id);
                        }}
                        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('components.phrasebookPanel.deleteBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p
                      lang={entry.language}
                      className={`text-base font-semibold text-[var(--text-primary)] transition-[filter,opacity] duration-200 ${
                        isEntryHidden ? 'select-none opacity-75 blur-sm' : 'opacity-100'
                      }`}
                    >
                      {isRubyAst ? (
                        <RubyText text={entry.phrase} lang={entry.language} />
                      ) : (
                        entry.phrase
                      )}
                    </p>
                    {isEntryHidden && (
                      <button
                        type="button"
                        onClick={() => setRevealedIds((prev) => ({ ...prev, [entry.id]: true }))}
                        className="lingo-press lingo-focusable mt-1 min-h-9 max-sm:min-h-11 inline-flex items-center py-1.5 text-xs font-medium text-[var(--accent-text)] underline underline-offset-2"
                      >
                        {t('uxReview.phrase.reveal')}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={gradingId !== null}
                      onClick={() => void handleRecallGrade(entry.id, false)}
                      className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-waiting)] hover:bg-[var(--tint-wait-bg)] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>{t('uxReview.phrase.forgot')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={gradingId !== null}
                      onClick={() => void handleRecallGrade(entry.id, true)}
                      className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-success)] hover:bg-[var(--tint-success-bg)] disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>{t('uxReview.phrase.remembered')}</span>
                    </button>
                  </div>
                </div>

                {entry.phonetics && (
                  <p
                    lang={getPhoneticsLangAttr(languageRegistry, entry.language)}
                    aria-hidden={isEntryHidden || undefined}
                    className={`text-xs text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
                      isEntryHidden ? 'select-none opacity-0 blur-sm' : 'opacity-100'
                    }`}
                  >
                    {entry.phonetics}
                  </p>
                )}

                <p className="text-sm text-[var(--text-primary)]">{entry.meaningVi}</p>

                <PhraseMasteryControl entry={entry} />

                {entry.contextNote && (
                  <p
                    lang={entry.language}
                    aria-hidden={isEntryHidden || undefined}
                    className={`text-xs text-[var(--text-secondary)] transition-[filter,opacity] duration-200 ${
                      isEntryHidden ? 'select-none opacity-0 blur-sm' : 'opacity-100'
                    }`}
                  >
                    {isRubyAst ? (
                      <RubyText text={entry.contextNote} lang={entry.language} />
                    ) : (
                      entry.contextNote
                    )}
                  </p>
                )}

                {isConfirming && (
                  <div
                    role="alertdialog"
                    aria-label={t('components.phrasebookPanel.deleteConfirm')}
                    className="lingo-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3.5 py-2.5 text-xs"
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
                        className="lingo-press lingo-focusable min-h-11 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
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
                        className="lingo-press lingo-focusable min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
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
