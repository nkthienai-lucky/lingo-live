import { CheckCircle2, Eye, EyeOff, Headphones, SkipForward } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { buildExamSteps, resolveExamStrictness, type ExamStepId } from '../../state/examHelpers';
import { useSessionStore } from '../../state/sessionStore';
import { isRubyAstLanguage } from '../utils/languageHelpers';
import { ExamPhaseBar } from './mode/ExamPhaseBar';
import { ModeShell } from './mode/ModeShell';
import { PhaseAnnouncer } from './mode/PhaseAnnouncer';
import { ExamVisualStimulus } from './ExamVisualStimulus';
import { formatClock } from '../utils/formatClock';
import { RubyText } from './RubyText';

export interface ExamControlHeaderProps {
  onRequestEndExam: () => void;
}

/**
 * Exam Simulation header (`SPEC-UX-01` §4–§5, `TC-26..28`) on the shared `ModeShell`: a sticky
 * `ExamPhaseBar` (stepper, large clock, "Nộp bài"), then the stimulus and the prompt. The countdown
 * stays `aria-live="off"`; `exam-milestone-announcer` keeps the `30s`/`10s`/`0s` milestones and
 * `exam-phase-announcer` reads each phase change and the resume after a reconnect.
 */
export function ExamControlHeader({ onRequestEndExam }: ExamControlHeaderProps) {
  const activeMode = useSessionStore((s) => s.activeMode);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const activeTrack = useSessionStore((s) => s.activeTrack);
  const examState = useSessionStore((s) => s.examState);
  const sessionState = useSessionStore((s) => s.sessionState);
  const examStrictness = useSessionStore((s) => s.examStrictness);
  const skipExamPrep = useSessionStore((s) => s.skipExamPrep);
  const completeFlexibleExamTurn = useSessionStore((s) => s.completeFlexibleExamTurn);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const examPacksById = useAppStore((s) => s.examPacksById);
  const customExams = useAppStore((s) => s.settings.customExams);

  const strict = resolveExamStrictness({ examStrictness, activeTrack }) === 'strict';
  const [showHskkPromptText, setShowHskkPromptText] = useState(false);
  const [resumeMessage, setResumeMessage] = useState('');
  const previousSessionState = useRef(sessionState);

  const questionIndex = examState?.questionIndex ?? 0;
  const phase = examState?.phase ?? 'reading';
  const currentQuestion = examState ? examState.questions[questionIndex] : undefined;
  const totalQuestions = examState?.questions.length ?? 0;
  const activeExamKey = examState ? `${examState.examId}:${currentQuestion?.qNum ?? 0}` : '';

  useEffect(() => {
    setShowHskkPromptText(false);
  }, [activeExamKey]);

  // "Tiếp tục câu 4 · còn 0:23" once the connection is back (`UX-MODE-07`); cleared on the next phase.
  useEffect(() => {
    const was = previousSessionState.current;
    previousSessionState.current = sessionState;
    if (was === 'Reconnecting' && sessionState === 'Ready') {
      const live = useSessionStore.getState().examState;
      if (live) {
        setResumeMessage(
          t('uxMode.exam.resumed', {
            current: live.questionIndex + 1,
            time: formatClock(live.remainingSec),
          }),
        );
      }
    }
  }, [sessionState]);
  useEffect(() => {
    setResumeMessage('');
  }, [questionIndex, phase]);

  const steps = useMemo(() => {
    if (!currentQuestion) {
      return [] as Array<{ id: ExamStepId; label: string }>;
    }
    return buildExamSteps(currentQuestion).map((id) => ({
      id,
      label:
        id === 'reading'
          ? t(
              currentQuestion.promptSource === 'text_only'
                ? 'uxMode.exam.steps.readingText'
                : 'uxMode.exam.steps.readingAudio',
            )
          : t(`uxMode.exam.steps.${id}`),
    }));
  }, [currentQuestion]);

  const phaseTotalSec = !currentQuestion
    ? 0
    : phase === 'info'
      ? (currentQuestion.infoReadingSeconds ?? 45)
      : phase === 'prep'
        ? (currentQuestion.sharedPrepSeconds ?? currentQuestion.prepSeconds)
        : phase === 'speak'
          ? currentQuestion.speakSeconds
          : 0;

  const isFlexiblePtt = currentQuestion?.turnControlMode === 'flexible_ptt';
  const phaseMessage = useMemo(() => {
    if (!currentQuestion) {
      return '';
    }
    const params = { current: questionIndex + 1, total: totalQuestions, sec: phaseTotalSec };
    if (phase === 'speak') {
      return t(
        isFlexiblePtt ? 'uxMode.exam.phase.speakFlexible' : 'uxMode.exam.phase.speak',
        params,
      );
    }
    return t(`uxMode.exam.phase.${phase}`, params);
  }, [currentQuestion, questionIndex, totalQuestions, phase, phaseTotalSec, isFlexiblePtt]);

  if (activeMode !== 'exam_sim' || !examState || !currentQuestion) {
    return null;
  }

  const matchedExamType =
    examPacksById[examState.examId]?.examType ??
    customExams?.find((e) => e.id === examState.examId)?.examType;
  const isHskkExam =
    matchedExamType?.startsWith('hskk_') || examState.examId.toLowerCase().startsWith('hskk');
  const isHskkAudioMaskedPart =
    isHskkExam &&
    (currentQuestion.partId === 'repeat' ||
      currentQuestion.partId === 'repeat_passage' ||
      currentQuestion.partId === 'quick_answer');

  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const isStaticAudio = currentQuestion.promptSource === 'static_audio';
  const isFlexibleSpeakActive = isFlexiblePtt && examState.phase === 'speak';
  const canSkipPrep = !strict && (examState.phase === 'info' || examState.phase === 'prep');
  // The reveal button is a practice aid; a strict exam keeps the audio-only part masked.
  const canRevealHskkText = !strict;

  const lockCopy = isFlexiblePtt ? t('uxMode.exam.lock.flexible') : t('uxMode.exam.lock.auto');

  return (
    <ModeShell
      label={examState.titleVi}
      bar={
        <ExamPhaseBar
          title={examState.titleVi}
          partLabel={`${t('exam.milestones.partProgress', {
            current: questionIndex + 1,
            total: totalQuestions,
          })} · Q${currentQuestion.qNum}`}
          phase={examState.phase}
          steps={steps}
          remainingSec={examState.remainingSec}
          phaseTotalSec={phaseTotalSec}
          questionKey={`${questionIndex}`}
          lockCopy={lockCopy}
          isStaticAudio={isStaticAudio}
          isFlexible={isFlexiblePtt}
          practice={!strict}
          reconnecting={sessionState === 'Reconnecting'}
          onSubmit={onRequestEndExam}
        />
      }
      announcers={
        <>
          <div
            data-testid="exam-milestone-announcer"
            aria-live="assertive"
            aria-atomic="true"
            className="sr-only"
          >
            {examState.announcementText}
          </div>
          <PhaseAnnouncer
            testId="exam-phase-announcer"
            message={resumeMessage || phaseMessage}
            politeness="assertive"
          />
        </>
      }
    >
      <ExamVisualStimulus
        examId={examState.examId}
        question={currentQuestion}
        activeLanguage={activeLanguage}
        isRubyAst={isRubyAst}
        fallbackImagePath={examState.activeImagePath}
        strict={strict}
      />

      <div
        lang={activeLanguage}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-3 text-base leading-relaxed text-[var(--text-primary)]"
      >
        {isHskkAudioMaskedPart && !showHskkPromptText ? (
          <div
            data-testid="hskk-audio-mask-banner"
            className="flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 text-sm font-medium text-[var(--state-ai-speaking)]">
              <Headphones className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('uxMode.exam.hskk.maskBanner')}</span>
            </div>
            {canRevealHskkText && (
              <button
                type="button"
                data-testid="hskk-toggle-text-btn"
                aria-pressed={showHskkPromptText}
                onClick={() => setShowHskkPromptText(true)}
                className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('uxMode.exam.hskk.showText')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p>
              {isRubyAst ? (
                <RubyText text={currentQuestion.promptText} lang={activeLanguage} />
              ) : (
                currentQuestion.promptText
              )}
            </p>
            {isHskkAudioMaskedPart && showHskkPromptText && (
              <div className="flex justify-end">
                <button
                  type="button"
                  data-testid="hskk-toggle-text-btn"
                  aria-pressed={showHskkPromptText}
                  onClick={() => setShowHskkPromptText(false)}
                  className="min-h-11 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                >
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('uxMode.exam.hskk.hideText')}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {(isFlexibleSpeakActive || canSkipPrep) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:justify-end">
          {isFlexibleSpeakActive && (
            <button
              type="button"
              onClick={() => completeFlexibleExamTurn()}
              className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-1.5 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] lg:w-auto"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{t('uxMode.exam.finishAnswer')}</span>
            </button>
          )}

          {canSkipPrep && (
            <button
              type="button"
              onClick={() => skipExamPrep()}
              className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] lg:w-auto"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              <span>{t('uxMode.exam.skipPrep')}</span>
            </button>
          )}
        </div>
      )}
    </ModeShell>
  );
}
