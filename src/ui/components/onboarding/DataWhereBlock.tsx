import '../../../locales/lazy/onboarding';
import { ShieldCheck } from 'lucide-react';
import { t } from '../../../locales';

const TERMS_URL = 'https://ai.google.dev/gemini-api/terms';

/**
 * "Dữ liệu của bạn đi đâu?" in three honest lines (`UX-BM-08`, `UX-AV-07`): what stays on the
 * device, what goes straight to Google, and what the Gemini free tier allows Google to do with it.
 * Replaces any "100% riêng tư" claim. PENDING OWNER/LEGAL REVIEW of the wording (`PLAN-UX-V2` §7 D-4).
 */
export function DataWhereBlock() {
  return (
    <section
      aria-label={t('uxOnboarding.data.title')}
      data-testid="data-where-block"
      className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <span>{t('uxOnboarding.data.title')}</span>
      </h3>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-xs leading-relaxed text-[var(--text-secondary)]">
        <li>{t('uxOnboarding.data.local')}</li>
        <li>{t('uxOnboarding.data.google')}</li>
        <li>{t('uxOnboarding.data.freeTier')}</li>
      </ol>
      <a
        href={TERMS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="lingo-focusable inline-flex min-h-11 items-center self-start rounded font-medium text-[var(--accent-text)] underline underline-offset-2 text-xs"
      >
        {t('uxOnboarding.data.termsLink')}
      </a>
    </section>
  );
}

export default DataWhereBlock;
