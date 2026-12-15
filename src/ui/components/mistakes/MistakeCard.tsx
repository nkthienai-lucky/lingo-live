import '../../../locales/lazy/components';
import {
  ArrowRight,
  CheckCircle2,
  EyeOff,
  Flame,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
} from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import { isMistakeDue } from '../../../core/scoring/MistakeBankManager';
import type { MistakeEntry } from '../../../core/storage/types';
import { t } from '../../../locales';
import { speakSampleWithBrowserTts } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { CategoryChip } from './CategoryChip';
import '../../../locales/lazy/uxReview';

export interface MistakeCardProps {
  mistake: MistakeEntry;
  isRubyAst: boolean;
  bcp47: string;
  now: number;
  /** Message shown right under this card (e.g. a missing key), separate from list-level errors. */
  actionError: string | null;
  isConfirmingDelete: boolean;
  deleteBusy: boolean;
  cancelDeleteRef: React.Ref<HTMLButtonElement>;
  onRetry: () => void;
  onDismiss: () => void;
  onRestore: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const ACTION =
  'lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50';

/** One Mistake Bank entry: status, SRS schedule, before -> after, and its actions. */
export function MistakeCard({
  mistake,
  isRubyAst,
  bcp47,
  now,
  actionError,
  isConfirmingDelete,
  deleteBusy,
  cancelDeleteRef,
  onRetry,
  onDismiss,
  onRestore,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
}: MistakeCardProps) {
  const dismissed = mistake.dismissedAt != null;
  const resolved = mistake.status === 'resolved';
  const due = isMistakeDue(mistake, now);
  const clamped = Math.max(0, Math.min(3, mistake.resolvedCount));
  const spoken = (
    isRubyAst ? stripJaRubyAnnotations(mistake.correctedUtterance) : mistake.correctedUtterance
  ).trim();
  const ruby = (text: string) =>
    isRubyAst ? <RubyText text={text} lang={mistake.language} /> : text;

  return (
    <li
      data-testid={`mistake-card-${mistake.id}`}
      className={`ll-list-row lingo-card-hover flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 ${
        due ? 'border-l-4 border-l-[var(--state-waiting)]' : ''
      } ${dismissed ? 'opacity-80' : ''}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase text-[var(--accent-text)]">
          {mistake.language}
        </span>
        <CategoryChip category={mistake.category} />
        <span
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
            resolved
              ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
          }`}
        >
          {resolved ? (
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Flame className="h-3 w-3 text-[var(--state-waiting)]" aria-hidden="true" />
          )}
          {t('components.mistakeBankPanel.resolvedProgress', { count: mistake.resolvedCount })}
        </span>
        <div className="flex items-center gap-1" aria-hidden="true" title={`${clamped}/3`}>
          {[0, 1, 2].map((seg) => (
            <span
              key={seg}
              className={`h-1.5 w-4 rounded-full ${
                seg < clamped ? 'bg-[var(--state-success)]' : 'bg-[var(--bg-recessed)]'
              }`}
            />
          ))}
        </div>
        <span className="tabular-nums text-xs text-[var(--text-secondary)]">
          {t('components.mistakeBankPanel.occurrencesCount', { count: mistake.occurrences })}
        </span>
        {(mistake.drillCount ?? 0) > 0 && (
          <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
            {t('uxReview.bank.drilled', { count: mistake.drillCount ?? 0 })}
          </span>
        )}
        {dismissed ? (
          <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
            {t('uxReview.bank.dismissedBadge')}
          </span>
        ) : due ? (
          <span className="rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
            {t('uxReview.bank.dueBadge')}
          </span>
        ) : mistake.dueAt ? (
          <span className="rounded-md bg-[var(--tint-success-bg)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--state-success)]">
            {t('uxReview.bank.dueIn', {
              days: Math.max(1, Math.ceil((mistake.dueAt - now) / 86_400_000)),
            })}
          </span>
        ) : null}
      </div>

      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {ruby(mistake.patternSummary)}
      </h3>

      <div
        lang={mistake.language}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
      >
        <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
          {ruby(mistake.userUtterance)}
        </del>
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <span className="font-medium text-[var(--state-success)]">
          {ruby(mistake.correctedUtterance)}
        </span>
      </div>

      <p className="text-sm text-[var(--text-secondary)]">{mistake.explanationVi}</p>

      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)]/70 pt-2.5 sm:flex sm:flex-wrap">
        {dismissed ? (
          <button
            type="button"
            onClick={onRestore}
            className={`${ACTION} text-[var(--accent-text)]`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('uxReview.bank.restore')}
          </button>
        ) : (
          <>
            {spoken && (
              <button
                type="button"
                onClick={() => speakSampleWithBrowserTts(spoken, bcp47)}
                className={`${ACTION} text-[var(--accent-text)]`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('components.warmupCard.listenSample')}
              </button>
            )}
            {!resolved && (
              <button
                type="button"
                data-testid={`mistake-retry-drill-${mistake.id}`}
                onClick={onRetry}
                className={`${ACTION} col-span-2 font-semibold text-[var(--accent-text)] sm:col-span-1`}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {t('uxReview.bank.retry')}
              </button>
            )}
            <button
              type="button"
              data-testid={`mistake-dismiss-${mistake.id}`}
              onClick={onDismiss}
              className={`${ACTION} text-[var(--text-secondary)]`}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              {t('uxReview.bank.notAMistake')}
            </button>
            {!isConfirmingDelete && (
              <button
                type="button"
                disabled={deleteBusy}
                onClick={onAskDelete}
                className={`${ACTION} text-[var(--state-recording)]`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('components.mistakeBankPanel.deleteBtn')}
              </button>
            )}
          </>
        )}
      </div>

      {actionError && (
        <InlineAlert tone="danger" className="text-xs">
          {actionError}
        </InlineAlert>
      )}

      {isConfirmingDelete && (
        <div
          role="alertdialog"
          aria-label={t('components.mistakeBankPanel.deleteConfirm')}
          className="lingo-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3.5 py-2.5 text-xs"
        >
          <span className="font-medium text-[var(--state-recording)]">
            {t('components.mistakeBankPanel.deleteConfirm')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={deleteBusy}
              onClick={onConfirmDelete}
              className="lingo-press lingo-focusable min-h-11 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('components.mistakeBankPanel.confirmDeleteBtn')}
            </button>
            <button
              ref={cancelDeleteRef}
              type="button"
              disabled={deleteBusy}
              onClick={onCancelDelete}
              className="lingo-press lingo-focusable min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('components.mistakeBankPanel.cancelDeleteBtn')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
