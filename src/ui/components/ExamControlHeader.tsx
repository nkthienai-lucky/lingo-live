import { CheckCircle2, Clock, Flag, Lock, Mic, SkipForward, Volume2 } from 'lucide-react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useSessionStore } from '../../state/sessionStore';
import { formatClock } from '../utils/formatClock';
import { isRubyAstLanguage } from '../utils/languageHelpers';
import { RubyText } from './RubyText';

export interface ExamControlHeaderProps {
  onRequestEndExam: () => void;
}

/**
 * Exam Simulation header (`SPEC-UX-01` §4–§5, `TC-26..28`):
 * renders TOEIC Q1–Q11 progress, `aria-live="off"` `.tabular-nums` countdown,
 * dedicated `aria-live="assertive"` milestone announcer (`30s`/`10s`/`0s`),
 * Q3–Q4 WebP images, and Q8–Q10 HTML Info Card schedules.
 */
export function ExamControlHeader({ onRequestEndExam }: ExamControlHeaderProps) {
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const examState = useSessionStore((s) => s.examState);
  const isPttPressed = useSessionStore((s) => s.isPttPressed);
  const a11yTapToTogglePtt = useSessionStore((s) => s.a11yTapToTogglePtt);
  const skipExamPrep = useSessionStore((s) => s.skipExamPrep);
  const completeFlexibleExamTurn = useSessionStore((s) => s.completeFlexibleExamTurn);
  const toggleA11yPtt = useSessionStore((s) => s.toggleA11yPtt);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  if (activeMode !== 'exam_sim' || !examState) {
    return null;
  }

  const currentQuestion = examState.questions[examState.questionIndex];
  if (!currentQuestion) {
    return null;
  }

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const isStaticAudio = currentQuestion.promptSource === 'static_audio';
  const isFlexiblePtt = currentQuestion.turnControlMode === 'flexible_ptt';
  const isFlexibleSpeakActive = isFlexiblePtt && examState.phase === 'speak';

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

  const phaseTotalSec =
    examState.phase === 'info'
      ? (currentQuestion.infoReadingSeconds ?? 45)
      : examState.phase === 'prep'
        ? (currentQuestion.sharedPrepSeconds ?? currentQuestion.prepSeconds)
        : examState.phase === 'speak'
          ? currentQuestion.speakSeconds
          : 0;
  const countdownPct =
    phaseTotalSec > 0
      ? Math.max(0, Math.min(100, Math.round((examState.remainingSec / phaseTotalSec) * 100)))
      : examState.phase === 'reading'
        ? 100
        : 0;
  const activeStepIdx = examState.phase === 'reading' ? 0 : examState.phase === 'speak' ? 2 : 1;
  const phaseSteps = ['1. Đọc đề', '2. Chuẩn bị', '3. Trả lời'] as const;

  return (
    <section
      aria-label={examState.titleVi}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {examState.titleVi}
              </h2>
              <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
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
                {isFlexiblePtt
                  ? t('components.examControlHeader.flexiblePttBadge')
                  : t('components.examControlHeader.vadLocked')}
              </span>
              {isStaticAudio && (
                <span
                  data-testid="exam-static-audio-badge"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 font-medium text-[var(--state-waiting)]"
                >
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {examState.phase === 'reading'
                      ? t('components.examControlHeader.staticAudioPlaying')
                      : t('components.examControlHeader.staticAudioBadge')}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ol
              aria-label="Tiến trình câu thi"
              className="hidden items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-1 text-[11px] font-semibold sm:inline-flex"
            >
              {phaseSteps.map((stepLabel, idx) => {
                const isCurrent = idx === activeStepIdx;
                const isDone = idx < activeStepIdx;
                return (
                  <li
                    key={stepLabel}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`rounded-lg px-2 py-0.5 ${
                      isCurrent
                        ? examState.phase === 'speak'
                          ? 'bg-[var(--state-recording-btn)] text-white'
                          : 'bg-[var(--accent-solid-bg)] text-white'
                        : isDone
                          ? 'text-[var(--state-success)]'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {stepLabel}
                  </li>
                );
              })}
            </ol>

            <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5">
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

        <div
          aria-hidden="true"
          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
        >
          <div
            style={{ width: `${countdownPct}%` }}
            className={`h-full rounded-full transition-all duration-300 ${
              examState.phase === 'speak'
                ? 'bg-[var(--state-recording)]'
                : 'bg-[var(--state-waiting)]'
            }`}
          />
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
            <h3 lang={activeLanguage} className="text-sm font-semibold text-[var(--text-primary)]">
              {isRubyAst ? (
                <RubyText text={currentQuestion.infoCard.title} lang={activeLanguage} />
              ) : (
                currentQuestion.infoCard.title
              )}
            </h3>
            {currentQuestion.infoCard.subtitle && (
              <p lang={activeLanguage} className="text-xs text-[var(--text-secondary)]">
                {isRubyAst ? (
                  <RubyText text={currentQuestion.infoCard.subtitle} lang={activeLanguage} />
                ) : (
                  currentQuestion.infoCard.subtitle
                )}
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
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="tabular-nums py-1.5 pe-3 text-[var(--text-secondary)]">
                      {row.time ? (
                        isRubyAst ? (
                          <RubyText text={row.time} lang={activeLanguage} />
                        ) : (
                          row.time
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                    <td
                      lang={activeLanguage}
                      className="py-1.5 pe-3 font-medium text-[var(--text-primary)]"
                    >
                      {isRubyAst ? <RubyText text={row.label} lang={activeLanguage} /> : row.label}
                    </td>
                    <td lang={activeLanguage} className="py-1.5 text-[var(--text-secondary)]">
                      {row.note ? (
                        isRubyAst ? (
                          <RubyText text={row.note} lang={activeLanguage} />
                        ) : (
                          row.note
                        )
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div
        lang={activeLanguage}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-3 text-sm text-[var(--text-primary)]"
      >
        <p>
          {isRubyAst ? (
            <RubyText text={currentQuestion.promptText} lang={activeLanguage} />
          ) : (
            currentQuestion.promptText
          )}
        </p>
        {currentQuestion.cueCardBullets && currentQuestion.cueCardBullets.length > 0 && (
          <div className="mt-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
            <p className="mb-1 text-xs font-semibold text-[var(--accent-text)]">
              {t('components.examControlHeader.cueCardTitle')}
            </p>
            <ul className="list-disc space-y-1 ps-5 text-xs text-[var(--text-secondary)]">
              {currentQuestion.cueCardBullets.map((bullet, idx) => (
                <li key={idx}>
                  {isRubyAst ? <RubyText text={bullet} lang={activeLanguage} /> : bullet}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {isFlexibleSpeakActive && (
          <>
            {a11yTapToTogglePtt && (
              <button
                type="button"
                aria-pressed={isPttPressed}
                onClick={() => toggleA11yPtt()}
                className={`min-h-11 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
                  isPttPressed
                    ? 'border-[var(--state-recording)] bg-[var(--state-recording-btn)] text-white'
                    : 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isPttPressed
                    ? t('components.micPttControl.tapActiveStop')
                    : t('components.micPttControl.tapToToggle')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => completeFlexibleExamTurn()}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('components.examControlHeader.finishAnswerBtn')}</span>
            </button>
          </>
        )}

        {canSkipPrep && (
          <button
            type="button"
            onClick={() => skipExamPrep()}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('components.examControlHeader.skipPrep')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRequestEndExam}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--state-recording-btn)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('components.examControlHeader.submitEarly')}</span>
        </button>
      </div>
    </section>
  );
}
