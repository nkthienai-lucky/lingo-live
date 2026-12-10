import { CalendarClock } from 'lucide-react';
import { t } from '../../../locales';
import type { MistakeDuePlan } from './useMistakeDuePlan';
import '../../../locales/lazy/uxReview';

/** "N lỗi đến hạn hôm nay — Ôn ngay (~X phút)" action bar at the top of the Mistake Bank. */
export function MistakeDueBar({ plan, onStart }: { plan: MistakeDuePlan; onStart: () => void }) {
  return (
    <div
      data-testid="mistake-due-bar"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-waiting)]/40 bg-[var(--tint-wait-bg)] px-4 py-3"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
        <CalendarClock
          className="h-4 w-4 shrink-0 text-[var(--state-waiting)]"
          aria-hidden="true"
        />
        {t('uxReview.bank.dueBar', { count: plan.dueCount })}
      </p>
      <button
        type="button"
        data-testid="mistake-due-start"
        disabled={!plan.item}
        onClick={onStart}
        className="lingo-press lingo-focusable min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50 [box-shadow:var(--shadow-cta)]"
      >
        {t('uxReview.bank.reviewNow', { minutes: plan.minutes })}
      </button>
    </div>
  );
}
