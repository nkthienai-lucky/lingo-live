import '../../../locales/lazy/components';
import { Home, Mic } from 'lucide-react';
import { t } from '../../../locales';

export interface WarmupCtaBarProps {
  /** `false` on plain HTTP: the mic cannot start, so the only CTA is disabled with the reason (`LL-AUD-301`). */
  isSecureContext: boolean;
  /** Runs synchronously inside the click (`ADR-002`). The caller handles the no-key case. */
  onStart: () => void;
  onGoHome: () => void;
}

/**
 * One primary CTA "Vào nói" plus a quiet "Về trang chủ" link (`UX-STG-30`): the former "Bỏ qua" and
 * "Vào nói luôn" were the same action. Sticky on phones, above the thumb-safe inset.
 */
export function WarmupCtaBar({ isSecureContext, onStart, onGoHome }: WarmupCtaBarProps) {
  return (
    <div className="flex flex-col gap-2 pt-1 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:bg-[var(--bg-surface)]/95 max-sm:px-5 max-sm:pt-3 max-sm:backdrop-blur max-sm:border-t max-sm:border-[var(--border-subtle)] thumb-zone-safe md:flex-row-reverse md:items-center md:justify-between md:gap-3">
      <button
        type="button"
        data-testid="warmup-start-live-btn"
        disabled={!isSecureContext}
        title={!isSecureContext ? t('errors.httpsRequired') : undefined}
        onClick={onStart}
        className="lingo-press lingo-focusable min-h-12 w-full inline-flex items-center justify-center gap-2 rounded-2xl border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-accent-solid px-6 py-3 text-base font-extrabold text-on-accent [box-shadow:var(--shadow-sticker-lg)] hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none md:w-auto"
      >
        <Mic className="h-5 w-5" aria-hidden="true" />
        <span>{t('uxOnboarding.warmup.startLive')}</span>
      </button>
      <button
        type="button"
        data-testid="warmup-back-home-btn"
        onClick={onGoHome}
        className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)] md:w-auto"
      >
        <Home className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('components.warmupCard.backHomeCta')}</span>
      </button>
    </div>
  );
}
