import {
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  Lightbulb,
  Mic,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RetellPhase } from '../../../state/sessionTypes';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';

const RETELL_PHASES: ReadonlyArray<{ id: RetellPhase; label: string }> = [
  { id: 'listen_story', label: 'Pha 1: Nghe đoạn mẫu' },
  { id: 'user_retell', label: 'Pha 2: Tự kể 60–90s' },
  { id: 'qa', label: 'Pha 3: Hỏi đáp chi tiết' },
];

/**
 * Lazy-loaded Stage phase bar for `retell` (`Nghe & Kể lại`, `SPEC-P4-M4` §4.1):
 * displays the 3-phase flow (`listen_story -> user_retell -> qa`), key-point target count,
 * 0.85x story replay, and phase transition buttons (`startRetellSpeaking` / `finishRetellSpeaking`).
 */
export function RetellPhaseBar() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const retellState = useSessionStore((s) => s.retellState);
  const replayRetellStory = useSessionStore((s) => s.replayRetellStory);
  const startRetellSpeaking = useSessionStore((s) => s.startRetellSpeaking);
  const finishRetellSpeaking = useSessionStore((s) => s.finishRetellSpeaking);

  const [retellElapsedSec, setRetellElapsedSec] = useState(0);
  const [showKeyPointsHint, setShowKeyPointsHint] = useState(false);

  const currentPhase = retellState?.phase ?? null;

  useEffect(() => {
    if (currentPhase !== 'user_retell') {
      setRetellElapsedSec(0);
      setShowKeyPointsHint(false);
      return;
    }
    setRetellElapsedSec(0);
    const interval = setInterval(() => {
      setRetellElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [currentPhase]);

  if (!retellState || !currentPhase) {
    return null;
  }

  const isReady = sessionState === 'Ready';
  const currentIdx = RETELL_PHASES.findIndex((p) => p.id === currentPhase);

  return (
    <section
      aria-label="Tiến trình Nghe & Kể lại"
      data-testid="retell-phase-bar"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="text-sm font-bold text-[var(--text-primary)]">
            {retellState.passage.titleVi || 'Nghe & Kể lại'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="retell-keypoint-count"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)] px-2.5 py-1 tabular-nums text-xs font-semibold text-[var(--accent-text)]"
          >
            {retellState.passage.keyPoints.length} ý chính
          </span>
          {retellState.fallbackUsed && (
            <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-secondary)]">
              Đoạn mẫu sẵn có
            </span>
          )}
        </div>
      </div>

      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {RETELL_PHASES.map((phase, idx) => {
          const isCurrent = phase.id === currentPhase;
          const isDone = idx < currentIdx;
          return (
            <li
              key={phase.id}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                isCurrent
                  ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : isDone
                    ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-recessed)] text-[var(--text-secondary)]'
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : phase.id === 'listen_story' ? (
                <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{phase.label}</span>
            </li>
          );
        })}
      </ol>

      {currentPhase === 'listen_story' && (
        <div className="lingo-panel-in grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="retell-replay-slow-btn"
            disabled={!isReady}
            onClick={() => replayRetellStory(0.85)}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>Nghe lại mẫu (0.85x)</span>
          </button>

          <button
            type="button"
            data-testid="retell-start-speaking-btn"
            disabled={!isReady}
            onClick={() => startRetellSpeaking()}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 disabled:shadow-none"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bắt đầu kể lại</span>
          </button>
        </div>
      )}

      {currentPhase === 'user_retell' && (
        <div className="lingo-panel-in flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="retell-elapsed-timer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--accent-text)]"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formatClock(retellElapsedSec)} / 01:30</span>
              </span>
              <span className="text-xs text-[var(--text-primary)]">
                Hãy kể lại toàn bộ nội dung bằng lời của bạn (60–90s), đủ các ý chính vừa nghe.
              </span>
            </div>

            <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
              {retellState.passage.keyPoints.length > 0 && (
                <button
                  type="button"
                  data-testid="retell-keypoints-toggle"
                  aria-expanded={showKeyPointsHint}
                  onClick={() => setShowKeyPointsHint((prev) => !prev)}
                  className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
                >
                  <Lightbulb
                    className="h-3.5 w-3.5 text-[var(--state-waiting)]"
                    aria-hidden="true"
                  />
                  <span>{showKeyPointsHint ? 'Ẩn gợi ý ý chính' : 'Xem gợi ý ý chính'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="retell-finish-speaking-btn"
                disabled={!isReady}
                onClick={() => finishRetellSpeaking()}
                className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 disabled:shadow-none ${
                  retellState.passage.keyPoints.length > 0 ? '' : 'sm:col-span-2'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kể xong — Sang Pha 3</span>
              </button>
            </div>
          </div>

          {showKeyPointsHint && retellState.passage.keyPoints.length > 0 && (
            <ul
              data-testid="retell-keypoints-list"
              className="lingo-panel-in list-disc space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pe-3 ps-6 text-xs text-[var(--text-primary)]"
            >
              {retellState.passage.keyPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {currentPhase === 'qa' && (
        <div className="lingo-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
          <span>Nhấn giữ nút Mic để trả lời câu hỏi kiểm tra chi tiết từ AI.</span>
          <span
            data-testid="retell-qa-count"
            className="tabular-nums font-semibold text-[var(--text-primary)]"
          >
            Đã trả lời: {retellState.qaTurnsCompleted} lượt
          </span>
        </div>
      )}
    </section>
  );
}

export default RetellPhaseBar;
