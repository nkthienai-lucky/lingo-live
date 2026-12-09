import { Info } from 'lucide-react';
import { MISTAKE_SRS_INTERVAL_DAYS } from '../../../core/scoring/MistakeBankManager';
import { t } from '../../../locales';
import '../../../locales/lazy/uxReview';

/** One-line explanation of how a mistake gets resolved and when it comes back (`UX-DBF-26`, `BR-19`). */
export function SrsLegend({ className = '' }: { className?: string }) {
  return (
    <p
      data-testid="srs-legend"
      className={`flex items-start gap-1.5 text-xs leading-relaxed text-[var(--text-secondary)] ${className}`}
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('uxReview.srs.legend', { schedule: MISTAKE_SRS_INTERVAL_DAYS.join('→') })}</span>
    </p>
  );
}
