import { AlertTriangle, Clock, Gauge, Zap } from 'lucide-react';
import { useSessionStore } from '../../../state/sessionStore';

const REFLEX_TIME_OPTIONS: ReadonlyArray<8 | 12 | 20> = [8, 12, 20];

/**
 * Lazy-loaded Stage control bar for `reflex` mode (`SPEC-P4-M4` §4.1):
 * shows `8s | 12s | 20s` turn countdown selector, reaction latency (`ms`),
 * `onTimeTurns / totalTurns` ratio, and slow-pace notice when countdown hits `0s`.
 */
export function ReflexStageBar() {
  const reflexState = useSessionStore((s) => s.reflexState);
  const setReflexTimeLimit = useSessionStore((s) => s.setReflexTimeLimit);

  if (!reflexState) {
    return null;
  }

  const avgLatencyMs =
    reflexState.latenciesMs.length > 0
      ? Math.round(
          reflexState.latenciesMs.reduce((sum, val) => sum + val, 0) /
            reflexState.latenciesMs.length,
        )
      : 0;
  const isUrgent = reflexState.remainingSec <= 3 || reflexState.lateWarning;

  return (
    <section
      aria-label="Điều khiển Phản xạ nhanh"
      data-testid="reflex-stage-bar"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Zap className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-sm font-bold text-[var(--text-primary)]">Phản xạ nhanh</span>
            <span className="text-xs text-[var(--text-secondary)]">
              Trả lời tự nhiên trước khi đồng hồ về 0s
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Giới hạn thời gian phản xạ"
            className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            {REFLEX_TIME_OPTIONS.map((sec) => {
              const selected = reflexState.turnTimeLimitSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`reflex-limit-${sec}`}
                  onClick={() => setReflexTimeLimit(sec)}
                  className={`min-h-9 rounded-lg px-2.5 py-1 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                    selected
                      ? 'bg-[var(--state-ai-speaking)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>

          <span
            data-testid="reflex-countdown"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 tabular-nums text-sm font-bold ${
              isUrgent
                ? 'border-[var(--state-recording)] bg-[var(--bg-elevated)] text-[var(--state-recording)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
            }`}
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>{reflexState.remainingSec}s</span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span
          data-testid="reflex-avg-latency"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums font-medium text-[var(--text-primary)]"
        >
          <Gauge className="h-3.5 w-3.5 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <span>Phản hồi TB: {avgLatencyMs} ms</span>
        </span>

        <span
          data-testid="reflex-ontime-ratio"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums font-medium text-[var(--state-success)]"
        >
          <span>
            Đúng nhịp: {reflexState.onTimeTurns} / {reflexState.totalTurns}
          </span>
        </span>
      </div>

      {(reflexState.lateWarning || reflexState.remainingSec === 0) && (
        <div
          role="status"
          data-testid="reflex-late-notice"
          className="flex items-center gap-2 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--state-waiting)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Nhịp hơi chậm — hãy bật câu trả lời ngắn gọn ngay khi AI dứt lời!</span>
        </div>
      )}
    </section>
  );
}

export default ReflexStageBar;
