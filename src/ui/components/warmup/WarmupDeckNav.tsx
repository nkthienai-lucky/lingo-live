import { ChevronLeft, ChevronRight } from 'lucide-react';
import '../../../locales/lazy/onboarding';
import type { WarmupPhrase } from '../../../core/storage/types';
import { t } from '../../../locales';

export interface WarmupDeckNavProps {
  phrases: ReadonlyArray<WarmupPhrase>;
  index: number;
  listenedMap: Record<string, true>;
  onIndexChange: (next: number) => void;
}

/** Prev / "Thẻ n/m" / next row under the single-card deck view. */
export function WarmupDeckNav({
  phrases,
  index: safeDeckIndex,
  listenedMap,
  onIndexChange,
}: WarmupDeckNavProps) {
  return (
    <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2">
      <button
        type="button"
        data-testid="warmup-deck-prev"
        disabled={safeDeckIndex === 0}
        onClick={() => onIndexChange(Math.max(0, safeDeckIndex - 1))}
        className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        <span>{t('uxOnboarding.warmup.prev')}</span>
      </button>

      <div className="flex items-center gap-2">
        <span className="tabular-nums text-xs font-semibold text-[var(--text-secondary)]">
          {t('uxOnboarding.warmup.cardOf', {
            current: safeDeckIndex + 1,
            total: phrases.length,
          })}
        </span>
        <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
          {phrases.map((item, idx) => (
            <span
              key={item.phrase}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === safeDeckIndex
                  ? 'w-4 bg-[var(--accent-text)]'
                  : listenedMap[item.phrase]
                    ? 'w-1.5 bg-[var(--state-success)]'
                    : 'w-1.5 bg-[var(--border-control)]'
              }`}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        data-testid="warmup-deck-next"
        disabled={safeDeckIndex >= phrases.length - 1}
        onClick={() => onIndexChange(Math.min(phrases.length - 1, safeDeckIndex + 1))}
        className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
      >
        <span>{t('uxOnboarding.warmup.next')}</span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
