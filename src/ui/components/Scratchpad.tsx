import { Lock, StickyNote } from 'lucide-react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

/**
 * Exam Sim preparation scratchpad (`SPEC-UX-01` §4, `TC-27`).
 * Editable during `reading` / `info` / `prep` phases and automatically `readOnly` during `speak`.
 */
export function Scratchpad() {
  const activeMode = useSessionStore((s) => s.activeMode);
  const examState = useSessionStore((s) => s.examState);
  const updateExamScratchpad = useSessionStore((s) => s.updateExamScratchpad);

  if (activeMode !== 'exam_sim' || !examState) {
    return null;
  }

  const currentQuestion = examState.questions[examState.questionIndex];
  if (!currentQuestion || !currentQuestion.hasScratchpad) {
    return null;
  }

  const isReadOnly = examState.phase === 'speak';
  const value = examState.scratchpadByQNum[currentQuestion.qNum] ?? '';

  return (
    <section
      aria-label={t('components.scratchpad.title')}
      className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`scratchpad-q-${currentQuestion.qNum}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"
        >
          <StickyNote className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
          <span>{t('components.scratchpad.title')}</span>
        </label>

        {isReadOnly && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
            <Lock className="h-3 w-3" aria-hidden="true" />
            {t('components.scratchpad.lockedBadge')}
          </span>
        )}
      </div>

      <textarea
        id={`scratchpad-q-${currentQuestion.qNum}`}
        rows={3}
        readOnly={isReadOnly}
        value={value}
        placeholder={t('components.scratchpad.placeholder')}
        onChange={(e) => updateExamScratchpad(currentQuestion.qNum, e.target.value)}
        className={`w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
          isReadOnly ? 'cursor-not-allowed opacity-75' : ''
        }`}
      />

      {isReadOnly && (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.scratchpad.readOnlyNotice')}
        </p>
      )}
    </section>
  );
}
