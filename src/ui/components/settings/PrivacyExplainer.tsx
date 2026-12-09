import { ShieldCheck } from 'lucide-react';
import { t } from '../../../locales';

const TERMS_URL = 'https://ai.google.dev/gemini-api/terms';

/**
 * "Dữ liệu của bạn đi đâu?" (`UX-NAV-10`, `UX-BM-08`): why a key is needed and where audio, text and
 * keys travel. The free-tier wording needs owner/legal sign-off (`PLAN-UX-V2` §7 D-4).
 */
export function PrivacyExplainer() {
  return (
    <details className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm">
      <summary className="lingo-focusable flex min-h-11 cursor-pointer items-center gap-2 rounded-lg font-medium text-[var(--text-primary)]">
        <ShieldCheck className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        <span>{t('uxSettings.privacy.summary')}</span>
      </summary>
      <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-xs leading-relaxed text-[var(--text-secondary)]">
        <li>{t('uxSettings.privacy.whyKey')}</li>
        <li>{t('uxSettings.privacy.quota')}</li>
        <li>{t('uxSettings.privacy.local')}</li>
        <li>{t('uxSettings.privacy.google')}</li>
        <li>{t('uxSettings.privacy.freeTier')}</li>
      </ul>
      <a
        href={TERMS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="lingo-focusable mt-2 inline-flex min-h-11 items-center rounded font-medium text-[var(--accent-text)] underline underline-offset-2"
      >
        {t('uxSettings.privacy.termsLink')}
      </a>
    </details>
  );
}
