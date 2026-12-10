import { CheckCircle2, Play, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import '../../../locales/lazy/home';
import type { ExamPack } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { formatLanguageName } from '../../utils/languageHelpers';
import { ModalShell } from '../ModalShell';
import { Button } from '../ui/Button';
import { InlineAlert } from '../ui/InlineAlert';
import { SelectField } from '../ui/SelectField';
import { DEFAULT_BAND_BY_EXAM_TYPE } from './catalogDisplay';
import { EXAM_TYPE_OPTIONS } from './examTypeOptions';

const MAX_CUSTOM_EXAMS = 8;

export interface AiExamGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Lazy-loaded AI Exam Generator modal (`SPEC-P4-M4` §3.1):
 * generates custom `ExamPack`s for any of the 7 supported exam types via Gemini 4,
 * persists up to 8 packs in `settings.customExams`, and lets learners launch immediately.
 */
export function AiExamGeneratorModal({ isOpen, onClose }: AiExamGeneratorModalProps) {
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const settings = useAppStore((s) => s.settings);
  const generateCustomExam = useAppStore((s) => s.generateCustomExam);
  const deleteCustomExamPack = useAppStore((s) => s.deleteCustomExamPack);
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const startSession = useSessionStore((s) => s.startSession);

  const defaultExamType = useMemo(() => {
    const match = EXAM_TYPE_OPTIONS.find((opt) => opt.language === settings.preferredLanguage);
    return match?.examType ?? 'toeic_speaking';
  }, [settings.preferredLanguage]);

  const [examType, setExamType] = useState<ExamPack['examType']>(defaultExamType);
  const [topicHint, setTopicHint] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdExam, setCreatedExam] = useState<ExamPack | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<{
    exam: ExamPack;
    action: 'use' | 'launch';
  } | null>(null);
  const registry = useAppStore((s) => s.languageRegistry);

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setExamType(defaultExamType);
      setErrorMessage(null);
      setCreatedExam(null);
      setPendingSwitch(null);
    }
  }, [isOpen, defaultExamType]);

  const customExams = settings.customExams ?? [];
  const hasActiveKey = apiKeys.some((item) => item.id === activeKeyId || item.isActive);
  const canLaunchExam = isSecureContext && hasActiveKey;
  const selectedOption =
    EXAM_TYPE_OPTIONS.find((opt) => opt.examType === examType) ?? EXAM_TYPE_OPTIONS[0]!;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isGenerating) {
      return;
    }
    setErrorMessage(null);
    setCreatedExam(null);
    setIsGenerating(true);
    try {
      const generated = await generateCustomExam({
        examType: selectedOption.examType,
        language: selectedOption.language,
        topicHint: topicHint.trim() || undefined,
      });
      // Generating never touches the learner's setup (`UX-NAV-24`): only "Thi ngay" / "Chọn đề" do.
      setCreatedExam(generated);
      setTopicHint('');
    } catch (err) {
      setErrorMessage(formatUiError(err));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLaunchExamNow = (exam: ExamPack) => {
    if (!canLaunchExam) {
      return;
    }
    const targetBand = DEFAULT_BAND_BY_EXAM_TYPE[exam.examType];
    // Synchronously start exam session inside user gesture, then persist axis selection.
    void startSession({
      language: exam.language,
      track: 'exam',
      targetBand,
      mode: 'exam_sim',
      examPack: exam,
    });
    onClose();
    setActiveScreen('stage');
    void selectSetupAxis({
      language: exam.language,
      track: 'exam',
      band: targetBand,
      examId: exam.id,
    }).catch(() => undefined);
  };

  const runAction = (exam: ExamPack, action: 'use' | 'launch') => {
    setPendingSwitch(null);
    if (action === 'launch') {
      handleLaunchExamNow(exam);
    } else {
      void handleSelectExam(exam);
    }
  };

  /** Changing language rewrites the learner's whole setup, so it needs an explicit yes (`UX-NAV-24`). */
  const requestAction = (exam: ExamPack, action: 'use' | 'launch') => {
    if (exam.language !== settings.preferredLanguage) {
      setPendingSwitch({ exam, action });
      return;
    }
    runAction(exam, action);
  };

  const handleSelectExam = async (exam: ExamPack) => {
    await selectSetupAxis({
      language: exam.language,
      track: 'exam',
      band: DEFAULT_BAND_BY_EXAM_TYPE[exam.examType],
      examId: exam.id,
    });
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      dialogTestId="ai-exam-modal"
      title={t('uxHome.aiExamModal.title')}
      subtitle={t('uxHome.aiExamModal.subtitle', { max: MAX_CUSTOM_EXAMS })}
      icon={<Sparkles className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('uxHome.aiExamModal.close')}
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
    >
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex flex-col gap-3.5"
      >
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('uxHome.aiExamModal.typeLabel')}
          </span>
          <SelectField
            aria-label={t('uxHome.aiExamModal.typeLabel')}
            data-testid="ai-exam-type-select"
            value={examType}
            disabled={isGenerating}
            onChange={(e) => setExamType(e.target.value as ExamPack['examType'])}
          >
            {EXAM_TYPE_OPTIONS.map((opt) => (
              <option key={opt.examType} value={opt.examType}>
                {t(opt.labelKey)}
              </option>
            ))}
          </SelectField>
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('uxHome.aiExamModal.topicLabel')}
          </span>
          <input
            type="text"
            aria-label={t('uxHome.aiExamModal.topicAria')}
            data-testid="ai-exam-topic-input"
            placeholder={t('uxHome.aiExamModal.topicPlaceholder')}
            value={topicHint}
            disabled={isGenerating}
            onChange={(e) => setTopicHint(e.target.value)}
            className="lingo-field min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
          />
        </label>

        {errorMessage && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--state-recording)] bg-[var(--tint-rec-bg)] px-3 py-2 text-xs font-medium text-[var(--state-recording)]"
          >
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          data-testid="ai-exam-submit-btn"
          disabled={isGenerating}
          className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2.5 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>
            {isGenerating ? t('uxHome.aiExamModal.generating') : t('uxHome.aiExamModal.submit')}
          </span>
        </button>
      </form>

      {createdExam && (
        <div
          data-testid="ai-exam-created-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--state-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('uxHome.aiExamModal.created', { title: createdExam.titleVi })}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="ai-exam-launch-now-btn"
              disabled={!canLaunchExam}
              onClick={() => requestAction(createdExam, 'launch')}
              className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxHome.aiExam.startNow')}</span>
            </button>
          </div>
        </div>
      )}

      {pendingSwitch && (
        <InlineAlert
          tone="warning"
          role="alert"
          data-testid="ai-exam-switch-confirm"
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => setPendingSwitch(null)}>
                {t('uxHome.aiExam.confirmNo')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                data-testid="ai-exam-switch-yes"
                onClick={() => runAction(pendingSwitch.exam, pendingSwitch.action)}
              >
                {t('uxHome.aiExam.confirmYes')}
              </Button>
            </>
          }
        >
          <p className="font-semibold">
            {t('uxHome.aiExam.confirmSwitchTitle', {
              language: (() => {
                const profile = registry
                  .listProfiles()
                  .find((p) => p.code === pendingSwitch.exam.language);
                return profile
                  ? formatLanguageName(profile)
                  : pendingSwitch.exam.language.toUpperCase();
              })(),
            })}
          </p>
          <p className="text-xs">{t('uxHome.aiExam.confirmSwitchBody')}</p>
        </InlineAlert>
      )}

      <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
        <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
          <span>{t('uxHome.aiExamModal.saved')}</span>
          <span data-testid="ai-exam-count" className="tabular-nums">
            {customExams.length}/{MAX_CUSTOM_EXAMS}
          </span>
        </div>

        {customExams.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">{t('uxHome.aiExamModal.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {customExams.map((exam) => (
              <li
                key={exam.id}
                data-testid={`custom-exam-item-${exam.id}`}
                className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
                    {exam.language}
                  </span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {exam.titleVi}
                  </span>
                </div>

                <div className="grid w-full grid-cols-[1fr_1fr_auto] gap-1.5 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
                  <button
                    type="button"
                    onClick={() => requestAction(exam, 'use')}
                    className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
                  >
                    {t('uxHome.aiExam.useExam')}
                  </button>
                  <button
                    type="button"
                    disabled={!canLaunchExam}
                    onClick={() => requestAction(exam, 'launch')}
                    className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--accent-solid-bg)] px-3 py-1.5 font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{t('uxHome.aiExam.startNow')}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={t('uxHome.aiExamModal.deleteLabel', { title: exam.titleVi })}
                    onClick={() => {
                      void deleteCustomExamPack(exam.id);
                    }}
                    className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] text-[var(--state-recording)] hover:bg-[var(--tint-rec-bg)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalShell>
  );
}

export default AiExamGeneratorModal;
