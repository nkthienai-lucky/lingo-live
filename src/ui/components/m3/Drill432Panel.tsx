import { Clock, Flame, Play, SkipForward } from 'lucide-react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';

/**
 * Lazy-loaded control panel for `4-3-2 Fluency Drill` (`180s -> 120s -> 90s`, `FR-16`, `TC-47`):
 * tracks round countdown, displays `<= 2` concise inter-round tips, and triggers Round 2/3 start.
 */
export default function Drill432Panel() {
  const drill432State = useSessionStore((s) => s.drill432State);
  const completeDrill432Round = useSessionStore((s) => s.completeDrill432Round);
  const startNextDrill432Round = useSessionStore((s) => s.startNextDrill432Round);

  if (!drill432State) {
    return null;
  }

  return (
    <section
      aria-label={t('components.drill432Panel.title')}
      data-testid="drill432-panel"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Flame className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />
          <div className="flex flex-col">
            <span
              data-testid="drill432-round-badge"
              className="text-sm font-bold text-[var(--text-primary)]"
            >
              {t('components.drill432Panel.roundHeading', {
                round: drill432State.roundIndex,
                seconds: drill432State.roundSeconds,
              })}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {drill432State.phase === 'inter_round_tip'
                ? t('components.drill432Panel.tipLoading')
                : drill432State.phase === 'ready_next'
                  ? t('components.drill432Panel.readyNextNote', {
                      nextRound: drill432State.roundIndex + 1,
                    })
                  : t('components.drill432Panel.speakingNote')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            data-testid="drill432-clock"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 tabular-nums text-sm font-bold text-[var(--text-primary)]"
          >
            <Clock className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            {formatClock(drill432State.remainingSec)}
          </span>

          {drill432State.phase === 'speaking' && (
            <button
              type="button"
              data-testid="drill432-complete-round-btn"
              onClick={() => {
                void completeDrill432Round();
              }}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>{t('components.drill432Panel.finishRoundBtn')}</span>
            </button>
          )}

          {drill432State.phase === 'ready_next' && (
            <button
              type="button"
              data-testid="drill432-next-round-btn"
              onClick={() => startNextDrill432Round()}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--state-recording-btn)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>
                {t('components.drill432Panel.startNextBtn', {
                  nextRound: drill432State.roundIndex + 1,
                })}
              </span>
            </button>
          )}
        </div>
      </div>

      {drill432State.currentTips.length > 0 && (
        <ul
          data-testid="drill432-tips"
          className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
        >
          {drill432State.currentTips.map((tip, idx) => (
            <li key={idx}>• {tip}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
