import { ArrowRightCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../../locales';
import { buildExamSteps } from '../../../state/examHelpers';
import type { ExamQuestionItem } from '../../../core/storage/types';

/** How long the "next Part" card stays; the clock is not running during it (`UX-MODE-16`). */
export const EXAM_PART_INTERSTITIAL_MS = 1_800;

/** "part2" -> "Part 2", "q4_data" -> "Q4 data": a readable Part name from a free-form `partId`. */
export function formatExamPartName(partId: string): string {
  const numbered = /^part[\s_-]?(\d+)/i.exec(partId);
  if (numbered) {
    return t('uxMode.exam.partChange.partN', { n: numbered[1]! });
  }
  const words = partId.replace(/[_-]+/g, ' ').trim();
  return words.length > 0 ? words.charAt(0).toUpperCase() + words.slice(1) : partId;
}

export interface ExamPartInterstitialProps {
  examId: string;
  questions: ReadonlyArray<ExamQuestionItem>;
  questionIndex: number;
}

/**
 * Non-blocking "Chuyển sang Part N" card shown for ~1.8 s when the next question belongs to another
 * Part (`UX-MODE-16`). Purely visual: it never delays the runner, so `BR-05` timing and the prompt
 * playback are untouched, and the exam clock is not running in the `reading` phase anyway.
 */
export function ExamPartInterstitial({
  examId,
  questions,
  questionIndex,
}: ExamPartInterstitialProps) {
  const seen = useRef<{ examId: string; index: number; partId: string } | null>(null);
  const [visible, setVisible] = useState<ExamQuestionItem | null>(null);
  const question = questions[questionIndex];
  const partId = question?.partId;

  useEffect(() => {
    if (!question || partId === undefined) {
      return;
    }
    const prev = seen.current;
    seen.current = { examId, index: questionIndex, partId };
    if (prev && prev.examId === examId && questionIndex > prev.index && prev.partId !== partId) {
      setVisible(question);
      const timer = setTimeout(() => setVisible(null), EXAM_PART_INTERSTITIAL_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [examId, questionIndex, partId, question]);

  if (!visible) {
    return null;
  }
  const steps = buildExamSteps(visible)
    .map((id) =>
      id === 'reading'
        ? t(
            visible.promptSource === 'text_only'
              ? 'uxMode.exam.steps.readingText'
              : 'uxMode.exam.steps.readingAudio',
          )
        : t(`uxMode.exam.steps.${id}`),
    )
    .join(' → ');
  return (
    <div
      role="status"
      data-testid="exam-part-interstitial"
      className="ll-card flex items-center gap-3 border-[var(--accent-text)]/40 p-3"
    >
      <ArrowRightCircle className="h-6 w-6 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
      <div className="flex min-w-0 flex-col">
        <p className="text-base font-semibold text-[var(--text-primary)]">
          {t('uxMode.exam.partChange.title', { part: formatExamPartName(visible.partId) })}
        </p>
        <p className="text-sm text-[var(--text-secondary)]">
          {t('uxMode.exam.partChange.hint', { steps })}
        </p>
      </div>
    </div>
  );
}
