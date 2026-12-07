import { CheckCircle2, Gauge, Play, RotateCcw, SkipForward } from 'lucide-react';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

function phaseLabel(phase: 'model_audio' | 'user_speak' | 'ai_feedback' | 'done'): string {
  switch (phase) {
    case 'model_audio':
      return 'Đang nghe câu mẫu';
    case 'user_speak':
      return 'Nhấn giữ nút Mic để đọc theo';
    case 'ai_feedback':
      return 'AI đang nhận xét trọng tâm';
    case 'done':
      return 'Đã hoàn thành lượt luyện';
  }
}

/**
 * Lazy-loaded Stage panel for `pronunciation` drill & `Retry Drill` (`SPEC-P4-M4` §4.1–§4.2):
 * shows sentence progress, attempts, pass badge, 1.0x/0.85x model playback,
 * Retry / Next controls, quick sentence pills, and self-pass toggle.
 */
export function PronunciationDrillPanel() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const pronunciationState = useSessionStore((s) => s.pronunciationState);
  const playPronunciationModel = useSessionStore((s) => s.playPronunciationModel);
  const retryCurrentPronunciationSentence = useSessionStore(
    (s) => s.retryCurrentPronunciationSentence,
  );
  const nextPronunciationSentence = useSessionStore((s) => s.nextPronunciationSentence);
  const selectPronunciationSentence = useSessionStore((s) => s.selectPronunciationSentence);
  const togglePronunciationSelfPassed = useSessionStore((s) => s.togglePronunciationSelfPassed);

  const languageRegistry = useAppStore((s) => s.languageRegistry);

  if (!pronunciationState || pronunciationState.sentences.length === 0) {
    return null;
  }

  const total = pronunciationState.sentences.length;
  const current =
    pronunciationState.sentences[pronunciationState.currentIndex] ??
    pronunciationState.sentences[0]!;
  const attempts = pronunciationState.attemptsByIndex[current.index] ?? current.attempts;
  const isPassed = Boolean(pronunciationState.completedByIndex[current.index] ?? current.passed);
  const isReady = sessionState === 'Ready';
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);

  return (
    <section
      aria-label="Luyện Phát âm & Nhịp"
      data-testid="pronunciation-drill-panel"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-progress"
            className="rounded-lg bg-[var(--tint-brand-bg)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--accent-text)]"
          >
            Câu {pronunciationState.currentIndex + 1} / {total}
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {phaseLabel(pronunciationState.phase)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-attempts"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
          >
            {attempts} lượt thử
          </span>

          {current.decisionPending && (
            <span
              data-testid="pronunciation-decision-pending"
              className="rounded-lg border border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-ai-speaking)]"
            >
              Đang chấm phát âm...
            </span>
          )}

          {!current.decisionPending && current.decisionPassed !== undefined && (
            <span
              data-testid="pronunciation-decision-badge"
              className={`rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold ${
                current.decisionPassed
                  ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
              }`}
            >
              {current.decisionPassed
                ? `AI Decision: Đạt · ${Math.round((current.decisionConfidence ?? 0) * 100)}% (${current.decisionScore ?? 0}/4)`
                : `AI Decision: Cần thử lại · ${current.decisionScore ?? 0}/4`}
            </span>
          )}

          {isPassed && (
            <span
              data-testid="pronunciation-passed-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--state-success)] bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Đã đạt</span>
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <p
          lang={activeLanguage}
          data-testid="pronunciation-target-sentence"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          {isRubyAst ? (
            <RubyText text={current.promptText} lang={activeLanguage} />
          ) : (
            current.promptText
          )}
        </p>

        {current.feedbackVi && (
          <p
            data-testid="pronunciation-feedback"
            className="mt-2 text-xs font-medium text-[var(--state-waiting)]"
          >
            {current.feedbackVi}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="pronunciation-play-1x-btn"
          disabled={!isReady}
          onClick={() => playPronunciationModel(current.index, 1.0)}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Nghe mẫu (1.0x)</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-play-slow-btn"
          disabled={!isReady}
          onClick={() => playPronunciationModel(current.index, 0.85)}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <Gauge className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>Nghe chậm (0.85x)</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-retry-btn"
          disabled={!isReady}
          onClick={() => retryCurrentPronunciationSentence()}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Thử lại câu này</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-next-btn"
          disabled={!isReady || pronunciationState.phase === 'done'}
          onClick={() => nextPronunciationSentence()}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 disabled:shadow-none"
        >
          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Câu tiếp</span>
        </button>

        <button
          type="button"
          data-testid="pronunciation-self-pass-btn"
          aria-pressed={isPassed}
          onClick={() => togglePronunciationSelfPassed(current.index)}
          className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
            isPassed
              ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
              : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isPassed ? 'Đã đánh dấu đạt' : 'Tự đánh dấu đạt'}</span>
        </button>
      </div>

      {total > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {pronunciationState.sentences.map((item, idx) => {
            const active = idx === pronunciationState.currentIndex;
            const itemPassed = Boolean(
              pronunciationState.completedByIndex[item.index] ?? item.passed,
            );
            return (
              <button
                key={`${item.index}-${item.promptText.slice(0, 16)}`}
                type="button"
                disabled={!isReady}
                aria-current={active ? 'step' : undefined}
                data-testid={`pronunciation-pill-${idx}`}
                onClick={() => selectPronunciationSentence(idx)}
                className={`min-h-10 min-w-10 rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  active
                    ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
                    : itemPassed
                      ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                      : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default PronunciationDrillPanel;
