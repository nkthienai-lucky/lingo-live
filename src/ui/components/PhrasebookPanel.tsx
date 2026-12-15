import '../../locales/lazy/components';
import { Bookmark, Download, Eye, EyeOff, Play } from 'lucide-react';
import { InlineAlert } from './ui/InlineAlert';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { useKeyGuard } from '../hooks/useKeyGuard';
import { filterPhrases, type MasteryFilter } from './phrasebook/filterPhrases';
import { useDuePracticeTarget } from './phrasebook/useDuePracticeTarget';
import { exportPhrasesAsAnki } from './phrasebook/exportPhrasesAsAnki';
import { PhraseRow } from './phrasebook/PhraseRow';
import {
  LanguageFilterSelect,
  MasteryFilterControl,
  PhraseSearchField,
  PhrasebookEmpty,
  PhrasebookNoMatch,
} from './phrasebook/PhrasebookParts';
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
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>('all');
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

  const duePracticeTarget = useDuePracticeTarget(activePhrases, languageFilter, preferredLanguage);

  // Typing stays instant: the list re-filters a frame behind the keystroke (`UX-PERF-15`).
  const deferredQuery = useDeferredValue(searchQuery);
  const filteredPhrases = useMemo(
    () =>
      filterPhrases(activePhrases, {
        language: languageFilter,
        query: deferredQuery,
        mastery: masteryFilter,
      }),
    [activePhrases, languageFilter, deferredQuery, masteryFilter],
  );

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
      const filename = await exportPhrasesAsAnki(filteredPhrases, languageFilter);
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
    setMasteryFilter('all');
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
                className="lingo-press lingo-focusable col-span-2 sm:col-span-1 min-h-11 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-accent-solid px-3.5 py-1.5 text-xs font-semibold text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:opacity-60 disabled:shadow-none"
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
            <LanguageFilterSelect
              className="w-full sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              profiles={languageProfiles}
              onChange={setLanguageFilter}
            />
          )}
        </div>

        {activePhrases.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_minmax(184px,auto)] sm:items-center">
            <PhraseSearchField value={searchQuery} onChange={setSearchQuery} />

            <LanguageFilterSelect
              className="sm:w-auto sm:min-w-[184px]"
              value={languageFilter}
              profiles={languageProfiles}
              onChange={setLanguageFilter}
            />
            <MasteryFilterControl value={masteryFilter} onChange={setMasteryFilter} />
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
        <PhrasebookEmpty onGoHome={handleGoHomeToPractice} />
      ) : filteredPhrases.length === 0 ? (
        <PhrasebookNoMatch onReset={handleResetFilters} />
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPhrases.map((entry) => (
            <PhraseRow
              key={entry.id}
              entry={entry}
              isConfirming={confirmDeleteId === entry.id}
              isEntryHidden={isRecallHidden && !revealedIds[entry.id]}
              isDeleting={deletingId !== null}
              isGrading={gradingId !== null}
              cancelDeleteRef={confirmCancelBtnRef}
              onReveal={() => setRevealedIds((prev) => ({ ...prev, [entry.id]: true }))}
              onAskDelete={() => {
                setDeleteError(null);
                setConfirmDeleteId(entry.id);
              }}
              onConfirmDelete={() => {
                void handleConfirmDelete(entry.id);
              }}
              onCancelDelete={() => {
                setDeleteError(null);
                setConfirmDeleteId(null);
              }}
              onGrade={(remembered) => {
                void handleRecallGrade(entry.id, remembered);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
