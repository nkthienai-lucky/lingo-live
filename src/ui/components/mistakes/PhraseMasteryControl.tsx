import { useState } from 'react';
import { InlineAlert } from '../ui/InlineAlert';
import type { PhraseMastery, PhrasebookEntry } from '../../../core/storage/types';
import { t } from '../../../locales';
import { getPhraseMastery, setPhraseMastery } from '../../../state/phraseMastery';
import { formatUiError } from '../../utils/formatUiError';
import '../../../locales/lazy/uxReview';

const OPTIONS: ReadonlyArray<PhraseMastery> = ['new', 'practicing', 'usable'];

/**
 * New / practicing / usable-in-conversation status of a phrase (`UX-BM-13`). Only an explicit tap
 * changes it, so scrolling past a phrase never marks it as known (`UX-AV-06`).
 */
export function PhraseMasteryControl({ entry }: { entry: PhrasebookEntry }) {
  const [error, setError] = useState<string | null>(null);
  const current = getPhraseMastery(entry);
  return (
    <div className="flex flex-col gap-1">
      <div
        role="group"
        aria-label={t('uxReview.phrase.masteryLabel')}
        data-testid={`phrase-mastery-${entry.id}`}
        className="inline-flex w-fit max-w-full overflow-x-auto rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] p-0.5"
      >
        {OPTIONS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={current === value}
            onClick={() => {
              setError(null);
              void setPhraseMastery(entry.id, value).catch((err) => setError(formatUiError(err)));
            }}
            className={`lingo-press lingo-focusable min-h-11 whitespace-nowrap rounded-md px-3 text-xs font-medium sm:min-h-9 ${
              current === value
                ? 'bg-[var(--tint-brand-bg)] text-[var(--accent-text)] ring-1 ring-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t(`uxReview.phrase.mastery.${value}`)}
          </button>
        ))}
      </div>
      {error && (
        <InlineAlert tone="danger" className="text-xs">
          {error}
        </InlineAlert>
      )}
    </div>
  );
}
