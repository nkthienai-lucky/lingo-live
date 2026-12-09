import { t } from '../../../locales';
import '../../../locales/lazy/uxReview';

const TERMS = ['band', 'cefr', 'wpm', 'srs'] as const;

/** Folded plain-language glossary for the jargon on the Debrief (`UX-DBF-42`). */
export function GlossaryHint() {
  return (
    <details data-testid="debrief-glossary" className="group text-xs text-[var(--text-secondary)]">
      <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center font-medium text-[var(--accent-text)] [&::-webkit-details-marker]:hidden">
        {t('uxReview.glossary.title')}
      </summary>
      <dl className="flex flex-col gap-1 pb-2">
        {TERMS.map((term) => (
          <div key={term}>
            <dt className="inline font-semibold text-[var(--text-primary)]">
              {t(`uxReview.glossary.${term}.term`)}
              {': '}
            </dt>
            <dd className="inline">{t(`uxReview.glossary.${term}.desc`)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
