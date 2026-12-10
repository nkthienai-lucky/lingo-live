import '../../../locales/lazy/components';
import { Check, RotateCcw, Trash2, Volume2 } from 'lucide-react';
import type { RefObject } from 'react';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { isPhraseDue } from '../../../core/scoring/MistakeBankManager';
import type { PhrasebookEntry } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import {
  getPhoneticsLangAttr,
  isRubyAstLanguage,
  speakSampleWithBrowserTts,
} from '../../utils/languageHelpers';
import { PhraseMasteryControl } from '../mistakes/PhraseMasteryControl';
import { RubyText } from '../RubyText';

export interface PhraseRowProps {
  entry: PhrasebookEntry;
  isConfirming: boolean;
  /** Active-recall mode hides the L2 text until revealed. */
  isEntryHidden: boolean;
  isDeleting: boolean;
  isGrading: boolean;
  cancelDeleteRef: RefObject<HTMLButtonElement | null>;
  onReveal: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onGrade: (remembered: boolean) => void;
}

/** One Phrasebook entry: badges, listen sample, recall grading, mastery and the 2-step delete. */
export function PhraseRow({
  entry,
  isConfirming,
  isEntryHidden,
  isDeleting,
  isGrading,
  cancelDeleteRef,
  onReveal,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
  onGrade,
}: PhraseRowProps) {
  const languageRegistry = useAppStore((s) => s.languageRegistry);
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
              disabled={isDeleting}
              onClick={onAskDelete}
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
            {isRubyAst ? <RubyText text={entry.phrase} lang={entry.language} /> : entry.phrase}
          </p>
          {isEntryHidden && (
            <button
              type="button"
              onClick={onReveal}
              className="lingo-press lingo-focusable mt-1 min-h-9 max-sm:min-h-11 inline-flex items-center py-1.5 text-xs font-medium text-[var(--accent-text)] underline underline-offset-2"
            >
              {t('uxReview.phrase.reveal')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isGrading}
            onClick={() => onGrade(false)}
            className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-waiting)] hover:bg-[var(--tint-wait-bg)] disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{t('uxReview.phrase.forgot')}</span>
          </button>
          <button
            type="button"
            disabled={isGrading}
            onClick={() => onGrade(true)}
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
              disabled={isDeleting}
              onClick={onConfirmDelete}
              className="lingo-press lingo-focusable min-h-11 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('components.phrasebookPanel.confirmDeleteBtn')}
            </button>
            <button
              ref={cancelDeleteRef}
              type="button"
              disabled={isDeleting}
              onClick={onCancelDelete}
              className="lingo-press lingo-focusable min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('components.phrasebookPanel.cancelDeleteBtn')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
