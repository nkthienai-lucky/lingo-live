import { Lock, StickyNote } from 'lucide-react';
import { t } from '../../locales';
import {
  getExamScratchpadKey,
  readExamScratchpad,
  useSessionStore,
} from '../../state/sessionStore';

/**
 * Exam Sim preparation scratchpad (`SPEC-UX-01` §4, `TC-27`).
 * Editable during `reading` / `info` / `prep` phases on questions with `hasScratchpad`,
 * and automatically `readOnly` during `speak` or follow-up shared-prep questions (e.g., Q9–Q10).
 */
export function Scratchpad() {
  const activeMode = useSessionStore((s) => s.activeMode);
  const examState = useSessionStore((s) => s.examState);
  const updateExamScratchpad = useSessionStore((s) => s.updateExamScratchpad);

  if (activeMode !== 'exam_sim' || !examState) {
    return null;
  }

  const currentQuestion = examState.questions[examState.questionIndex];
  if (!currentQuestion) {
    return null;
  }

  const groupHasScratchpad =
    Boolean(currentQuestion.sharedPrepGroupId) &&
    examState.questions.some(
      (q) => q.sharedPrepGroupId === currentQuestion.sharedPrepGroupId && q.hasScratchpad,
    );

  if (!currentQuestion.hasScratchpad && !groupHasScratchpad) {
    return null;
  }

  const isReadOnly = examState.phase === 'speak' || !currentQuestion.hasScratchpad;
  const scratchpadKey = getExamScratchpadKey(currentQuestion);
  const value = readExamScratchpad(examState, currentQuestion);
  // 16px: iOS Safari zooms the page on focus below that, which would push the clock off screen.

  return (
    <section
      aria-label={t('components.scratchpad.title')}
      data-scratchpad-key={scratchpadKey}
      className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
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
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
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
        onChange={(e) => {
          if (!isReadOnly) {
            updateExamScratchpad(currentQuestion.qNum, e.target.value);
          }
        }}
        className={`w-full rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
          isReadOnly ? 'cursor-not-allowed bg-[var(--bg-recessed)]' : ''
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
