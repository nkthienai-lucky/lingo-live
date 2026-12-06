import { Clock, Flag, Lock, SkipForward } from 'lucide-react';
import { t } from '../../locales';
import { useSessionStore } from '../../state/sessionStore';

export interface ExamControlHeaderProps {
  onRequestEndExam: () => void;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Exam Simulation header (`SPEC-UX-01` §4–§5, `TC-26..28`):
 * renders TOEIC Q1–Q11 progress, `aria-live="off"` `.tabular-nums` countdown,
 * dedicated `aria-live="assertive"` milestone announcer (`30s`/`10s`/`0s`),
 * Q3–Q4 WebP images, and Q8–Q10 HTML Info Card schedules.
 */
export function ExamControlHeader({ onRequestEndExam }: ExamControlHeaderProps) {
  const activeMode = useSessionStore((s) => s.activeMode);
  const examState = useSessionStore((s) => s.examState);
  const skipExamPrep = useSessionStore((s) => s.skipExamPrep);

  if (activeMode !== 'exam_sim' || !examState) {
    return null;
  }

  const currentQuestion = examState.questions[examState.questionIndex];
  if (!currentQuestion) {
    return null;
  }

  const phaseLabel = (() => {
    switch (examState.phase) {
      case 'reading':
        return t('components.examControlHeader.readingPrompt');
      case 'info':
        return t('components.examControlHeader.infoPhase');
      case 'prep':
        return t('components.examControlHeader.prepPhase');
      case 'speak':
        return t('components.examControlHeader.speakPhase');
    }
  })();

  const milestonePhaseText = (() => {
    switch (examState.phase) {
      case 'reading':
        return t('exam.milestones.readingPrompt');
      case 'info':
      case 'prep':
        return t('exam.milestones.prepPhase');
      case 'speak':
        return `${t('exam.milestones.beepCue')} ${t('exam.milestones.speakPhase')}`;
    }
  })();

  const canSkipPrep = examState.phase === 'info' || examState.phase === 'prep';
  const imageSrc = currentQuestion.imageAssetPath ?? examState.activeImagePath;

  return (
    <section
      aria-label={examState.titleVi}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {examState.titleVi}
            </h2>
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--state-ai-speaking)]">
              {t('exam.milestones.partProgress', {
                current: examState.questionIndex + 1,
                total: examState.questions.length,
              })}{' '}
              · Q{currentQuestion.qNum}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              aria-label={milestonePhaseText}
              className={`font-medium ${
                examState.phase === 'speak'
                  ? 'text-[var(--state-recording)]'
                  : 'text-[var(--state-waiting)]'
              }`}
            >
              {phaseLabel}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              {t('components.examControlHeader.vadLocked')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5">
            <Clock className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <span className="sr-only">{t('components.examControlHeader.timerLabel')}</span>
            <span
              data-testid="exam-countdown-timer"
              aria-live="off"
              className="tabular-nums text-base font-bold text-[var(--text-primary)]"
            >
              {formatClock(examState.remainingSec)}
            </span>
          </div>

          <div
            data-testid="exam-milestone-announcer"
            aria-live="assertive"
            aria-atomic="true"
            className="sr-only"
          >
            {examState.announcementText}
          </div>
        </div>
      </div>

      {imageSrc && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <img
            src={imageSrc}
            alt={t('components.examControlHeader.pictureAlt', { qNum: currentQuestion.qNum })}
            className="max-h-64 w-full object-contain"
          />
        </div>
      )}

      {currentQuestion.infoCard && (
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {currentQuestion.infoCard.title}
            </h3>
            {currentQuestion.infoCard.subtitle && (
              <p className="text-xs text-[var(--text-secondary)]">
                {currentQuestion.infoCard.subtitle}
              </p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-1.5 pe-3 font-medium">
                    {t('components.examControlHeader.infoTimeCol')}
                  </th>
                  <th className="py-1.5 pe-3 font-medium">
                    {t('components.examControlHeader.infoLabelCol')}
                  </th>
                  <th className="py-1.5 font-medium">
                    {t('components.examControlHeader.infoNoteCol')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {currentQuestion.infoCard.rows.map((row, idx) => (
                  <tr
                    key={`${currentQuestion.qNum}-row-${idx}`}
                    className="border-b border-[var(--border-subtle)]/50 last:border-b-0"
                  >
                    <td className="tabular-nums py-1.5 pe-3 text-[var(--text-secondary)]">
                      {row.time ?? '—'}
                    </td>
                    <td className="py-1.5 pe-3 font-medium text-[var(--text-primary)]">
                      {row.label}
                    </td>
                    <td className="py-1.5 text-[var(--text-secondary)]">{row.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--text-primary)]">
        <p>{currentQuestion.promptText}</p>
        {currentQuestion.cueCardBullets && currentQuestion.cueCardBullets.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 ps-5 text-xs text-[var(--text-secondary)]">
            {currentQuestion.cueCardBullets.map((bullet, idx) => (
              <li key={idx}>{bullet}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {canSkipPrep && (
          <button
            type="button"
            onClick={() => skipExamPrep()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.examControlHeader.skipPrep')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRequestEndExam}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.examControlHeader.submitEarly')}</span>
        </button>
      </div>
    </section>
  );
}
