import { BookHeart, CheckSquare, Clock } from 'lucide-react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';

/**
 * Lazy-loaded header bar for `Daily Voice Diary` (`120s` monologue, `FR-16`, `TC-47`):
 * AI audio remains silenced during the countdown until finished.
 */
export default function DiaryTimerBar() {
  const diaryState = useSessionStore((s) => s.diaryState);
  const finishDiaryEarly = useSessionStore((s) => s.finishDiaryEarly);

  if (!diaryState) {
    return null;
  }

  const totalSec = Math.max(1, diaryState.totalSeconds ?? 120);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((diaryState.remainingSec / totalSec) * 100)),
  );

  return (
    <section
      aria-label={t('components.diaryTimerBar.title')}
      data-testid="diary-timer-bar"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BookHeart className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {t('components.diaryTimerBar.title')}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {diaryState.phase === 'draining'
                ? t('components.diaryTimerBar.drainingNote')
                : t('components.diaryTimerBar.silentNote')}
            </span>
          </div>
        </div>

        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <span
            data-testid="diary-remaining-clock"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 tabular-nums text-sm font-bold text-[var(--text-primary)]"
          >
            <Clock className="h-4 w-4 text-[var(--state-recording)]" aria-hidden="true" />
            {formatClock(diaryState.remainingSec)}
          </span>

          <button
            type="button"
            data-testid="diary-finish-early-btn"
            disabled={diaryState.phase !== 'monologue'}
            onClick={() => {
              void finishDiaryEarly();
            }}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--state-recording-btn)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
          >
            <CheckSquare className="h-4 w-4" aria-hidden="true" />
            <span>{t('components.diaryTimerBar.finishBtn')}</span>
          </button>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full rounded-full bg-[var(--accent-solid-bg)] transition-all duration-300"
        />
      </div>

      <ul
        data-testid="diary-reflection-prompts"
        className="grid grid-cols-1 gap-1.5 text-xs text-[var(--text-secondary)] sm:grid-cols-3"
      >
        <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1">
          • Hôm nay có gì đáng nhớ?
        </li>
        <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1">
          • Cảm xúc &amp; nguyên nhân?
        </li>
        <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1">
          • Dự định tiếp theo?
        </li>
      </ul>
    </section>
  );
}
