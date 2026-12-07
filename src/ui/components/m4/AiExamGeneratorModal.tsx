import { CheckCircle2, Play, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ExamPack } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { formatUiError } from '../../utils/formatUiError';
import { EXAM_TYPE_OPTIONS } from './catalogDisplay';

const MAX_CUSTOM_EXAMS = 8;

const DEFAULT_BAND_BY_EXAM_TYPE: Record<ExamPack['examType'], string> = {
  toeic_speaking: 'TOEIC 140+',
  ielts_speaking: 'IELTS 6.5',
  hskk_basic: 'HSK 1-2',
  hskk_inter: 'HSK 3',
  hskk_adv: 'HSK 5',
  topik_speaking: 'TOPIK 2',
  bjt: 'J3',
};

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

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    if (isOpen) {
      setExamType(defaultExamType);
      setErrorMessage(null);
      setCreatedExam(null);
    }
  }, [isOpen, defaultExamType]);

  if (!isOpen) {
    return null;
  }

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
      setCreatedExam(generated);
      setTopicHint('');
      await selectSetupAxis({
        language: generated.language,
        track: 'exam',
        band: DEFAULT_BAND_BY_EXAM_TYPE[generated.examType],
        examId: generated.id,
      });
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-exam-modal-title"
        data-testid="ai-exam-modal"
        className="flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="ai-exam-modal-title" className="text-lg font-bold text-[var(--text-primary)]">
              AI Sinh Đề Thi Mới
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Tạo bộ đề thi chuẩn cấu trúc cho 7 kỳ thi bằng Gemini 4 (lưu tối đa {MAX_CUSTOM_EXAMS}{' '}
              đề AI).
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">Loại kỳ thi chuẩn</span>
            <select
              aria-label="Loại kỳ thi chuẩn"
              data-testid="ai-exam-type-select"
              value={examType}
              disabled={isGenerating}
              onChange={(e) => setExamType(e.target.value as ExamPack['examType'])}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              {EXAM_TYPE_OPTIONS.map((opt) => (
                <option key={opt.examType} value={opt.examType}>
                  {opt.labelVi}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              Chủ đề / Ngữ cảnh trọng tâm (tùy chọn)
            </span>
            <input
              type="text"
              aria-label="Chủ đề hoặc ngữ cảnh trọng tâm"
              data-testid="ai-exam-topic-input"
              placeholder="Vd: Công nghệ tài chính, môi trường công sở, du lịch bền vững..."
              value={topicHint}
              disabled={isGenerating}
              onChange={(e) => setTopicHint(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            />
          </label>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--state-recording)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--state-recording)]"
            >
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            data-testid="ai-exam-submit-btn"
            disabled={isGenerating}
            className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--state-ai-speaking)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{isGenerating ? 'Đang tạo bộ đề thi...' : 'Sinh đề thi bằng AI'}</span>
          </button>
        </form>

        {createdExam && (
          <div
            data-testid="ai-exam-created-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-success)] bg-[var(--bg-elevated)] p-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--state-success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Đã tạo: {createdExam.titleVi}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="ai-exam-launch-now-btn"
                disabled={!canLaunchExam}
                onClick={() => handleLaunchExamNow(createdExam)}
                className="min-h-9 inline-flex items-center gap-1 rounded-lg bg-[var(--state-recording-btn)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thi ngay</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
            <span>Đề thi AI đã lưu</span>
            <span data-testid="ai-exam-count" className="tabular-nums">
              {customExams.length}/{MAX_CUSTOM_EXAMS}
            </span>
          </div>

          {customExams.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Chưa có đề thi AI nào.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {customExams.map((exam) => (
                <li
                  key={exam.id}
                  data-testid={`custom-exam-item-${exam.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-bold uppercase text-[var(--state-ai-speaking)]">
                      {exam.language}
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">{exam.titleVi}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void handleSelectExam(exam);
                      }}
                      className="min-h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                    >
                      Chọn dùng
                    </button>
                    <button
                      type="button"
                      disabled={!canLaunchExam}
                      onClick={() => handleLaunchExamNow(exam)}
                      className="min-h-9 inline-flex items-center gap-1 rounded-lg bg-[var(--state-recording-btn)] px-2.5 py-1 font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Thi ngay</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa đề ${exam.titleVi}`}
                      onClick={() => {
                        void deleteCustomExamPack(exam.id);
                      }}
                      className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default AiExamGeneratorModal;
